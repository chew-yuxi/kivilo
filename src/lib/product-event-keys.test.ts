import { describe, expect, it } from 'vitest'
import { PRODUCT_EVENT_NAMES, productEventBatch, screenForPath } from '@/lib/product-event-keys'

const event = {
  id: '123e4567-e89b-42d3-a456-426614174000',
  name: 'screen_viewed',
  properties: { screen: 'inspection' },
  occurredAt: '2026-10-17T00:00:00.000Z',
}

describe('usage allowlist', () => {
  it('reduces working paths to categories and excludes bearer report paths', () => {
    expect(screenForPath('/inspections/private-id/rooms/room-id/capture')).toBe('capture')
    expect(screenForPath('/inspections/private-id/rooms/room-id')).toBe('room')
    expect(screenForPath('/inspections/new')).toBe('new_inspection')
    expect(screenForPath('/reports/secret-token')).toBeNull()
    expect(screenForPath('/sign/private-id')).toBeNull()
    expect(screenForPath('/admin')).toBeNull()
  })

  it('rejects names and properties outside the allowlist, including client identity', () => {
    expect(productEventBatch.safeParse({ events: [event] }).success).toBe(true)
    expect(productEventBatch.safeParse({ events: [{ ...event, name: 'arbitrary' }] }).success).toBe(false)
    expect(productEventBatch.safeParse({ events: [{ ...event, properties: { screen: 'inspection', path: '/reports/secret' } }] }).success).toBe(false)
    expect(productEventBatch.safeParse({ events: [event], stakeholderId: 'someone-else' }).success).toBe(false)
    expect(productEventBatch.safeParse({ events: [{ ...event, properties: { screen: 'arbitrary' } }] }).success).toBe(false)
  })

  it('accepts expanded funnel, guide, walkthrough, and support events cleanly', () => {
    const base = { id: event.id, occurredAt: event.occurredAt }
    expect(PRODUCT_EVENT_NAMES).toEqual([
      'screen_viewed',
      'marketing_walkthrough_viewed',
      'marketing_walkthrough_completed',
      'guide_viewed',
      'support_opened',
      'support_message_sent',
      'property_created',
      'staging_started',
      'staging_completed',
      'free_limit_hit',
      'paywall_viewed',
      'checkout_started',
    ])
    expect(
      productEventBatch.safeParse({
        source: 'IOS',
        events: [
          { ...base, name: 'marketing_walkthrough_viewed', properties: { trigger: 'first_visit', slide: 2 } },
          { ...base, name: 'marketing_walkthrough_completed', properties: { slidesViewed: 4, action: 'start_campaign' } },
          { ...base, name: 'guide_viewed', properties: { slug: 'handover-check-in-out', source: 'home' } },
          { ...base, name: 'support_opened', properties: { source: 'home_footer' } },
          { ...base, name: 'support_message_sent', properties: { caseState: 'new' } },
          { ...base, name: 'property_created', properties: { kind: 'standalone', workspace: 'personal' } },
          { ...base, name: 'staging_started', properties: { mode: 'batch', count: 6 } },
          { ...base, name: 'staging_completed', properties: { mode: 'batch', count: 6 } },
          { ...base, name: 'free_limit_hit', properties: { limit: 'properties', screen: 'properties' } },
          { ...base, name: 'paywall_viewed', properties: { source: 'limit', workspace: 'personal' } },
          { ...base, name: 'checkout_started', properties: { provider: 'apple', workspace: 'personal', seats: 1 } },
        ],
      }).success,
    ).toBe(true)
    expect(
      productEventBatch.safeParse({
        events: [{ ...base, name: 'checkout_started', properties: { provider: 'apple', propertyId: 'secret' } }],
      }).success,
    ).toBe(false)
  })
})
