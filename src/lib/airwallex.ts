import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

export const AIRWALLEX_API_VERSION = '2026-08-21'

export type AirwallexObject = Record<string, unknown>

export type AirwallexEvent = {
  id: string
  name: string
  org_id: string
  data: { object: AirwallexObject }
}

export type AirwallexCurrency = 'SGD' | 'MYR'

export type AirwallexEnv = {
  AIRWALLEX_ENABLED?: string
  AIRWALLEX_ENVIRONMENT?: string
  AIRWALLEX_CLIENT_ID?: string
  AIRWALLEX_API_KEY?: string
  AIRWALLEX_WEBHOOK_SECRET?: string
  AIRWALLEX_ORGANIZATION_ID?: string
  AIRWALLEX_LEGAL_ENTITY_ID?: string
  AIRWALLEX_LINKED_PAYMENT_ACCOUNT_ID?: string
  AIRWALLEX_PAYMENT_METHODS?: string
  AIRWALLEX_SUBSCRIPTION_METHODS?: string
  AIRWALLEX_MYR_PAYMENT_METHODS?: string
  AIRWALLEX_MYR_SUBSCRIPTION_METHODS?: string
}

export type AirwallexCatalogStore = {
  get(key: string): Promise<string | undefined>
  put(key: string, providerId: string): Promise<void>
}

export function airwallexRequestId(key: string): string {
  const hex = createHash('sha256').update(key).digest('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

export function awRecord(value: unknown): AirwallexObject {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as AirwallexObject)
    : {}
}

export function awString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export function airwallexUrl(value: unknown, environment?: string): string {
  if (typeof value !== 'string') throw new Error('airwallex_url_missing')
  const url = new URL(value)
  const allowedHosts =
    environment === 'production'
      ? ['checkout.airwallex.com']
      : environment === 'sandbox'
        ? ['checkout.sandbox.airwallex.com']
        : ['checkout.airwallex.com', 'checkout.sandbox.airwallex.com']
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    !allowedHosts.includes(url.hostname)
  ) {
    throw new Error('airwallex_url_invalid')
  }
  return url.toString()
}

/// Converts an Airwallex major decimal amount (e.g. 49 or 149.9) to integer minor cents.
export function airwallexMinor(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error('airwallex_amount_invalid')
  }
  const cents = value * 100
  const rounded = Math.round(cents)
  if (!Number.isSafeInteger(rounded) || Math.abs(cents - rounded) > 0.0001) {
    throw new Error('airwallex_amount_invalid')
  }
  return rounded
}

export const airwallexSgdMinor = airwallexMinor

const ALLOWED_RECURRING_METHODS = new Set(['card', 'applepay', 'googlepay'])

function parseMethods(raw: string | undefined, fallback: string[]): string[] {
  const parsed = [...new Set((raw ?? '').split(',').map((s) => s.trim()).filter(Boolean))]
  return parsed.length > 0 ? parsed : fallback
}

export class AirwallexBillingGateway {
  private token?: { value: string; expires: number }
  readonly enabled: boolean
  readonly origin: string
  readonly paymentMethods: string[]
  readonly subscriptionMethods: string[]
  readonly myrPaymentMethods: string[]
  readonly myrSubscriptionMethods: string[]
  private readonly fetcher: typeof fetch

  constructor(
    readonly env: AirwallexEnv,
    fetcher: typeof fetch = fetch,
  ) {
    this.fetcher = (input, init) => fetcher(input, init)
    this.enabled = env.AIRWALLEX_ENABLED === 'true'
    this.origin =
      env.AIRWALLEX_ENVIRONMENT === 'production'
        ? 'https://api.airwallex.com'
        : 'https://api.sandbox.airwallex.com'
    this.paymentMethods = parseMethods(env.AIRWALLEX_PAYMENT_METHODS, ['card', 'pay_now'])
    this.subscriptionMethods = parseMethods(env.AIRWALLEX_SUBSCRIPTION_METHODS, ['card']).filter(
      (method) => ALLOWED_RECURRING_METHODS.has(method),
    )
    this.myrPaymentMethods = parseMethods(env.AIRWALLEX_MYR_PAYMENT_METHODS, [
      'card',
      'applepay',
      'googlepay',
    ])
    this.myrSubscriptionMethods = parseMethods(env.AIRWALLEX_MYR_SUBSCRIPTION_METHODS, [
      'card',
      'applepay',
      'googlepay',
    ]).filter((method) => ALLOWED_RECURRING_METHODS.has(method))
  }

  methodsFor(recurring: boolean, currency: AirwallexCurrency = 'SGD'): string[] {
    if (currency === 'MYR') {
      return recurring ? this.myrSubscriptionMethods : this.myrPaymentMethods
    }
    return recurring ? this.subscriptionMethods : this.paymentMethods
  }

  available(recurring: boolean, currency: AirwallexCurrency = 'SGD'): boolean {
    return this.enabled && this.methodsFor(recurring, currency).length > 0
  }

  private async login(): Promise<string> {
    if (this.token && this.token.expires > Date.now() + 60_000) return this.token.value
    const response = await this.fetcher(`${this.origin}/api/v1/authentication/login`, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
      headers: {
        'x-client-id': this.env.AIRWALLEX_CLIENT_ID!,
        'x-api-key': this.env.AIRWALLEX_API_KEY!,
      },
    })
    if (!response.ok) throw new Error(`airwallex_auth_${response.status}`)
    const data = awRecord(await response.json())
    const token = awString(data.token)
    const expires = Date.parse(awString(data.expires_at))
    if (!token || !Number.isFinite(expires) || expires <= Date.now()) {
      throw new Error('airwallex_auth_invalid')
    }
    this.token = { value: token, expires }
    return token
  }

  async request(path: string, body?: AirwallexObject, retried = false): Promise<AirwallexObject> {
    if (!/^\/(billing|pa)\//.test(path)) throw new Error('airwallex_path_invalid')
    const token = await this.login()
    const response = await this.fetcher(`${this.origin}/api/v1${path}`, {
      method: body ? 'POST' : 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(20_000),
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'x-api-version': AIRWALLEX_API_VERSION,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    if (response.status === 401 && !retried) {
      this.token = undefined
      return this.request(path, body, true)
    }
    if (response.status === 401) this.token = undefined
    if (!response.ok) throw new Error(`airwallex_request_${response.status}`)
    return awRecord(await response.json())
  }

  retrieve(
    resource: 'invoices' | 'subscriptions' | 'billing_checkouts' | 'billing_transactions',
    id: string,
  ): Promise<AirwallexObject> {
    if (!/^[a-zA-Z0-9_-]{1,200}$/.test(id)) throw new Error('airwallex_id_invalid')
    return this.request(`/billing/${resource}/${id}`)
  }

  async listInvoiceTransactions(invoiceId: string): Promise<AirwallexObject[]> {
    const items: AirwallexObject[] = []
    let page = ''
    for (let i = 0; i < 20; i += 1) {
      const result = await this.request(
        `/billing/billing_transactions?invoice_id=${encodeURIComponent(invoiceId)}&page_size=100${page ? `&page=${encodeURIComponent(page)}` : ''}`,
      )
      if (!Array.isArray(result.items)) throw new Error('airwallex_transactions_invalid')
      items.push(...result.items.map(awRecord))
      page = awString(result.page_after)
      if (!page) return items
    }
    throw new Error('airwallex_transactions_incomplete')
  }

  private async cachedCatalogId(
    cache: AirwallexCatalogStore,
    kind: 'products' | 'prices',
    key: string,
    body: AirwallexObject,
  ): Promise<string> {
    const fullKey = `${this.env.AIRWALLEX_ENVIRONMENT}:${this.env.AIRWALLEX_ORGANIZATION_ID}:${kind}:${key}`
    const existing = await cache.get(fullKey)
    if (existing) return existing
    const result = await this.request(`/billing/${kind}/create`, {
      ...body,
      request_id: airwallexRequestId(fullKey),
    })
    const id = awString(result.id)
    if (!id) throw new Error('airwallex_catalog_invalid')
    await cache.put(fullKey, id)
    return id
  }

  async createSubscriptionCheckout(
    input: {
      orderId: string
      sku: string
      name: string
      description: string
      interval: 'MONTH' | 'YEAR'
      currency?: AirwallexCurrency
      unitAmount?: number
      unitAmountSgd?: number
      seats: number
      email: string
      customerName: string
      metadata: Record<string, string>
      successUrl: string
      backUrl: string
    },
    cache: AirwallexCatalogStore,
  ): Promise<{ id: string; url: string }> {
    const currency = input.currency ?? 'SGD'
    const unitAmount = input.unitAmount ?? input.unitAmountSgd
    if (typeof unitAmount !== 'number' || !Number.isFinite(unitAmount) || unitAmount <= 0) {
      throw new Error('airwallex_amount_invalid')
    }
    if (!this.available(true, currency)) throw new Error('airwallex_checkout_unavailable')
    const productId = await this.cachedCatalogId(cache, 'products', input.sku, {
      name: input.name,
      description: input.description,
      metadata: { sku: input.sku },
    })
    const priceId = await this.cachedCatalogId(
      cache,
      'prices',
      `${input.sku}:${currency}:${unitAmount}:${input.interval}`,
      {
        product_id: productId,
        currency,
        type: 'RECURRING',
        pricing_model: 'PER_UNIT',
        unit_amount: unitAmount,
        tax_included: true,
        recurring: { period: 1, period_unit: input.interval },
      },
    )
    const result = await this.request('/billing/billing_checkouts/create', {
      request_id: airwallexRequestId(`checkout:${input.orderId}`),
      mode: 'SUBSCRIPTION',
      ui_mode: 'HOSTED',
      legal_entity_id: this.env.AIRWALLEX_LEGAL_ENTITY_ID,
      linked_payment_account_id: this.env.AIRWALLEX_LINKED_PAYMENT_ACCOUNT_ID,
      customer_data: {
        email: input.email,
        name: input.customerName || input.email.split('@')[0] || 'Kivilo Agent',
        type: 'INDIVIDUAL',
      },
      customer_data_collection: { tax_id: 'DISABLED' },
      locale: 'AUTO',
      line_items: [{ price_id: priceId, quantity: input.seats }],
      metadata: input.metadata,
      enable_automatic_tax: false,
      payment_options: {
        payment_method_types: this.methodsFor(true, currency),
      },
      subscription_data: {
        metadata: input.metadata,
        recurring: { period: 1, period_unit: input.interval },
      },
      success_url: input.successUrl,
      back_url: input.backUrl,
    })
    const id = awString(result.id)
    if (!id) throw new Error('airwallex_checkout_invalid')
    return { id, url: airwallexUrl(result.url, this.env.AIRWALLEX_ENVIRONMENT) }
  }

  async createCreditPackCheckout(input: {
    orderId: string
    sku: string
    name: string
    description: string
    currency?: AirwallexCurrency
    amount?: number
    amountSgd?: number
    email: string
    customerName: string
    metadata: Record<string, string>
    successUrl: string
    backUrl: string
  }): Promise<{ id: string; url: string }> {
    const currency = input.currency ?? 'SGD'
    const amount = input.amount ?? input.amountSgd
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
      throw new Error('airwallex_amount_invalid')
    }
    if (!this.available(false, currency)) throw new Error('airwallex_checkout_unavailable')
    const result = await this.request('/billing/billing_checkouts/create', {
      request_id: airwallexRequestId(`checkout:${input.orderId}`),
      mode: 'PAYMENT',
      ui_mode: 'HOSTED',
      legal_entity_id: this.env.AIRWALLEX_LEGAL_ENTITY_ID,
      linked_payment_account_id: this.env.AIRWALLEX_LINKED_PAYMENT_ACCOUNT_ID,
      customer_data: {
        email: input.email,
        name: input.customerName || input.email.split('@')[0] || 'Kivilo Agent',
        type: 'INDIVIDUAL',
      },
      customer_data_collection: { tax_id: 'DISABLED' },
      locale: 'AUTO',
      line_items: [
        {
          quantity: 1,
          price: {
            currency,
            pricing_model: 'PER_UNIT',
            unit_amount: amount,
            tax_included: true,
            product: {
              name: input.name,
              description: input.description,
              metadata: { sku: input.sku },
            },
          },
        },
      ],
      metadata: input.metadata,
      enable_automatic_tax: false,
      payment_options: {
        pay_by_invoice_enabled: false,
        payment_method_types: this.methodsFor(false, currency),
      },
      invoice_data: { metadata: input.metadata },
      success_url: input.successUrl,
      back_url: input.backUrl,
    })
    const id = awString(result.id)
    if (!id) throw new Error('airwallex_checkout_invalid')
    return { id, url: airwallexUrl(result.url, this.env.AIRWALLEX_ENVIRONMENT) }
  }

  async setRenewal(subscriptionId: string, renew: boolean, key: string): Promise<AirwallexObject> {
    if (!/^[a-zA-Z0-9_-]{1,200}$/.test(subscriptionId)) throw new Error('airwallex_id_invalid')
    await this.request(`/billing/subscriptions/${subscriptionId}/update`, {
      request_id: airwallexRequestId(key),
      cancel_at_period_end: !renew,
      ...(renew ? { duration: null, remaining_duration: null, ends_at: null } : {}),
    })
    return this.retrieve('subscriptions', subscriptionId)
  }

  async createCardSetup(
    subscriptionId: string,
    input: { stakeholderId: string; successUrl: string; backUrl: string; key: string },
  ): Promise<{ id: string; url: string }> {
    const subscription = await this.retrieve('subscriptions', subscriptionId)
    const customer = awString(subscription.billing_customer_id)
    const currency = awString(subscription.currency) || 'SGD'
    if (subscription.status === 'CANCELLED' || !customer) {
      throw new Error('airwallex_card_update_unavailable')
    }
    const result = await this.request('/billing/billing_checkouts/create', {
      request_id: airwallexRequestId(input.key),
      mode: 'SETUP',
      ui_mode: 'HOSTED',
      billing_customer_id: customer,
      currency,
      legal_entity_id: this.env.AIRWALLEX_LEGAL_ENTITY_ID,
      linked_payment_account_id: this.env.AIRWALLEX_LINKED_PAYMENT_ACCOUNT_ID,
      locale: 'AUTO',
      payment_options: { payment_method_types: ['card'] },
      metadata: {
        kivilo_card_update: subscriptionId,
        stakeholder_id: input.stakeholderId,
      },
      success_url: input.successUrl,
      back_url: input.backUrl,
    })
    const id = awString(result.id)
    if (!id) throw new Error('airwallex_checkout_invalid')
    return { id, url: airwallexUrl(result.url, this.env.AIRWALLEX_ENVIRONMENT) }
  }

  async setPaymentSource(
    subscriptionId: string,
    paymentSourceId: string,
    key: string,
  ): Promise<AirwallexObject> {
    if (
      !/^[a-zA-Z0-9_-]{1,200}$/.test(subscriptionId) ||
      !/^[a-zA-Z0-9_-]{1,200}$/.test(paymentSourceId)
    ) {
      throw new Error('airwallex_id_invalid')
    }
    await this.request(`/billing/subscriptions/${subscriptionId}/update`, {
      request_id: airwallexRequestId(key),
      payment_source_id: paymentSourceId,
    })
    return this.retrieve('subscriptions', subscriptionId)
  }

  async updateSubscriptionSeats(
    subscriptionId: string,
    seats: number,
    key: string,
  ): Promise<AirwallexObject> {
    if (!/^[a-zA-Z0-9_-]{1,200}$/.test(subscriptionId) || !Number.isInteger(seats) || seats < 1) {
      throw new Error('airwallex_seat_update_invalid')
    }
    const subscription = await this.retrieve('subscriptions', subscriptionId)
    const items = Array.isArray(subscription.items) ? subscription.items.map(awRecord) : []
    const firstItem = items[0]
    const itemId = awString(firstItem?.id)
    const price = awRecord(firstItem?.price)
    const priceId = awString(price.id) || awString(firstItem?.price_id)
    if (!itemId && !priceId) throw new Error('airwallex_subscription_items_missing')
    await this.request(`/billing/subscriptions/${subscriptionId}/update`, {
      request_id: airwallexRequestId(key),
      items: [itemId ? { id: itemId, quantity: seats } : { price_id: priceId, quantity: seats }],
      proration_behavior: 'ALL',
    })
    return this.retrieve('subscriptions', subscriptionId)
  }

  async cancelSubscription(subscriptionId: string): Promise<void> {
    const before = await this.retrieve('subscriptions', subscriptionId)
    if (before.status === 'CANCELLED') return
    await this.request(`/billing/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`, {
      request_id: airwallexRequestId(`cancel:${subscriptionId}`),
      proration_behavior: 'NONE',
    })
    const after = await this.retrieve('subscriptions', subscriptionId)
    if (after.status !== 'CANCELLED') throw new Error('airwallex_cancellation_unconfirmed')
  }

  async cancelCheckout(checkoutId: string): Promise<void> {
    let checkout = await this.retrieve('billing_checkouts', checkoutId)
    if (checkout.status === 'ACTIVE') {
      await this.request(`/billing/billing_checkouts/${encodeURIComponent(checkoutId)}/cancel`, {
        request_id: airwallexRequestId(`cancel-checkout:${checkoutId}`),
      })
      checkout = await this.retrieve('billing_checkouts', checkoutId)
    }
    if (checkout.status === 'COMPLETED' && awString(checkout.subscription_id)) {
      await this.cancelSubscription(awString(checkout.subscription_id))
    }
  }

  verifyWebhook(
    payload: string,
    timestamp: string,
    signature: string,
    now = new Date(),
  ): AirwallexEvent {
    if (
      !/^\d{13}$/.test(timestamp) ||
      Math.abs(now.getTime() - Number(timestamp)) > 300_000 ||
      !/^[0-9a-f]{64}$/i.test(signature)
    ) {
      throw new Error('airwallex_signature_invalid')
    }
    const secret = this.env.AIRWALLEX_WEBHOOK_SECRET
    if (!secret) throw new Error('airwallex_webhook_unconfigured')
    const expected = createHmac('sha256', secret).update(timestamp + payload).digest()
    const given = Buffer.from(signature, 'hex')
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
      throw new Error('airwallex_signature_invalid')
    }
    const parsed = awRecord(JSON.parse(payload))
    const data = awRecord(parsed.data)
    const object = awRecord(Object.hasOwn(data, 'object') ? data.object : data)
    const owned =
      parsed.org_id === this.env.AIRWALLEX_ORGANIZATION_ID ||
      (parsed.org_id === undefined &&
        parsed.account_id === this.env.AIRWALLEX_LINKED_PAYMENT_ACCOUNT_ID)
    if (
      !awString(parsed.id) ||
      !awString(parsed.name) ||
      !owned ||
      !awString(parsed.version) ||
      !awString(object.id)
    ) {
      throw new Error('airwallex_event_invalid')
    }
    return {
      id: awString(parsed.id),
      name: awString(parsed.name),
      org_id: awString(parsed.org_id),
      data: { object },
    }
  }
}

let cachedGateway: AirwallexBillingGateway | null | undefined

export function getAirwallexGateway(
  env: Record<string, string | undefined> = process.env,
  fetcher?: typeof fetch,
): AirwallexBillingGateway | null {
  if (env === process.env && !fetcher && cachedGateway !== undefined) {
    return cachedGateway
  }
  const typedEnv = env as AirwallexEnv
  const configured =
    ['sandbox', 'production'].includes(typedEnv.AIRWALLEX_ENVIRONMENT ?? '') &&
    Boolean(
      typedEnv.AIRWALLEX_CLIENT_ID &&
        typedEnv.AIRWALLEX_API_KEY &&
        typedEnv.AIRWALLEX_WEBHOOK_SECRET &&
        typedEnv.AIRWALLEX_ORGANIZATION_ID &&
        typedEnv.AIRWALLEX_LEGAL_ENTITY_ID &&
        typedEnv.AIRWALLEX_LINKED_PAYMENT_ACCOUNT_ID,
    )
  const gateway = configured ? new AirwallexBillingGateway(typedEnv, fetcher) : null
  if (env === process.env && !fetcher) cachedGateway = gateway
  return gateway
}

export function airwallexCheckoutOpen(
  recurring: boolean,
  currency: AirwallexCurrency = 'SGD',
): boolean {
  const gateway = getAirwallexGateway()
  return gateway !== null && gateway.available(recurring, currency)
}
