import { z } from 'zod'
import postcodesData from '@/data/my-postcodes.json'
import type { AddressMatch } from '@/lib/address-lookup'
import type { PropertyTypeSuggestion } from '@/lib/address-property-type'
import type { MalaysiaGeocodeResult } from '@/lib/my-nearby'

/// Malaysia postcode lookup and optional plug-in Klang Valley condo geocoder.
/// 5-digit postcodes always resolve deterministically offline from Pos Malaysia data.
/// Named condominiums and residences resolve via Google Places API (New) or HERE
/// Geocoding & Search only when configured on the server; otherwise lookup falls back
/// cleanly to offline township/postcode matches without fabricating coordinates.

type CompactPostcodeRecord = {
  c: string
  s: string
  kv?: 1
}

export type MyAddressLookupDeps = {
  env?: Record<string, string | undefined>
  fetcher?: typeof fetch
}

type ProviderCandidate = AddressMatch & {
  lat: number
  lng: number
  isCommercialPoi?: boolean
}

const GOOGLE_RESIDENTIAL_TYPES = new Set([
  'condominium_complex',
  'apartment_building',
  'apartment_complex',
  'housing_complex',
  'residential_area',
])

const GOOGLE_NON_RESIDENTIAL_POI_TYPES = new Set([
  'shopping_mall',
  'department_store',
  'supermarket',
  'grocery_store',
  'restaurant',
  'cafe',
  'coffee_shop',
  'bar',
  'store',
  'convenience_store',
  'movie_theater',
  'gym',
  'parking',
  'gas_station',
  'bank',
  'atm',
  'hospital',
  'pharmacy',
  'hotel',
  'lodging',
])

const EXPLICIT_COMMERCIAL_QUERY_RE =
  /\b(mall|shop|shoplot|shophouse|office|plaza|retail|industrial|business park|factory|warehouse|hotel|restaurant|cafe)\b/i

function rankMalaysiaCandidates(
  query: string,
  candidates: ProviderCandidate[],
): ProviderCandidate[] {
  if (candidates.length <= 1 || EXPLICIT_COMMERCIAL_QUERY_RE.test(query)) {
    return candidates
  }
  return candidates
    .map((candidate, index) => ({ candidate, index }))
    .sort((a, b) => {
      const rankDiff = (a.candidate.isCommercialPoi ? 1 : 0) - (b.candidate.isCommercialPoi ? 1 : 0)
      return rankDiff !== 0 ? rankDiff : a.index - b.index
    })
    .map(({ candidate }) => candidate)
}

const POSTCODES = postcodesData as Record<string, CompactPostcodeRecord>
const POSTCODE_ENTRIES = Object.entries(POSTCODES)

const LOOKUPS_PER_MINUTE = 60
const recent = new Map<string, number[]>()

function allow(stakeholderId: string, now = Date.now()) {
  const within = (recent.get(stakeholderId) ?? []).filter((at) => now - at < 60_000)
  if (within.length >= LOOKUPS_PER_MINUTE) return false
  within.push(now)
  recent.set(stakeholderId, within)
  return true
}

function emptySuggestion(reason: string | null = null): PropertyTypeSuggestion {
  return {
    suggestedPropertyType: null,
    suggestedSubType: null,
    suggestedBedrooms: null,
    suggestedBathrooms: null,
    suggestionReason: reason,
  }
}

export function areaLabel(city: string, state: string): string {
  return city.trim().toLowerCase() === state.trim().toLowerCase()
    ? city.trim()
    : `${city.trim()}, ${state.trim()}`
}

export function classifyMalaysiaPropertyHint(name: string): PropertyTypeSuggestion {
  const clean = name.trim()
  if (!clean) return emptySuggestion()

  // Check strong condo/residence/serviced patterns first (never returns HDB for Malaysia).
  if (
    /\b(condo|condominium|residence|residences|residensi|suites?|soho|sovo|serviced|apartments?|loft)\b/i.test(
      clean,
    )
  ) {
    return {
      suggestedPropertyType: 'PRIVATE_NON_LANDED',
      suggestedSubType: 'CONDO',
      suggestedBedrooms: null,
      suggestedBathrooms: null,
      suggestionReason: 'Condo or serviced residence',
    }
  }

  if (/\b(bungalow|semi-?d|terrace|townhouse|link house|villa)\b/i.test(clean)) {
    return {
      suggestedPropertyType: 'LANDED',
      suggestedSubType: 'LANDED',
      suggestedBedrooms: null,
      suggestedBathrooms: null,
      suggestionReason: 'Landed home',
    }
  }

  if (/\b(shop|shoplot|shophouse|office|plaza|mall|business park|industrial|retail)\b/i.test(clean)) {
    return {
      suggestedPropertyType: 'COMMERCIAL',
      suggestedSubType: 'COMMERCIAL',
      suggestedBedrooms: null,
      suggestedBathrooms: null,
      suggestionReason: 'Commercial property',
    }
  }

  if (/\b(tower|heights|court|park)\b/i.test(clean)) {
    return {
      suggestedPropertyType: 'PRIVATE_NON_LANDED',
      suggestedSubType: 'CONDO',
      suggestedBedrooms: null,
      suggestedBathrooms: null,
      suggestionReason: 'Condo or serviced residence',
    }
  }

  return emptySuggestion()
}

export function searchMalaysiaPostcodesOffline(query: string): AddressMatch[] {
  const trimmed = query.trim()
  if (trimmed.length < 2) return []

  if (/^\d{5}$/.test(trimmed)) {
    const hit = POSTCODES[trimmed]
    if (!hit) return []
    const label = areaLabel(hit.c, hit.s)
    return [
      {
        line1: label,
        postalCode: trimmed,
        building: null,
        ...emptySuggestion(hit.kv === 1 ? `${label} (Klang Valley)` : label),
      },
    ]
  }

  if (/^\d{3,4}$/.test(trimmed)) {
    return POSTCODE_ENTRIES.filter(([code]) => code.startsWith(trimmed))
      .sort(([codeA, a], [codeB, b]) => {
        const kvDiff = (b.kv === 1 ? 1 : 0) - (a.kv === 1 ? 1 : 0)
        return kvDiff !== 0 ? kvDiff : codeA.localeCompare(codeB)
      })
      .slice(0, 10)
      .map(([code, hit]) => {
        const label = areaLabel(hit.c, hit.s)
        return {
          line1: label,
          postalCode: code,
          building: null,
          ...emptySuggestion(hit.kv === 1 ? `${label} (Klang Valley)` : label),
        }
      })
  }

  if (/^\d+$/.test(trimmed) || trimmed.length < 3) {
    return []
  }

  const needle = trimmed.toLowerCase()
  const matched = POSTCODE_ENTRIES.filter(([, hit]) => {
    const city = hit.c.toLowerCase()
    const state = hit.s.toLowerCase()
    return city.includes(needle) || state.includes(needle)
  }).sort(([codeA, a], [codeB, b]) => {
    const aStarts = a.c.toLowerCase().startsWith(needle) || a.s.toLowerCase().startsWith(needle) ? 1 : 0
    const bStarts = b.c.toLowerCase().startsWith(needle) || b.s.toLowerCase().startsWith(needle) ? 1 : 0
    if (aStarts !== bStarts) return bStarts - aStarts
    const kvDiff = (b.kv === 1 ? 1 : 0) - (a.kv === 1 ? 1 : 0)
    if (kvDiff !== 0) return kvDiff
    return codeA.localeCompare(codeB)
  })

  const seenAreas = new Set<string>()
  const out: AddressMatch[] = []
  for (const [code, hit] of matched) {
    const areaKey = `${hit.c.toLowerCase()}|${hit.s.toLowerCase()}`
    if (seenAreas.has(areaKey)) continue
    seenAreas.add(areaKey)
    const label = areaLabel(hit.c, hit.s)
    out.push({
      line1: label,
      postalCode: code,
      building: null,
      ...emptySuggestion(hit.kv === 1 ? `${label} (Klang Valley)` : label),
    })
    if (out.length >= 10) break
  }
  return out
}

function inMalaysiaBounds(lat: number, lng: number): boolean {
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < 0.8 ||
    lat > 7.6 ||
    lng < 99.5 ||
    lng > 119.5
  ) {
    return false
  }
  // Exclude core Singapore island (latitude/longitude window inside the Johor/Sarawak box).
  if (lat >= 1.15 && lat <= 1.445 && lng >= 103.68 && lng <= 104.04) {
    return false
  }
  return true
}

function cleanFormattedLine1(formatted: string, postalCode: string, building: string | null): string {
  const withoutCountry = formatted.replace(/,?\s*Malaysia\s*$/i, '').trim()
  const withoutPostal = withoutCountry
    .replace(new RegExp(`\\b${postalCode}\\b`, 'g'), '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/,\s*,+/g, ',')
    .replace(/^[,\s]+|[,\s]+$/g, '')
    .trim()
  const base = withoutPostal || building || withoutCountry
  if (!building) return base
  if (base.toLowerCase().includes(building.toLowerCase())) return base
  return `${building}, ${base}`
}

async function queryGooglePlaces(
  query: string,
  apiKey: string,
  fetcher: typeof fetch,
): Promise<ProviderCandidate[]> {
  const response = await fetcher('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    signal: AbortSignal.timeout(8_000),
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask':
        'places.displayName,places.formattedAddress,places.addressComponents,places.location,places.primaryType,places.types',
    },
    body: JSON.stringify({
      textQuery: query,
      regionCode: 'MY',
      languageCode: 'en',
      maxResultCount: 6,
      locationBias: {
        circle: {
          center: { latitude: 3.139, longitude: 101.6869 },
          radius: 45_000,
        },
      },
    }),
  })
  if (!response.ok) return []

  const parsed = z
    .object({
      places: z
        .array(
          z.object({
            displayName: z.object({ text: z.string() }).optional(),
            formattedAddress: z.string().optional(),
            addressComponents: z
              .array(
                z.object({
                  longText: z.string().optional(),
                  shortText: z.string().optional(),
                  types: z.array(z.string()).optional(),
                }),
              )
              .optional(),
            location: z
              .object({
                latitude: z.number(),
                longitude: z.number(),
              })
              .optional(),
            primaryType: z.string().optional(),
            types: z.array(z.string()).optional(),
          }),
        )
        .default([]),
    })
    .safeParse(await response.json())
  if (!parsed.success) return []

  const results: ProviderCandidate[] = []
  for (const place of parsed.data.places) {
    const lat = place.location?.latitude
    const lng = place.location?.longitude
    if (typeof lat !== 'number' || typeof lng !== 'number' || !inMalaysiaBounds(lat, lng)) continue

    const formatted = place.formattedAddress?.trim() ?? ''
    if (/,?\s*Singapore\s*$/i.test(formatted)) continue
    const compCountry = place.addressComponents?.find((c) => c.types?.includes('country'))
    if (compCountry?.shortText && compCountry.shortText.toUpperCase() !== 'MY') continue

    const compPostal = place.addressComponents?.find((c) => c.types?.includes('postal_code'))
    const rawPostal = compPostal?.longText ?? compPostal?.shortText ?? /\b(\d{5})\b/.exec(formatted)?.[1] ?? ''
    const postalCode = rawPostal.trim()
    if (!/^\d{5}$/.test(postalCode)) continue

    const building = place.displayName?.text?.trim() || null
    const line1 = cleanFormattedLine1(formatted, postalCode, building)
    if (!line1) continue

    const placeTypes = [place.primaryType, ...(place.types ?? [])].filter(
      (t): t is string => Boolean(t),
    )
    const hasResidentialType = placeTypes.some((t) => GOOGLE_RESIDENTIAL_TYPES.has(t))
    const hasCommercialPoiType =
      !hasResidentialType && placeTypes.some((t) => GOOGLE_NON_RESIDENTIAL_POI_TYPES.has(t))

    let hint = classifyMalaysiaPropertyHint(`${building ?? ''} ${line1}`)
    if (!hint.suggestedPropertyType && hasResidentialType) {
      hint = {
        suggestedPropertyType: 'PRIVATE_NON_LANDED',
        suggestedSubType: 'CONDO',
        suggestedBedrooms: null,
        suggestedBathrooms: null,
        suggestionReason: 'Condo or serviced residence',
      }
    }
    const isCommercialPoi =
      hasCommercialPoiType || (!hasResidentialType && hint.suggestedPropertyType === 'COMMERCIAL')

    results.push({
      line1,
      postalCode,
      building,
      lat,
      lng,
      isCommercialPoi,
      ...hint,
    })
  }
  return results
}

async function queryHereGeocode(
  query: string,
  apiKey: string,
  fetcher: typeof fetch,
): Promise<ProviderCandidate[]> {
  const url = new URL('https://geocode.search.hereapi.com/v1/geocode')
  url.search = new URLSearchParams({
    q: query,
    in: 'countryCode:MYS',
    at: '3.139,101.6869',
    limit: '6',
    apiKey,
  }).toString()
  const response = await fetcher(url, {
    signal: AbortSignal.timeout(8_000),
  })
  if (!response.ok) return []

  const parsed = z
    .object({
      items: z
        .array(
          z.object({
            title: z.string().optional(),
            address: z
              .object({
                label: z.string().optional(),
                street: z.string().optional(),
                houseNumber: z.string().optional(),
                district: z.string().optional(),
                city: z.string().optional(),
                postalCode: z.string().optional(),
                countryCode: z.string().optional(),
              })
              .optional(),
            position: z
              .object({
                lat: z.number(),
                lng: z.number(),
              })
              .optional(),
          }),
        )
        .default([]),
    })
    .safeParse(await response.json())
  if (!parsed.success) return []

  const results: ProviderCandidate[] = []
  for (const item of parsed.data.items) {
    const lat = item.position?.lat
    const lng = item.position?.lng
    if (typeof lat !== 'number' || typeof lng !== 'number' || !inMalaysiaBounds(lat, lng)) continue

    const addrLabel = item.address?.label?.trim() ?? ''
    if (/,?\s*Singapore\s*$/i.test(addrLabel)) continue
    if (item.address?.countryCode && item.address.countryCode.toUpperCase() !== 'MYS') continue

    const rawPostal = item.address?.postalCode?.trim() ?? /\b(\d{5})\b/.exec(addrLabel)?.[1] ?? ''
    if (!/^\d{5}$/.test(rawPostal)) continue

    const title = item.title?.trim() || null
    const street = [item.address?.houseNumber, item.address?.street].filter(Boolean).join(' ').trim()
    const areaParts = [item.address?.district, item.address?.city].filter(Boolean)
    const fallbackLine = [title, street, ...areaParts].filter(Boolean).join(', ')
    const building = title && title.toLowerCase() !== street.toLowerCase() ? title : null
    const line1 = cleanFormattedLine1(addrLabel || fallbackLine, rawPostal, building)
    if (!line1) continue

    const hint = classifyMalaysiaPropertyHint(`${building ?? ''} ${line1}`)
    results.push({
      line1,
      postalCode: rawPostal,
      building,
      lat,
      lng,
      isCommercialPoi: hint.suggestedPropertyType === 'COMMERCIAL',
      ...hint,
    })
  }
  return results
}

async function queryConfiguredProviders(
  query: string,
  deps: MyAddressLookupDeps,
): Promise<ProviderCandidate[]> {
  const env = deps.env ?? process.env
  const fetcher = deps.fetcher ?? fetch
  const googleKey = env.GOOGLE_PLACES_API_KEY?.trim()
  if (googleKey) {
    try {
      const hits = await queryGooglePlaces(query, googleKey, fetcher)
      if (hits.length > 0) return rankMalaysiaCandidates(query, hits)
    } catch {
      // Fall back to HERE or offline postcodes when Google Places fails.
    }
  }
  const hereKey = env.HERE_API_KEY?.trim()
  if (hereKey) {
    try {
      const hits = await queryHereGeocode(query, hereKey, fetcher)
      if (hits.length > 0) return rankMalaysiaCandidates(query, hits)
    } catch {
      // Fall back to offline postcodes when HERE fails.
    }
  }
  return []
}

/// Up to ten Malaysian addresses or postcode area matches.
/// Exact 5-digit postcodes stay offline (zero external API spend); free-text condo
/// queries use Google Places New or HERE when configured, falling back offline cleanly.
export async function searchMalaysiaAddresses(
  stakeholderId: string,
  raw: string,
  deps: MyAddressLookupDeps = {},
): Promise<AddressMatch[]> {
  const query = z.string().trim().min(2).max(80).parse(raw)
  if (!allow(stakeholderId)) throw new Error('Too many address lookups. Try again in a minute.')

  if (/^\d{5}$/.test(query)) {
    return searchMalaysiaPostcodesOffline(query)
  }

  const providerHits = await queryConfiguredProviders(query, deps)
  if (providerHits.length > 0) {
    const deduped = new Map<string, AddressMatch>()
    for (const hit of providerHits) {
      const key = `${hit.line1.toLowerCase()}|${hit.postalCode}`
      if (deduped.has(key)) continue
      deduped.set(key, {
        line1: hit.line1,
        postalCode: hit.postalCode,
        building: hit.building,
        suggestedPropertyType: hit.suggestedPropertyType,
        suggestedSubType: hit.suggestedSubType,
        suggestedBedrooms: hit.suggestedBedrooms,
        suggestedBathrooms: hit.suggestedBathrooms,
        suggestionReason: hit.suggestionReason,
      })
    }
    return [...deduped.values()].slice(0, 10)
  }

  return searchMalaysiaPostcodesOffline(query)
}

/// Resolves a specific Malaysian street/building address to verified coordinates using
/// configured server geocoders. Returns null when only a bare postcode is supplied or
/// no geocoding provider is configured, so listing copy never invents distances.
export async function geocodeMalaysiaAddress(
  input: {
    postalCode?: string | null
    line1?: string | null
  },
  deps: MyAddressLookupDeps = {},
): Promise<MalaysiaGeocodeResult | null> {
  const line1 = input.line1?.trim() ?? ''
  if (line1.length < 3 || /^\d{5}$/.test(line1)) return null

  const env = deps.env ?? process.env
  if (!env.GOOGLE_PLACES_API_KEY?.trim() && !env.HERE_API_KEY?.trim()) {
    return null
  }

  const rawPostal = input.postalCode?.trim() ?? ''
  const hasExactPostal = /^\d{5}$/.test(rawPostal)
  const query = hasExactPostal ? `${line1} ${rawPostal}` : line1

  const candidates = await queryConfiguredProviders(query, deps)
  const match = candidates.find(
    (c) => inMalaysiaBounds(c.lat, c.lng) && (!hasExactPostal || c.postalCode === rawPostal),
  )
  if (!match) return null

  return {
    lat: match.lat,
    lng: match.lng,
    building: match.building,
  }
}
