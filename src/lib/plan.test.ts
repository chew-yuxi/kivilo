import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  membership: null as null | {
    role: string
    agency: { name: string; _count: { members: number } }
  },
  memberships: [] as Array<{
    agency: {
      subscription: null | {
        status: string
        seats: number
        currentPeriodEnd: Date | null
        googlePlayPurchaseId: string | null
        applePurchaseId: string | null
      }
      _count: { members: number }
    }
  }>,
  subscription: null as null | {
    status: string
    seats: number
    currentPeriodEnd: Date | null
    googlePlayPurchaseId: string | null
    applePurchaseId: string | null
    stripeSubscriptionId: string | null
    managedById: string | null
    managedBy: { id: string; name: string } | null
  },
  propertyCount: 0,
  cddCount: 0,
}))

vi.mock('@/lib/db', () => ({
  db: {
    agencyMembership: {
      findFirst: vi.fn(async () => state.membership),
      findMany: vi.fn(async () => state.memberships),
    },
    subscription: {
      findUnique: vi.fn(async () => state.subscription),
    },
    property: {
      count: vi.fn(async () => state.propertyCount),
    },
    cddCase: {
      count: vi.fn(async () => state.cddCount),
    },
  },
}))

import {
  assertCanAddProperty,
  clientChecksLeft,
  hasActiveProTeam,
  STRIPE_RENEWAL_GRACE_MS,
  subscriptionIsLive,
  workspacePlan,
} from '@/lib/plan'

describe('plan billing and expiry rules', () => {
  beforeEach(() => {
    state.membership = null
    state.memberships = []
    state.subscription = null
    state.propertyCount = 0
    state.cddCount = 1
  })

  it('enforces Stripe currentPeriodEnd with 24h webhook grace and exempts comped subscriptions', () => {
    const now = new Date('2026-12-04T12:00:00Z')
    expect(
      subscriptionIsLive(
        {
          status: 'active',
          googlePlayPurchaseId: null,
          applePurchaseId: null,
          currentPeriodEnd: new Date(now.getTime() - 1000),
        },
        now,
      ),
    ).toBe(true)

    expect(
      subscriptionIsLive(
        {
          status: 'active',
          googlePlayPurchaseId: null,
          applePurchaseId: null,
          currentPeriodEnd: new Date(now.getTime() - STRIPE_RENEWAL_GRACE_MS - 1000),
        },
        now,
      ),
    ).toBe(false)

    expect(
      subscriptionIsLive(
        {
          status: 'comped',
          googlePlayPurchaseId: null,
          applePurchaseId: null,
          currentPeriodEnd: new Date('2020-01-01T00:00:00Z'),
        },
        now,
      ),
    ).toBe(true)
  })

  it('unlocks isManager on ended team subscriptions and gates clientChecksLeft when needsMoreSeats', async () => {
    state.membership = {
      role: 'OWNER',
      agency: { name: 'Harbour Team', _count: { members: 3 } },
    }
    state.subscription = {
      status: 'canceled',
      seats: 1,
      currentPeriodEnd: new Date('2025-01-01T00:00:00Z'),
      googlePlayPurchaseId: null,
      applePurchaseId: null,
      stripeSubscriptionId: 'sub_old',
      managedById: 'departed-payer',
      managedBy: { id: 'departed-payer', name: 'Old Payer' },
    }

    const endedPlan = await workspacePlan({ id: 'owner-2', teamId: null }, 'agency-1')
    expect(endedPlan.plan).toBe('FREE')
    expect(endedPlan.isManager).toBe(true)

    // Live agency sub with too few seats sets needsMoreSeats and gates unlimited client checks.
    state.subscription = {
      status: 'active',
      seats: 2,
      currentPeriodEnd: new Date('2099-01-01T00:00:00Z'),
      googlePlayPurchaseId: null,
      applePurchaseId: null,
      stripeSubscriptionId: 'sub_live',
      managedById: 'owner-2',
      managedBy: { id: 'owner-2', name: 'Owner Two' },
    }
    expect(await clientChecksLeft({ id: 'owner-2', teamId: null }, 'agency-1')).toBe(2)

    state.subscription.seats = 3
    expect(await clientChecksLeft({ id: 'owner-2', teamId: null }, 'agency-1')).toBeNull()
  })

  it('sets unlimitedProperties on Pro, allows 100 active properties on Pro, and still enforces Free limit and team seats', async () => {
    state.propertyCount = 2
    const freePlan = await workspacePlan({ id: 'agent-1', teamId: null }, null)
    expect(freePlan).toMatchObject({ plan: 'FREE', unlimitedProperties: false, limit: 2 })
    await expect(assertCanAddProperty({ id: 'agent-1', teamId: null }, null)).rejects.toThrow('Plan limit reached')

    state.propertyCount = 100
    state.subscription = {
      status: 'APPLE_ACTIVE',
      seats: 1,
      currentPeriodEnd: new Date('2099-01-01T00:00:00Z'),
      googlePlayPurchaseId: null,
      applePurchaseId: 'ap-1',
      stripeSubscriptionId: null,
      managedById: 'agent-1',
      managedBy: { id: 'agent-1', name: 'Agent One' },
    }
    const proPlan = await workspacePlan({ id: 'agent-1', teamId: null }, null)
    expect(proPlan).toMatchObject({ plan: 'PRO', unlimitedProperties: true })
    await expect(assertCanAddProperty({ id: 'agent-1', teamId: null }, null)).resolves.toBeUndefined()

    state.membership = {
      role: 'OWNER',
      agency: { name: 'Harbour Team', _count: { members: 3 } },
    }
    state.subscription.status = 'active'
    state.subscription.seats = 2
    state.subscription.applePurchaseId = null
    await expect(assertCanAddProperty({ id: 'agent-1', teamId: null }, 'agency-1')).rejects.toThrow('Plan limit reached')
  })

  it('detects active Pro team membership with sufficient seats', async () => {
    const now = new Date('2026-12-04T12:00:00Z')
    state.memberships = [
      {
        agency: {
          subscription: {
            status: 'active',
            seats: 2,
            currentPeriodEnd: new Date('2099-01-01T00:00:00Z'),
            googlePlayPurchaseId: null,
            applePurchaseId: null,
          },
          _count: { members: 3 },
        },
      },
    ]
    expect(await hasActiveProTeam('agent-1', undefined, now)).toBe(false)

    state.memberships[0].agency.subscription!.seats = 3
    expect(await hasActiveProTeam('agent-1', undefined, now)).toBe(true)
  })
})
