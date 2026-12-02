import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

/// Builds compact static Singapore property lookup files from official data.gov.sg
/// datasets so runtime address classification has zero external API dependency.
///
/// Sources:
/// 1. HDB Property Information (CSV): d_17f5382f26140b1fdae0ba2ef6239d2f
/// 2. URA Master Plan 2025 SDCP Landed Housing Area (GeoJSON): d_70a5a4b67d9171dc0db6f6fd259a3215
/// 3. URA Master Plan 2025 Land Use Layer (GeoJSON): d_a8c3546b26140b1fdae0ba2ef6239d2f
///
/// Run: pnpm tsx scripts/build-sg-property-data.ts

const DATASETS = {
  hdb: 'd_17f5382f26140b1fdae0ba2ef6239d2f',
  landed: 'd_70a5a4b67d9171dc0db6f6fd259a3215',
  landUse: 'd_a8c3546b26712e35021f3a681d0353ae',
} as const

const OUT_DIR = resolve(process.cwd(), 'src/data')

type Position = [number, number]
type GeoFeature = {
  properties?: Record<string, unknown>
  geometry?: {
    type: string
    coordinates: unknown
  } | null
}

async function downloadDataset(datasetId: string): Promise<Response> {
  const pollUrl = `https://api-open.data.gov.sg/v1/public/api/datasets/${datasetId}/poll-download`
  for (let attempt = 0; attempt < 8; attempt++) {
    const pollRes = await fetch(pollUrl, { signal: AbortSignal.timeout(30_000) })
    if (pollRes.status === 429) {
      const waitMs = 4000 * (attempt + 1)
      console.log(`  Rate limited on ${datasetId}, retrying in ${waitMs / 1000}s...`)
      await new Promise((r) => setTimeout(r, waitMs))
      continue
    }
    if (!pollRes.ok) throw new Error(`data.gov.sg poll failed for ${datasetId}: ${pollRes.status}`)
    const body = (await pollRes.json()) as { data?: { url?: string; status?: string } }
    if (body.data?.url) {
      const fileRes = await fetch(body.data.url, { signal: AbortSignal.timeout(120_000) })
      if (!fileRes.ok) throw new Error(`Download failed for ${datasetId}: ${fileRes.status}`)
      return fileRes
    }
    await new Promise((r) => setTimeout(r, 2500))
  }
  throw new Error(`Timed out polling download URL for ${datasetId}`)
}

function titleCase(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/(^|[\s(/-])([a-z])/g, (_, gap: string, letter: string) => gap + letter.toUpperCase())
}

/// Normalizes Singapore street names so HDB abbreviations ("BEDOK STH AVE 1",
/// "BISHAN ST 23", "BT BATOK WEST AVE 6") match OneMap full street names.
const STREET_ABBR: Record<string, string> = {
  AVENUE: 'AVE',
  BOULEVARD: 'BLVD',
  BUKIT: 'BT',
  CENTRAL: 'CTRL',
  CHUAN: 'CHUAN',
  CLOSE: 'CL',
  COMMONWEALTH: "C'WEALTH",
  COURT: 'CT',
  CRESCENT: 'CRES',
  DRIVE: 'DR',
  EAST: 'EAST',
  ESTATE: 'EST',
  GARDEN: 'GDN',
  GARDENS: 'GDNS',
  GREEN: 'GRN',
  GROVE: 'GR',
  HEIGHTS: 'HTS',
  HIGHWAY: 'HWY',
  HILL: 'HL',
  JALAN: 'JLN',
  KAMPONG: 'KG',
  LANE: 'LN',
  LINK: 'LK',
  LORONG: 'LOR',
  MOUNT: 'MT',
  NORTH: 'NTH',
  PARK: 'PK',
  PARKWAY: 'PKWY',
  PLACE: 'PL',
  PLAIN: 'PLN',
  PLAZA: 'PLZ',
  RIDGE: 'RDG',
  RING: 'RING',
  ROAD: 'RD',
  SAINT: 'ST',
  SOUTH: 'STH',
  SQUARE: 'SQ',
  STREET: 'ST',
  TANJONG: 'TG',
  TERRACE: 'TER',
  UPPER: 'UPP',
  VALE: 'VALE',
  VIEW: 'VIEW',
  WALK: 'WK',
  WAY: 'WAY',
  WEST: 'WEST',
}

function normalizeStreet(raw: string): string {
  const cleaned = raw
    .toUpperCase()
    .replace(/[.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned
    .split(' ')
    .map((word) => STREET_ABBR[word] ?? word)
    .join(' ')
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

/// Ramer-Douglas-Peucker simplification for a closed ring in degrees.
function perpDistance(pt: Position, a: Position, b: Position): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  if (dx === 0 && dy === 0) return Math.hypot(pt[0] - a[0], pt[1] - a[1])
  const t = Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(pt[0] - (a[0] + t * dx), pt[1] - (a[1] + t * dy))
}

function rdp(points: Position[], epsilon: number): Position[] {
  if (points.length <= 2) return points
  let maxDist = 0
  let index = 0
  const end = points.length - 1
  for (let i = 1; i < end; i++) {
    const d = perpDistance(points[i], points[0], points[end])
    if (d > maxDist) {
      maxDist = d
      index = i
    }
  }
  if (maxDist > epsilon) {
    const left = rdp(points.slice(0, index + 1), epsilon)
    const right = rdp(points.slice(index), epsilon)
    return [...left.slice(0, -1), ...right]
  }
  return [points[0], points[end]]
}

function simplifyRing(ring: number[][], epsilon: number, scale: number): number[] | null {
  const pts: Position[] = ring.map((c) => [c[0], c[1]])
  if (pts.length < 4) return null
  // Split ring into two halves so RDP does not collapse closed loop to a line.
  const mid = Math.floor(pts.length / 2)
  const simplified = [
    ...rdp(pts.slice(0, mid + 1), epsilon).slice(0, -1),
    ...rdp(pts.slice(mid), epsilon),
  ]
  const flat: number[] = []
  let prevX = NaN
  let prevY = NaN
  for (const [lng, lat] of simplified) {
    const x = Math.round(lng * scale)
    const y = Math.round(lat * scale)
    if (x === prevX && y === prevY) continue
    flat.push(x, y)
    prevX = x
    prevY = y
  }
  // Drop closing duplicate vertex; point-in-polygon wraps automatically.
  if (flat.length >= 4 && flat[0] === flat[flat.length - 2] && flat[1] === flat[flat.length - 1]) {
    flat.length -= 2
  }
  return flat.length >= 6 ? flat : null
}

function bboxOf(flatRing: number[]): [number, number, number, number] {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (let i = 0; i < flatRing.length; i += 2) {
    const x = flatRing[i]
    const y = flatRing[i + 1]
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
  }
  return [minX, minY, maxX, maxY]
}

function extractPolygons(geometry: GeoFeature['geometry']): number[][][][] {
  if (!geometry) return []
  if (geometry.type === 'Polygon') return [geometry.coordinates as number[][][]]
  if (geometry.type === 'MultiPolygon') return geometry.coordinates as number[][][][]
  return []
}

async function buildHdb() {
  console.log('Fetching HDB Property Information...')
  const text = await (await downloadDataset(DATASETS.hdb)).text()
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0)
  const header = parseCsvLine(lines[0])
  const idx = (name: string) => header.indexOf(name)

  const blocks: Record<string, string> = {}
  let residentialCount = 0
  let unambiguousCount = 0

  for (let i = 1; i < lines.length; i++) {
    const row = parseCsvLine(lines[i])
    const blk = (row[idx('blk_no')] ?? '').trim().toUpperCase()
    const street = normalizeStreet(row[idx('street')] ?? '')
    if (!blk || !street) continue

    const isResidential = row[idx('residential')] === 'Y'
    const isCommercial = row[idx('commercial')] === 'Y'
    if (!isResidential) {
      if (isCommercial) blocks[`${blk}|${street}`] = 'C'
      continue
    }
    residentialCount++

    const n = (col: string) => Number(row[idx(col)] || 0)
    const buckets: Array<[string, number]> = [
      ['1R', n('1room_sold') + n('1room_rental')],
      ['2R', n('2room_sold') + n('2room_rental') + n('studio_apartment_sold')],
      ['3R', n('3room_sold') + n('3room_rental')],
      ['4R', n('4room_sold')],
      ['5R', n('5room_sold')],
      ['EX', n('exec_sold') + n('multigen_sold')],
    ]
    const total = buckets.reduce((sum, [, count]) => sum + count, 0)
    buckets.sort((a, b) => b[1] - a[1])
    let code = ''
    if (total > 0 && buckets[0][1] / total >= 0.8) {
      code = buckets[0][0]
      unambiguousCount++
    }
    blocks[`${blk}|${street}`] = code
  }

  const out = {
    source: `data.gov.sg ${DATASETS.hdb}`,
    generatedAt: new Date().toISOString().slice(0, 10),
    blocks,
  }
  const path = resolve(OUT_DIR, 'sg-hdb-blocks.json')
  const json = JSON.stringify(out)
  writeFileSync(path, json)
  console.log(
    `Wrote ${path}: ${Object.keys(blocks).length} blocks (${residentialCount} residential, ${unambiguousCount} unambiguous flat type), ${(json.length / 1024).toFixed(1)} KB`,
  )
}

type CompactZone = {
  k: string
  n?: string
  b: [number, number, number, number]
  p: number[][]
}

async function buildLanded() {
  console.log('Fetching URA Master Plan 2025 SDCP Landed Housing Area...')
  const geo = (await (await downloadDataset(DATASETS.landed)).json()) as { features: GeoFeature[] }
  const scale = 100_000
  const epsilon = 0.000025 // ~2.8m
  const zones: CompactZone[] = []

  for (const feature of geo.features) {
    const props = feature.properties ?? {}
    const classification = String(props.CLASSIFCTN ?? '').toUpperCase()
    const isGcb = classification.includes('GOOD CLASS')
    const rawName = typeof props.NAME === 'string' && props.NAME.trim() ? titleCase(props.NAME) : undefined

    for (const poly of extractPolygons(feature.geometry)) {
      const rings: number[][] = []
      for (const ring of poly) {
        const simplified = simplifyRing(ring, epsilon, scale)
        if (simplified) rings.push(simplified)
      }
      if (rings.length === 0) continue
      const entry: CompactZone = {
        k: isGcb ? 'G' : 'L',
        ...(isGcb && rawName ? { n: rawName } : {}),
        b: bboxOf(rings[0]),
        p: rings,
      }
      zones.push(entry)
    }
  }

  const out = {
    source: `data.gov.sg ${DATASETS.landed}`,
    generatedAt: new Date().toISOString().slice(0, 10),
    scale,
    zones,
  }
  const path = resolve(OUT_DIR, 'sg-landed-zones.json')
  const json = JSON.stringify(out)
  writeFileSync(path, json)
  const gcbCount = zones.filter((z) => z.k === 'G').length
  console.log(
    `Wrote ${path}: ${zones.length} polygons (${gcbCount} GCB, ${zones.length - gcbCount} landed), ${(json.length / 1024).toFixed(1)} KB`,
  )
}

const COMMERCIAL_LU = new Map<string, string>([
  ['COMMERCIAL', 'C'],
  ['BUSINESS 1', 'B'],
  ['BUSINESS 2', 'B'],
  ['BUSINESS PARK', 'B'],
  ['BUSINESS 1 - WHITE', 'B'],
  ['BUSINESS 2 - WHITE', 'B'],
  ['BUSINESS PARK - WHITE', 'B'],
])

async function buildCommercial() {
  console.log('Fetching URA Master Plan 2025 Land Use Layer...')
  const geo = (await (await downloadDataset(DATASETS.landUse)).json()) as { features: GeoFeature[] }
  const scale = 10_000 // ~11m precision
  const epsilon = 0.00012 // ~13m simplification
  const minAreaSqm = 800 // skip tiny road/sliver commercial fragments
  const zones: CompactZone[] = []

  for (const feature of geo.features) {
    const props = feature.properties ?? {}
    const luDesc = String(props.LU_DESC ?? '').toUpperCase().trim()
    const kind = COMMERCIAL_LU.get(luDesc)
    if (!kind) continue
    const area = Number(props['SHAPE.AREA'] ?? 0)
    if (area > 0 && area < minAreaSqm) continue

    for (const poly of extractPolygons(feature.geometry)) {
      const outer = simplifyRing(poly[0], epsilon, scale)
      if (!outer) continue
      zones.push({
        k: kind,
        b: bboxOf(outer),
        p: [outer],
      })
    }
  }

  const out = {
    source: `data.gov.sg ${DATASETS.landUse}`,
    generatedAt: new Date().toISOString().slice(0, 10),
    scale,
    zones,
  }
  const path = resolve(OUT_DIR, 'sg-commercial-zones.json')
  const json = JSON.stringify(out)
  writeFileSync(path, json)
  console.log(`Wrote ${path}: ${zones.length} commercial/business polygons, ${(json.length / 1024).toFixed(1)} KB`)
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true })
  const only = new Set(process.argv.slice(2))
  const run = (name: string) => only.size === 0 || only.has(name)
  if (run('hdb')) {
    await buildHdb()
    if (only.size === 0) await new Promise((r) => setTimeout(r, 3000))
  }
  if (run('landed')) {
    await buildLanded()
    if (only.size === 0) await new Promise((r) => setTimeout(r, 3000))
  }
  if (run('commercial')) {
    await buildCommercial()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
