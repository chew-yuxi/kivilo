import { z } from 'zod'

export const FLOOR_PLAN_MAX_BYTES = 15 * 1024 * 1024
export const FLOOR_PLAN_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const

export type FloorPlanMimeType = (typeof FLOOR_PLAN_MIME_TYPES)[number]

const ROOM_ALIASES: [RegExp, string][] = [
  [/^(?:living(?:\s*(?:\/|&|and)\s*dining)?|liv\.?\s*(?:\/|&|and)\s*din(?:ing)?|living\s*(?:room|area|hall)|lounge)$/, 'living room'],
  [/^(?:dining(?:\s*(?:room|area))?)$/, 'dining room'],
  [/^(?:mbr|m\.?\s*b\.?\s*r\.?|master(?:\s*(?:bed(?:room)?|suite|br))?|main\s*bed(?:room)?)$/, 'master bedroom'],
  [/^(?:master\s*(?:bath(?:room)?|ensuite|en\s*suite|toilet|wc)|m\.?\s*bath(?:room)?|mbath|m\.?\s*b\.?|bath(?:room)?\s*1|b\s*1)$/, 'master bathroom'],
  [/^(?:common\s*(?:bath(?:room)?|toilet|wc)|c\.?\s*bath(?:room)?|bath(?:room)?\s*2|b\s*2|guest\s*bath(?:room)?)$/, 'common bathroom'],
  [/^(?:bath(?:room)?\s*3|b\s*3)$/, 'bathroom 3'],
  [/^(?:bath(?:room)?\s*4|b\s*4)$/, 'bathroom 4'],
  [/^(?:bath(?:room)?|toilet|wc|powder\s*room)$/, 'bathroom'],
  [/^(?:(?:(?:wet|dry)\s+)?kitchen(?:ette)?|kit\.?)$/, 'kitchen'],
  [/^(?:bed(?:room)?\s*2|br\s*2|junior\s*master(?:\s*bed(?:room)?)?)$/, 'bedroom 2'],
  [/^(?:bed(?:room)?\s*3|br\s*3)$/, 'bedroom 3'],
  [/^(?:bed(?:room)?\s*4|br\s*4)$/, 'bedroom 4'],
  [/^(?:bed(?:room)?\s*5|br\s*5)$/, 'bedroom 5'],
  [/^(?:bed(?:room)?\s*1|br\s*1|bed(?:room)?)$/, 'bedroom 1'],
  [/^(?:study(?:\s*room)?|home\s*office|office)$/, 'study'],
  [/^(?:bal\.?|balc(?:ony)?|p\.?\s*e\.?\s*s\.?|private\s*enclosed\s*space|patio|terrace|roof\s*terrace)$/, 'balcony'],
  [/^(?:util\.?|utility(?:\s*\/\s*yard)?|yard|service\s*yard|household\s*shelter|bomb\s*shelter|h\.?\s*s\.?|store(?:\s*room)?|storeroom|helper(?:'s)?\s*room|maid(?:'s)?\s*room)$/, 'utility / yard'],
  [/^(?:foyer|entrance(?:\s*hall)?|entryway|hallway|porch|car\s*porch)$/, 'entrance'],
]

/// Normalizes a room label into a canonical key so a pin placed on a floor plan
/// automatically links matching rooms across check-in, check-out, and renewals.
export function normalizeRoomKey(label: string): string {
  const cleaned = label
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/[^a-z0-9/\s&']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return ''
  for (const [pattern, canonical] of ROOM_ALIASES) {
    if (pattern.test(cleaned)) return canonical
  }
  return cleaned
}

export const floorPlanPinInput = z.object({
  id: z.string().min(1).max(64).optional(),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  label: z.string().trim().min(1).max(80),
}).strict()

export const floorPlanPinsInput = z.object({
  pins: z.array(floorPlanPinInput).max(60),
}).strict()

export const floorPlanUploadInput = z.object({
  clientId: z.string().uuid(),
  label: z.string().trim().min(1).max(80).default('Floor plan'),
  mimeType: z.enum(FLOOR_PLAN_MIME_TYPES),
  byteSize: z.number().int().positive().max(FLOOR_PLAN_MAX_BYTES),
  source: z.enum(['UPLOAD', 'LIDAR']).default('UPLOAD'),
  areaSqm: z.number().positive().max(100_000).nullable().optional(),
  sortOrder: z.number().int().min(0).max(100).optional(),
}).strict()

export const floorPlanRegisterInput = floorPlanUploadInput.extend({
  pins: z.array(floorPlanPinInput).max(60).optional(),
}).strict()

export const floorPlanUpdateInput = z.object({
  label: z.string().trim().min(1).max(80).optional(),
  sortOrder: z.number().int().min(0).max(100).optional(),
  areaSqm: z.number().positive().max(100_000).nullable().optional(),
}).strict()

export type FloorPlanPinInput = z.infer<typeof floorPlanPinInput>
export type FloorPlanUploadInput = z.infer<typeof floorPlanUploadInput>
export type FloorPlanRegisterInput = z.infer<typeof floorPlanRegisterInput>
export type FloorPlanUpdateInput = z.infer<typeof floorPlanUpdateInput>

export type FloorPlanPinView = {
  id: string
  x: number
  y: number
  label: string
  roomKey: string
}

export type PropertyFloorPlanView = {
  id: string
  label: string
  sortOrder: number
  mimeType: string
  width: number | null
  height: number | null
  source: 'UPLOAD' | 'LIDAR'
  areaSqm: number | null
  url: string
  posterUrl: string | null
  createdAt: string
  pins: FloorPlanPinView[]
}
