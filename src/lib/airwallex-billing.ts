import { createHash } from 'node:crypto'
import type { Prisma, Stakeholder } from '@/generated/prisma'
import { db } from '@/lib/db'
import {
  AirwallexBillingGateway,
  type AirwallexCatalogStore,
  type AirwallexCurrency,
  type AirwallexEvent,
  type AirwallexObject,
  airwallexMinor,
  awRecord,
  awString,
  getAirwallexGateway,
} from '@/lib/airwallex'
import { resolveBillingWorkspace, subscriptionCanResume, workspacePlan } from '@/lib/plan'
import {
  PRO_ANNUAL_PRICE_MYR_PER_SEAT,
  PRO_ANNUAL_PRICE_SGD_PER_SEAT,
  PRO_PRICE_MYR_PER_SEAT,
  PRO_PRICE_SGD_PER_SEAT,
  STAGING_CREDIT_PACKS,
  type StagingCreditPackId,
} from '@/lib/plan-limits'

const prismaCatalogStore: AirwallexCatalogStore = {
  async get(key) {
    const row = await db.airwallexCatalogCache.findUnique({ where: { key } })
    return row?.providerId
  },
  async put(key, providerId) {
    await db.airwallexCatalogCache.upsert({
      where: { key },
      create: { key, providerId },
      update: { providerId },
    })
  },
}

const SUBSCRIPTION_KINDS = new Set(['PRO_MONTHLY', 'PRO_ANNUAL'])
const CREDIT_PACK_KINDS = new Set(Object.keys(STAGING_CREDIT_PACKS))

function parseIsoDate(value: unknown): Date | null {
  const str = awString(value)
  if (!str) return null
  const ms = Date.parse(str)
  return Number.isFinite(ms) ? new Date(ms) : null
}

function normalizeAirwallexStatus(raw: string): string {
  const upper = raw.trim().toUpperCase()
  if (!upper) return 'AIRWALLEX_UNKNOWN'
  return upper.startsWith('AIRWALLEX_') ? upper : `AIRWALLEX_${upper}`
}

function subscriptionSeatsFromPayload(subscription: AirwallexObject, fallback: number): number {
  const items = Array.isArray(subscription.items) ? subscription.items.map(awRecord) : []
  const qty = Number(items[0]?.quantity)
  return Number.isInteger(qty) && qty >= 1 ? qty : fallback
}

function isLiveAirwallexStatus(status: string): boolean {
  return ['AIRWALLEX_ACTIVE', 'AIRWALLEX_IN_TRIAL', 'AIRWALLEX_PAST_DUE'].includes(status)
}

function assertValidAirwallexSubscriptionPayload(
  subscription: AirwallexObject,
  order: { kind: string; seats: number; currency?: string },
  gateway: AirwallexBillingGateway,
) {
  if (!SUBSCRIPTION_KINDS.has(order.kind)) {
    throw new Error('airwallex_order_kind_mismatch')
  }
  const expectedCurrency = (order.currency ?? 'SGD').toUpperCase()
  if (
    (expectedCurrency !== 'SGD' && expectedCurrency !== 'MYR') ||
    awString(subscription.legal_entity_id) !== gateway.env.AIRWALLEX_LEGAL_ENTITY_ID ||
    awString(subscription.linked_payment_account_id) !==
      gateway.env.AIRWALLEX_LINKED_PAYMENT_ACCOUNT_ID ||
    awString(subscription.currency).toUpperCase() !== expectedCurrency
  ) {
    throw new Error('airwallex_subscription_unverified')
  }
  const items = Array.isArray(subscription.items) ? subscription.items.map(awRecord) : []
  if (items.length !== 1) throw new Error('airwallex_subscription_items_invalid')
  const first = items[0]
  const qty = Number(first.quantity)
  if (!Number.isInteger(qty) || qty < 1 || qty > 500) {
    throw new Error('airwallex_subscription_quantity_invalid')
  }
  const price = awRecord(first.price)
  const expectedUnit =
    expectedCurrency === 'MYR'
      ? order.kind === 'PRO_ANNUAL'
        ? PRO_ANNUAL_PRICE_MYR_PER_SEAT
        : PRO_PRICE_MYR_PER_SEAT
      : order.kind === 'PRO_ANNUAL'
        ? PRO_ANNUAL_PRICE_SGD_PER_SEAT
        : PRO_PRICE_SGD_PER_SEAT
  if (typeof price.unit_amount === 'number') {
    if (airwallexMinor(price.unit_amount) !== airwallexMinor(expectedUnit)) {
      throw new Error('airwallex_subscription_price_mismatch')
    }
  }
  const recurring = awRecord(price.recurring)
  const expectedInterval = order.kind === 'PRO_ANNUAL' ? 'YEAR' : 'MONTH'
  if (awString(recurring.period_unit) && awString(recurring.period_unit) !== expectedInterval) {
    throw new Error('airwallex_subscription_interval_mismatch')
  }
}

async function assertAccountNotDeleting(stakeholderId: string, client: Prisma.TransactionClient = db) {
  const deleting = await client.accountDeletionRequest.findFirst({
    where: { stakeholderId, status: { in: ['PROCESSING', 'COMPLETED'] } },
    select: { id: true },
  })
  if (deleting) throw new Error('Account is scheduled for deletion')
}

async function stampAcquisitionPaid(input: {
  stakeholderId: string
  invoiceId: string
  amountMinor: number
  currency: string
  paidAt: Date
  livemode: boolean
}) {
  if (!input.livemode || input.amountMinor <= 0) return
  await db.accountAcquisition.updateMany({
    where: {
      stakeholderId: input.stakeholderId,
      OR: [{ firstPaidAt: null }, { firstPaidAt: { gt: input.paidAt } }],
      verifiedAt: { lte: input.paidAt },
    },
    data: {
      firstPaidAt: input.paidAt,
      firstPaidInvoiceId: `aw:${input.invoiceId}`,
      firstPaidAmount: input.amountMinor,
      firstPaidCurrency: input.currency.toLowerCase(),
    },
  })
}

export async function createAirwallexProCheckout(input: {
  agent: Pick<Stakeholder, 'id' | 'teamId' | 'email' | 'name'>
  agencyId: string | null
  interval: 'MONTH' | 'YEAR'
  seats?: number
  currency?: AirwallexCurrency
  returnUrl: string
  gateway?: AirwallexBillingGateway
  catalogStore?: AirwallexCatalogStore
}) {
  const currency: AirwallexCurrency = input.currency ?? 'SGD'
  const gateway = input.gateway ?? getAirwallexGateway()
  if (!gateway || !gateway.available(true, currency)) {
    throw new Error('Web checkout is not configured yet')
  }
  const catalog = input.catalogStore ?? prismaCatalogStore
  const unitAmount =
    currency === 'MYR'
      ? input.interval === 'YEAR'
        ? PRO_ANNUAL_PRICE_MYR_PER_SEAT
        : PRO_PRICE_MYR_PER_SEAT
      : input.interval === 'YEAR'
        ? PRO_ANNUAL_PRICE_SGD_PER_SEAT
        : PRO_PRICE_SGD_PER_SEAT
  const kind = input.interval === 'YEAR' ? 'PRO_ANNUAL' : 'PRO_MONTHLY'

  let prepared:
    | {
        order: Awaited<ReturnType<typeof db.airwallexOrder.create>>
        target: Awaited<ReturnType<typeof resolveBillingWorkspace>>
        seats: number
        reused: true | false
      }
    | undefined

  for (let attempt = 0; attempt < 2; attempt += 1) {
    prepared = await db.$transaction(async (tx) => {
      await assertAccountNotDeleting(input.agent.id, tx)
      if (input.agencyId) {
        await tx.$queryRaw`SELECT "id" FROM "Agency" WHERE "id" = ${input.agencyId} FOR SHARE`
      }
      const target = await resolveBillingWorkspace(input.agent, input.agencyId, tx)
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${target.lockKey}, 0))`
      const workspace = await workspacePlan(input.agent, input.agencyId, tx)

      if (
        (workspace.subscription?.googlePlayPurchaseId ||
          workspace.subscription?.applePurchaseId ||
          workspace.subscription?.stripeSubscriptionId ||
          workspace.subscription?.airwallexSubscriptionId) &&
        subscriptionCanResume(workspace.subscription)
      ) {
        throw new Error('Manage your existing subscription before changing billing providers')
      }
      if (workspace.plan === 'PRO') {
        throw new Error('This workspace is already on Pro')
      }
      if (!workspace.isManager) {
        throw new Error('Only a team owner or manager can subscribe')
      }

      const seats = input.seats ?? target.seatsNeeded
      if (
        !Number.isInteger(seats) ||
        seats < target.seatsNeeded ||
        seats > 500 ||
        (target.kind === 'stakeholder' && seats !== 1)
      ) {
        throw new Error('Choose enough seats for every active team member')
      }

      // Reuse an existing recent pending order for the exact same workspace/kind/seats.
      const existingPending = await tx.airwallexOrder.findFirst({
        where: {
          workspaceKey: target.workspaceKey,
          stakeholderId: input.agent.id,
          kind,
          seats,
          currency,
          status: 'PENDING',
          checkoutId: { not: null },
          checkoutUrl: { not: null },
          createdAt: { gte: new Date(Date.now() - 45 * 60_000) },
        },
        orderBy: { createdAt: 'desc' },
      })
      if (existingPending?.checkoutId && existingPending.checkoutUrl) {
        return { order: existingPending, target, seats, reused: true as const }
      }

      const order = await tx.airwallexOrder.create({
        data: {
          kind,
          workspaceKey: target.workspaceKey,
          stakeholderId: input.agent.id,
          agencyId: target.kind === 'agency' ? target.id : null,
          teamId: target.kind === 'team' ? target.id : null,
          seats,
          credits: 0,
          amountMinor: airwallexMinor(unitAmount) * seats,
          currency,
          status: 'PENDING',
        },
      })
      return { order, target, seats, reused: false as const }
    })

    if (!prepared.reused || !prepared.order.checkoutId || !prepared.order.checkoutUrl) {
      break
    }

    // Never swallow gateway errors into EXPIRED; transient errors must rethrow so we do not double-bill.
    const liveCheckout = await gateway.retrieve('billing_checkouts', prepared.order.checkoutId)
    const liveStatus = awString(liveCheckout.status)
    if (liveStatus === 'ACTIVE') {
      return {
        orderId: prepared.order.id,
        checkoutId: prepared.order.checkoutId,
        url: prepared.order.checkoutUrl,
      }
    }
    if (liveStatus === 'COMPLETED') {
      await reconcileAirwallexOrder(prepared.order.id, input.agent.id, gateway)
      throw new Error('Your Pro checkout has already been completed. Refresh to see your active plan.')
    }
    if (liveStatus === 'EXPIRED' || liveStatus === 'CANCELLED') {
      await db.airwallexOrder.updateMany({
        where: { id: prepared.order.id, status: 'PENDING' },
        data: { status: liveStatus },
      })
      if (attempt === 1) {
        throw new Error('Unable to start a new checkout right now. Please try again.')
      }
      continue
    }
    throw new Error('An existing Pro checkout is still being processed. Please refresh in a moment.')
  }

  if (!prepared || prepared.reused) {
    throw new Error('Unable to start a new checkout right now. Please try again.')
  }

  const sku =
    prepared.target.kind === 'agency'
      ? input.interval === 'YEAR'
        ? 'kivilo-pro-team-annual'
        : 'kivilo-pro-team-monthly'
      : input.interval === 'YEAR'
        ? 'kivilo-pro-personal-annual'
        : 'kivilo-pro-personal-monthly'

  const separator = input.returnUrl.includes('?') ? '&' : '?'
  try {
    const checkout = await gateway.createSubscriptionCheckout(
      {
        orderId: prepared.order.id,
        sku,
        name:
          prepared.target.kind === 'agency'
            ? `Kivilo Pro Team (${input.interval === 'YEAR' ? 'Annual' : 'Monthly'})`
            : `Kivilo Pro (${input.interval === 'YEAR' ? 'Annual' : 'Monthly'})`,
        description:
          input.interval === 'YEAR'
            ? 'Unlimited active properties, 100 monthly virtual staging credits per seat, room walkthrough videos, and 50 GB storage per seat (billed yearly).'
            : 'Unlimited active properties, 100 monthly virtual staging credits per seat, room walkthrough videos, and 50 GB storage per seat.',
        interval: input.interval,
        currency,
        unitAmount,
        seats: prepared.seats,
        email: input.agent.email ?? `${input.agent.id}@kivilo.app`,
        customerName: input.agent.name || input.agent.email || 'Kivilo Agent',
        metadata: {
          kivilo_order_id: prepared.order.id,
          workspace_key: prepared.target.workspaceKey,
          stakeholder_id: input.agent.id,
          ...(prepared.order.agencyId ? { agency_id: prepared.order.agencyId } : {}),
        },
        successUrl: `${input.returnUrl}${separator}billing=success&order=${encodeURIComponent(prepared.order.id)}`,
        backUrl: `${input.returnUrl}${separator}billing=cancelled`,
      },
      catalog,
    )

    await db.airwallexOrder.update({
      where: { id: prepared.order.id },
      data: { checkoutId: checkout.id, checkoutUrl: checkout.url },
    })

    return { orderId: prepared.order.id, checkoutId: checkout.id, url: checkout.url }
  } catch (error) {
    await db.airwallexOrder.updateMany({
      where: { id: prepared.order.id, status: 'PENDING', checkoutId: null },
      data: { status: 'CANCELLED' },
    })
    throw error
  }
}

export async function createAirwallexCreditPackCheckout(input: {
  agent: Pick<Stakeholder, 'id' | 'teamId' | 'email' | 'name'>
  agencyId: string | null
  packId: StagingCreditPackId
  currency?: AirwallexCurrency
  returnUrl: string
  gateway?: AirwallexBillingGateway
}) {
  const currency: AirwallexCurrency = input.currency ?? 'SGD'
  const gateway = input.gateway ?? getAirwallexGateway()
  if (!gateway || !gateway.available(false, currency)) {
    throw new Error('Web checkout is not configured yet')
  }
  const pack = STAGING_CREDIT_PACKS[input.packId]
  if (!pack) throw new Error('Unknown credit pack')
  const amount = currency === 'MYR' ? pack.priceMyr : pack.priceSgd

  const order = await db.$transaction(async (tx) => {
    await assertAccountNotDeleting(input.agent.id, tx)
    if (input.agencyId) {
      await tx.$queryRaw`SELECT "id" FROM "Agency" WHERE "id" = ${input.agencyId} FOR SHARE`
    }
    const target = await resolveBillingWorkspace(input.agent, input.agencyId, tx)
    return tx.airwallexOrder.create({
      data: {
        kind: pack.id,
        workspaceKey: target.workspaceKey,
        stakeholderId: input.agent.id,
        agencyId: target.kind === 'agency' ? target.id : null,
        seats: 1,
        credits: pack.credits,
        amountMinor: airwallexMinor(amount),
        currency,
        status: 'PENDING',
      },
    })
  })

  const separator = input.returnUrl.includes('?') ? '&' : '?'
  try {
    const checkout = await gateway.createCreditPackCheckout({
      orderId: order.id,
      sku: `kivilo-${pack.id.toLowerCase()}`,
      name: `Kivilo ${pack.name} (${pack.credits} Staging Credits)`,
      description: `${pack.credits} pay-as-you-go virtual staging credits. Never expire. Works on Standard (1 credit) and Studio HD 2K (2 credits).`,
      currency,
      amount,
      email: input.agent.email ?? `${input.agent.id}@kivilo.app`,
      customerName: input.agent.name || input.agent.email || 'Kivilo Agent',
      metadata: {
        kivilo_order_id: order.id,
        stakeholder_id: input.agent.id,
        pack_id: pack.id,
        credits: String(pack.credits),
      },
      successUrl: `${input.returnUrl}${separator}billing=credits_success&order=${encodeURIComponent(order.id)}`,
      backUrl: `${input.returnUrl}${separator}billing=cancelled`,
    })

    await db.airwallexOrder.update({
      where: { id: order.id },
      data: { checkoutId: checkout.id, checkoutUrl: checkout.url },
    })

    return { orderId: order.id, checkoutId: checkout.id, url: checkout.url }
  } catch (error) {
    await db.airwallexOrder.updateMany({
      where: { id: order.id, status: 'PENDING', checkoutId: null },
      data: { status: 'CANCELLED' },
    })
    throw error
  }
}

export async function createAirwallexCardUpdateCheckout(input: {
  agent: Pick<Stakeholder, 'id' | 'teamId'>
  agencyId: string | null
  subscriptionId: string
  returnUrl: string
  gateway?: AirwallexBillingGateway
}) {
  const gateway = input.gateway ?? getAirwallexGateway()
  if (!gateway) throw new Error('Billing service is unavailable')

  const order = await db.$transaction(async (tx) => {
    await assertAccountNotDeleting(input.agent.id, tx)
    const target = await resolveBillingWorkspace(input.agent, input.agencyId, tx)
    return tx.airwallexOrder.create({
      data: {
        kind: 'CARD_UPDATE',
        workspaceKey: target.workspaceKey,
        stakeholderId: input.agent.id,
        agencyId: target.kind === 'agency' ? target.id : null,
        seats: 1,
        credits: 0,
        amountMinor: 0,
        currency: 'SGD',
        subscriptionId: input.subscriptionId,
        status: 'PENDING',
      },
    })
  })

  const sep = input.returnUrl.includes('?') ? '&' : '?'
  try {
    const setup = await gateway.createCardSetup(input.subscriptionId, {
      stakeholderId: input.agent.id,
      successUrl: `${input.returnUrl}${sep}card_update=saved&order=${encodeURIComponent(order.id)}`,
      backUrl: `${input.returnUrl}${sep}card_update=cancelled`,
      key: `card-setup:${order.id}`,
    })
    await db.airwallexOrder.update({
      where: { id: order.id },
      data: { checkoutId: setup.id, checkoutUrl: setup.url },
    })
    return { orderId: order.id, checkoutId: setup.id, url: setup.url }
  } catch (error) {
    await db.airwallexOrder.updateMany({
      where: { id: order.id, status: 'PENDING', checkoutId: null },
      data: { status: 'CANCELLED' },
    })
    throw error
  }
}

export async function syncAirwallexSubscription(
  subscriptionId: string,
  gateway: AirwallexBillingGateway | null = getAirwallexGateway(),
) {
  if (!gateway) throw new Error('airwallex_unavailable')
  const initial = await gateway.retrieve('subscriptions', subscriptionId)
  const initialMeta = awRecord(initial.metadata)
  const orderId = awString(initialMeta.kivilo_order_id)
  const order = orderId
    ? await db.airwallexOrder.findUnique({ where: { id: orderId } })
    : await db.airwallexOrder.findFirst({
        where: { subscriptionId, kind: { in: ['PRO_MONTHLY', 'PRO_ANNUAL'] } },
        orderBy: { createdAt: 'desc' },
      })

  if (!order || !SUBSCRIPTION_KINDS.has(order.kind)) return null

  const where = order.agencyId
    ? { agencyId: order.agencyId }
    : order.teamId
      ? { teamId: order.teamId }
      : { stakeholderId: order.stakeholderId }

  const result = await db.$transaction(
    async (tx) => {
      if (order.agencyId) {
        await tx.$queryRaw`SELECT "id" FROM "Agency" WHERE "id" = ${order.agencyId} FOR SHARE`
      }
      const lockKey = `billing:${order.workspaceKey}`
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`

      // Re-fetch from Airwallex AFTER acquiring the workspace lock so an older
      // concurrent webhook cannot overwrite a newer subscription state.
      const subscription = await gateway.retrieve('subscriptions', subscriptionId)
      assertValidAirwallexSubscriptionPayload(subscription, order, gateway)

      const normalizedStatus = normalizeAirwallexStatus(awString(subscription.status))
      const seats = subscriptionSeatsFromPayload(subscription, order.seats)
      const currentPeriodEnd = parseIsoDate(subscription.current_period_ends_at)
      const cancelAtPeriodEnd = subscription.cancel_at_period_end === true
      const customerId = awString(subscription.billing_customer_id) || null
      const billingInterval = order.kind === 'PRO_ANNUAL' ? 'YEAR' : 'MONTH'

      if (isLiveAirwallexStatus(normalizedStatus) && !currentPeriodEnd) {
        throw new Error('airwallex_subscription_period_missing')
      }

      const existing = await tx.subscription.findUnique({ where })

      if (order.agencyId && existing?.airwallexSubscriptionId !== subscriptionId) {
        const payer = await tx.agencyMembership.findFirst({
          where: {
            agencyId: order.agencyId,
            stakeholderId: order.stakeholderId,
            status: 'ACTIVE',
            role: { in: ['OWNER', 'MANAGER'] },
          },
          select: { id: true },
        })
        if (!payer) {
          if (!isLiveAirwallexStatus(normalizedStatus)) return existing
          const message = `Airwallex subscription ${subscriptionId} cannot be assigned to agency ${order.agencyId}: payer is no longer an active owner or manager.`
          const fingerprint = createHash('sha256')
            .update(`airwallex-agency-payer:${subscriptionId}`)
            .digest('hex')
          await tx.errorEvent.createMany({
            data: [
              {
                id: `airwallex_agency_payer_${fingerprint}`,
                source: 'SERVER',
                context: 'airwallex_agency_payer',
                name: 'AirwallexAgencyPayerConflict',
                message,
                path: '/api/airwallex/webhook',
                fingerprint,
                occurredAt: new Date(),
              },
            ],
            skipDuplicates: true,
          })
          return { billingConflict: message }
        }
      }

      const state = {
        plan: 'PRO' as const,
        seats,
        status: normalizedStatus,
        airwallexCustomerId: customerId,
        airwallexSubscriptionId: subscriptionId,
        billingInterval,
        stripeCustomerId: null,
        stripeSubscriptionId: null,
        googlePlayPurchaseId: null,
        applePurchaseId: null,
        currentPeriodEnd,
        cancelAtPeriodEnd,
      }

      if (!existing) {
        // Never insert an unpaid PENDING/abandoned subscription row.
        if (!isLiveAirwallexStatus(normalizedStatus)) return null
        return tx.subscription.create({
          data: { ...where, ...state, managedById: order.stakeholderId },
        })
      }

      if (
        (existing.googlePlayPurchaseId ||
          existing.applePurchaseId ||
          existing.stripeSubscriptionId) &&
        subscriptionCanResume(existing)
      ) {
        if (!isLiveAirwallexStatus(normalizedStatus)) return existing
        throw new Error('Workspace already pays through another billing provider')
      }

      if (existing.airwallexSubscriptionId === subscriptionId) {
        return tx.subscription.update({ where, data: state })
      }

      if (!isLiveAirwallexStatus(normalizedStatus)) return existing
      if (existing.airwallexSubscriptionId && subscriptionCanResume(existing)) {
        throw new Error(`Workspace ${order.workspaceKey} already has a live Airwallex subscription`)
      }

      return tx.subscription.update({
        where,
        data: { ...state, managedById: order.stakeholderId },
      })
    },
    { timeout: 15_000, maxWait: 10_000 },
  )

  if (result && 'billingConflict' in result) throw new Error(result.billingConflict)
  await db.airwallexOrder.updateMany({
    where: { id: order.id, subscriptionId: null },
    data: { subscriptionId },
  })
  return result
}

export async function fulfilAirwallexInvoice(
  invoiceId: string,
  gateway: AirwallexBillingGateway | null = getAirwallexGateway(),
) {
  if (!gateway) throw new Error('airwallex_unavailable')
  const invoice = await gateway.retrieve('invoices', invoiceId)
  const subscriptionId = awString(invoice.subscription_id)
  const subscription = subscriptionId
    ? await gateway.retrieve('subscriptions', subscriptionId)
    : undefined

  const orderId =
    awString(awRecord(subscription?.metadata).kivilo_order_id) ||
    awString(awRecord(invoice.metadata).kivilo_order_id)

  const order = orderId
    ? await db.airwallexOrder.findUnique({ where: { id: orderId } })
    : null
  if (!order) return null

  const isPack = CREDIT_PACK_KINDS.has(order.kind)
  const isSub = SUBSCRIPTION_KINDS.has(order.kind)
  if ((!isPack && !isSub) || (isPack && subscriptionId) || (isSub && !subscriptionId)) {
    throw new Error('airwallex_order_kind_mismatch')
  }

  if (awString(invoice.payment_status) !== 'PAID') return order

  const isRenewal = isSub && order.fulfilledAt !== null
  const creditNoteMinor = airwallexMinor(Number(invoice.credit_note_amount_before_payment ?? 0))

  if (
    awString(invoice.id) !== invoiceId ||
    awString(invoice.status) !== 'FINALIZED' ||
    invoice.paid_out_of_band !== false ||
    awString(invoice.linked_payment_account_id) !== gateway.env.AIRWALLEX_LINKED_PAYMENT_ACCOUNT_ID ||
    awString(invoice.legal_entity_id) !== gateway.env.AIRWALLEX_LEGAL_ENTITY_ID ||
    (!isRenewal && creditNoteMinor !== 0)
  ) {
    throw new Error('airwallex_payment_unverified')
  }

  const currency = awString(invoice.currency).toUpperCase()
  if (currency !== order.currency) throw new Error('airwallex_currency_mismatch')
  const amountMinor = airwallexMinor(invoice.total_amount)
  if (amountMinor < 0 || (!isRenewal && amountMinor === 0)) {
    throw new Error('airwallex_amount_invalid')
  }

  // Bind invoice/subscription to the server-created checkout on initial fulfillment,
  // or to the recorded subscription on renewals.
  if (!order.fulfilledAt) {
    if (!order.checkoutId) throw new Error('airwallex_checkout_pending')
    const checkout = await gateway.retrieve('billing_checkouts', order.checkoutId)
    if (awString(awRecord(checkout.metadata).kivilo_order_id) !== order.id) {
      throw new Error('airwallex_checkout_mismatch')
    }
    if (isPack && awString(checkout.invoice_id) !== invoiceId) {
      throw new Error('airwallex_invoice_mismatch')
    }
    if (isSub && awString(checkout.subscription_id) !== subscriptionId) {
      throw new Error('airwallex_subscription_mismatch')
    }
    if (amountMinor !== order.amountMinor) {
      throw new Error('airwallex_amount_mismatch')
    }
  } else if (isSub && order.subscriptionId && order.subscriptionId !== subscriptionId) {
    throw new Error('airwallex_subscription_mismatch')
  }

  const transactions = await gateway.listInvoiceTransactions(invoiceId)
  const succeeded = transactions.filter((row) => awString(row.status) === 'SUCCEEDED')
  if (
    succeeded.some(
      (row) =>
        awString(row.currency).toUpperCase() !== currency ||
        awString(row.invoice_id) !== invoiceId ||
        row.out_of_band !== false ||
        awString(row.linked_payment_account_id) !== gateway.env.AIRWALLEX_LINKED_PAYMENT_ACCOUNT_ID,
    )
  ) {
    throw new Error('airwallex_transaction_mismatch')
  }
  const paidMinor = succeeded
    .filter((row) => awString(row.type) === 'PAYMENT')
    .reduce((sum, row) => sum + airwallexMinor(row.amount), 0)
  const refundedMinor = succeeded
    .filter((row) => awString(row.type) === 'REFUND')
    .reduce((sum, row) => sum + airwallexMinor(row.amount), 0)

  if (refundedMinor > 0) {
    if (isPack) {
      await db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`staging-quota:${order.stakeholderId}`}))`
        const current = await tx.airwallexOrder.findUnique({ where: { id: order.id } })
        if (!current?.fulfilledAt) return
        const refundReason = `AIRWALLEX_REFUND:${invoiceId}`
        const existingRefund = await tx.stagingCreditLedger.findFirst({
          where: { stakeholderId: order.stakeholderId, reason: refundReason },
          select: { id: true },
        })
        if (existingRefund) return
        const topupAgg = await tx.stagingCreditLedger.aggregate({
          _sum: { delta: true },
          where: {
            stakeholderId: order.stakeholderId,
            bucket: 'TOPUP',
            status: { in: ['RESERVED', 'COMMITTED'] },
          },
        })
        const unspentTopup = Math.max(0, topupAgg._sum.delta ?? 0)
        const revokeCredits = Math.min(current.credits, unspentTopup)
        await tx.stagingCreditLedger.create({
          data: {
            stakeholderId: order.stakeholderId,
            agencyId: order.agencyId,
            delta: -revokeCredits,
            bucket: 'TOPUP',
            status: 'COMMITTED',
            reason: refundReason,
          },
        })
      })
    } else if (isSub && subscriptionId) {
      await syncAirwallexSubscription(subscriptionId, gateway)
    }
    return db.airwallexOrder.findUnique({ where: { id: order.id } })
  }

  const paidMatchesInvoice =
    paidMinor === amountMinor ||
    (isRenewal && creditNoteMinor > 0 && paidMinor + creditNoteMinor === amountMinor)
  if (!paidMatchesInvoice) {
    throw new Error('airwallex_payment_unverified')
  }

  await assertAccountNotDeleting(order.stakeholderId)

  const paidAt = parseIsoDate(invoice.paid_at) ?? new Date()
  const livemode = gateway.env.AIRWALLEX_ENVIRONMENT === 'production'

  if (isPack) {
    await db.$transaction(async (tx) => {
      await assertAccountNotDeleting(order.stakeholderId, tx)
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`staging-quota:${order.stakeholderId}`}))`
      const current = await tx.airwallexOrder.findUniqueOrThrow({ where: { id: order.id } })
      if (current.fulfilledAt) return
      await tx.stagingCreditLedger.create({
        data: {
          stakeholderId: order.stakeholderId,
          agencyId: order.agencyId,
          delta: order.credits,
          bucket: 'TOPUP',
          status: 'COMMITTED',
          reason: `AIRWALLEX_TOPUP:${invoiceId}`,
        },
      })
      await tx.airwallexOrder.update({
        where: { id: order.id },
        data: {
          status: 'COMPLETED',
          invoiceId,
          fulfilledAt: paidAt,
        },
      })
    })
    await stampAcquisitionPaid({
      stakeholderId: order.stakeholderId,
      invoiceId,
      amountMinor,
      currency,
      paidAt,
      livemode,
    })
    return db.airwallexOrder.findUnique({ where: { id: order.id } })
  }

  if (isSub && subscriptionId) {
    await syncAirwallexSubscription(subscriptionId, gateway)
    await db.airwallexOrder.updateMany({
      where: { id: order.id, fulfilledAt: null },
      data: { status: 'COMPLETED', subscriptionId, invoiceId, fulfilledAt: paidAt },
    })
    await stampAcquisitionPaid({
      stakeholderId: order.stakeholderId,
      invoiceId,
      amountMinor,
      currency,
      paidAt,
      livemode,
    })
  }

  return db.airwallexOrder.findUnique({ where: { id: order.id } })
}

export async function applyAirwallexCardUpdate(
  checkoutId: string,
  expectedStakeholderId?: string,
  gateway: AirwallexBillingGateway | null = getAirwallexGateway(),
) {
  if (!gateway) throw new Error('airwallex_unavailable')
  const checkout = await gateway.retrieve('billing_checkouts', checkoutId)
  if (awString(checkout.mode) !== 'SETUP') return { state: 'unchanged' as const }
  if (awString(checkout.status) !== 'COMPLETED') {
    return {
      state: awString(checkout.status) === 'ACTIVE' ? ('pending' as const) : ('unchanged' as const),
    }
  }
  const meta = awRecord(checkout.metadata)
  const subscriptionId = awString(meta.kivilo_card_update)
  const stakeholderId = awString(meta.stakeholder_id)
  const paymentSourceId = awString(checkout.payment_source_id)
  if (!subscriptionId || !paymentSourceId || !stakeholderId) return { state: 'unchanged' as const }
  if (expectedStakeholderId && stakeholderId !== expectedStakeholderId) {
    throw new Error('Not found')
  }

  const subRow = await db.subscription.findUnique({
    where: { airwallexSubscriptionId: subscriptionId },
  })
  // Always verify that the setup session's stakeholder is still the active billing manager.
  if (!subRow || !subRow.managedById || subRow.managedById !== stakeholderId) {
    throw new Error('Not found')
  }

  const updated = await gateway.setPaymentSource(subscriptionId, paymentSourceId, `card:${checkoutId}`)
  await syncAirwallexSubscription(subscriptionId, gateway)
  await db.airwallexOrder.updateMany({
    where: { checkoutId, kind: 'CARD_UPDATE', status: 'PENDING' },
    data: { status: 'COMPLETED', fulfilledAt: new Date() },
  })
  return { state: 'updated' as const, subscription: updated }
}

export async function reconcileAirwallexCardUpdateOrder(
  orderId: string,
  stakeholderId: string,
  gateway: AirwallexBillingGateway | null = getAirwallexGateway(),
) {
  const order = await db.airwallexOrder.findFirst({
    where: { id: orderId, stakeholderId, kind: 'CARD_UPDATE' },
  })
  if (!order?.checkoutId) return { state: 'unchanged' as const }
  if (order.status === 'COMPLETED') return { state: 'updated' as const }
  return applyAirwallexCardUpdate(order.checkoutId, stakeholderId, gateway)
}

export async function reconcileAirwallexOrder(
  orderId: string,
  stakeholderId: string,
  gateway: AirwallexBillingGateway | null = getAirwallexGateway(),
) {
  if (!gateway) return null
  const order = await db.airwallexOrder.findFirst({
    where: { id: orderId, stakeholderId },
  })
  if (!order || !order.checkoutId) return order
  if (order.fulfilledAt) return order

  const checkout = await gateway.retrieve('billing_checkouts', order.checkoutId)
  const status = awString(checkout.status)
  if (status === 'CANCELLED' || status === 'EXPIRED') {
    await db.airwallexOrder.updateMany({
      where: { id: order.id, fulfilledAt: null },
      data: { status },
    })
    return db.airwallexOrder.findUnique({ where: { id: order.id } })
  }
  if (status !== 'COMPLETED') return order

  const subscriptionId = awString(checkout.subscription_id)
  let invoiceId = awString(checkout.invoice_id)
  if (!invoiceId && subscriptionId) {
    const sub = await gateway.retrieve('subscriptions', subscriptionId)
    invoiceId = awString(sub.latest_invoice_id)
  }
  // Only fulfill through verified invoice payment; never bypass invoice checks.
  if (invoiceId) {
    return fulfilAirwallexInvoice(invoiceId, gateway)
  }
  return db.airwallexOrder.findUnique({ where: { id: order.id } })
}

/// Cancels any live Airwallex subscriptions managed by a deleted account and closes
/// pending checkouts so an erased user is never billed again.
export async function retireAirwallexBilling(
  stakeholderId: string,
  gateway: AirwallexBillingGateway | null = getAirwallexGateway(),
) {
  const subs = await db.subscription.findMany({
    where: { managedById: stakeholderId, airwallexSubscriptionId: { not: null } },
  })
  const pendingOrders = await db.airwallexOrder.findMany({
    where: { stakeholderId, status: 'PENDING', checkoutId: { not: null } },
  })
  const needsGateway =
    subs.some((s) => s.airwallexSubscriptionId && subscriptionCanResume(s)) ||
    pendingOrders.length > 0

  if (needsGateway && !gateway) {
    throw new Error('Cannot retire Airwallex billing during account deletion: Airwallex is unconfigured')
  }

  for (const sub of subs) {
    if (!sub.airwallexSubscriptionId) continue
    if (subscriptionCanResume(sub)) {
      await gateway!.cancelSubscription(sub.airwallexSubscriptionId)
      await syncAirwallexSubscription(sub.airwallexSubscriptionId, gateway)
    }
  }
  for (const order of pendingOrders) {
    if (order.checkoutId) {
      await gateway!.cancelCheckout(order.checkoutId)
    }
  }
  await db.airwallexOrder.updateMany({
    where: { stakeholderId, status: 'PENDING' },
    data: { status: 'CANCELLED' },
  })
}

export async function processAirwallexWebhook(
  event: AirwallexEvent,
  gateway: AirwallexBillingGateway | null = getAirwallexGateway(),
) {
  if (!gateway) throw new Error('airwallex_unavailable')
  const objectId = awString(event.data.object.id)

  // Atomic webhook event claim to prevent concurrent duplicate deliveries from racing.
  const created = await db.airwallexWebhookEvent.createMany({
    data: [{ id: event.id, name: event.name, objectId, status: 'RECEIVED', processedAt: new Date() }],
    skipDuplicates: true,
  })
  if (created.count === 0) {
    const staleBefore = new Date(Date.now() - 120_000)
    const reclaimed = await db.airwallexWebhookEvent.updateMany({
      where: {
        id: event.id,
        OR: [
          { status: 'FAILED' },
          { status: 'RECEIVED', processedAt: { lt: staleBefore } },
        ],
      },
      data: { status: 'RECEIVED', error: null, processedAt: new Date() },
    })
    if (reclaimed.count === 0) {
      const existing = await db.airwallexWebhookEvent.findUnique({ where: { id: event.id } })
      if (existing?.status === 'RECEIVED') {
        return { status: 'IN_FLIGHT' as const }
      }
      return { status: existing?.status ?? 'PROCESSED' }
    }
  }

  try {
    let handled = false
    if (event.name.startsWith('subscription.')) {
      const synced = await syncAirwallexSubscription(objectId, gateway)
      handled = Boolean(synced)
    } else if (event.name === 'invoice.payment.paid' || event.name === 'invoice.updated') {
      const fulfilled = await fulfilAirwallexInvoice(objectId, gateway)
      handled = Boolean(fulfilled)
    } else if (event.name === 'billing_transaction.succeeded') {
      const txObj = await gateway.retrieve('billing_transactions', objectId)
      const invoiceId = awString(txObj.invoice_id)
      if (invoiceId) {
        const fulfilled = await fulfilAirwallexInvoice(invoiceId, gateway)
        handled = Boolean(fulfilled)
      }
    } else if (event.name === 'billing_checkout.completed') {
      const checkout = await gateway.retrieve('billing_checkouts', objectId)
      if (awString(checkout.mode) === 'SETUP') {
        const updated = await applyAirwallexCardUpdate(objectId, undefined, gateway)
        handled = updated.state === 'updated'
      } else {
        const subscriptionId = awString(checkout.subscription_id)
        const invoiceId =
          awString(checkout.invoice_id) ||
          (subscriptionId
            ? awString((await gateway.retrieve('subscriptions', subscriptionId)).latest_invoice_id)
            : '')
        if (invoiceId) {
          const fulfilled = await fulfilAirwallexInvoice(invoiceId, gateway)
          handled = Boolean(fulfilled)
        }
      }
    }

    const finalStatus = handled ? 'PROCESSED' : 'IGNORED'
    await db.airwallexWebhookEvent.update({
      where: { id: event.id },
      data: { status: finalStatus, error: null, processedAt: new Date() },
    })
    return { status: finalStatus }
  } catch (error) {
    await db.airwallexWebhookEvent.update({
      where: { id: event.id },
      data: {
        status: 'FAILED',
        error: error instanceof Error ? error.message.slice(0, 200) : 'airwallex_failed',
        processedAt: new Date(),
      },
    })
    throw error
  }
}
