'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { db } from '@/lib/db'
import { requireAgent } from '@/lib/auth'
import { getAirwallexGateway } from '@/lib/airwallex'
import {
  createAirwallexCardUpdateCheckout,
  createAirwallexCreditPackCheckout,
  createAirwallexProCheckout,
  syncAirwallexSubscription,
} from '@/lib/airwallex-billing'
import { subscriptionCanResume, subscriptionIsLive, workspacePlan } from '@/lib/plan'
import {
  billingCurrencyForCountry,
  STAGING_CREDIT_PACKS,
  type StagingCreditPackId,
} from '@/lib/plan-limits'

/// Web-only billing actions. Native mobile apps never link here (store rules forbid
/// steering app users to external checkout).

async function requestOrigin() {
  const value = (await headers()).get('origin')
  if (!value) throw new Error('Server action without an Origin header')
  return value
}

function parseAgencyId(formData?: FormData): string | null {
  const raw = formData?.get('agencyId')
  return typeof raw === 'string' && raw !== '' && raw !== 'personal' ? raw : null
}

function accountReturnUrl(base: string, agencyId: string | null) {
  return `${base}/account${agencyId ? `?agencyId=${encodeURIComponent(agencyId)}` : ''}`
}

export async function startAirwallexProCheckout(formData: FormData) {
  const agent = await requireAgent()
  const agencyId = parseAgencyId(formData)
  const rawInterval = formData.get('interval')
  const interval = rawInterval === 'YEAR' ? 'YEAR' : 'MONTH'
  const rawSeats = formData.get('seats')
  const seats = typeof rawSeats === 'string' && rawSeats.trim() !== '' ? Number(rawSeats) : undefined
  const base = await requestOrigin()
  const session = await createAirwallexProCheckout({
    agent,
    agencyId,
    interval,
    seats,
    currency: billingCurrencyForCountry(agent.country),
    returnUrl: accountReturnUrl(base, agencyId),
  })
  redirect(session.url)
}

export async function startAirwallexCreditPackCheckout(formData: FormData) {
  const agent = await requireAgent()
  const agencyId = parseAgencyId(formData)
  const rawPack = formData.get('packId')
  if (typeof rawPack !== 'string' || !(rawPack in STAGING_CREDIT_PACKS)) {
    throw new Error('Choose a valid staging credit pack')
  }
  const base = await requestOrigin()
  const session = await createAirwallexCreditPackCheckout({
    agent,
    agencyId,
    packId: rawPack as StagingCreditPackId,
    currency: billingCurrencyForCountry(agent.country),
    returnUrl: accountReturnUrl(base, agencyId),
  })
  redirect(session.url)
}

export async function toggleAirwallexRenewal(formData: FormData) {
  const agent = await requireAgent()
  const agencyId = parseAgencyId(formData)
  const renew = formData.get('renew') === 'true'
  const workspace = await workspacePlan(agent, agencyId)
  const sub = workspace.subscription
  if (
    !workspace.isManager ||
    !sub?.airwallexSubscriptionId ||
    sub.managedById !== agent.id ||
    !subscriptionCanResume(sub)
  ) {
    throw new Error('Not found')
  }
  const gateway = getAirwallexGateway()
  if (!gateway) throw new Error('Billing service is unavailable')
  // Deterministic idempotency key tied to current subscription revision.
  const idempotencyKey = `renewal:${sub.airwallexSubscriptionId}:${renew ? 'on' : 'off'}:${sub.updatedAt.getTime()}`
  await gateway.setRenewal(sub.airwallexSubscriptionId, renew, idempotencyKey)
  await syncAirwallexSubscription(sub.airwallexSubscriptionId, gateway)
  revalidatePath('/account')
}

export async function startAirwallexCardUpdate(formData: FormData) {
  const agent = await requireAgent()
  const agencyId = parseAgencyId(formData)
  const workspace = await workspacePlan(agent, agencyId)
  const sub = workspace.subscription
  if (
    !workspace.isManager ||
    !sub?.airwallexSubscriptionId ||
    sub.managedById !== agent.id ||
    !subscriptionCanResume(sub)
  ) {
    throw new Error('Not found')
  }
  const base = await requestOrigin()
  const setup = await createAirwallexCardUpdateCheckout({
    agent,
    agencyId,
    subscriptionId: sub.airwallexSubscriptionId,
    returnUrl: accountReturnUrl(base, agencyId),
  })
  redirect(setup.url)
}

export async function updateAirwallexTeamSeats(formData: FormData) {
  const agent = await requireAgent()
  const agencyId = parseAgencyId(formData)
  if (!agencyId) throw new Error('Team workspace required')
  const seats = Number(formData.get('seats'))

  const validated = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Agency" WHERE "id" = ${agencyId} FOR SHARE`
    const workspace = await workspacePlan(agent, agencyId, tx)
    const sub = workspace.subscription
    if (
      !workspace.isManager ||
      !sub?.airwallexSubscriptionId ||
      sub.managedById !== agent.id ||
      !subscriptionIsLive(sub)
    ) {
      throw new Error('Not found')
    }
    if (!Number.isInteger(seats) || seats < workspace.seatsNeeded || seats > 500) {
      throw new Error('Choose enough seats for every active team member')
    }
    return {
      subscriptionId: sub.airwallexSubscriptionId,
      currentSeats: sub.seats,
      updatedAtMs: sub.updatedAt.getTime(),
    }
  })

  if (seats === validated.currentSeats) {
    revalidatePath('/account')
    return
  }

  const gateway = getAirwallexGateway()
  if (!gateway) throw new Error('Billing service is unavailable')
  await gateway.updateSubscriptionSeats(
    validated.subscriptionId,
    seats,
    `seats:${validated.subscriptionId}:${validated.currentSeats}->${seats}:${validated.updatedAtMs}`,
  )
  await syncAirwallexSubscription(validated.subscriptionId, gateway)
  revalidatePath('/account')
}
