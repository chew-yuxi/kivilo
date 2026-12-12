import { z } from 'zod'

export const screenName = z.enum([
  'inspections', 'new_inspection', 'inspection', 'room', 'capture',
  'account', 'renewal', 'report', 'addenda',
  'home', 'properties', 'studio', 'marketing_photos', 'guides', 'support', 'billing', 'team', 'cdd',
])

export type ScreenName = z.infer<typeof screenName>

/// Paths never leave the client. A report's token, a unit's ID and query parameters
/// cannot accidentally become analytics properties.
export function screenForPath(path: string): ScreenName | null {
  if (path === '/properties') return 'properties'
  if (path === '/studio') return 'studio'
  if (path === '/support') return 'support'
  if (path === '/inspections') return 'inspections'
  if (path === '/inspections/new') return 'new_inspection'
  if (/^\/inspections\/[^/]+\/rooms\/[^/]+\/capture$/.test(path)) return 'capture'
  if (/^\/inspections\/[^/]+\/rooms\/[^/]+$/.test(path)) return 'room'
  if (/^\/inspections\/[^/]+$/.test(path)) return 'inspection'
  if (path === '/account') return 'account'
  if (/^\/renewals\/[^/]+$/.test(path)) return 'renewal'
  return null
}

const commonEventFields = {
  id: z.uuid(),
  release: z.string().max(64).nullable().default(null),
  occurredAt: z.iso.datetime(),
}

const screenViewedEvent = z.object({
  ...commonEventFields,
  name: z.literal('screen_viewed'),
  properties: z.object({ screen: screenName }).strict(),
}).strict()

const marketingWalkthroughViewedEvent = z.object({
  ...commonEventFields,
  name: z.literal('marketing_walkthrough_viewed'),
  properties: z.object({
    trigger: z.enum(['first_visit', 'empty_state', 'guide', 'manual']),
    slide: z.number().int().min(0).max(5),
  }).strict(),
}).strict()

const marketingWalkthroughCompletedEvent = z.object({
  ...commonEventFields,
  name: z.literal('marketing_walkthrough_completed'),
  properties: z.object({
    slidesViewed: z.number().int().min(1).max(10),
    action: z.enum(['start_campaign', 'dismiss']),
  }).strict(),
}).strict()

const guideViewedEvent = z.object({
  ...commonEventFields,
  name: z.literal('guide_viewed'),
  properties: z.object({
    slug: z.string().min(1).max(64),
    source: z.enum(['home', 'drawer', 'settings', 'support', 'web']),
  }).strict(),
}).strict()

const supportOpenedEvent = z.object({
  ...commonEventFields,
  name: z.literal('support_opened'),
  properties: z.object({
    source: z.enum(['home_footer', 'guides', 'settings', 'notification', 'web']),
  }).strict(),
}).strict()

export const PRODUCT_EVENT_NAMES = [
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
] as const

export type ProductEventName = (typeof PRODUCT_EVENT_NAMES)[number]

const supportMessageSentEvent = z.object({
  ...commonEventFields,
  name: z.literal('support_message_sent'),
  properties: z.object({
    caseState: z.enum(['new', 'reply']),
  }).strict(),
}).strict()

const propertyCreatedEvent = z.object({
  ...commonEventFields,
  name: z.literal('property_created'),
  properties: z.object({
    kind: z.enum(['standalone', 'check_in', 'ongoing', 'move_out']).optional(),
    workspace: z.enum(['personal', 'team']).optional(),
  }).strict().default({}),
}).strict()

const stagingStartedEvent = z.object({
  ...commonEventFields,
  name: z.literal('staging_started'),
  properties: z.object({
    mode: z.enum(['single', 'batch', 'hdr']).optional(),
    count: z.number().int().min(1).max(50).optional(),
  }).strict().default({}),
}).strict()

const stagingCompletedEvent = z.object({
  ...commonEventFields,
  name: z.literal('staging_completed'),
  properties: z.object({
    mode: z.enum(['single', 'batch', 'hdr']).optional(),
    count: z.number().int().min(1).max(50).optional(),
  }).strict().default({}),
}).strict()

const freeLimitHitEvent = z.object({
  ...commonEventFields,
  name: z.literal('free_limit_hit'),
  properties: z.object({
    limit: z.enum(['properties', 'staging', 'storage', 'video', 'seats']).optional(),
    screen: screenName.optional(),
  }).strict().default({}),
}).strict()

const paywallViewedEvent = z.object({
  ...commonEventFields,
  name: z.literal('paywall_viewed'),
  properties: z.object({
    source: z.enum(['limit', 'account', 'billing', 'studio', 'banner', 'settings']).optional(),
    workspace: z.enum(['personal', 'team']).optional(),
  }).strict().default({}),
}).strict()

const checkoutStartedEvent = z.object({
  ...commonEventFields,
  name: z.literal('checkout_started'),
  properties: z.object({
    provider: z.enum(['stripe', 'apple', 'google_play']).optional(),
    workspace: z.enum(['personal', 'team']).optional(),
    seats: z.number().int().min(1).max(100).optional(),
  }).strict().default({}),
}).strict()

export const productEventItem = z.discriminatedUnion('name', [
  screenViewedEvent,
  marketingWalkthroughViewedEvent,
  marketingWalkthroughCompletedEvent,
  guideViewedEvent,
  supportOpenedEvent,
  supportMessageSentEvent,
  propertyCreatedEvent,
  stagingStartedEvent,
  stagingCompletedEvent,
  freeLimitHitEvent,
  paywallViewedEvent,
  checkoutStartedEvent,
])

export const productEventBatch = z.object({
  source: z.enum(['WEB', 'ANDROID', 'IOS']).default('WEB'),
  events: z.array(productEventItem).min(1).max(20),
}).strict()
