import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

/// Builds a compact static Singapore landmarks dataset (`src/data/sg-landmarks.json`)
/// from official data.gov.sg datasets and SLA OneMap APIs/themes so runtime nearby
/// landmark lookups for listing copy are accurate and never rely on LLM memory.
///
/// Sources:
/// 1. LTA MRT Station Exits (GeoJSON): data.gov.sg d_b39d3a0871985372d7e1637193335da5
/// 2. MOE General Information of Schools (CSV): data.gov.sg d_688b934f82c1059ed0a6993d2a829089
/// 3. NEA Hawker Centres (GeoJSON): data.gov.sg d_4a086da0a5553be1d89383cd90d07ecd
/// 4. SFA Supermarket Licences (CSV): data.gov.sg d_11edd0117280c5776651d7891114c88c
/// 5. OneMap Themes: nparks_parks, moh_hospitals, vaccination_polyclinics, libraries, communityclubs
/// 6. OneMap Search-verified Singapore Shopping Malls, Iconic Parks, and Polyclinics
///
/// Run: pnpm tsx scripts/build-sg-landmarks-data.ts

const DATASETS = {
  mrtExits: 'd_b39d3a0871985372d7e1637193335da5',
  schools: 'd_688b934f82c1059ed0a6993d2a829089',
  hawkers: 'd_4a086da0a5553be1d89383cd90d07ecd',
  supermarkets: 'd_11edd0117280c5776651d7891114c88c',
} as const

const ONEMAP = 'https://www.onemap.gov.sg'
const OUT_DIR = resolve(process.cwd(), 'src/data')
const OUT_PATH = resolve(OUT_DIR, 'sg-landmarks.json')

const CURATED_MALL_NAMES = [
  // Orchard & Central
  'ION Orchard',
  'Ngee Ann City',
  'Paragon',
  'Scotts Square',
  'Shaw House',
  'Wheelock Place',
  'Wisma Atria',
  'Forum The Shopping Mall',
  'Tanglin Mall',
  'Palais Renaissance',
  'Orchard Central',
  'Orchard Gateway',
  '313@somerset',
  'Plaza Singapura',
  'The Cathay',
  'Great World',
  'Valley Point',
  'Tiong Bahru Plaza',
  "People's Park Complex",
  'Chinatown Point',
  '100 AM',
  'Guoco Tower',
  'Capitol Singapore',
  'Raffles City',
  'Funan',
  'Clarke Quay Central',
  'Marina Square',
  'Suntec City',
  'Millenia Walk',
  'The Shoppes at Marina Bay Sands',
  'Bugis Junction',
  'Bugis+',
  'Duo Galleria',
  'City Square Mall',
  'Mustafa Centre',
  'Aperia Mall',
  'Kallang Wave Mall',
  'Velocity @ Novena Square',
  'United Square',
  'Square 2',
  'Zhongshan Mall',
  'Balestier Plaza',
  'Shaw Plaza',
  'NEX',
  'Junction 8',
  'Thomson Plaza',
  'The Woodleigh Mall',
  'The Poiz Centre',
  'MacPherson Mall',
  // East
  'Parkway Parade',
  'i12 Katong',
  'Katong Square',
  'Katong V',
  'PLQ Mall',
  'Paya Lebar Square',
  'SingPost Centre',
  'KINEX',
  'Bedok Mall',
  'Djitsun Mall Bedok',
  'Tampines Mall',
  'Tampines 1',
  'Century Square',
  'Our Tampines Hub',
  'Eastpoint Mall',
  'Changi City Point',
  'Jewel Changi Airport',
  'White Sands',
  'Pasir Ris Mall',
  'Downtown East',
  'Elias Mall',
  'Loyang Point',
  // North-East
  'Waterway Point',
  'Oasis Terraces',
  'Northshore Plaza I',
  'Northshore Plaza II',
  'Punggol Coast Mall',
  'Compass One',
  'Rivervale Mall',
  'Rivervale Plaza',
  'Sengkang Grand Mall',
  'The Seletar Mall',
  'Greenwich V',
  'Hougang Mall',
  'Hougang 1',
  'Heartland Mall',
  'myVillage at Serangoon Garden',
  // North
  'AMK Hub',
  'Northpoint City',
  'Junction Nine',
  'Wisteria Mall',
  'Canberra Plaza',
  'Sembawang Shopping Centre',
  'Sun Plaza',
  'Causeway Point',
  'Civic Plaza',
  'Vista Point',
  'Admiralty Place',
  'Kampung Admiralty',
  'Marsiling Mall',
  // West & Bukit Timah
  'VivoCity',
  'HarbourFront Centre',
  'Alexandra Central',
  'Queensway Shopping Centre',
  'Anchorpoint',
  'Alexandra Retail Centre',
  'Rochester Mall',
  'The Star Vista',
  'One Holland Village',
  'Holland Road Shopping Centre',
  'The Clementi Mall',
  '321 Clementi',
  'West Coast Plaza',
  'NEWest',
  'Jem',
  'Westgate',
  'IMM',
  'Jurong Point',
  'Boon Lay Shopping Centre',
  'Pioneer Mall',
  'West Mall',
  'Bukit Timah Plaza',
  'Beauty World Centre',
  'Bukit Timah Shopping Centre',
  'The Rail Mall',
  'HillV2',
  'Junction 10',
  'Hillion Mall',
  'Bukit Panjang Plaza',
  'Fajar Shopping Centre',
  'Lot One',
  'Limbang Shopping Centre',
  'Yew Tee Point',
  'Yew Tee Square',
  'Le Quest',
]

const SUPPLEMENTAL_POLYCLINICS = [
  'Ang Mo Kio Polyclinic',
  'Bedok Polyclinic',
  'Bukit Merah Polyclinic',
  'Choa Chu Kang Polyclinic',
  'Clementi Polyclinic',
  'Hougang Polyclinic',
  'Jurong Polyclinic',
  'Khatib Polyclinic',
  'Marine Parade Polyclinic',
  'Outram Polyclinic',
  'Pasir Ris Polyclinic',
  'Queenstown Polyclinic',
  'Sembawang Polyclinic',
  'Sengkang Polyclinic',
  'Serangoon Polyclinic',
  'Tampines North Polyclinic',
  'Toa Payoh Polyclinic',
  'Yishun Polyclinic',
]

const ICONIC_PARKS = [
  'Singapore Botanic Gardens',
  'Gardens by the Bay',
  'Jurong Lake Gardens',
]

function loadOneMapEnv() {
  for (const filename of ['.env.local', '.env', '.env.deploy']) {
    const full = resolve(process.cwd(), filename)
    if (!existsSync(full)) continue
    const content = readFileSync(full, 'utf8')
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim()
      if (!line || line.startsWith('#')) continue
      const eq = line.indexOf('=')
      if (eq <= 0) continue
      const key = line.slice(0, eq).trim()
      if (key !== 'ONEMAP_EMAIL' && key !== 'ONEMAP_PASSWORD') continue
      if (process.env[key]) continue
      const val = line.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '')
      if (val) process.env[key] = val
    }
  }
}

async function getOneMapToken(): Promise<string> {
  loadOneMapEnv()
  const email = process.env.ONEMAP_EMAIL
  const password = process.env.ONEMAP_PASSWORD
  if (!email || !password) {
    throw new Error('ONEMAP_EMAIL and ONEMAP_PASSWORD are required to build sg-landmarks.json')
  }
  const res = await fetch(`${ONEMAP}/api/auth/post/getToken`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
    signal: AbortSignal.timeout(15_000),
  })
  if (!res.ok) throw new Error(`OneMap login failed with ${res.status}`)
  const body = (await res.json()) as { access_token?: string }
  if (!body.access_token) throw new Error('OneMap returned no access_token')
  return body.access_token
}

async function downloadDatasetText(datasetId: string): Promise<string> {
  const pollUrl = `https://api-open.data.gov.sg/v1/public/api/datasets/${datasetId}/poll-download`
  for (let attempt = 0; attempt < 10; attempt++) {
    const pollRes = await fetch(pollUrl, { signal: AbortSignal.timeout(30_000) })
    if (pollRes.status === 429) {
      await new Promise((r) => setTimeout(r, 4000 * (attempt + 1)))
      continue
    }
    if (!pollRes.ok) throw new Error(`data.gov.sg poll failed for ${datasetId}: ${pollRes.status}`)
    const body = (await pollRes.json()) as { data?: { url?: string } }
    if (body.data?.url) {
      const fileRes = await fetch(body.data.url, { signal: AbortSignal.timeout(120_000) })
      if (!fileRes.ok) throw new Error(`Download failed for ${datasetId}: ${fileRes.status}`)
      return fileRes.text()
    }
    await new Promise((r) => setTimeout(r, 2500))
  }
  throw new Error(`Timed out polling dataset ${datasetId}`)
}

function parseCsvLine(line: string): string[] {
  const fields: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        current += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      fields.push(current)
      current = ''
    } else {
      current += ch
    }
  }
  fields.push(current)
  return fields
}

const UPPERCASE_WORDS = new Set([
  'CHIJ',
  'ACS',
  'SJI',
  'JC',
  'NUS',
  'SOTA',
  'MGS',
  'SCGS',
  'RGS',
  'PLMGS',
  'KCPSS',
  'MRT',
  'LRT',
  'CC',
  'KK',
  'SGH',
  'NUH',
  'CGH',
  'KTPH',
  'TTSH',
  'IMH',
  'NTFGH',
  'SKH',
  'WH',
  'AMK',
  'CCK',
  'BTO',
  'PSA',
  'PLQ',
  'NEX',
  'JEM',
  'IMM',
  'II',
  'III',
  'IV',
  'I',
])

const LOWERCASE_WORDS = new Set(['of', 'the', 'and', 'for', 'in', 'on', 'at', 'by', 'to'])

function cleanName(raw: string): string {
  const normalized = raw
    .replace(/\u2014|\u2013/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
  const words = normalized.split(' ')
  const joined = words
    .map((word, idx) => {
      if (!word) return ''
      if (word.includes('@') || (/[a-z]/.test(word) && /[A-Z]/.test(word))) return word
      const stripped = word.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
      if (UPPERCASE_WORDS.has(stripped)) {
        return word.toUpperCase()
      }
      if (idx > 0 && LOWERCASE_WORDS.has(word.toLowerCase())) {
        return word.toLowerCase()
      }
      return word
        .toLowerCase()
        .replace(/(^|[-(/])([a-z])/g, (_, sep: string, ch: string) => sep + ch.toUpperCase())
    })
    .join(' ')
    .replace(/\bSt\.?\s/g, 'St. ')
    .replace(/,\s*the$/i, '')
    .trim()
  // If original had ", the" at the end (e.g., "GREENWICH, THE"), restore leading "The"
  if (/,\s*the$/i.test(normalized) && !/^the\s+/i.test(joined)) {
    return `The ${joined}`
  }
  return joined.replace(/^the\s+/i, 'The ')
}

function cleanBuildingName(raw: string): string | null {
  let text = raw.replace(/\s+/g, ' ').trim()
  if (!text || /^na$/i.test(text) || /^nil$/i.test(text)) return null
  if (/\b(MULTI|MUTLI)\s+STOREY\s+CAR\s*PARK\b/i.test(text)) return null
  if (/\bAREA OFFICE\b/i.test(text)) return null

  // Strip unit prefixes like "#B1-12/13/14", "#01-09 & #01-16", "#B1-35/36 AND 02", "02-3531"
  text = text
    .replace(/^(?:#[A-Z0-9-]+(?:\/[A-Z0-9-]+)*|\d{2}-\d{2,})(?:\s*(?:&|,|AND)\s*(?:#?[A-Z0-9-]+(?:\/[A-Z0-9-]+)*))*\s*/i, '')
    .replace(/^PSA\s+BLDG,?\s+/i, '')
    .trim()

  if (!text || !/[A-Za-z]{3,}/.test(text)) return null
  if (/\bBCH@\d+\b/i.test(text)) return null
  return cleanName(text)
}

function round5(n: number): number {
  return Math.round(n * 100_000) / 100_000
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

type OneMapResult = {
  BLK_NO: string
  ROAD_NAME: string
  BUILDING: string
  POSTAL: string
  LATITUDE: string
  LONGITUDE: string
}

async function oneMapSearch(token: string, query: string): Promise<OneMapResult[]> {
  const url = new URL(`${ONEMAP}/api/common/elastic/search`)
  url.search = new URLSearchParams({
    searchVal: query,
    returnGeom: 'Y',
    getAddrDetails: 'Y',
    pageNum: '1',
  }).toString()
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(url, {
      headers: { Authorization: token },
      signal: AbortSignal.timeout(10_000),
    })
    if (res.status === 429 || res.status >= 500) {
      await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)))
      continue
    }
    if (!res.ok) throw new Error(`OneMap search failed (${res.status}) for "${query}"`)
    const body = (await res.json()) as { results?: OneMapResult[] }
    return body.results ?? []
  }
  throw new Error(`OneMap search failed after retries for "${query}"`)
}

async function mapConcurrent<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  async function worker() {
    while (true) {
      const idx = next++
      if (idx >= items.length) break
      results[idx] = await fn(items[idx], idx)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()))
  return results
}

function normalizeStationKey(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .replace(/\b(MRT|LRT)\s+STATION$/i, '')
    .trim()
}

type ExitEntry = { s: string; e: string; lat: number; lng: number }
type SchoolEntry = { n: string; l: 'P' | 'PS' | 'S' | 'SJ' | 'J'; lat: number; lng: number }
type PointEntry = { n: string; lat: number; lng: number }
type SupermarketEntry = { n: string; b?: string; lat: number; lng: number }

async function buildMrtExits(): Promise<ExitEntry[]> {
  console.log('Fetching LTA MRT/LRT Station Exits...')
  const geo = JSON.parse(await downloadDatasetText(DATASETS.mrtExits)) as {
    features: Array<{
      geometry?: { type: string; coordinates: [number, number] }
      properties?: { STATION_NA?: string; EXIT_CODE?: string }
    }>
  }
  const exits: ExitEntry[] = []
  const seen = new Set<string>()
  for (const f of geo.features ?? []) {
    const coords = f.geometry?.coordinates
    const rawStation = f.properties?.STATION_NA?.trim()
    const exitCode = f.properties?.EXIT_CODE?.trim() ?? ''
    if (!coords || coords.length < 2 || !rawStation) continue
    const [lng, lat] = coords
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue
    const s = normalizeStationKey(rawStation)
    const e = cleanName(exitCode.replace(/^EXIT\s+/i, 'Exit '))
    const key = `${s}|${e}|${round5(lat)}|${round5(lng)}`
    if (seen.has(key)) continue
    seen.add(key)
    exits.push({ s, e, lat: round5(lat), lng: round5(lng) })
  }
  console.log(`  MRT exits: ${exits.length}`)
  return exits
}

function mapSchoolLevel(raw: string): SchoolEntry['l'] | null {
  const lvl = raw.trim().toUpperCase()
  if (lvl === 'PRIMARY') return 'P'
  if (lvl === 'MIXED LEVEL (P1-S4)') return 'PS'
  if (lvl.startsWith('SECONDARY')) return 'S'
  if (lvl.startsWith('MIXED LEVEL')) return 'SJ'
  if (lvl === 'JUNIOR COLLEGE' || lvl === 'CENTRALISED INSTITUTE') return 'J'
  return null
}

async function buildSchools(token: string): Promise<SchoolEntry[]> {
  console.log('Fetching MOE General Information of Schools...')
  const csv = await downloadDatasetText(DATASETS.schools)
  const lines = csv.split(/\r?\n/).filter((l) => l.trim().length > 0)
  const hdr = parseCsvLine(lines[0])
  const idx = (col: string) => hdr.indexOf(col)
  const rawRows: Array<{ name: string; postal: string; level: SchoolEntry['l'] }> = []
  for (const line of lines.slice(1)) {
    const row = parseCsvLine(line)
    const name = row[idx('school_name')]?.trim()
    const rawPostal = row[idx('postal_code')]?.trim() ?? ''
    const postal = /^\d{1,6}$/.test(rawPostal) ? rawPostal.padStart(6, '0') : ''
    const level = mapSchoolLevel(row[idx('mainlevel_code')] ?? '')
    if (!name || !level) continue
    rawRows.push({ name: cleanName(name), postal, level })
  }

  const schools: SchoolEntry[] = []
  await mapConcurrent(rawRows, 4, async (item) => {
    let match: OneMapResult | undefined
    if (/^\d{6}$/.test(item.postal)) {
      const results = await oneMapSearch(token, item.postal)
      match = results.find((r) => r.POSTAL === item.postal) ?? results[0]
    }
    if (!match) {
      const results = await oneMapSearch(token, item.name)
      match = results[0]
    }
    const lat = Number(match?.LATITUDE)
    const lng = Number(match?.LONGITUDE)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return
    schools.push({ n: item.name, l: item.level, lat: round5(lat), lng: round5(lng) })
  })
  schools.sort((a, b) => a.n.localeCompare(b.n))
  console.log(`  Schools geocoded: ${schools.length} of ${rawRows.length}`)
  return schools
}

async function buildHawkers(): Promise<PointEntry[]> {
  console.log('Fetching NEA Hawker Centres...')
  const geo = JSON.parse(await downloadDatasetText(DATASETS.hawkers)) as {
    features: Array<{
      geometry?: { type: string; coordinates: [number, number] }
      properties?: { NAME?: string; STATUS?: string; ADDRESSBUILDINGNAME?: string }
    }>
  }
  const hawkers: PointEntry[] = []
  const seen = new Set<string>()
  for (const f of geo.features ?? []) {
    const status = (f.properties?.STATUS ?? '').toLowerCase()
    if (status.includes('under construction') || status.includes('closed') || status.includes('demolished')) {
      continue
    }
    const coords = f.geometry?.coordinates
    const rawName = f.properties?.NAME?.trim() || f.properties?.ADDRESSBUILDINGNAME?.trim()
    if (!coords || coords.length < 2 || !rawName) continue
    const [lng, lat] = coords
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue
    const n = cleanName(rawName)
    const key = n.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    hawkers.push({ n, lat: round5(lat), lng: round5(lng) })
  }
  hawkers.sort((a, b) => a.n.localeCompare(b.n))
  console.log(`  Hawker centres: ${hawkers.length}`)
  return hawkers
}

function detectSupermarketBrand(licenseeRaw: string): string | null {
  const upper = licenseeRaw.toUpperCase()
  if (upper.includes('FAIRPRICE') || upper.includes('NTUC')) return 'NTUC FairPrice'
  if (upper.includes('COLD STORAGE') || upper.includes('CS FRESH') || upper.includes('JASON')) return 'Cold Storage'
  if (upper.includes('SHENG SIONG')) return 'Sheng Siong'
  if (upper.includes('GIANT') || upper.includes('GCH')) return 'Giant'
  if (upper.includes('PRIME SUPERMARKET')) return 'Prime Supermarket'
  if (upper.includes('DON DON DONKI') || upper.includes('PAN PACIFIC RETAIL')) return 'Don Don Donki'
  if (upper.includes('MEIDI-YA') || upper.includes('MEIDI YA')) return 'Meidi-Ya'
  if (upper.includes('LITTLE FARMS')) return 'Little Farms'
  if (upper.includes('U STARS')) return 'U Stars Supermarket'
  if (upper.includes('HAO MART') || upper.includes('HAO CORP')) return 'Hao Mart'
  if (upper.includes('SCARLETT')) return 'Scarlett Supermarket'
  return null
}

const MALL_BUILDING_RE =
  /\b(MALL|SHOPPING|PLAZA|SQUARE|CENTRE|CENTER|POINT|HUB|GALLERIA|NEX|JEM|IMM|VIVOCITY|PARAGON|ION|FUNAN|KINEX|JUNCTION|VILLAGE|TERRACES|CITY|STAR VISTA)\b/i
const NON_MALL_BUILDING_RE =
  /\b(CAR PARK|CARPARK|HDB|LODGE|MARKET|FOOD CENTRE|HAWKER|CLINIC|DORMITORY|FACTORY|INDUSTRIAL|WAREHOUSE|WORKERS|BLOCK)\b/i

async function buildSupermarketsAndCandidateMalls(token: string): Promise<{
  supermarkets: SupermarketEntry[]
  discoveredMalls: Map<string, string>
}> {
  console.log('Fetching SFA Supermarket Licences...')
  const csv = await downloadDatasetText(DATASETS.supermarkets)
  const lines = csv.split(/\r?\n/).filter((l) => l.trim().length > 0)
  const hdr = parseCsvLine(lines[0])
  const idx = (col: string) => hdr.indexOf(col)

  const uniqueRows = new Map<string, { brand: string; building: string | null; postal: string }>()
  const discoveredMalls = new Map<string, string>()

  for (const line of lines.slice(1)) {
    const row = parseCsvLine(line)
    const postal = (row[idx('postal_code')] ?? '').trim().padStart(6, '0')
    if (!/^\d{6}$/.test(postal)) continue
    const building = cleanBuildingName(row[idx('building_name')] ?? '')
    if (building && MALL_BUILDING_RE.test(building) && !NON_MALL_BUILDING_RE.test(building)) {
      if (!discoveredMalls.has(postal)) {
        discoveredMalls.set(postal, building)
      }
    }
    const brand = detectSupermarketBrand(row[idx('licensee_name')] ?? '')
    if (!brand) continue
    const key = `${brand}|${postal}`
    if (!uniqueRows.has(key)) {
      uniqueRows.set(key, { brand, building, postal })
    }
  }

  const postalCoords = new Map<string, { lat: number; lng: number }>()
  const uniquePostals = [...new Set([...uniqueRows.values()].map((r) => r.postal))]
  await mapConcurrent(uniquePostals, 4, async (postal) => {
    const results = await oneMapSearch(token, postal)
    const exact = results.find((r) => r.POSTAL === postal) ?? results[0]
    const lat = Number(exact?.LATITUDE)
    const lng = Number(exact?.LONGITUDE)
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      postalCoords.set(postal, { lat: round5(lat), lng: round5(lng) })
    }
  })

  const supermarkets: SupermarketEntry[] = []
  for (const item of uniqueRows.values()) {
    const coords = postalCoords.get(item.postal)
    if (!coords) continue
    supermarkets.push({
      n: item.brand,
      ...(item.building ? { b: item.building } : {}),
      lat: coords.lat,
      lng: coords.lng,
    })
  }
  supermarkets.sort((a, b) => a.n.localeCompare(b.n))
  console.log(`  Supermarkets: ${supermarkets.length} across ${postalCoords.size} postals`)
  return { supermarkets, discoveredMalls }
}

async function buildMalls(
  token: string,
  discoveredMalls: Map<string, string>,
): Promise<PointEntry[]> {
  console.log('Verifying Singapore shopping malls via OneMap Search...')
  const malls: PointEntry[] = []
  const seenName = new Set<string>()

  await mapConcurrent(CURATED_MALL_NAMES, 4, async (name) => {
    const results = await oneMapSearch(token, name)
    const normalizedTarget = name.toLowerCase().replace(/[^a-z0-9]+/g, '')
    const match = results.find((r) => {
      const b = (r.BUILDING || '').toLowerCase().replace(/[^a-z0-9]+/g, '')
      return b && (b.includes(normalizedTarget) || normalizedTarget.includes(b)) && /^\d{6}$/.test(r.POSTAL)
    })
    if (!match) return
    const lat = Number(match.LATITUDE)
    const lng = Number(match.LONGITUDE)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return
    const key = name.toLowerCase()
    if (!seenName.has(key)) {
      seenName.add(key)
      malls.push({ n: name, lat: round5(lat), lng: round5(lng) })
    }
  })

  const discoveredEntries = [...discoveredMalls.entries()]
  await mapConcurrent(discoveredEntries, 4, async ([postal, name]) => {
    const key = name.toLowerCase()
    if (seenName.has(key)) return
    const results = await oneMapSearch(token, postal)
    const exact = results.find((r) => r.POSTAL === postal) ?? results[0]
    const lat = Number(exact?.LATITUDE)
    const lng = Number(exact?.LONGITUDE)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return
    const normNew = key.replace(/[^a-z0-9]/g, '')
    const alreadyClose = malls.some((m) => {
      if (haversineMeters(m.lat, m.lng, lat, lng) >= 200) return false
      const normExisting = m.n.toLowerCase().replace(/[^a-z0-9]/g, '')
      return normExisting.includes(normNew) || normNew.includes(normExisting)
    })
    if (!alreadyClose && !seenName.has(key)) {
      seenName.add(key)
      malls.push({ n: name, lat: round5(lat), lng: round5(lng) })
    }
  })

  malls.sort((a, b) => a.n.localeCompare(b.n))
  console.log(`  Verified malls: ${malls.length}`)
  return malls
}

async function retrieveOneMapTheme(
  token: string,
  queryName: string,
): Promise<Array<Record<string, unknown>>> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(
      `${ONEMAP}/api/public/themesvc/retrieveTheme?queryName=${encodeURIComponent(queryName)}`,
      {
        headers: { Authorization: token },
        signal: AbortSignal.timeout(20_000),
      },
    )
    if (res.status === 429 || res.status >= 500) {
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)))
      continue
    }
    if (!res.ok) throw new Error(`OneMap retrieveTheme failed (${res.status}) for ${queryName}`)
    const body = (await res.json()) as { SrchResults?: Array<Record<string, unknown>> }
    return (body.SrchResults ?? []).slice(1)
  }
  throw new Error(`OneMap retrieveTheme timed out for ${queryName}`)
}

function parsePointLatLng(row: Record<string, unknown>): { lat: number; lng: number } | null {
  const raw = typeof row.LatLng === 'string' ? row.LatLng : ''
  const parts = raw.split(',').map((s) => Number(s.trim()))
  if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
    return { lat: parts[0], lng: parts[1] }
  }
  return null
}

function ringCentroidAndApproxAreaSqm(ring: number[][]): { lat: number; lng: number; areaSqm: number } | null {
  if (ring.length < 3) return null
  let sumLng = 0
  let sumLat = 0
  let count = 0
  let twiceArea = 0
  for (let i = 0; i < ring.length; i++) {
    const [lng1, lat1] = ring[i]
    const [lng2, lat2] = ring[(i + 1) % ring.length]
    if (!Number.isFinite(lat1) || !Number.isFinite(lng1)) continue
    sumLng += lng1
    sumLat += lat1
    count++
    if (Number.isFinite(lat2) && Number.isFinite(lng2)) {
      twiceArea += lng1 * lat2 - lng2 * lat1
    }
  }
  if (count === 0) return null
  const areaSqm = Math.abs(twiceArea * 0.5) * 111_320 * 111_320
  return { lat: sumLat / count, lng: sumLng / count, areaSqm }
}

function normalizeParkName(raw: string): string {
  const cleaned = raw
    .replace(/\bEAST COAST PARK AREA\s+[A-Z0-9]+\b/i, 'East Coast Park')
    .replace(/\bWEST COAST PARK AREA\s+[A-Z0-9]+\b/i, 'West Coast Park')
    .replace(/\bBISHAN-ANG MO KIO PARK\s*\([^)]+\)/i, 'Bishan-Ang Mo Kio Park')
    .replace(/\s*\(INTERIM BOUNDARY\)\s*/i, '')
    .replace(/\bPK\b/gi, 'Park')
    .replace(/\bGDN\b/gi, 'Garden')
    .replace(/\bGDNS\b/gi, 'Gardens')
  return cleanName(cleaned)
}

async function buildParks(token: string): Promise<PointEntry[]> {
  console.log('Fetching NParks parks theme...')
  const rows = await retrieveOneMapTheme(token, 'nparks_parks')
  const kept: PointEntry[] = []
  const byName = new Map<string, Array<{ lat: number; lng: number }>>()

  for (const row of rows) {
    const rawName = String(row.NAME ?? '').trim()
    if (!rawName) continue
    if (/\b(PG|PLAYGROUND|OPEN SPACE|FITNESS CORNER|LINKWAY|PARKING|CAR PARK)\b/i.test(rawName)) {
      continue
    }
    if (!/\b(PARK|PK|GARDEN|GARDENS|GDN|GDNS|RESERVE|RESERVOIR|BOTANIC|PROMENADE|WATERWAY|COAST|BOARDWALK|GREEN|FOREST|WOODS|SWAMP|BEACH|HERITAGE TRAIL)\b/i.test(rawName)) {
      continue
    }
    let parsed: unknown = row.LatLng
    if (typeof parsed === 'string') {
      try {
        parsed = JSON.parse(parsed)
      } catch {
        continue
      }
    }
    if (!Array.isArray(parsed) || parsed.length === 0) continue
    const ring: number[][] = Array.isArray(parsed[0]) && typeof parsed[0][0] === 'number'
      ? (parsed as number[][])
      : Array.isArray(parsed[0]) && Array.isArray(parsed[0][0])
        ? (parsed[0] as number[][])
        : []
    const geom = ringCentroidAndApproxAreaSqm(ring)
    if (!geom || geom.areaSqm < 4000) continue

    const name = normalizeParkName(rawName)
    const existing = byName.get(name) ?? []
    const tooClose = existing.some((p) => haversineMeters(p.lat, p.lng, geom.lat, geom.lng) < 450)
    if (!tooClose) {
      const pt = { lat: round5(geom.lat), lng: round5(geom.lng) }
      existing.push(pt)
      byName.set(name, existing)
      kept.push({ n: name, lat: pt.lat, lng: pt.lng })
    }
  }

  for (const name of ICONIC_PARKS) {
    if (byName.has(name)) continue
    const results = await oneMapSearch(token, name)
    const match = results.find((r) => Number.isFinite(Number(r.LATITUDE)) && Number.isFinite(Number(r.LONGITUDE)))
    if (match) {
      kept.push({
        n: name,
        lat: round5(Number(match.LATITUDE)),
        lng: round5(Number(match.LONGITUDE)),
      })
    }
  }

  kept.sort((a, b) => a.n.localeCompare(b.n))
  console.log(`  Parks: ${kept.length} segments (${byName.size} NParks names + iconic parks)`)
  return kept
}

async function buildSimpleTheme(
  token: string,
  queryName: string,
  transformName?: (raw: string) => string | null,
): Promise<PointEntry[]> {
  await new Promise((r) => setTimeout(r, 800))
  const rows = await retrieveOneMapTheme(token, queryName)
  const items: PointEntry[] = []
  const seen = new Set<string>()
  for (const row of rows) {
    const rawName = String(row.NAME ?? '').trim()
    if (!rawName) continue
    const transformed = transformName ? transformName(rawName) : rawName
    if (!transformed) continue
    const pt = parsePointLatLng(row)
    if (!pt) continue
    const n = cleanName(transformed)
    const key = n.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    items.push({ n, lat: round5(pt.lat), lng: round5(pt.lng) })
  }
  items.sort((a, b) => a.n.localeCompare(b.n))
  console.log(`  Theme ${queryName}: ${items.length}`)
  return items
}

async function buildPolyclinics(token: string): Promise<PointEntry[]> {
  const base = await buildSimpleTheme(token, 'vaccination_polyclinics')
  const seen = new Set(base.map((p) => p.n.toLowerCase()))
  await mapConcurrent(SUPPLEMENTAL_POLYCLINICS, 3, async (name) => {
    if (seen.has(name.toLowerCase())) return
    const results = await oneMapSearch(token, name)
    const target = name.toLowerCase().replace(/[^a-z0-9]/g, '')
    const match = results.find((r) => {
      const hay = `${r.BUILDING} ${r.ROAD_NAME}`.toLowerCase().replace(/[^a-z0-9]/g, '')
      return hay.includes(target) && Number.isFinite(Number(r.LATITUDE))
    })
    if (!match) return
    const lat = Number(match.LATITUDE)
    const lng = Number(match.LONGITUDE)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return
    seen.add(name.toLowerCase())
    base.push({ n: name, lat: round5(lat), lng: round5(lng) })
  })
  base.sort((a, b) => a.n.localeCompare(b.n))
  console.log(`  Total polyclinics: ${base.length}`)
  return base
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true })
  const token = await getOneMapToken()

  const mrtExits = await buildMrtExits()
  const schools = await buildSchools(token)
  const hawkers = await buildHawkers()
  const { supermarkets, discoveredMalls } = await buildSupermarketsAndCandidateMalls(token)
  const malls = await buildMalls(token, discoveredMalls)
  const parks = await buildParks(token)
  const hospitals = await buildSimpleTheme(token, 'moh_hospitals')
  const polyclinics = await buildPolyclinics(token)
  const libraries = await buildSimpleTheme(token, 'libraries')
  const communityClubs = await buildSimpleTheme(token, 'communityclubs', (raw) =>
    raw.replace(/\s+CC$/i, ' Community Club'),
  )

  const payload = {
    generatedAt: new Date().toISOString().slice(0, 10),
    sources: [
      `data.gov.sg ${DATASETS.mrtExits}`,
      `data.gov.sg ${DATASETS.schools}`,
      `data.gov.sg ${DATASETS.hawkers}`,
      `data.gov.sg ${DATASETS.supermarkets}`,
      'OneMap Search & Themes (nparks_parks, moh_hospitals, vaccination_polyclinics, libraries, communityclubs)',
    ],
    mrtExits,
    schools,
    hawkers,
    malls,
    supermarkets,
    parks,
    hospitals,
    polyclinics,
    libraries,
    communityClubs,
  }

  const json = JSON.stringify(payload)
  writeFileSync(OUT_PATH, json)
  console.log(`Wrote ${OUT_PATH} (${(json.length / 1024).toFixed(1)} KB)`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
