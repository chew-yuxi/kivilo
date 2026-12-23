import { z } from 'zod'
import { db } from '@/lib/db'
import { FREE_DAILY_LISTING_COPIES } from '@/lib/plan-limits'
import { isUnlimitedStagingEmail, marketingPropertyScope } from '@/lib/marketing-media'
import { workspacePlan } from '@/lib/plan'
import { maskUnitFromText, publicMarketingAddress } from '@/lib/listing-compliance'
import { currency } from '@/lib/country'
import { getBranding } from '@/lib/branding'
import { upsertPropertyListing } from '@/lib/listings'
import {
  resolveSingaporeNearbyLandmarks,
  type VerifiedNearbyContext,
} from '@/lib/sg-nearby'
import {
  lookupMalaysiaPostcode,
  resolveMalaysiaNearbyLandmarks,
} from '@/lib/my-nearby'
import type { GeneratedAmenities, GeneratedListingCopy } from '@/lib/listing-copy-types'

export type { GeneratedAmenities, GeneratedListingCopy }

export const GEMINI_COPY_MODEL = 'gemini-3.5-flash-lite'
/// Safety ceiling on Pro so a scripted client cannot loop; Pro is presented as unlimited.
export const PRO_DAILY_LISTING_COPIES_SAFETY_CAP = 100

/// Current calendar date (YYYY-MM-DD) in Singapore time (UTC+8).
export function singaporeDayKey(now = new Date()): string {
  return new Date(now.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

const generateInputSchema = z.object({
  listingType: z.enum(['RENT', 'SALE']).optional(),
  askingPrice: z.number().int().min(0).max(500_000_000).nullable().optional(),
  bedrooms: z.number().int().min(0).max(20).nullable().optional(),
  bathrooms: z.number().int().min(0).max(20).nullable().optional(),
  areaSqft: z.number().int().min(100).max(100000).nullable().optional(),
  furnishing: z.string().trim().max(40).nullable().optional(),
  highlights: z.string().trim().max(4000).nullable().optional(),
  saveDraft: z.boolean().optional(),
})

type RawGeneratedPayload = {
  headline?: unknown
  summary?: unknown
}

export function sanitizeListingText(text: string): string {
  return text
    .replace(/\s*\u2014\s*/g, ', ')
    .replace(/\s*\u2013\s*/g, ' to ')
    .replace(/\s*--\s*/g, ', ')
    .replace(/\u00b7/g, ',')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function extractJsonObject(raw: string): RawGeneratedPayload {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start < 0 || end <= start) {
    throw new Error('Could not parse generated listing copy')
  }
  return JSON.parse(cleaned.slice(start, end + 1)) as RawGeneratedPayload
}

export function assembleListingDescription(
  summary: string,
  amenities: GeneratedAmenities,
): string {
  const sections: string[] = []
  const cleanSummary = sanitizeListingText(summary)
  if (cleanSummary) sections.push(cleanSummary)
  if (amenities.mrt.length > 0) {
    sections.push(`Nearby MRT / Transit:\n${amenities.mrt.map((x) => `- ${sanitizeListingText(x)}`).join('\n')}`)
  }
  if (amenities.schools.length > 0) {
    sections.push(`Schools Nearby:\n${amenities.schools.map((x) => `- ${sanitizeListingText(x)}`).join('\n')}`)
  }
  if (amenities.shopping.length > 0) {
    sections.push(`Shopping & Dining:\n${amenities.shopping.map((x) => `- ${sanitizeListingText(x)}`).join('\n')}`)
  }
  if (amenities.conveniences.length > 0) {
    sections.push(`Conveniences & Amenities:\n${amenities.conveniences.map((x) => `- ${sanitizeListingText(x)}`).join('\n')}`)
  }
  return sections.join('\n\n')
}

export function formatGeneratedListingCopy(
  raw: RawGeneratedPayload,
  fallbackHeadline: string,
  amenities: GeneratedAmenities = { mrt: [], schools: [], shopping: [], conveniences: [] },
  meta: {
    verified?: boolean
    verificationNote?: string | null
    sources?: string[]
    savedDraft?: boolean
  } = {},
): GeneratedListingCopy {
  const rawHeadline = typeof raw.headline === 'string' ? sanitizeListingText(raw.headline) : ''
  const headline = (rawHeadline || sanitizeListingText(fallbackHeadline)).slice(0, 140)
  const summary = typeof raw.summary === 'string' ? sanitizeListingText(raw.summary) : ''
  const cleanAmenities: GeneratedAmenities = {
    mrt: amenities.mrt.map(sanitizeListingText).filter(Boolean).slice(0, 4),
    schools: amenities.schools.map(sanitizeListingText).filter(Boolean).slice(0, 5),
    shopping: amenities.shopping.map(sanitizeListingText).filter(Boolean).slice(0, 5),
    conveniences: amenities.conveniences.map(sanitizeListingText).filter(Boolean).slice(0, 5),
  }

  return {
    headline,
    summary,
    amenities: cleanAmenities,
    description: assembleListingDescription(summary, cleanAmenities),
    verified: meta.verified ?? false,
    verificationNote: meta.verificationNote ?? null,
    sources: meta.sources ?? [],
    ...(meta.savedDraft !== undefined ? { savedDraft: meta.savedDraft } : {}),
  }
}

function propertyTypeLabel(type: string): string {
  switch (type) {
    case 'HDB':
      return 'HDB flat'
    case 'LANDED':
      return 'Landed home'
    case 'COMMERCIAL':
      return 'Commercial unit'
    default:
      return 'Condominium'
  }
}

function furnishingLabel(value: string | null | undefined): string | null {
  switch (value) {
    case 'FULLY_FURNISHED':
      return 'Fully furnished'
    case 'PARTIALLY_FURNISHED':
      return 'Partially furnished'
    case 'UNFURNISHED':
      return 'Unfurnished'
    default:
      return null
  }
}

function normalizeMatchText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/// Rejects any LLM headline or summary that introduces transit codes, MRT/LRT stations,
/// school names, walk times, or 1 km claims absent from the verified nearby fact sheet,
/// the property address, or the agent's own notes.
export function validateCopyAgainstFacts(
  headline: string,
  summary: string,
  nearby: VerifiedNearbyContext,
  propertyLine1: string,
  highlights: string | null | undefined,
): boolean {
  const combined = `${headline}\n${summary}`.trim()
  if (!combined) return false
  if (/[\u2014\u2013\u00b7]/.test(combined) || combined.includes('--')) return false

  const allowedUserText = normalizeMatchText(`${propertyLine1} ${highlights ?? ''} ${nearby.building ?? ''}`)
  const allowedCodes = new Set(nearby.mrtCodes.map((c) => c.toUpperCase()))
  const allowedStationBases = nearby.mrtStationNames.map((n) =>
    normalizeMatchText(n.replace(/\b(MRT|LRT|Monorail|KTM|ERL|BRT)(?:\/(?:MRT|LRT|Monorail|KTM|ERL|BRT))*$/i, '')),
  )
  const allowedSchools = nearby.schoolNames.map((n) => normalizeMatchText(n))
  const allowedMinutes = new Set(nearby.allowedWalkMinutes)

  // 1. Check transit line codes (SG: NS22, TE14, EW23, STC; MY: AG, SP, KJ, KG18A, PY, MR, BRT, SA, KB, KC, KA, KD, ERL)
  const codeMatches = combined.match(/\b(?:NS|EW|NE|CC|DT|TE|CG|CE|BP|STC|SE|SW|PTC|PE|PW|JS|JE|JW|CR|CP|AG|SP|KJ|KG|PY|MR|BRT|SA|KB|KC|KA|KD|ERL)\d{0,2}[A-Z]?\b/gi) ?? []
  const highlightsUpper = (highlights ?? '').toUpperCase()
  for (const rawCode of codeMatches) {
    const code = rawCode.toUpperCase()
    const isValidStationCode =
      /^(?:NS|EW|NE|CC|DT|TE|CG|CE|BP|PE|PW|SE|SW|JS|JE|JW|CR|CP|AG|SP|KJ|KG|PY|MR|BRT|SA|KB|KC|KA|KD|ERL)\d+[A-Z]?$/.test(code) ||
      code === 'STC' ||
      code === 'PTC' ||
      code === 'ERL'
    if (!isValidStationCode) {
      continue
    }
    if (!allowedCodes.has(code) && !highlightsUpper.includes(code)) {
      return false
    }
  }

  // 2. Check named MRT / LRT / KTM / Monorail / ERL / BRT station mentions
  const stationRegex = /\b([A-Z][A-Za-z0-9'-]+(?:\s+[A-Z][A-Za-z0-9'-]+){0,3})\s+(?:MRT|LRT|KTM|Monorail|ERL|BRT)\b/g
  let stationMatch: RegExpExecArray | null
  while ((stationMatch = stationRegex.exec(combined)) !== null) {
    const mention = normalizeMatchText(stationMatch[1])
    if (!mention) continue
    const matchesAllowed =
      allowedStationBases.some((base) => base === mention || mention.endsWith(base)) ||
      allowedUserText.includes(`${mention} mrt`) ||
      allowedUserText.includes(`${mention} lrt`) ||
      allowedUserText.includes(`${mention} ktm`) ||
      allowedUserText.includes(`${mention} monorail`) ||
      allowedUserText.includes(`${mention} erl`) ||
      allowedUserText.includes(`${mention} brt`)
    if (!matchesAllowed) return false
  }

  // 3. Check named school and university mentions across SG MOE and MY international school / university patterns.
  const schoolSuffixRegex = /\b([A-Z][A-Za-z0-9'.()-]+(?:\s+(?:of|the|at|and|for|[A-Z][A-Za-z0-9'.()-]+)){0,6})\s+(International School\b|Primary School\b|Secondary School\b|High School(?:\s+of\s+Mathematics\s+and\s+Science)?\b|Junior College\b|Girls'\s+School\b|Boys'\s+School\b|Methodist School(?:\s*\([^)]+\))?(?!\w)|Convent\b|Institution(?:\s+Junior)?\b|Institute\b|University(?:\s+(?:Malaysia|of\s+[A-Z][A-Za-z'-]+))?\b|School\s*\((?:Primary|Secondary|Main|Yishun|Junior|Independent|Barker Road|Katong|Kellock|Toa Payoh)\)(?!\w)|School\b)/g
  let schoolMatch: RegExpExecArray | null
  while ((schoolMatch = schoolSuffixRegex.exec(combined)) !== null) {
    const fullMention = normalizeMatchText(`${schoolMatch[1]} ${schoolMatch[2]}`)
    const matchesAllowed =
      allowedSchools.some((allowed) => allowed === fullMention || fullMention.endsWith(allowed) || allowed.includes(fullMention)) ||
      allowedUserText.includes(fullMention)
    if (!matchesAllowed) return false
  }
  const specialSchoolRegex = /\b(CHIJ\s+[A-Z][A-Za-z0-9'.()-]+(?:\s+(?:of|the|at|and|Queen|[A-Z][A-Za-z0-9'.()-]+)){0,6}\b|CHIJ\s*\([^)]+\)(?:\s*(?:Primary|Secondary)\b)?(?!\w)|School\s+of\s+(?:Science\s+and\s+Technology|the\s+Arts)(?:,\s*Singapore)?\b|Universiti\s+[A-Z][A-Za-z0-9'.()-]+(?:\s+[A-Z][A-Za-z0-9'.()-]+){0,3}\b)/g
  while ((schoolMatch = specialSchoolRegex.exec(combined)) !== null) {
    const fullMention = normalizeMatchText(schoolMatch[1])
    const matchesAllowed =
      allowedSchools.some((allowed) => allowed === fullMention || fullMention.endsWith(allowed) || allowed.includes(fullMention)) ||
      allowedUserText.includes(fullMention)
    if (!matchesAllowed) return false
  }

  // 4. Check walk-minute claims (e.g. "5 min walk", "4 minutes walk", "6-min walk")
  const walkRegex = /\b(\d+)\s*(?:-\s*)?(?:min|mins|minute|minutes)\s*(?:walk|on foot|to)\b/gi
  let walkMatch: RegExpExecArray | null
  while ((walkMatch = walkRegex.exec(combined)) !== null) {
    const mins = Number(walkMatch[1])
    const inHighlights = new RegExp(`\\b${mins}\\s*(?:-\\s*)?(?:min|mins|minute|minutes)\\b`, 'i').test(
      highlights ?? '',
    )
    if (!allowedMinutes.has(mins) && !inHighlights) {
      return false
    }
  }

  // 5. Check "within 1 km" / "within 1km" claims
  if (/\bwithin\s+1\s*km\b/i.test(combined)) {
    const inHighlights = /\bwithin\s+1\s*km\b/i.test(highlights ?? '')
    if (!nearby.hasPrimaryWithin1Km && !inHighlights) {
      return false
    }
  }

  return true
}

export function buildDeterministicCopy(input: {
  address: string
  line1: string
  building: string | null
  listingType: 'RENT' | 'SALE'
  bedrooms: number | null
  bathrooms: number | null
  areaSqft: number | null
  furnishing: string | null
  propertyType: string
  nearby: VerifiedNearbyContext
  highlights: string | null | undefined
}): { headline: string; summary: string } {
  const actionLabel = input.listingType === 'SALE' ? 'For Sale' : 'For Rent'
  const brLabel =
    input.bedrooms === 0
      ? 'Studio '
      : input.bedrooms != null
        ? `${input.bedrooms}BR `
        : ''
  const placeName = input.building || input.line1
  const rawHeadline = input.nearby.amenities.mrt[0]
    ? `${brLabel}${propertyTypeLabel(input.propertyType)} at ${placeName} (${actionLabel})`.slice(0, 90)
    : `${brLabel}${placeName} (${actionLabel})`.slice(0, 90)

  const specBits = [
    input.bedrooms === 0 ? 'studio' : input.bedrooms != null ? `${input.bedrooms}-bedroom` : null,
    input.bathrooms != null ? `${input.bathrooms}-bathroom` : null,
    input.areaSqft != null ? `${input.areaSqft.toLocaleString('en-US')} sqft` : null,
    input.furnishing?.toLowerCase() ?? null,
    propertyTypeLabel(input.propertyType).toLowerCase(),
  ].filter(Boolean)

  const sentence1 = `${input.listingType === 'SALE' ? 'Well-presented' : 'Move-in ready'} ${
    specBits.length > 0 ? specBits.join(' ') : propertyTypeLabel(input.propertyType).toLowerCase()
  } at ${input.building ? `${input.building} (${input.address})` : input.address}.`

  const factParts: string[] = []
  if (input.nearby.amenities.mrt[0]) {
    factParts.push(`near ${input.nearby.amenities.mrt[0]}`)
  }
  if (input.nearby.amenities.shopping[0]) {
    factParts.push(`close to ${input.nearby.amenities.shopping[0]}`)
  }
  const sentence2 =
    factParts.length > 0
      ? `Conveniently located ${factParts.join(' and ')}.`
      : ''

  const cleanHighlights = input.highlights ? sanitizeListingText(input.highlights) : ''
  const sentence3 = cleanHighlights ? `${cleanHighlights.replace(/[.!?]+$/, '')}.` : ''

  return {
    headline: sanitizeListingText(rawHeadline),
    summary: sanitizeListingText([sentence1, sentence2, sentence3].filter(Boolean).join(' ')),
  }
}

async function callGeminiGroundedCopy(prompt: string): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY not configured')
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_COPY_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`
  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: 'application/json',
    },
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 18_000)
  try {
    const response = await fetch(url, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!response.ok) {
      throw new Error(`Gemini returned HTTP ${response.status}`)
    }
    const payload = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
    }
    const text = (payload.candidates?.[0]?.content?.parts ?? [])
      .map((part) => part.text ?? '')
      .join('\n')
      .trim()
    if (!text) throw new Error('Gemini returned empty listing draft')
    return text
  } finally {
    clearTimeout(timeout)
  }
}

export async function generatePropertyListingCopy(
  propertyId: string,
  agentId: string,
  rawInput: unknown,
): Promise<GeneratedListingCopy> {
  const input = generateInputSchema.parse(rawInput ?? {})

  const property = await db.property.findFirst({
    where: {
      id: propertyId,
      AND: [marketingPropertyScope(agentId)],
    },
    select: {
      id: true,
      line1: true,
      unit: true,
      postalCode: true,
      country: true,
      type: true,
      bedrooms: true,
      bathrooms: true,
      areaSqft: true,
      agencyId: true,
      agency: { select: { name: true } },
      tenancies: {
        orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
        take: 1,
        select: { agencyId: true, agency: { select: { name: true } } },
      },
      listing: {
        select: {
          id: true,
          published: true,
          listingType: true,
          askingPrice: true,
          bedrooms: true,
          bathrooms: true,
          areaSqft: true,
          furnishing: true,
          floorLevel: true,
          hideUnitNumber: true,
        },
      },
      floorPlans: {
        where: { submittedAt: { not: null } },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        select: {
          label: true,
          areaSqm: true,
          pins: {
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            select: { label: true },
          },
        },
      },
    },
  })
  if (!property) throw new Error('Property not found')

  const deletionRequest = await db.accountDeletionRequest.findFirst({
    where: { stakeholderId: agentId, status: { in: ['PROCESSING', 'COMPLETED'] } },
    select: { id: true },
  })
  if (deletionRequest) {
    throw new Error('Property not found')
  }
  const actor = await db.stakeholder.findUnique({
    where: { id: agentId },
    select: { id: true, name: true, phone: true, email: true, teamId: true },
  })
  const propertyAgencyId = property.tenancies?.[0]?.agencyId ?? property.agencyId ?? null
  const unlimited = isUnlimitedStagingEmail(actor?.email)
  const planInfo = unlimited
    ? { plan: 'PRO' as const, needsMoreSeats: false }
    : actor
      ? await workspacePlan(actor, propertyAgencyId).catch(() => ({
          plan: 'FREE' as const,
          needsMoreSeats: false,
        }))
      : { plan: 'FREE' as const, needsMoreSeats: false }
  const isPro = unlimited || (planInfo.plan === 'PRO' && !planInfo.needsMoreSeats)
  const dailyLimit = isPro ? PRO_DAILY_LISTING_COPIES_SAFETY_CAP : FREE_DAILY_LISTING_COPIES
  const dayKey = singaporeDayKey()
  const updated = await db.$executeRaw`
    UPDATE "Stakeholder"
    SET
      "listingCopyDay" = ${dayKey},
      "listingCopyDayCount" = CASE WHEN "listingCopyDay" = ${dayKey} THEN "listingCopyDayCount" + 1 ELSE 1 END
    WHERE "id" = ${agentId}
      AND ("listingCopyDay" IS DISTINCT FROM ${dayKey} OR "listingCopyDayCount" < ${dailyLimit})
  `
  if (updated === 0) {
    throw new Error(
      isPro
        ? 'Too many listing descriptions generated today. Please edit the current draft or try again tomorrow.'
        : `Daily limit reached (${FREE_DAILY_LISTING_COPIES} free listing descriptions per day). Resets tomorrow, or upgrade to Pro for unlimited listing copy.`,
    )
  }

  const floorPlans = property.floorPlans ?? []
  const floorPlanAreaSqm = floorPlans.reduce(
    (sum, plan) => sum + (typeof plan.areaSqm === 'number' && plan.areaSqm > 0 ? plan.areaSqm : 0),
    0,
  )
  const levelLabels = floorPlans.length > 1
    ? floorPlans.map((plan) => plan.label.trim()).filter(Boolean)
    : []
  const seenRooms = new Set<string>()
  const pinnedRooms: string[] = []
  for (const plan of floorPlans) {
    for (const pin of plan.pins ?? []) {
      const label = pin.label.trim()
      const norm = label.toLowerCase()
      if (label && !seenRooms.has(norm)) {
        seenRooms.add(norm)
        pinnedRooms.push(label)
      }
    }
  }

  const listingType = input.listingType ?? (property.listing?.listingType === 'SALE' ? 'SALE' : 'RENT')
  const bedrooms = input.bedrooms !== undefined ? input.bedrooms : (property.listing?.bedrooms ?? property.bedrooms)
  const bathrooms = input.bathrooms !== undefined ? input.bathrooms : (property.listing?.bathrooms ?? property.bathrooms)
  const areaSqft =
    input.areaSqft !== undefined
      ? input.areaSqft
      : (property.listing?.areaSqft
        ?? property.areaSqft
        ?? (floorPlanAreaSqm > 0 ? Math.round(floorPlanAreaSqm * 10.7639) : null))
  const askingPrice = input.askingPrice !== undefined ? input.askingPrice : (property.listing?.askingPrice ?? null)
  const furnishingRaw = input.furnishing !== undefined ? input.furnishing : (property.listing?.furnishing ?? null)
  const furnishing = furnishingLabel(furnishingRaw)
  const countryName = property.country === 'MY' ? 'Malaysia' : 'Singapore'
  const ccy = currency(property.country)
  const address = publicMarketingAddress(property, {
    hideUnitNumber: true,
    floorLevel: property.listing?.floorLevel ?? null,
  })
  const safeLine1 = maskUnitFromText(property.line1, property.unit) || propertyTypeLabel(property.type)

  const nearby: VerifiedNearbyContext =
    property.country === 'MY'
      ? await resolveMalaysiaNearbyLandmarks({
          postalCode: property.postalCode,
          line1: property.line1,
        })
      : await resolveSingaporeNearbyLandmarks({
          postalCode: property.postalCode,
          line1: property.line1,
        })
  const myPostcode = property.country === 'MY' ? lookupMalaysiaPostcode(property.postalCode) : null

  const specs = [
    propertyTypeLabel(property.type),
    listingType === 'SALE' ? 'For Sale' : 'For Rent',
    bedrooms != null ? (bedrooms === 0 ? 'Studio' : `${bedrooms} bedroom`) : null,
    bathrooms != null ? `${bathrooms} bathroom` : null,
    areaSqft != null ? `${areaSqft} sqft` : null,
    furnishing,
    askingPrice != null
      ? `${ccy} ${askingPrice.toLocaleString('en-US')}${listingType === 'RENT' ? '/mo' : ''}`
      : null,
  ].filter(Boolean)

  const floorPlanParts = [
    levelLabels.length > 0 ? `Levels: ${levelLabels.join(', ')}` : null,
    pinnedRooms.length > 0 ? `Spaces shown on layout: ${pinnedRooms.join(', ')}` : null,
    floorPlans.length > 0 ? 'Floor plan included on the listing' : null,
  ].filter(Boolean)

  const verifiedFacts = [
    nearby.building ? `Building / condo name: ${nearby.building}` : null,
    nearby.amenities.mrt.length > 0 ? `Verified MRT / LRT: ${nearby.amenities.mrt.join('; ')}` : null,
    nearby.amenities.schools.length > 0 ? `Verified schools: ${nearby.amenities.schools.join('; ')}` : null,
    nearby.amenities.shopping.length > 0 ? `Verified shopping & dining: ${nearby.amenities.shopping.join('; ')}` : null,
    nearby.amenities.conveniences.length > 0 ? `Verified conveniences: ${nearby.amenities.conveniences.join('; ')}` : null,
  ].filter(Boolean)

  const portalLine =
    property.country === 'MY'
      ? 'You are an experienced Malaysia real estate listing copywriter writing for PropertyGuru Malaysia, iProperty, EdgeProp.my, Mudah.my and WhatsApp.'
      : 'You are an experienced Singapore real estate listing copywriter writing for PropertyGuru, 99.co, EdgeProp and WhatsApp.'

  const prompt = [
    portalLine,
    `Property address: ${address}, ${countryName} (Postal code: ${property.postalCode}).`,
    myPostcode ? `Verified area: ${myPostcode.city}, ${myPostcode.state}.` : null,
    `Unit details: ${specs.join(', ')}.`,
    floorPlanParts.length > 0 ? `Floor plan layout: ${floorPlanParts.join('; ')}.` : null,
    input.highlights ? `Agent notes to weave in: ${sanitizeListingText(input.highlights)}` : null,
    verifiedFacts.length > 0
      ? `Verified nearby facts:\n${verifiedFacts.map((line) => `- ${line}`).join('\n')}`
      : 'Verified nearby facts: none available. Write ONLY from the address, unit details, and agent notes.',
    '',
    'Strict accuracy rules:',
    '- Return ONLY JSON with two fields: {"headline":"...","summary":"..."} (do NOT output amenity arrays; they are added separately).',
    '- headline: crisp listing title under 90 characters.',
    '- summary: 2 concise, warm sentences summarizing the home and verified location.',
    '- NEVER mention any MRT/LRT station, station line code, school, mall, park, expressway, walk time, or distance that is NOT explicitly in the verified nearby facts or agent notes.',
    '- Do NOT use em dashes, en dashes, double hyphens (--), or middle dots.',
  ]
    .filter((line) => line !== null)
    .join('\n')

  const deterministic = buildDeterministicCopy({
    address,
    line1: safeLine1,
    building: nearby.building,
    listingType,
    bedrooms,
    bathrooms,
    areaSqft,
    furnishing,
    propertyType: property.type,
    nearby,
    highlights: input.highlights,
  })

  let chosenHeadline = deterministic.headline
  let chosenSummary = deterministic.summary

  try {
    const rawText = await callGeminiGroundedCopy(prompt)
    const parsed = extractJsonObject(rawText)
    const candidateHeadline =
      typeof parsed.headline === 'string' && parsed.headline.trim()
        ? sanitizeListingText(maskUnitFromText(parsed.headline, property.unit)).slice(0, 140) ||
          deterministic.headline
        : deterministic.headline
    const candidateSummary =
      typeof parsed.summary === 'string' && parsed.summary.trim()
        ? sanitizeListingText(maskUnitFromText(parsed.summary, property.unit))
        : ''

    if (
      candidateSummary &&
      validateCopyAgainstFacts(
        candidateHeadline,
        candidateSummary,
        nearby,
        safeLine1,
        input.highlights,
      )
    ) {
      chosenHeadline = candidateHeadline
      chosenSummary = candidateSummary
    }
  } catch {
    // Deterministic copy already uses verified facts + OneMap landmarks with zero hallucination.
  }

  const formatted = formatGeneratedListingCopy(
    { headline: chosenHeadline, summary: chosenSummary },
    deterministic.headline,
    nearby.amenities,
    {
      verified: nearby.verified,
      verificationNote: nearby.verificationNote,
      sources: nearby.sources,
      savedDraft: false,
    },
  )

  if (input.saveDraft && !property.listing?.published) {
    let newDraftContact: {
      whatsappNumber?: string | null
      agentName?: string | null
      agentCea?: string | null
      agencyName?: string | null
    } = {}
    if (!property.listing) {
      const branding = await getBranding(agentId)
      const resolvedAgencyName =
        property.tenancies?.[0]?.agency?.name ??
        property.agency?.name ??
        branding?.agencyName ??
        null
      newDraftContact = {
        whatsappNumber: branding?.phone ?? actor?.phone ?? null,
        agentName: actor?.name ?? null,
        agentCea: branding?.ceaRegistration ?? null,
        agencyName: resolvedAgencyName,
      }
    }
    try {
      const saved = await upsertPropertyListing(
        propertyId,
        agentId,
        {
          published: false,
          listingType,
          title: formatted.headline,
          askingPrice,
          bedrooms,
          bathrooms,
          areaSqft,
          furnishing:
            furnishingRaw === 'FULLY_FURNISHED' ||
            furnishingRaw === 'PARTIALLY_FURNISHED' ||
            furnishingRaw === 'UNFURNISHED'
              ? furnishingRaw
              : null,
          description: formatted.description,
          ...newDraftContact,
        },
        { draftOnlyIfUnpublished: true },
      )
      if (saved?.listing?.published) {
        return { ...formatted, savedDraft: false }
      }
    } catch (error) {
      await db.$executeRaw`
        UPDATE "Stakeholder"
        SET "listingCopyDayCount" = GREATEST(0, "listingCopyDayCount" - 1)
        WHERE "id" = ${agentId} AND "listingCopyDay" = ${dayKey}
      `.catch(() => {})
      throw error
    }
    formatted.savedDraft = true
  }

  return formatted
}
