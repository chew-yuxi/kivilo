import { createHmac } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import {
  AIRWALLEX_API_VERSION,
  AirwallexBillingGateway,
  airwallexRequestId,
  airwallexSgdMinor,
  airwallexUrl,
  getAirwallexGateway,
} from '@/lib/airwallex'
import { subscriptionCanResume, subscriptionIsLive } from '@/lib/plan'
import {
  FREE_ACTIVE_PROPERTIES,
  FREE_MONTHLY_STAGINGS,
  PRO_ANNUAL_PRICE_SGD_PER_SEAT,
  PRO_PRICE_SGD_PER_SEAT,
  STAGING_CREDIT_PACKS,
} from '@/lib/plan-limits'

const TEST_ENV = {
  AIRWALLEX_ENABLED: 'true',
  AIRWALLEX_ENVIRONMENT: 'sandbox',
  AIRWALLEX_CLIENT_ID: 'client_test',
  AIRWALLEX_API_KEY: 'key_test',
  AIRWALLEX_WEBHOOK_SECRET: 'whsec_test_secret',
  AIRWALLEX_ORGANIZATION_ID: 'org_test_123',
  AIRWALLEX_LEGAL_ENTITY_ID: 'le_test_123',
  AIRWALLEX_LINKED_PAYMENT_ACCOUNT_ID: 'acct_test_123',
  AIRWALLEX_PAYMENT_METHODS: 'card,pay_now',
  AIRWALLEX_SUBSCRIPTION_METHODS: 'card',
}

describe('Airwallex billing gateway & pricing invariants', () => {
  it('enforces calibrated free limits, annual discount, and decoy credit pack anchor', () => {
    expect(FREE_ACTIVE_PROPERTIES).toBe(2)
    expect(FREE_MONTHLY_STAGINGS).toBe(3)
    expect(PRO_PRICE_SGD_PER_SEAT).toBe(49)
    expect(PRO_ANNUAL_PRICE_SGD_PER_SEAT).toBe(468)
    expect(STAGING_CREDIT_PACKS.CREDITS_10.credits).toBe(10)
    expect(STAGING_CREDIT_PACKS.CREDITS_10.priceSgd).toBe(24)
    expect(STAGING_CREDIT_PACKS.CREDITS_25.credits).toBe(25)
    expect(STAGING_CREDIT_PACKS.CREDITS_25.priceSgd).toBe(49)
  })

  it('generates deterministic UUID-shaped request IDs and validates Airwallex checkout URLs', () => {
    const a = airwallexRequestId('order:123')
    const b = airwallexRequestId('order:123')
    expect(a).toBe(b)
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(airwallexUrl('https://checkout.airwallex.com/abc', 'production')).toBe('https://checkout.airwallex.com/abc')
    expect(airwallexUrl('https://checkout.sandbox.airwallex.com/abc', 'sandbox')).toBe(
      'https://checkout.sandbox.airwallex.com/abc',
    )
    expect(() => airwallexUrl('https://checkout.sandbox.airwallex.com/abc', 'production')).toThrow(
      'airwallex_url_invalid',
    )
    expect(() => airwallexUrl('https://evil.example.com/abc')).toThrow('airwallex_url_invalid')
    expect(() => airwallexUrl('http://checkout.airwallex.com/abc')).toThrow('airwallex_url_invalid')
    expect(airwallexSgdMinor(49)).toBe(4900)
    expect(airwallexSgdMinor(24.5)).toBe(2450)
    expect(() => airwallexSgdMinor(-1)).toThrow('airwallex_amount_invalid')
  })

  it('verifies valid Airwallex HMAC webhook signatures and rejects tampered payloads', () => {
    const gateway = new AirwallexBillingGateway(TEST_ENV)
    const now = new Date('2026-12-12T05:00:00.000Z')
    const timestamp = String(now.getTime())
    const payload = JSON.stringify({
      id: 'evt_123',
      name: 'invoice.payment.paid',
      org_id: TEST_ENV.AIRWALLEX_ORGANIZATION_ID,
      version: AIRWALLEX_API_VERSION,
      data: { object: { id: 'inv_456' } },
    })
    const sig = createHmac('sha256', TEST_ENV.AIRWALLEX_WEBHOOK_SECRET)
      .update(timestamp + payload)
      .digest('hex')

    const event = gateway.verifyWebhook(payload, timestamp, sig, now)
    expect(event.id).toBe('evt_123')
    expect(event.name).toBe('invoice.payment.paid')
    expect(event.data.object.id).toBe('inv_456')

    expect(() => gateway.verifyWebhook(payload + ' ', timestamp, sig, now)).toThrow(
      'airwallex_signature_invalid',
    )
    const staleTimestamp = String(now.getTime() - 400_000)
    expect(() => gateway.verifyWebhook(payload, staleTimestamp, sig, now)).toThrow(
      'airwallex_signature_invalid',
    )

    // Accept prior or future non-empty webhook schema versions because we always re-fetch via pinned x-api-version.
    const priorPayload = JSON.stringify({
      id: 'evt_prior_version',
      name: 'invoice.payment.paid',
      org_id: TEST_ENV.AIRWALLEX_ORGANIZATION_ID,
      version: '2026-07-17',
      data: { object: { id: 'inv_789' } },
    })
    const priorSig = createHmac('sha256', TEST_ENV.AIRWALLEX_WEBHOOK_SECRET)
      .update(timestamp + priorPayload)
      .digest('hex')
    expect(gateway.verifyWebhook(priorPayload, timestamp, priorSig, now).id).toBe('evt_prior_version')

    const missingVersionPayload = JSON.stringify({
      id: 'evt_no_version',
      name: 'invoice.payment.paid',
      org_id: TEST_ENV.AIRWALLEX_ORGANIZATION_ID,
      version: '',
      data: { object: { id: 'inv_789' } },
    })
    const missingSig = createHmac('sha256', TEST_ENV.AIRWALLEX_WEBHOOK_SECRET)
      .update(timestamp + missingVersionPayload)
      .digest('hex')
    expect(() => gateway.verifyWebhook(missingVersionPayload, timestamp, missingSig, now)).toThrow(
      'airwallex_event_invalid',
    )
  })

  it('creates Airwallex subscription and credit pack checkouts via Hosted Billing API', async () => {
    const calls: { url: string; body?: unknown }[] = []
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const body = init?.body ? JSON.parse(String(init.body)) : undefined
      calls.push({ url, body })
      if (url.endsWith('/authentication/login')) {
        return new Response(
          JSON.stringify({ token: 'tok_abc', expires_at: new Date(Date.now() + 600_000).toISOString() }),
          { status: 201 },
        )
      }
      if (url.endsWith('/billing/products/create')) {
        return new Response(JSON.stringify({ id: 'prod_1' }), { status: 201 })
      }
      if (url.endsWith('/billing/prices/create')) {
        return new Response(JSON.stringify({ id: 'price_1' }), { status: 201 })
      }
      if (url.endsWith('/billing/billing_checkouts/create')) {
        return new Response(
          JSON.stringify({ id: 'bco_1', url: 'https://checkout.sandbox.airwallex.com/bco_1' }),
          { status: 201 },
        )
      }
      return new Response('{}', { status: 404 })
    }) as unknown as typeof fetch

    const cacheMap = new Map<string, string>()
    const cache = {
      get: async (k: string) => cacheMap.get(k),
      put: async (k: string, v: string) => {
        cacheMap.set(k, v)
      },
    }
    const gateway = new AirwallexBillingGateway(TEST_ENV, fetcher)

    const sub = await gateway.createSubscriptionCheckout(
      {
        orderId: 'ord_sub_1',
        sku: 'kivilo-pro-team-annual',
        name: 'Kivilo Pro Team (Annual)',
        description: 'Team Pro',
        interval: 'YEAR',
        unitAmountSgd: 468,
        seats: 3,
        email: 'agent@example.com',
        customerName: 'Rachel Tan',
        metadata: { kivilo_order_id: 'ord_sub_1' },
        successUrl: 'https://my.kivilo.app/account?billing=success',
        backUrl: 'https://my.kivilo.app/account?billing=cancelled',
      },
      cache,
    )
    expect(sub.id).toBe('bco_1')
    const subReq = calls.find((c) => c.url.endsWith('/billing/billing_checkouts/create'))!.body as Record<
      string,
      unknown
    >
    expect(subReq.mode).toBe('SUBSCRIPTION')
    expect((subReq.line_items as { quantity: number }[])[0].quantity).toBe(3)

    const pack = await gateway.createCreditPackCheckout({
      orderId: 'ord_pack_1',
      sku: 'kivilo-credits_10',
      name: 'Kivilo Starter Pack',
      description: '10 credits',
      amountSgd: 24,
      email: 'agent@example.com',
      customerName: 'Rachel Tan',
      metadata: { kivilo_order_id: 'ord_pack_1' },
      successUrl: 'https://my.kivilo.app/account?billing=credits_success',
      backUrl: 'https://my.kivilo.app/account?billing=cancelled',
    })
    expect(pack.url).toContain('checkout.sandbox.airwallex.com')
    const packCall = calls.at(-1)!.body as Record<string, unknown>
    expect(packCall.mode).toBe('PAYMENT')
    expect((packCall.payment_options as { payment_method_types: string[] }).payment_method_types).toEqual([
      'card',
      'pay_now',
    ])
  })

  it('evaluates Airwallex subscription liveness and resumability accurately', () => {
    const now = new Date('2026-12-12T00:00:00.000Z')
    const future = new Date('2027-01-12T00:00:00.000Z')
    const past = new Date('2026-12-01T00:00:00.000Z')

    expect(
      subscriptionIsLive(
        {
          status: 'AIRWALLEX_ACTIVE',
          googlePlayPurchaseId: null,
          applePurchaseId: null,
          airwallexSubscriptionId: 'sub_aw_1',
          currentPeriodEnd: future,
        },
        now,
      ),
    ).toBe(true)

    expect(
      subscriptionIsLive(
        {
          status: 'AIRWALLEX_CANCELLED',
          googlePlayPurchaseId: null,
          applePurchaseId: null,
          airwallexSubscriptionId: 'sub_aw_1',
          currentPeriodEnd: future,
        },
        now,
      ),
    ).toBe(false)

    expect(
      subscriptionIsLive(
        {
          status: 'AIRWALLEX_ACTIVE',
          googlePlayPurchaseId: null,
          applePurchaseId: null,
          airwallexSubscriptionId: 'sub_aw_1',
          currentPeriodEnd: past,
        },
        now,
      ),
    ).toBe(false)

    expect(
      subscriptionIsLive(
        {
          status: 'AIRWALLEX_ACTIVE',
          googlePlayPurchaseId: null,
          applePurchaseId: null,
          airwallexSubscriptionId: 'sub_aw_1',
          currentPeriodEnd: null,
        },
        now,
      ),
    ).toBe(false)

    expect(
      subscriptionCanResume(
        {
          status: 'AIRWALLEX_CANCELLED',
          googlePlayPurchaseId: null,
          applePurchaseId: null,
          airwallexSubscriptionId: 'sub_aw_1',
          currentPeriodEnd: future,
        },
        now,
      ),
    ).toBe(false)
  })

  it('returns null gateway when Airwallex env vars are incomplete', () => {
    expect(getAirwallexGateway({})).toBeNull()
    expect(getAirwallexGateway(TEST_ENV)).not.toBeNull()
  })
})
