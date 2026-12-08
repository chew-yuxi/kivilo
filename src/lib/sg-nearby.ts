import { z } from 'zod'
import landmarksData from '@/data/sg-landmarks.json'
import {
  geocodeSingaporeAddress,
  getOneMapAccessToken,
  type GeocodedSingaporeAddress,
} from '@/lib/address-lookup'
import type { GeneratedAmenities } from '@/lib/listing-copy-types'

const ONEMAP = 'https://www.onemap.gov.sg'

export type ExitRecord = { s: string; e: string; lat: number; lng: number }
export type SchoolRecord = { n: string; l: 'P' | 'PS' | 'S' | 'SJ' | 'J'; lat: number; lng: number }
export type PointRecord = { n: string; lat: number; lng: number }
export type SupermarketRecord = { n: string; b?: string; lat: number; lng: number }

export type SingaporeLandmarksDataset = {
  mrtExits: ExitRecord[]
  schools: SchoolRecord[]
  hawkers: PointRecord[]
  malls: PointRecord[]
  supermarkets: SupermarketRecord[]
  parks: PointRecord[]
  hospitals: PointRecord[]
  polyclinics: PointRecord[]
  libraries: PointRecord[]
  communityClubs: PointRecord[]
}

export type OneMapMrtStop = {
  id: string
  name: string
  lat: number
  lon: number
}

export type OneMapWalkRoute = {
  distanceMeters: number
  durationSeconds: number
}

export type VerifiedNearbyContext = {
  verified: boolean
  building: string | null
  coordinates: { lat: number; lng: number } | null
  amenities: GeneratedAmenities
  mrtStationNames: string[]
  mrtCodes: string[]
  schoolNames: string[]
  mallNames: string[]
  hawkerNames: string[]
  supermarketNames: string[]
  parkNames: string[]
  civicNames: string[]
  allowedWalkMinutes: number[]
  allowedDistances: string[]
  hasPrimaryWithin1Km: boolean
  sources: string[]
  verificationNote: string | null
}

export type SgNearbyDeps = {
  geocode?: (input: { postalCode?: string | null; line1?: string | null }) => Promise<GeocodedSingaporeAddress | null>
  getToken?: () => Promise<string>
  fetchNearestMrt?: (lat: number, lng: number, token: string) => Promise<OneMapMrtStop[]>
  fetchWalkRoute?: (
    startLat: number,
    startLng: number,
    endLat: number,
    endLng: number,
    token: string,
  ) => Promise<OneMapWalkRoute | null>
  dataset?: SingaporeLandmarksDataset
}

const DEFAULT_DATASET = landmarksData as SingaporeLandmarksDataset

export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const earthRadiusM = 6_371_000
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return earthRadiusM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 80) return 'under 100 m'
  if (meters < 1000) return `${Math.round(meters / 10) * 10} m`
  return `${(meters / 1000).toFixed(1)} km`
}

function normalizeStationKey(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .replace(/\b(MRT|LRT)\s+STATION$/i, '')
    .trim()
}

function titleCaseStation(rawKey: string): string {
  return rawKey
    .toLowerCase()
    .replace(/(^|[-(/\s])([a-z])/g, (_, sep: string, ch: string) => sep + ch.toUpperCase())
    .replace(/\bSt\.?\s/g, 'St. ')
    .trim()
}

const mrtStopSchema = z.array(
  z.object({
    id: z.string().trim().min(1),
    name: z.string().trim().min(1),
    lat: z.coerce.number().finite(),
    lon: z.coerce.number().finite(),
  }),
)

async function defaultFetchNearestMrt(
  lat: number,
  lng: number,
  token: string,
): Promise<OneMapMrtStop[]> {
  try {
    const url = new URL(`${ONEMAP}/api/public/nearbysvc/getNearestMrtStops`)
    url.search = new URLSearchParams({
      latitude: String(lat),
      longitude: String(lng),
      radius_in_meters: '2000',
    }).toString()
    const res = await fetch(url, {
      headers: { Authorization: token },
      signal: AbortSignal.timeout(6000),
    })
    if (!res.ok) return []
    const parsed = mrtStopSchema.safeParse(await res.json())
    return parsed.success ? parsed.data : []
  } catch {
    return []
  }
}

const routeSchema = z.object({
  route_summary: z
    .object({
      total_distance: z.coerce.number().finite().nonnegative(),
      total_time: z.coerce.number().finite().nonnegative(),
    })
    .optional(),
})

async function defaultFetchWalkRoute(
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number,
  token: string,
): Promise<OneMapWalkRoute | null> {
  try {
    const url = new URL(`${ONEMAP}/api/public/routingsvc/route`)
    url.search = new URLSearchParams({
      start: `${startLat},${startLng}`,
      end: `${endLat},${endLng}`,
      routeType: 'walk',
    }).toString()
    const res = await fetch(url, {
      headers: { Authorization: token },
      signal: AbortSignal.timeout(4500),
    })
    if (!res.ok) return null
    const parsed = routeSchema.safeParse(await res.json())
    if (!parsed.success || !parsed.data.route_summary) return null
    return {
      distanceMeters: parsed.data.route_summary.total_distance,
      durationSeconds: parsed.data.route_summary.total_time,
    }
  } catch {
    return null
  }
}

type GroupedStation = {
  baseKey: string
  displayName: string
  codes: string[]
  isMrt: boolean
  isLrt: boolean
  destLat: number
  destLng: number
  straightDistance: number
}

function groupStations(
  lat: number,
  lng: number,
  stops: OneMapMrtStop[],
  mrtExits: ExitRecord[],
): GroupedStation[] {
  const exitsByStation = new Map<string, ExitRecord[]>()
  for (const exit of mrtExits) {
    const list = exitsByStation.get(exit.s) ?? []
    list.push(exit)
    exitsByStation.set(exit.s, list)
  }

  const map = new Map<
    string,
    {
      codes: Set<string>
      isMrt: boolean
      isLrt: boolean
      stopPoints: Array<{ lat: number; lng: number }>
    }
  >()

  for (const stop of stops) {
    const upperName = stop.name.toUpperCase()
    const isLrt = /\bLRT\b/.test(upperName)
    const isMrt = /\bMRT\b/.test(upperName) || !isLrt
    const baseKey = normalizeStationKey(stop.name)
    if (!baseKey) continue
    let entry = map.get(baseKey)
    if (!entry) {
      entry = { codes: new Set(), isMrt: false, isLrt: false, stopPoints: [] }
      map.set(baseKey, entry)
    }
    entry.codes.add(stop.id.toUpperCase())
    if (isMrt) entry.isMrt = true
    if (isLrt) entry.isLrt = true
    entry.stopPoints.push({ lat: stop.lat, lng: stop.lon })
  }

  const grouped: GroupedStation[] = []
  for (const [baseKey, entry] of map.entries()) {
    const exits = exitsByStation.get(baseKey) ?? []
    const candidates = exits.length > 0 ? exits : entry.stopPoints
    let bestPoint = candidates[0]
    let bestDist = Infinity
    for (const pt of candidates) {
      const d = distanceMeters(lat, lng, pt.lat, pt.lng)
      if (d < bestDist) {
        bestDist = d
        bestPoint = pt
      }
    }
    const sortedCodes = [...entry.codes].sort((a, b) => a.localeCompare(b))
    const suffix = entry.isMrt && entry.isLrt ? 'MRT/LRT' : entry.isMrt ? 'MRT' : 'LRT'
    grouped.push({
      baseKey,
      displayName: `${titleCaseStation(baseKey)} ${suffix}`,
      codes: sortedCodes,
      isMrt: entry.isMrt,
      isLrt: entry.isLrt,
      destLat: bestPoint.lat,
      destLng: bestPoint.lng,
      straightDistance: bestDist,
    })
  }

  grouped.sort((a, b) => a.straightDistance - b.straightDistance)
  return grouped
}

function selectTopStations(grouped: GroupedStation[]): GroupedStation[] {
  if (grouped.length === 0) return []
  const mrtsWithin1200 = grouped.filter((s) => s.isMrt && s.straightDistance <= 1200)
  if (mrtsWithin1200.length >= 3) {
    const nearestMrtDist = mrtsWithin1200[0].straightDistance
    return grouped
      .filter((s) => s.isMrt || s.straightDistance <= Math.min(500, nearestMrtDist))
      .slice(0, 4)
  }
  return grouped.slice(0, 4)
}

function emptyUnverified(note: string): VerifiedNearbyContext {
  return {
    verified: false,
    building: null,
    coordinates: null,
    amenities: {
      mrt: [],
      schools: [],
      shopping: [],
      conveniences: [],
    },
    mrtStationNames: [],
    mrtCodes: [],
    schoolNames: [],
    mallNames: [],
    hawkerNames: [],
    supermarketNames: [],
    parkNames: [],
    civicNames: [],
    allowedWalkMinutes: [],
    allowedDistances: [],
    hasPrimaryWithin1Km: false,
    sources: [],
    verificationNote: note,
  }
}

/// Resolves verified nearby Singapore MRT/LRT stations (with pedestrian walking routes),
/// MOE primary/secondary/JC schools, shopping malls, NEA hawker centres, SFA supermarkets,
/// NParks parks, and healthcare/civic amenities strictly from official datasets and OneMap.
export async function resolveSingaporeNearbyLandmarks(
  input: { postalCode?: string | null; line1?: string | null },
  deps: SgNearbyDeps = {},
): Promise<VerifiedNearbyContext> {
  const geocode = deps.geocode ?? geocodeSingaporeAddress
  const getToken = deps.getToken ?? getOneMapAccessToken
  const fetchNearestMrt = deps.fetchNearestMrt ?? defaultFetchNearestMrt
  const fetchWalkRoute = deps.fetchWalkRoute ?? defaultFetchWalkRoute
  const dataset = deps.dataset ?? DEFAULT_DATASET

  const geo = await geocode({ postalCode: input.postalCode, line1: input.line1 })
  if (!geo) {
    return emptyUnverified(
      'Could not verify this Singapore postal code on OneMap. Check the postal code to auto-fill nearby MRT, schools and amenities.',
    )
  }

  const { lat, lng, building } = geo
  const sources = new Set<string>(['OneMap Search'])

  // 1. MRT / LRT with OneMap pedestrian walking route
  let mrtStops: OneMapMrtStop[] = []
  let token = ''
  try {
    token = await getToken()
    mrtStops = await fetchNearestMrt(lat, lng, token)
    if (mrtStops.length > 0) sources.add('OneMap Transit')
  } catch {
    mrtStops = []
  }

  const groupedStations = selectTopStations(groupStations(lat, lng, mrtStops, dataset.mrtExits))
  const routeResults = await Promise.all(
    groupedStations.map(async (station) => {
      const route = token
        ? await fetchWalkRoute(lat, lng, station.destLat, station.destLng, token)
        : null
      return { station, route }
    }),
  )

  const usedOneMapRouting = routeResults.some((item) => item.route !== null)
  if (usedOneMapRouting) sources.add('OneMap Walking Route')
  if (dataset.mrtExits.length > 0 && groupedStations.length > 0) {
    sources.add('LTA MRT Station Exits')
  }

  type ResolvedTransit = {
    station: GroupedStation
    walkDist: number | null
    walkMinutes: number | null
    effectiveDist: number
  }

  const resolvedTransit: ResolvedTransit[] = routeResults.map(({ station, route }) => {
    if (route && route.distanceMeters > 0) {
      const walkMinutes = Math.max(1, Math.round(route.durationSeconds / 60))
      return {
        station,
        walkDist: route.distanceMeters,
        walkMinutes,
        effectiveDist: route.distanceMeters,
      }
    }
    return {
      station,
      walkDist: null,
      walkMinutes: null,
      effectiveDist: station.straightDistance,
    }
  })

  resolvedTransit.sort((a, b) => a.effectiveDist - b.effectiveDist)

  let keptTransit = resolvedTransit.filter((item) => item.effectiveDist <= 2200)
  if (keptTransit.length === 0 && resolvedTransit[0] && resolvedTransit[0].effectiveDist <= 3500) {
    keptTransit = [resolvedTransit[0]]
  }
  keptTransit = keptTransit.slice(0, 4)

  const mrtLines: string[] = []
  const mrtStationNames: string[] = []
  const mrtCodes: string[] = []
  const allowedWalkMinutes: number[] = []
  const allowedDistances: string[] = []

  for (const item of keptTransit) {
    const codeText = item.station.codes.join('/')
    mrtStationNames.push(item.station.displayName)
    for (const c of item.station.codes) mrtCodes.push(c)

    if (item.walkDist !== null && item.walkMinutes !== null) {
      const distLabel = formatDistance(item.walkDist)
      allowedWalkMinutes.push(item.walkMinutes)
      allowedDistances.push(distLabel)
      mrtLines.push(`${item.station.displayName} (${codeText}), ${item.walkMinutes} min walk (${distLabel})`)
    } else {
      const distLabel = formatDistance(item.station.straightDistance)
      allowedDistances.push(distLabel)
      mrtLines.push(`${item.station.displayName} (${codeText}), approx. ${distLabel} away`)
    }
  }

  // 2. MOE Schools (Primary 1 km / 2 km + close Secondary / JC)
  const primaryNearby = dataset.schools
    .filter((s) => s.l === 'P' || s.l === 'PS')
    .map((s) => ({ school: s, dist: distanceMeters(lat, lng, s.lat, s.lng) }))
    .filter((item) => item.dist <= 1950)
    .sort((a, b) => a.dist - b.dist)

  const bucket1Km = primaryNearby.filter((item) => item.dist <= 950)
  const bucketBorder = primaryNearby.filter((item) => item.dist > 950 && item.dist <= 1050)
  const bucket2Km = primaryNearby.filter((item) => item.dist > 1050 && item.dist <= 1950)

  const selectedPrimary: Array<{
    school: SchoolRecord
    dist: number
    tier: '1km' | 'border' | '2km'
  }> = []

  for (const item of bucket1Km.slice(0, 4)) {
    selectedPrimary.push({ ...item, tier: '1km' })
  }
  if (selectedPrimary.length < 3) {
    for (const item of bucketBorder) {
      if (selectedPrimary.length >= 4) break
      selectedPrimary.push({ ...item, tier: 'border' })
    }
    for (const item of bucket2Km) {
      if (selectedPrimary.length >= 4) break
      selectedPrimary.push({ ...item, tier: '2km' })
    }
  }

  const secondaryNearby = dataset.schools
    .filter((s) => s.l === 'S' || s.l === 'SJ' || s.l === 'J')
    .map((s) => ({ school: s, dist: distanceMeters(lat, lng, s.lat, s.lng) }))
    .filter((item) => item.dist <= 1200)
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 2)

  const schoolLines: string[] = []
  const schoolNames: string[] = []
  let hasPrimaryWithin1Km = false

  for (const item of selectedPrimary) {
    schoolNames.push(item.school.n)
    if (item.tier === '1km') {
      hasPrimaryWithin1Km = true
      const d = formatDistance(item.dist)
      allowedDistances.push(d)
      schoolLines.push(`${item.school.n} (within 1 km, ${d})`)
    } else if (item.tier === 'border') {
      allowedDistances.push('1.0 km')
      schoolLines.push(`${item.school.n} (approx. 1.0 km)`)
    } else {
      const d = formatDistance(item.dist)
      allowedDistances.push(d)
      schoolLines.push(`${item.school.n} (within 2 km, ${d})`)
    }
  }
  for (const item of secondaryNearby) {
    if (schoolLines.length >= 5) break
    schoolNames.push(item.school.n)
    const d = formatDistance(item.dist)
    allowedDistances.push(d)
    schoolLines.push(`${item.school.n} (${d})`)
  }
  if (schoolLines.length > 0) sources.add('MOE Schools')

  // 3. Shopping & Dining (verified malls + active NEA hawker centres)
  const mallsNearby = dataset.malls
    .map((m) => ({ item: m, dist: distanceMeters(lat, lng, m.lat, m.lng) }))
    .filter((x) => x.dist <= 1500)
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 3)

  const hawkersNearby = dataset.hawkers
    .map((h) => ({ item: h, dist: distanceMeters(lat, lng, h.lat, h.lng) }))
    .filter((x) => x.dist <= 1200)
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 2)

  const shoppingLines: string[] = []
  const mallNames: string[] = []
  const hawkerNames: string[] = []

  for (const x of mallsNearby) {
    const d = formatDistance(x.dist)
    mallNames.push(x.item.n)
    allowedDistances.push(d)
    shoppingLines.push(`${x.item.n} (${d})`)
  }
  for (const x of hawkersNearby) {
    const d = formatDistance(x.dist)
    hawkerNames.push(x.item.n)
    allowedDistances.push(d)
    shoppingLines.push(`${x.item.n} (${d})`)
  }
  if (mallsNearby.length > 0) sources.add('OneMap Malls')
  if (hawkersNearby.length > 0) sources.add('NEA Hawker Centres')

  // 4. Conveniences & Amenities (SFA supermarkets + NParks parks + Healthcare / Civic)
  const supermarketsSorted = dataset.supermarkets
    .map((s) => ({ item: s, dist: distanceMeters(lat, lng, s.lat, s.lng) }))
    .filter((x) => x.dist <= 1000)
    .sort((a, b) => a.dist - b.dist)

  const chosenSupermarkets: typeof supermarketsSorted = []
  for (const cand of supermarketsSorted) {
    const duplicate = chosenSupermarkets.some(
      (kept) =>
        kept.item.n === cand.item.n &&
        distanceMeters(kept.item.lat, kept.item.lng, cand.item.lat, cand.item.lng) < 250,
    )
    if (duplicate) continue
    chosenSupermarkets.push(cand)
    if (chosenSupermarkets.length >= 2) break
  }

  const parkNearestByName = new Map<string, { item: PointRecord; dist: number }>()
  for (const p of dataset.parks) {
    const d = distanceMeters(lat, lng, p.lat, p.lng)
    if (d > 1500) continue
    const prev = parkNearestByName.get(p.n)
    if (!prev || d < prev.dist) {
      parkNearestByName.set(p.n, { item: p, dist: d })
    }
  }
  const chosenPark = [...parkNearestByName.values()].sort((a, b) => a.dist - b.dist)[0] ?? null

  const closestOf = (items: PointRecord[], maxDist: number) =>
    items
      .map((item) => ({ item, dist: distanceMeters(lat, lng, item.lat, item.lng) }))
      .filter((x) => x.dist <= maxDist)
      .sort((a, b) => a.dist - b.dist)[0] ?? null

  const civicCandidates = [
    closestOf(dataset.polyclinics, 1500),
    closestOf(dataset.hospitals, 1500),
    closestOf(dataset.libraries, 1500),
    closestOf(dataset.communityClubs, 1500),
  ]
    .filter((x): x is { item: PointRecord; dist: number } => x !== null)
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 2)

  const convenienceLines: string[] = []
  const supermarketNames: string[] = []
  const parkNames: string[] = []
  const civicNames: string[] = []

  for (const x of chosenSupermarkets) {
    const d = formatDistance(x.dist)
    allowedDistances.push(d)
    const label = x.item.b ? `${x.item.n} at ${x.item.b}` : x.item.n
    supermarketNames.push(label)
    convenienceLines.push(`${label} (${d})`)
  }
  if (chosenPark) {
    const d = formatDistance(chosenPark.dist)
    allowedDistances.push(d)
    parkNames.push(chosenPark.item.n)
    convenienceLines.push(`${chosenPark.item.n} (${d})`)
  }
  for (const x of civicCandidates) {
    const d = formatDistance(x.dist)
    allowedDistances.push(d)
    civicNames.push(x.item.n)
    convenienceLines.push(`${x.item.n} (${d})`)
  }
  if (chosenSupermarkets.length > 0) sources.add('SFA Supermarkets')
  if (chosenPark) sources.add('NParks')
  if (civicCandidates.length > 0) sources.add('MOH / NLB / PA')

  return {
    verified: true,
    building,
    coordinates: { lat, lng },
    amenities: {
      mrt: mrtLines,
      schools: schoolLines,
      shopping: shoppingLines,
      conveniences: convenienceLines,
    },
    mrtStationNames,
    mrtCodes: [...new Set(mrtCodes)],
    schoolNames,
    mallNames,
    hawkerNames,
    supermarketNames,
    parkNames,
    civicNames,
    allowedWalkMinutes: [...new Set(allowedWalkMinutes)],
    allowedDistances: [...new Set(allowedDistances)],
    hasPrimaryWithin1Km,
    sources: [...sources],
    verificationNote: null,
  }
}
