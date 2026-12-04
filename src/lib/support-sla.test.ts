import { describe, expect, it } from 'vitest'
import { evaluateSupportSla, isStuckAssistantCase } from '@/lib/support-sla'

const BASE = new Date('2026-12-04T00:00:00.000Z')
const hoursLater = (h: number) => new Date(BASE.getTime() + h * 3_600_000)

describe('support SLA evaluator', () => {
  it('returns null when case is not OPEN or not handed off', () => {
    expect(
      evaluateSupportSla(
        {
          id: 'case_1',
          status: 'PENDING',
          assistantHandedOffAt: BASE,
          lastCustomerAt: BASE,
          urgent: false,
          messages: [],
        },
        hoursLater(5),
      ),
    ).toBeNull()

    expect(
      evaluateSupportSla(
        {
          id: 'case_2',
          status: 'OPEN',
          assistantHandedOffAt: null,
          lastCustomerAt: BASE,
          urgent: false,
          messages: [],
        },
        hoursLater(5),
      ),
    ).toBeNull()
  })

  it('returns null under 4h and when staff already replied since anchor', () => {
    expect(
      evaluateSupportSla(
        {
          id: 'case_3',
          status: 'OPEN',
          assistantHandedOffAt: BASE,
          lastCustomerAt: BASE,
          urgent: false,
          messages: [],
        },
        hoursLater(3.9),
      ),
    ).toBeNull()

    expect(
      evaluateSupportSla(
        {
          id: 'case_4',
          status: 'OPEN',
          assistantHandedOffAt: BASE,
          lastCustomerAt: BASE,
          urgent: false,
          messages: [{ author: 'STAFF', createdAt: hoursLater(1), clientId: null }],
        },
        hoursLater(6),
      ),
    ).toBeNull()
  })

  it('returns 4h and 24h tiers with anchor-based dedupe clientId', () => {
    const match4 = evaluateSupportSla(
      {
        id: 'case_5',
        status: 'OPEN',
        assistantHandedOffAt: BASE,
        lastCustomerAt: hoursLater(1),
        urgent: false,
        messages: [],
      },
      hoursLater(5.5),
    )
    expect(match4).toEqual({
      tier: '4h',
      waitHours: 4,
      dedupeClientId: `sla:4h:case_5:${hoursLater(1).toISOString()}`,
    })

    // Once 4h reminder is recorded, another run before 24h does not re-alert.
    expect(
      evaluateSupportSla(
        {
          id: 'case_5',
          status: 'OPEN',
          assistantHandedOffAt: BASE,
          lastCustomerAt: hoursLater(1),
          urgent: false,
          messages: [{ author: 'INTERNAL_NOTE', createdAt: hoursLater(5.5), clientId: match4!.dedupeClientId }],
        },
        hoursLater(12),
      ),
    ).toBeNull()

    // At 24h+, upgrades to 24h tier once.
    const match24 = evaluateSupportSla(
      {
        id: 'case_5',
        status: 'OPEN',
        assistantHandedOffAt: BASE,
        lastCustomerAt: hoursLater(1),
        urgent: false,
        messages: [{ author: 'INTERNAL_NOTE', createdAt: hoursLater(5.5), clientId: match4!.dedupeClientId }],
      },
      hoursLater(26),
    )
    expect(match24).toEqual({
      tier: '24h',
      waitHours: 25,
      dedupeClientId: `sla:24h:case_5:${hoursLater(1).toISOString()}`,
    })
  })
})

describe('stuck assistant timeout helper', () => {
  const minsLater = (m: number) => new Date(BASE.getTime() + m * 60_000)

  it('returns false when younger than 5 minutes', () => {
    expect(
      isStuckAssistantCase(
        {
          id: 'case_fast',
          status: 'OPEN',
          assistantHandedOffAt: null,
          lastCustomerAt: BASE,
          urgent: false,
          messages: [{ author: 'CUSTOMER', createdAt: BASE, clientId: null }],
        },
        minsLater(4.9),
      ),
    ).toBe(false)
  })

  it('returns true at >= 5 minutes when open, unescalated, and unanswered', () => {
    expect(
      isStuckAssistantCase(
        {
          id: 'case_stuck',
          status: 'OPEN',
          assistantHandedOffAt: null,
          lastCustomerAt: BASE,
          urgent: false,
          messages: [{ author: 'CUSTOMER', createdAt: BASE, clientId: null }],
        },
        minsLater(5),
      ),
    ).toBe(true)
  })

  it('returns false once assistant or staff replied since lastCustomerAt', () => {
    expect(
      isStuckAssistantCase(
        {
          id: 'case_ai_replied',
          status: 'OPEN',
          assistantHandedOffAt: null,
          lastCustomerAt: BASE,
          urgent: false,
          messages: [
            { author: 'CUSTOMER', createdAt: BASE, clientId: null },
            { author: 'ASSISTANT', createdAt: minsLater(1), clientId: null },
          ],
        },
        minsLater(10),
      ),
    ).toBe(false)

    expect(
      isStuckAssistantCase(
        {
          id: 'case_staff_replied',
          status: 'OPEN',
          assistantHandedOffAt: null,
          lastCustomerAt: BASE,
          urgent: false,
          messages: [
            { author: 'CUSTOMER', createdAt: BASE, clientId: null },
            { author: 'STAFF', createdAt: BASE, clientId: null },
          ],
        },
        minsLater(10),
      ),
    ).toBe(false)
  })

  it('returns false when already handed off or resolved', () => {
    expect(
      isStuckAssistantCase(
        {
          id: 'case_handed_off',
          status: 'OPEN',
          assistantHandedOffAt: minsLater(1),
          lastCustomerAt: BASE,
          urgent: false,
          messages: [],
        },
        minsLater(10),
      ),
    ).toBe(false)

    expect(
      isStuckAssistantCase(
        {
          id: 'case_resolved',
          status: 'RESOLVED',
          assistantHandedOffAt: null,
          lastCustomerAt: BASE,
          urgent: false,
          messages: [],
        },
        minsLater(10),
      ),
    ).toBe(false)
  })
})
