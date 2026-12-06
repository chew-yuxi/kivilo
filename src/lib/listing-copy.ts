import { z } from 'zod'
import { db } from '@/lib/db'
import { marketingPropertyScope } from '@/lib/marketing-media'
import { propertyLabel } from '@/lib/format'
import { currency } from '@/lib/country'

export const GEMINI_COPY_MODEL = 'gemini-3.5-flash-lite'

const generateInputSchema = z.object({
  listingType: z.enum(['RENT', 'SALE']).optional(),
  askingPrice: z.number().int().positive().nullable().optional(),
  bedrooms: z.number().int().min(0).max(20).nullable().optional(),
  bathrooms: z.number().int().min(0).max(20).nullable().optional(),
  areaSqft: z.number().int().min(100).max(100000).nullable().optional(),
  furnishing: z.string().trim().max(40).nullable().optional(),
  highlights: z.string().trim().max(600).nullable().optional(),
})

export type GeneratedAmenities = {
  mrt: string[]
  schools: string[]
  shopping: string[]
  conveniences: string[]
}

export type GeneratedListingCopy = {
  headline: string
  description: string
  summary: string
  amenities: GeneratedAmenities
}

type RawGeneratedPayload = {
  headline?: unknown
  summary?: unknown
  mrt?: unknown
  schools?: unknown
  shopping?: unknown
  conveniences?: unknown
}

function cleanList(value: unknown, max = 5): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((entry): entry is string => typeof entry === 'string')
    .map((entry) => entry.replace(/\s*\u2014\s*/g, ' - ').replace(/^[-•*]\s*/, '').trim())
    .filter(Boolean)
    .slice(0, max)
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

export function formatGeneratedListingCopy(
  raw: RawGeneratedPayload,
  fallbackHeadline: string,
): GeneratedListingCopy {
  const headline =
    typeof raw.headline === 'string' && raw.headline.trim()
      ? raw.headline.replace(/\s*\u2014\s*/g, ' - ').trim().slice(0, 140)
      : fallbackHeadline
  const summary =
    typeof raw.summary === 'string'
      ? raw.summary.replace(/\s*\u2014\s*/g, ' - ').trim()
      : ''
  const amenities: GeneratedAmenities = {
    mrt: cleanList(raw.mrt, 4),
    schools: cleanList(raw.schools, 5),
    shopping: cleanList(raw.shopping, 4),
    conveniences: cleanList(raw.conveniences, 4),
  }

  const sections: string[] = []
  if (summary) sections.push(summary)
  if (amenities.mrt.length > 0) {
    sections.push(`Nearby MRT / Transit:\n${amenities.mrt.map((x) => `• ${x}`).join('\n')}`)
  }
  if (amenities.schools.length > 0) {
    sections.push(`Schools Nearby:\n${amenities.schools.map((x) => `• ${x}`).join('\n')}`)
  }
  if (amenities.shopping.length > 0) {
    sections.push(`Shopping & Dining:\n${amenities.shopping.map((x) => `• ${x}`).join('\n')}`)
  }
  if (amenities.conveniences.length > 0) {
    sections.push(`Conveniences & Amenities:\n${amenities.conveniences.map((x) => `• ${x}`).join('\n')}`)
  }

  return {
    headline,
    summary,
    amenities,
    description: sections.join('\n\n'),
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
      return 'Condominium / apartment'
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

class GeminiListingHttpError extends Error {
  constructor(readonly status: number) {
    super(`Gemini returned HTTP ${status}`)
  }
}

async function callGeminiListingCopy(prompt: string, useSearch: boolean): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    throw new Error('Listing copy generation is not configured yet')
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_COPY_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`
  const body: Record<string, unknown> = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.35,
      ...(useSearch ? {} : { responseMimeType: 'application/json' }),
    },
  }
  if (useSearch) {
    body.tools = [{ google_search: {} }]
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 20_000)
  let response: Response
  let payload: {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> }
    }>
  }
  try {
    response = await fetch(url, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!response.ok) {
      throw new GeminiListingHttpError(response.status)
    }
    payload = (await response.json()) as typeof payload
  } catch (error) {
    if (error instanceof GeminiListingHttpError) throw error
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Listing copy generation timed out. Please try again.')
    }
    throw error
  } finally {
    clearTimeout(timeout)
  }
  const text = (payload.candidates?.[0]?.content?.parts ?? [])
    .map((part) => part.text ?? '')
    .join('\n')
    .trim()
  if (!text) throw new Error('Gemini returned an empty listing draft')
  return text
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
      listing: {
        select: {
          listingType: true,
          askingPrice: true,
          bedrooms: true,
          bathrooms: true,
          areaSqft: true,
          furnishing: true,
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

  const listingType = input.listingType ?? property.listing?.listingType ?? 'RENT'
  const bedrooms = input.bedrooms ?? property.listing?.bedrooms ?? property.bedrooms
  const bathrooms = input.bathrooms ?? property.listing?.bathrooms ?? property.bathrooms
  const areaSqft =
    input.areaSqft
    ?? property.listing?.areaSqft
    ?? property.areaSqft
    ?? (floorPlanAreaSqm > 0 ? Math.round(floorPlanAreaSqm * 10.7639) : null)
  const askingPrice = input.askingPrice ?? property.listing?.askingPrice ?? null
  const furnishing = furnishingLabel(input.furnishing ?? property.listing?.furnishing)
  const countryName = property.country === 'MY' ? 'Malaysia' : 'Singapore'
  const ccy = currency(property.country)
  const address = propertyLabel(property)

  const specs = [
    propertyTypeLabel(property.type),
    listingType === 'SALE' ? 'For Sale' : 'For Rent',
    bedrooms != null ? `${bedrooms} bedroom` : null,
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

  const prompt = [
    `You are an experienced ${countryName} real estate listing copywriter writing for PropertyGuru, 99.co, PropNex and WhatsApp.`,
    `Property address: ${address}, ${countryName} (Postal code: ${property.postalCode}).`,
    `Unit details: ${specs.join(' · ')}.`,
    floorPlanParts.length > 0 ? `Floor plan layout: ${floorPlanParts.join('; ')}.` : null,
    input.highlights ? `Agent notes to weave in: ${input.highlights}` : null,
    '',
    'Find REAL, accurate nearby landmarks for this exact address/postal code:',
    '- Nearby MRT / LRT / transit stations (include line code and realistic walk time or distance if known)',
    property.country === 'SG'
      ? '- Nearby primary schools (especially within 1-2 km), secondary or international schools'
      : '- Nearby schools and international schools',
    '- Nearby shopping malls, supermarkets, hawker centres or dining clusters',
    '- Nearby parks, medical clinics, expressways, or condo/estate conveniences',
    '',
    'Rules:',
    '- Do NOT invent fake station names or fake distances. Only include real places near this address.',
    '- Do NOT use em dashes. Use plain punctuation.',
    '- Keep copy crisp, warm, and scannable for busy tenants/buyers.',
    '- Return ONLY valid JSON with this exact shape:',
    '{"headline":"short punchy listing headline (max 90 chars)","summary":"2-3 concise sentences highlighting the home and location","mrt":["..."],"schools":["..."],"shopping":["..."],"conveniences":["..."]}',
  ]
    .filter((line) => line !== null)
    .join('\n')

  const fallbackHeadline = `${bedrooms != null ? `${bedrooms}BR ` : ''}${property.line1} (${listingType === 'SALE' ? 'For Sale' : 'For Rent'})`

  let rawText: string
  try {
    rawText = await callGeminiListingCopy(prompt, true)
    return formatGeneratedListingCopy(extractJsonObject(rawText), fallbackHeadline)
  } catch (error) {
    if (error instanceof GeminiListingHttpError && (error.status === 402 || error.status === 429)) {
      throw error
    }
    // Fallback cleanly without search grounding tool if tool call or JSON parse failed
    rawText = await callGeminiListingCopy(prompt, false)
    return formatGeneratedListingCopy(extractJsonObject(rawText), fallbackHeadline)
  }
}
