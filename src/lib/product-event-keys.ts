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

const supportMessageSentEvent = z.object({
  ...commonEventFields,
  name: z.literal('support_message_sent'),
  properties: z.object({
    caseState: z.enum(['new', 'reply']),
  }).strict(),
}).strict()

export const productEventItem = z.discriminatedUnion('name', [
  screenViewedEvent,
  marketingWalkthroughViewedEvent,
  marketingWalkthroughCompletedEvent,
  guideViewedEvent,
  supportOpenedEvent,
  supportMessageSentEvent,
])

export const productEventBatch = z.object({
  source: z.enum(['WEB', 'ANDROID', 'IOS']).default('WEB'),
  events: z.array(productEventItem).min(1).max(20),
}).strict()
