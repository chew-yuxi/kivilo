import landmarksData from '@/data/my-landmarks.json'
import postcodesData from '@/data/my-postcodes.json'
import { geocodeMalaysiaAddress } from '@/lib/my-address-lookup'
import { distanceMeters, formatDistance, type VerifiedNearbyContext } from '@/lib/sg-nearby'

export type MalaysiaRailKind = 'MRT' | 'LRT' | 'MONORAIL' | 'BRT' | 'KTM' | 'ERL'

export type MalaysiaRailStation = {
  id: string
  n: string
  k: MalaysiaRailKind
  lat: number
  lng: number
}

export type MalaysiaHighwayPoint = {
  n: string
  c: string
  lat: number
  lng: number
}

export type MalaysiaSchoolRecord = {
  n: string
  l: 'INT' | 'UNI'
  lat: number
  lng: number
}

export type MalaysiaPointRecord = {
  n: string
  lat: number
  lng: number
}

export type MalaysiaLandmarksDataset = {
  railStations: MalaysiaRailStation[]
  highways: MalaysiaHighwayPoint[]
  schools: MalaysiaSchoolRecord[]
  malls: MalaysiaPointRecord[]
  hospitals: MalaysiaPointRecord[]
  parks: MalaysiaPointRecord[]
}

export type MalaysiaPostcodeInfo = {
  postcode: string
  city: string
  state: string
  klangValley: boolean
}

export type MalaysiaGeocodeResult = {
  lat: number
  lng: number
  building?: string | null
}

export type MyNearbyDeps = {
  geocode?: (input: {
    postalCode?: string | null
    line1?: string | null
  }) => Promise<MalaysiaGeocodeResult | null>
  dataset?: MalaysiaLandmarksDataset
}

type CompactPostcodeRecord = {
  c: string
  s: string
  kv?: 1
}

const DEFAULT_DATASET = landmarksData as MalaysiaLandmarksDataset
const POSTCODES = postcodesData as Record<string, CompactPostcodeRecord>

const RAIL_KIND_ORDER: Record<MalaysiaRailKind, number> = {
  MRT: 0,
  LRT: 1,
  MONORAIL: 2,
  BRT: 3,
  KTM: 4,
  ERL: 5,
}

const RAIL_KIND_LABEL: Record<MalaysiaRailKind, string> = {
  MRT: 'MRT',
  LRT: 'LRT',
  MONORAIL: 'Monorail',
  BRT: 'BRT',
  KTM: 'KTM',
  ERL: 'ERL',
}

/// Resolves a 5-digit Malaysian postcode to its verified Pos Malaysia city/state record.
export function lookupMalaysiaPostcode(
  postcode: string | null | undefined,
): MalaysiaPostcodeInfo | null {
  const clean = postcode?.trim() ?? ''
  if (!/^\d{5}$/.test(clean)) return null
  const hit = POSTCODES[clean]
  if (!hit) return null
  return {
    postcode: clean,
    city: hit.c,
    state: hit.s,
    klangValley: hit.kv === 1,
  }
}

function emptyMalaysiaContext(
  note: string,
  sources: string[],
): VerifiedNearbyContext {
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
    sources,
    verificationNote: note,
  }
}

/// Resolves verified nearby Klang Valley transit stations (Prasarana Rapid KL rail, KTMB
/// Komuter, ERL), expressways, international schools, universities, malls, medical centers,
/// and parks when exact coordinates are supplied. Never fabricates distances from postcodes.
export async function resolveMalaysiaNearbyLandmarks(
  input: {
    postalCode?: string | null
    line1?: string | null
    coordinates?: { lat: number; lng: number } | null
    building?: string | null
  },
  deps: MyNearbyDeps = {},
): Promise<VerifiedNearbyContext> {
  const dataset = deps.dataset ?? DEFAULT_DATASET
  const postcodeInfo = lookupMalaysiaPostcode(input.postalCode)

  const geocoder = deps.geocode ?? geocodeMalaysiaAddress
  const geo: MalaysiaGeocodeResult | null = input.coordinates
    ? {
        lat: input.coordinates.lat,
        lng: input.coordinates.lng,
        building: input.building ?? null,
      }
    : await geocoder({ postalCode: input.postalCode, line1: input.line1 }).catch(() => null)

  if (!geo || !Number.isFinite(geo.lat) || !Number.isFinite(geo.lng)) {
    const sources = postcodeInfo ? ['Pos Malaysia Postcodes'] : []
    const note = postcodeInfo
      ? `Verified postcode area: ${postcodeInfo.city}, ${postcodeInfo.state}. Add nearby MRT/LRT, expressways, or schools in highlights to include them in the draft.`
      : 'Add nearby MRT/LRT stations, expressways, malls, or schools in highlights to include them in the draft.'
    return emptyMalaysiaContext(note, sources)
  }

  const { lat, lng } = geo
  const building = geo.building ?? null
  const sources = new Set<string>()
  if (postcodeInfo) sources.add('Pos Malaysia Postcodes')

  // 1. Rail transit (Prasarana Rapid KL + KTMB Komuter + ERL), grouped by station name
  const stationsByKey = new Map<
    string,
    {
      name: string
      kinds: Set<MalaysiaRailKind>
      codes: Set<string>
      hasPrasarana: boolean
      hasKtmb: boolean
      hasErl: boolean
      minDist: number
    }
  >()

  for (const st of dataset.railStations) {
    const d = distanceMeters(lat, lng, st.lat, st.lng)
    const key = st.n.trim().toLowerCase()
    if (!key) continue
    let entry = stationsByKey.get(key)
    if (!entry) {
      entry = {
        name: st.n.trim(),
        kinds: new Set(),
        codes: new Set(),
        hasPrasarana: false,
        hasKtmb: false,
        hasErl: false,
        minDist: d,
      }
      stationsByKey.set(key, entry)
    }
    if (d < entry.minDist) entry.minDist = d
    entry.kinds.add(st.k)
    const displayCode = st.k === 'ERL' ? 'ERL' : st.id.toUpperCase()
    entry.codes.add(displayCode)
    if (st.k === 'ERL') entry.codes.add(st.id.toUpperCase())
    if (st.k === 'KTM') entry.hasKtmb = true
    else if (st.k === 'ERL') entry.hasErl = true
    else entry.hasPrasarana = true
  }

  const sortedStations = [...stationsByKey.values()].sort((a, b) => a.minDist - b.minDist)
  let keptStations = sortedStations.filter((st) => st.minDist <= 3500).slice(0, 4)
  if (keptStations.length === 0 && sortedStations[0] && sortedStations[0].minDist <= 5000) {
    keptStations = [sortedStations[0]]
  }

  const mrtLines: string[] = []
  const mrtStationNames: string[] = []
  const mrtCodes: string[] = []
  const allowedDistances: string[] = []

  for (const st of keptStations) {
    const orderedKinds = [...st.kinds].sort((a, b) => RAIL_KIND_ORDER[a] - RAIL_KIND_ORDER[b])
    const kindLabel = orderedKinds.map((k) => RAIL_KIND_LABEL[k]).join('/')
    const displayName = `${st.name} ${kindLabel}`
    const displayCodes = [...st.codes]
      .filter((code) => !/^ERL\d+$/.test(code))
      .sort((a, b) => a.localeCompare(b))
    const codeText = displayCodes.join('/')
    const distLabel = formatDistance(st.minDist)

    mrtStationNames.push(displayName)
    for (const c of st.codes) mrtCodes.push(c)
    allowedDistances.push(distLabel)
    mrtLines.push(`${displayName} (${codeText}), approx. ${distLabel} away`)

    if (st.hasPrasarana) sources.add('Prasarana Rapid KL GTFS')
    if (st.hasKtmb) sources.add('KTMB GTFS')
    if (st.hasErl) sources.add('Klang Valley Landmarks')
  }

  // 2. International schools & universities within 5 km
  const nearbySchools = dataset.schools
    .map((item) => ({ item, dist: distanceMeters(lat, lng, item.lat, item.lng) }))
    .filter((x) => x.dist <= 5000)
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 4)

  const schoolLines: string[] = []
  const schoolNames: string[] = []
  for (const x of nearbySchools) {
    const d = formatDistance(x.dist)
    schoolNames.push(x.item.n)
    allowedDistances.push(d)
    schoolLines.push(`${x.item.n} (${d})`)
  }

  // 3. Malls within 4 km
  const nearbyMalls = dataset.malls
    .map((item) => ({ item, dist: distanceMeters(lat, lng, item.lat, item.lng) }))
    .filter((x) => x.dist <= 4000)
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 4)

  const shoppingLines: string[] = []
  const mallNames: string[] = []
  for (const x of nearbyMalls) {
    const d = formatDistance(x.dist)
    mallNames.push(x.item.n)
    allowedDistances.push(d)
    shoppingLines.push(`${x.item.n} (${d})`)
  }

  // 4. Expressways (<= 3.5 km, deduped by highway code) + hospitals (<= 5 km) + parks (<= 3 km)
  const bestHighwayByCode = new Map<string, { item: MalaysiaHighwayPoint; dist: number }>()
  for (const hw of dataset.highways) {
    const d = distanceMeters(lat, lng, hw.lat, hw.lng)
    if (d > 3500) continue
    const prev = bestHighwayByCode.get(hw.c)
    if (!prev || d < prev.dist) {
      bestHighwayByCode.set(hw.c, { item: hw, dist: d })
    }
  }
  const nearbyHighways = [...bestHighwayByCode.values()]
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 3)

  const nearbyHospitals = dataset.hospitals
    .map((item) => ({ item, dist: distanceMeters(lat, lng, item.lat, item.lng) }))
    .filter((x) => x.dist <= 5000)
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 2)

  const nearbyPark =
    dataset.parks
      .map((item) => ({ item, dist: distanceMeters(lat, lng, item.lat, item.lng) }))
      .filter((x) => x.dist <= 3000)
      .sort((a, b) => a.dist - b.dist)[0] ?? null

  const convenienceLines: string[] = []
  const parkNames: string[] = []
  const civicNames: string[] = []

  const addConvenience = (label: string, dist: number, kind: 'highway' | 'hospital' | 'park') => {
    const d = formatDistance(dist)
    allowedDistances.push(d)
    if (kind === 'park') parkNames.push(label)
    else civicNames.push(label)
    convenienceLines.push(`${label} (${d})`)
  }

  for (const hw of nearbyHighways.slice(0, 2)) {
    addConvenience(hw.item.n, hw.dist, 'highway')
  }
  for (const hosp of nearbyHospitals) {
    if (convenienceLines.length >= 5) break
    addConvenience(hosp.item.n, hosp.dist, 'hospital')
  }
  if (nearbyPark && convenienceLines.length < 5) {
    addConvenience(nearbyPark.item.n, nearbyPark.dist, 'park')
  }
  if (nearbyHighways[2] && convenienceLines.length < 5) {
    addConvenience(nearbyHighways[2].item.n, nearbyHighways[2].dist, 'highway')
  }

  if (
    nearbySchools.length > 0 ||
    nearbyMalls.length > 0 ||
    nearbyHighways.length > 0 ||
    nearbyHospitals.length > 0 ||
    nearbyPark !== null
  ) {
    sources.add('Klang Valley Landmarks')
  }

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
    hawkerNames: [],
    supermarketNames: [],
    parkNames,
    civicNames,
    allowedWalkMinutes: [],
    allowedDistances: [...new Set(allowedDistances)],
    hasPrimaryWithin1Km: false,
    sources: [...sources],
    verificationNote: null,
  }
}
