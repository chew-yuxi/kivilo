import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { inflateRawSync } from 'node:zlib'

/// Builds two compact static Malaysia datasets from official open feeds and verified
/// Klang Valley coordinates so runtime nearby lookups for listing copy are accurate
/// and never rely on LLM memory:
/// - `src/data/my-postcodes.json`: Pos Malaysia 5-digit postcodes mapped to city/state
/// - `src/data/my-landmarks.json`: Prasarana Rapid KL rail, KTMB Komuter, ERL,
///   expressways, international schools, universities, malls, medical centers, parks.
///
/// Sources:
/// 1. Prasarana Rapid KL GTFS Static: api.data.gov.my/gtfs-static/prasarana?category=rapid-rail-kl
/// 2. KTMB GTFS Static: api.data.gov.my/gtfs-static/ktmb
/// 3. Malaysia postcodes dataset: github.com/AsyrafHussin/malaysia-postcodes
/// 4. Verified Klang Valley landmarks & expressway points (OSM Overpass / Nominatim)
///
/// Run: pnpm tsx scripts/build-my-landmarks-data.ts

const PRASARANA_RAIL_URL = 'https://api.data.gov.my/gtfs-static/prasarana?category=rapid-rail-kl'
const KTMB_URL = 'https://api.data.gov.my/gtfs-static/ktmb'
const POSTCODES_URL = 'https://raw.githubusercontent.com/AsyrafHussin/malaysia-postcodes/main/all.json'

const OUT_DIR = resolve(process.cwd(), 'src/data')
const POSTCODES_OUT = resolve(OUT_DIR, 'my-postcodes.json')
const LANDMARKS_OUT = resolve(OUT_DIR, 'my-landmarks.json')

const KTMB_KLANG_VALLEY_ROUTES = new Set(['KC05_KB18', 'KA15_KD19'])

const STATE_RENAMES: Record<string, string> = {
  'Wp Kuala Lumpur': 'Kuala Lumpur',
  'Wp Putrajaya': 'Putrajaya',
  'Wp Labuan': 'Labuan',
  'Pulau Pinang': 'Penang',
}

const KLANG_VALLEY_STATES = new Set(['Kuala Lumpur', 'Putrajaya', 'Selangor'])

const UPPERCASE_TOKENS = new Set([
  'KL',
  'KLCC',
  'KLIA',
  'TRX',
  'UM',
  'UKM',
  'UPM',
  'USJ',
  'SS',
  'IOI',
  'TTDI',
  'PWTC',
  'MRR2',
  'KTM',
  'LRT',
  'MRT',
  'ERL',
  'BRT',
  'BHP',
  'PGRM',
  'TUDM',
])

const KTMB_NAME_OVERRIDES: Record<string, string> = {
  'PERHENTIAN MIDVALLEY': 'Mid Valley',
  'BDR TASEK SELATAN': 'Bandar Tasik Selatan',
  'BATU KENTOMENN': 'Batu Kentonmen',
  'KG DATO HARUN': 'Kg Dato Harun',
  'KG RAJA UDA': 'Kg Raja Uda',
  'JLN KASTAM': 'Jalan Kastam',
  'PEL KLANG SEL': 'Pelabuhan Klang',
  'TANJONG MALIM': 'Tanjung Malim',
}

export type RailKind = 'MRT' | 'LRT' | 'MONORAIL' | 'BRT' | 'KTM' | 'ERL'

type RailStationEntry = {
  id: string
  n: string
  k: RailKind
  lat: number
  lng: number
}

type HighwayEntry = {
  n: string
  c: string
  lat: number
  lng: number
}

type SchoolEntry = {
  n: string
  l: 'INT' | 'UNI'
  lat: number
  lng: number
}

type PointEntry = {
  n: string
  lat: number
  lng: number
}

type PostcodeEntry = {
  c: string
  s: string
  kv?: 1
}

function round5(value: number): number {
  return Math.round(value * 100_000) / 100_000
}

function assertMyBounds(lat: number, lng: number, label: string, klangValleyOnly = false) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new Error(`Invalid NaN coordinates for ${label}`)
  }
  if (klangValleyOnly) {
    if (lat < 2.6 || lat > 3.8 || lng < 101.2 || lng > 102.3) {
      throw new Error(`Coordinates out of Klang Valley bounds for ${label}: ${lat}, ${lng}`)
    }
  } else if (lat < 1.0 || lat > 7.5 || lng < 99.5 || lng > 119.5) {
    throw new Error(`Coordinates out of Malaysia bounds for ${label}: ${lat}, ${lng}`)
  }
}

/// Extracts files from an in-memory ZIP archive using the Central Directory.
function unzipEntries(buffer: Buffer): Map<string, Buffer> {
  // Locate End of Central Directory (signature 0x06054b50) near end of buffer.
  const minOffset = Math.max(0, buffer.length - 65_557)
  let eocdOffset = -1
  for (let i = buffer.length - 22; i >= minOffset; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i
      break
    }
  }
  if (eocdOffset < 0) {
    throw new Error('ZIP End of Central Directory not found')
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10)
  let cdOffset = buffer.readUInt32LE(eocdOffset + 16)
  const files = new Map<string, Buffer>()

  for (let i = 0; i < totalEntries; i++) {
    if (buffer.readUInt32LE(cdOffset) !== 0x02014b50) {
      throw new Error(`Unexpected ZIP central directory header at ${cdOffset}`)
    }
    const method = buffer.readUInt16LE(cdOffset + 10)
    const compressedSize = buffer.readUInt32LE(cdOffset + 20)
    const fileNameLen = buffer.readUInt16LE(cdOffset + 28)
    const extraLen = buffer.readUInt16LE(cdOffset + 30)
    const commentLen = buffer.readUInt16LE(cdOffset + 32)
    const localHeaderOffset = buffer.readUInt32LE(cdOffset + 42)
    const name = buffer.subarray(cdOffset + 46, cdOffset + 46 + fileNameLen).toString('utf8')
    cdOffset += 46 + fileNameLen + extraLen + commentLen

    if (name.endsWith('/') || name.startsWith('__MACOSX/')) continue
    if (buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new Error(`Unexpected ZIP local header at ${localHeaderOffset}`)
    }
    const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26)
    const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28)
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen
    const compressed = buffer.subarray(dataStart, dataStart + compressedSize)

    if (method === 0) {
      files.set(name, Buffer.from(compressed))
    } else if (method === 8) {
      files.set(name, inflateRawSync(compressed))
    } else {
      throw new Error(`Unsupported ZIP compression method ${method} for ${name}`)
    }
  }

  return files
}

function parseCsv(text: string): Array<Record<string, string>> {
  const clean = text.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (ch === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }

  if (rows.length === 0) return []
  const headers = rows[0].map((h) => h.trim())
  const records: Array<Record<string, string>> = []
  for (let i = 1; i < rows.length; i++) {
    const values = rows[i]
    if (values.length === 1 && values[0] === '') continue
    const obj: Record<string, string> = {}
    for (let j = 0; j < headers.length; j++) {
      obj[headers[j]] = (values[j] ?? '').trim()
    }
    records.push(obj)
  }
  return records
}

function titleCaseMalaysianName(raw: string): string {
  const trimmed = raw.replace(/\s+/g, ' ').replace(/\s+-\s+.*$/, '').trim()
  if (/^SunU-Monash$/i.test(trimmed)) return 'SunU-Monash'
  const words = trimmed.split(' ')
  return words
    .map((word) => {
      if (word.includes('-')) {
        return word
          .split('-')
          .map((part) => formatToken(part))
          .join('-')
      }
      return formatToken(word)
    })
    .join(' ')
}

function formatToken(token: string): string {
  const clean = token.trim()
  if (!clean) return ''
  const upper = clean.toUpperCase()
  if (UPPERCASE_TOKENS.has(upper)) return upper
  if (/^[A-Z]+\d+$/.test(upper)) return upper
  return clean
    .toLowerCase()
    .replace(/(^|['(/])([a-z])/g, (_, prefix: string, ch: string) => prefix + ch.toUpperCase())
}

function prasaranaKindFromId(stopId: string): RailKind {
  const prefix = stopId.replace(/\d+[A-Z]*$/i, '').toUpperCase()
  if (prefix === 'KG' || prefix === 'PY') return 'MRT'
  if (prefix === 'MR') return 'MONORAIL'
  if (prefix === 'BRT') return 'BRT'
  return 'LRT'
}

const ERL_STATIONS: RailStationEntry[] = [
  { id: 'ERL1', n: 'KL Sentral', k: 'ERL', lat: 3.1342, lng: 101.6861 },
  { id: 'ERL2', n: 'Bandar Tasik Selatan', k: 'ERL', lat: 3.0762, lng: 101.7112 },
  { id: 'ERL3', n: 'Putrajaya Sentral', k: 'ERL', lat: 2.9317, lng: 101.6712 },
  { id: 'ERL4', n: 'Salak Tinggi', k: 'ERL', lat: 2.8195, lng: 101.701 },
  { id: 'ERL5', n: 'KLIA Terminal 1', k: 'ERL', lat: 2.7547, lng: 101.7051 },
  { id: 'ERL6', n: 'KLIA Terminal 2', k: 'ERL', lat: 2.7433, lng: 101.6859 },
]

/// Verified Klang Valley expressway corridor sample points (OSM Overpass + Nominatim).
const HIGHWAYS: HighwayEntry[] = [
  { n: 'LDP Expressway', c: 'LDP', lat: 3.19279, lng: 101.61939 },
  { n: 'LDP Expressway', c: 'LDP', lat: 3.12985, lng: 101.62445 },
  { n: 'LDP Expressway', c: 'LDP', lat: 3.16316, lng: 101.61506 },
  { n: 'LDP Expressway', c: 'LDP', lat: 3.03507, lng: 101.61659 },
  { n: 'LDP Expressway', c: 'LDP', lat: 3.11252, lng: 101.59974 },
  { n: 'LDP Expressway', c: 'LDP', lat: 3.08373, lng: 101.61356 },
  { n: 'LDP Expressway', c: 'LDP', lat: 3.00999, lng: 101.61111 },
  { n: 'LDP Expressway', c: 'LDP', lat: 2.98098, lng: 101.65654 },
  { n: 'LDP Expressway', c: 'LDP', lat: 2.98698, lng: 101.62717 },
  { n: 'LDP Expressway', c: 'LDP', lat: 3.02909, lng: 101.57882 },
  { n: 'SPRINT Expressway', c: 'SPRINT', lat: 3.1302, lng: 101.64048 },
  { n: 'SPRINT Expressway', c: 'SPRINT', lat: 3.13322, lng: 101.6104 },
  { n: 'SPRINT Expressway', c: 'SPRINT', lat: 3.14497, lng: 101.66367 },
  { n: 'SPRINT Expressway', c: 'SPRINT', lat: 3.16366, lng: 101.62054 },
  { n: 'SPRINT Expressway', c: 'SPRINT', lat: 3.16524, lng: 101.64673 },
  { n: 'SPRINT Expressway', c: 'SPRINT', lat: 3.11896, lng: 101.66305 },
  { n: 'DUKE Expressway', c: 'DUKE', lat: 3.23792, lng: 101.70356 },
  { n: 'DUKE Expressway', c: 'DUKE', lat: 3.20332, lng: 101.69599 },
  { n: 'DUKE Expressway', c: 'DUKE', lat: 3.18065, lng: 101.6619 },
  { n: 'DUKE Expressway', c: 'DUKE', lat: 3.18219, lng: 101.74695 },
  { n: 'DUKE Expressway', c: 'DUKE', lat: 3.18264, lng: 101.71989 },
  { n: 'DUKE Expressway', c: 'DUKE', lat: 3.19663, lng: 101.6319 },
  { n: 'NKVE Expressway', c: 'NKVE', lat: 3.18322, lng: 101.61233 },
  { n: 'NKVE Expressway', c: 'NKVE', lat: 3.0652, lng: 101.46554 },
  { n: 'NKVE Expressway', c: 'NKVE', lat: 3.09394, lng: 101.53412 },
  { n: 'NKVE Expressway', c: 'NKVE', lat: 3.1333, lng: 101.5967 },
  { n: 'NKVE Expressway', c: 'NKVE', lat: 3.16562, lng: 101.66493 },
  { n: 'NKVE Expressway', c: 'NKVE', lat: 3.09864, lng: 101.57117 },
  { n: 'NKVE Expressway', c: 'NKVE', lat: 3.17785, lng: 101.64265 },
  { n: 'NKVE Expressway', c: 'NKVE', lat: 3.08389, lng: 101.49569 },
  { n: 'NKVE Expressway', c: 'NKVE', lat: 3.16171, lng: 101.59753 },
  { n: 'Federal Highway', c: 'FEDERAL', lat: 3.11417, lng: 101.65994 },
  { n: 'Federal Highway', c: 'FEDERAL', lat: 3.10259, lng: 101.63967 },
  { n: 'Federal Highway', c: 'FEDERAL', lat: 3.08474, lng: 101.5883 },
  { n: 'Federal Highway', c: 'FEDERAL', lat: 3.06281, lng: 101.50844 },
  { n: 'PLUS North-South Expressway', c: 'PLUS', lat: 3.23669, lng: 101.56966 },
  { n: 'PLUS North-South Expressway', c: 'PLUS', lat: 3.18601, lng: 101.59109 },
  { n: 'PLUS North-South Expressway', c: 'PLUS', lat: 3.31953, lng: 101.55227 },
  { n: 'PLUS North-South Expressway', c: 'PLUS', lat: 3.25982, lng: 101.55557 },
  { n: 'PLUS North-South Expressway', c: 'PLUS', lat: 3.21153, lng: 101.58186 },
  { n: 'PLUS North-South Expressway', c: 'PLUS', lat: 3.2902, lng: 101.55095 },
  { n: 'PLUS North-South Expressway', c: 'PLUS', lat: 3.03016, lng: 101.70772 },
  { n: 'PLUS North-South Expressway', c: 'PLUS', lat: 2.84534, lng: 101.78761 },
  { n: 'PLUS North-South Expressway', c: 'PLUS', lat: 2.9037, lng: 101.766 },
  { n: 'PLUS North-South Expressway', c: 'PLUS', lat: 2.9389, lng: 101.75348 },
  { n: 'PLUS North-South Expressway', c: 'PLUS', lat: 2.79258, lng: 101.81269 },
  { n: 'PLUS North-South Expressway', c: 'PLUS', lat: 2.81917, lng: 101.80115 },
  { n: 'MEX Expressway', c: 'MEX', lat: 3.03512, lng: 101.68464 },
  { n: 'MEX Expressway', c: 'MEX', lat: 3.12716, lng: 101.71763 },
  { n: 'MEX Expressway', c: 'MEX', lat: 3.06437, lng: 101.68493 },
  { n: 'MEX Expressway', c: 'MEX', lat: 2.95692, lng: 101.65332 },
  { n: 'MEX Expressway', c: 'MEX', lat: 2.99685, lng: 101.68329 },
  { n: 'MEX Expressway', c: 'MEX', lat: 3.09404, lng: 101.69746 },
  { n: 'MEX Expressway', c: 'MEX', lat: 3.06083, lng: 101.47376 },
  { n: 'KESAS Expressway', c: 'KESAS', lat: 3.03757, lng: 101.55576 },
  { n: 'KESAS Expressway', c: 'KESAS', lat: 2.99098, lng: 101.51461 },
  { n: 'KESAS Expressway', c: 'KESAS', lat: 2.98372, lng: 101.44779 },
  { n: 'KESAS Expressway', c: 'KESAS', lat: 3.0657, lng: 101.70583 },
  { n: 'KESAS Expressway', c: 'KESAS', lat: 3.06228, lng: 101.57032 },
  { n: 'KESAS Expressway', c: 'KESAS', lat: 3.05589, lng: 101.61214 },
  { n: 'KESAS Expressway', c: 'KESAS', lat: 3.06636, lng: 101.66546 },
  { n: 'KESAS Expressway', c: 'KESAS', lat: 2.98314, lng: 101.48417 },
  { n: 'KESAS Expressway', c: 'KESAS', lat: 3.00956, lng: 101.5324 },
  { n: 'KESAS Expressway', c: 'KESAS', lat: 3.06762, lng: 101.63514 },
  { n: 'AKLEH Expressway', c: 'AKLEH', lat: 3.16563, lng: 101.71732 },
  { n: 'AKLEH Expressway', c: 'AKLEH', lat: 3.15591, lng: 101.75523 },
  { n: 'New Pantai Expressway (NPE)', c: 'NPE', lat: 3.08432, lng: 101.6263 },
  { n: 'New Pantai Expressway (NPE)', c: 'NPE', lat: 3.10158, lng: 101.67147 },
  { n: 'New Pantai Expressway (NPE)', c: 'NPE', lat: 3.0731, lng: 101.58418 },
  { n: 'New Pantai Expressway (NPE)', c: 'NPE', lat: 3.08163, lng: 101.65485 },
  { n: 'MRR2 Highway', c: 'MRR2', lat: 3.10413, lng: 101.7404 },
  { n: 'MRR2 Highway', c: 'MRR2', lat: 3.19741, lng: 101.6209 },
  { n: 'MRR2 Highway', c: 'MRR2', lat: 3.23064, lng: 101.66429 },
  { n: 'MRR2 Highway', c: 'MRR2', lat: 3.08198, lng: 101.72513 },
  { n: 'MRR2 Highway', c: 'MRR2', lat: 3.15352, lng: 101.74654 },
  { n: 'MRR2 Highway', c: 'MRR2', lat: 3.209, lng: 101.74743 },
  { n: 'MRR2 Highway', c: 'MRR2', lat: 3.23896, lng: 101.70396 },
  { n: 'MRR2 Highway', c: 'MRR2', lat: 3.21861, lng: 101.63482 },
  { n: 'MRR2 Highway', c: 'MRR2', lat: 3.17813, lng: 101.75713 },
  { n: 'MRR2 Highway', c: 'MRR2', lat: 3.22654, lng: 101.72842 },
  { n: 'SUKE Expressway', c: 'SUKE', lat: 3.07539, lng: 101.71646 },
  { n: 'SUKE Expressway', c: 'SUKE', lat: 3.13523, lng: 101.77351 },
  { n: 'SUKE Expressway', c: 'SUKE', lat: 3.10054, lng: 101.76047 },
  { n: 'SUKE Expressway', c: 'SUKE', lat: 3.16936, lng: 101.75467 },
  { n: 'SUKE Expressway', c: 'SUKE', lat: 3.07551, lng: 101.74551 },
  { n: 'SPE Expressway', c: 'SPE', lat: 3.16359, lng: 101.73595 },
  { n: 'SPE Expressway', c: 'SPE', lat: 3.12181, lng: 101.71128 },
  { n: 'SPE Expressway', c: 'SPE', lat: 3.21893, lng: 101.73574 },
  { n: 'SPE Expressway', c: 'SPE', lat: 3.11427, lng: 101.67147 },
  { n: 'SPE Expressway', c: 'SPE', lat: 3.19086, lng: 101.74008 },
  { n: 'DASH Expressway', c: 'DASH', lat: 3.15732, lng: 101.53915 },
  { n: 'DASH Expressway', c: 'DASH', lat: 3.14123, lng: 101.49584 },
  { n: 'DASH Expressway', c: 'DASH', lat: 3.16188, lng: 101.60548 },
  { n: 'DASH Expressway', c: 'DASH', lat: 3.15057, lng: 101.5639 },
  { n: 'SILK Highway', c: 'SILK', lat: 2.98059, lng: 101.76236 },
  { n: 'SILK Highway', c: 'SILK', lat: 3.0366, lng: 101.7884 },
  { n: 'SILK Highway', c: 'SILK', lat: 2.97697, lng: 101.78912 },
  { n: 'SILK Highway', c: 'SILK', lat: 2.9949, lng: 101.72567 },
  { n: 'SILK Highway', c: 'SILK', lat: 3.02791, lng: 101.75204 },
  { n: 'SILK Highway', c: 'SILK', lat: 3.02693, lng: 101.71976 },
  { n: 'SILK Highway', c: 'SILK', lat: 2.97979, lng: 101.82027 },
  { n: 'SILK Highway', c: 'SILK', lat: 3.01528, lng: 101.82179 },
  { n: 'SILK Highway', c: 'SILK', lat: 3.00685, lng: 101.77083 },
  { n: 'SMART Tunnel', c: 'SMART', lat: 3.14265, lng: 101.72125 },
  { n: 'SMART Tunnel', c: 'SMART', lat: 3.10728, lng: 101.70126 },
  { n: 'Cheras-Kajang Expressway', c: 'CHERAS', lat: 3.00367, lng: 101.78259 },
  { n: 'Cheras-Kajang Expressway', c: 'CHERAS', lat: 3.07177, lng: 101.763 },
  { n: 'Cheras-Kajang Expressway', c: 'CHERAS', lat: 3.02941, lng: 101.76972 },
]

/// Verified Klang Valley international schools and universities (OSM Overpass / Nominatim).
const SCHOOLS: SchoolEntry[] = [
  { n: 'The International School of Kuala Lumpur (ISKL)', l: 'INT', lat: 3.15592, lng: 101.74003 },
  { n: 'Alice Smith School (Primary Campus)', l: 'INT', lat: 3.12822, lng: 101.70056 },
  { n: 'Alice Smith School (Secondary Campus)', l: 'INT', lat: 3.00173, lng: 101.67716 },
  { n: 'Garden International School', l: 'INT', lat: 3.16688, lng: 101.64872 },
  { n: "Mont'Kiara International School", l: 'INT', lat: 3.17135, lng: 101.65238 },
  { n: 'Lycee Francais de Kuala Lumpur', l: 'INT', lat: 3.17838, lng: 101.65369 },
  { n: "Taylor's International School Kuala Lumpur", l: 'INT', lat: 3.1366, lng: 101.7314 },
  { n: "Taylor's International School Puchong", l: 'INT', lat: 2.97811, lng: 101.63302 },
  { n: 'Sunway International School', l: 'INT', lat: 3.06076, lng: 101.59915 },
  { n: 'Sri KDU International School (Kota Damansara)', l: 'INT', lat: 3.14944, lng: 101.57555 },
  { n: 'Sri KDU International School (Subang Jaya)', l: 'INT', lat: 3.0749, lng: 101.56796 },
  { n: 'Nexus International School Malaysia', l: 'INT', lat: 2.94062, lng: 101.72318 },
  { n: 'IGB International School', l: 'INT', lat: 3.20452, lng: 101.58682 },
  { n: 'Fairview International School Kuala Lumpur', l: 'INT', lat: 3.1961, lng: 101.75221 },
  { n: 'Tenby Schools Setia Eco Park', l: 'INT', lat: 3.097, lng: 101.4832 },
  { n: 'HELP International School', l: 'INT', lat: 3.17947, lng: 101.55003 },
  { n: 'Cempaka International School (Damansara)', l: 'INT', lat: 3.15176, lng: 101.65672 },
  { n: 'Cempaka International School (Cheras)', l: 'INT', lat: 3.0841, lng: 101.76254 },
  { n: 'The British International School of Kuala Lumpur', l: 'INT', lat: 3.13641, lng: 101.60674 },
  { n: 'ELC International School (Sungai Buloh)', l: 'INT', lat: 3.20734, lng: 101.58135 },
  { n: 'ELC International School (Cyberjaya)', l: 'INT', lat: 2.92701, lng: 101.6473 },
  { n: 'Australian International School Malaysia', l: 'INT', lat: 3.02083, lng: 101.72326 },
  { n: 'Universiti Malaya (UM)', l: 'UNI', lat: 3.12284, lng: 101.65887 },
  { n: 'Sunway University', l: 'UNI', lat: 3.06728, lng: 101.60386 },
  { n: "Taylor's University Lakeside Campus", l: 'UNI', lat: 3.06322, lng: 101.61703 },
  { n: 'Monash University Malaysia', l: 'UNI', lat: 3.0639, lng: 101.60057 },
  { n: 'Asia Pacific University (APU)', l: 'UNI', lat: 3.05594, lng: 101.69975 },
  { n: 'INTI International College Subang', l: 'UNI', lat: 3.07439, lng: 101.59123 },
  { n: 'HELP University (Damansara)', l: 'UNI', lat: 3.15203, lng: 101.67126 },
  { n: 'HELP University (Subang 2)', l: 'UNI', lat: 3.17942, lng: 101.54887 },
  { n: 'UCSI University', l: 'UNI', lat: 3.07881, lng: 101.73265 },
  { n: 'Multimedia University (MMU) Cyberjaya', l: 'UNI', lat: 2.92787, lng: 101.64224 },
  { n: 'Heriot-Watt University Malaysia', l: 'UNI', lat: 2.89947, lng: 101.67261 },
  { n: 'Universiti Teknologi Malaysia (UTM) KL', l: 'UNI', lat: 3.17317, lng: 101.72089 },
]

/// Verified Klang Valley shopping malls (OSM Overpass / Nominatim / Photon).
const MALLS: PointEntry[] = [
  { n: 'Suria KLCC', lat: 3.15738, lng: 101.7122 },
  { n: 'Pavilion Kuala Lumpur', lat: 3.14912, lng: 101.71352 },
  { n: 'The Exchange TRX', lat: 3.14264, lng: 101.71795 },
  { n: 'Pavilion Damansara Heights', lat: 3.14599, lng: 101.66276 },
  { n: 'Pavilion Bukit Jalil', lat: 3.05104, lng: 101.67119 },
  { n: 'Mid Valley Megamall', lat: 3.11766, lng: 101.67729 },
  { n: 'The Gardens Mall', lat: 3.11854, lng: 101.67602 },
  { n: '1 Utama Shopping Centre', lat: 3.14831, lng: 101.61631 },
  { n: 'Sunway Pyramid', lat: 3.07251, lng: 101.60708 },
  { n: 'Publika Shopping Gallery', lat: 3.17119, lng: 101.66579 },
  { n: '163 Retail Park', lat: 3.16664, lng: 101.652 },
  { n: '1 Mont Kiara', lat: 3.16559, lng: 101.65318 },
  { n: 'Bangsar Shopping Centre', lat: 3.14319, lng: 101.66733 },
  { n: 'Bangsar Village', lat: 3.12959, lng: 101.67079 },
  { n: 'KL Eco City Mall', lat: 3.11914, lng: 101.67419 },
  { n: 'NU Sentral', lat: 3.13327, lng: 101.68708 },
  { n: 'IPC Shopping Centre', lat: 3.15602, lng: 101.61141 },
  { n: 'The Curve', lat: 3.15778, lng: 101.61159 },
  { n: 'Tropicana Gardens Mall', lat: 3.14942, lng: 101.59393 },
  { n: 'The Starling', lat: 3.13526, lng: 101.62296 },
  { n: 'Atria Shopping Gallery', lat: 3.12713, lng: 101.61649 },
  { n: 'Paradigm Mall PJ', lat: 3.10517, lng: 101.59597 },
  { n: 'Subang Parade', lat: 3.08219, lng: 101.58565 },
  { n: 'NU Empire Shopping Gallery', lat: 3.08203, lng: 101.58267 },
  { n: 'Sunway Velocity Mall', lat: 3.12739, lng: 101.72448 },
  { n: 'MyTOWN Shopping Centre', lat: 3.13466, lng: 101.72302 },
  { n: 'LaLaport BBCC', lat: 3.14062, lng: 101.70818 },
  { n: 'IOI City Mall', lat: 2.96945, lng: 101.71421 },
  { n: 'IOI Mall Puchong', lat: 3.04523, lng: 101.61867 },
  { n: 'Setia City Mall', lat: 3.10985, lng: 101.45969 },
  { n: 'Central i-City', lat: 3.06245, lng: 101.48193 },
  { n: 'DPULZE Shopping Centre', lat: 2.92207, lng: 101.65112 },
  { n: 'Tamarind Square', lat: 2.92003, lng: 101.6366 },
  { n: 'The Waterfront @ ParkCity', lat: 3.18716, lng: 101.62773 },
  { n: 'Plaza Arkadia', lat: 3.18629, lng: 101.63524 },
  { n: 'KL East Mall', lat: 3.22481, lng: 101.73049 },
  { n: 'EkoCheras Mall', lat: 3.09378, lng: 101.73873 },
  { n: 'Cheras Leisure Mall', lat: 3.09087, lng: 101.74231 },
  { n: 'Citta Mall', lat: 3.11214, lng: 101.57915 },
  { n: 'Avenue K', lat: 3.15945, lng: 101.7136 },
  { n: 'Intermark Mall', lat: 3.16146, lng: 101.72017 },
  { n: 'Sunway Putra Mall', lat: 3.1664, lng: 101.69235 },
]

/// Verified Klang Valley private and public medical centers (OSM Overpass / Nominatim).
const HOSPITALS: PointEntry[] = [
  { n: 'Gleneagles Hospital Kuala Lumpur', lat: 3.16186, lng: 101.73965 },
  { n: 'Prince Court Medical Centre', lat: 3.14915, lng: 101.72131 },
  { n: 'Pantai Hospital Kuala Lumpur', lat: 3.12018, lng: 101.66716 },
  { n: 'Pantai Hospital Ampang', lat: 3.12776, lng: 101.75224 },
  { n: 'Pantai Hospital Cheras', lat: 3.10266, lng: 101.74087 },
  { n: 'Sunway Medical Centre', lat: 3.06638, lng: 101.60853 },
  { n: 'Sunway Medical Centre Damansara', lat: 3.15018, lng: 101.59642 },
  { n: 'Sunway Medical Centre Velocity', lat: 3.12825, lng: 101.72197 },
  { n: 'KPJ Damansara Specialist Hospital', lat: 3.13735, lng: 101.62787 },
  { n: 'KPJ Damansara Specialist Hospital 2', lat: 3.17104, lng: 101.61837 },
  { n: 'KPJ Tawakkal KL Specialist Hospital', lat: 3.17727, lng: 101.69865 },
  { n: 'KPJ Ampang Puteri Specialist Hospital', lat: 3.15994, lng: 101.75151 },
  { n: 'Thomson Hospital Kota Damansara', lat: 3.14888, lng: 101.5785 },
  { n: 'Subang Jaya Medical Centre', lat: 3.07909, lng: 101.59389 },
  { n: 'Ara Damansara Medical Centre', lat: 3.11456, lng: 101.565 },
  { n: 'ParkCity Medical Centre', lat: 3.18909, lng: 101.63843 },
  { n: 'Institut Jantung Negara (IJN)', lat: 3.17029, lng: 101.7092 },
  { n: 'Hospital Kuala Lumpur', lat: 3.1708, lng: 101.70234 },
  { n: 'University Malaya Medical Centre', lat: 3.1125, lng: 101.65458 },
  { n: 'Assunta Hospital', lat: 3.09345, lng: 101.6453 },
  { n: 'Columbia Asia Hospital Puchong', lat: 3.02401, lng: 101.62251 },
  { n: 'Avisena Specialist Hospital', lat: 3.07138, lng: 101.52372 },
]

/// Verified Klang Valley parks (OSM Overpass / Nominatim).
const PARKS: PointEntry[] = [
  { n: 'KLCC Park', lat: 3.15562, lng: 101.71479 },
  { n: 'Perdana Botanical Gardens', lat: 3.1438, lng: 101.68482 },
  { n: 'Taman Tasik Titiwangsa', lat: 3.17785, lng: 101.70695 },
  { n: 'Taman Persekutuan Bukit Kiara', lat: 3.14593, lng: 101.63209 },
  { n: 'The Central Park Desa ParkCity', lat: 3.18615, lng: 101.62741 },
  { n: 'Taman Rimba Kiara (TTDI)', lat: 3.13829, lng: 101.6328 },
  { n: 'Bukit Jalil Recreational Park', lat: 3.05285, lng: 101.67584 },
  { n: 'KL Forest Eco Park', lat: 3.15293, lng: 101.70269 },
  { n: 'Taman Jaya Park', lat: 3.10555, lng: 101.65054 },
  { n: 'Kepong Metropolitan Park', lat: 3.22402, lng: 101.64581 },
  { n: 'Putrajaya Botanical Garden', lat: 2.94643, lng: 101.69678 },
  { n: 'Cyberjaya Lake Gardens', lat: 2.93775, lng: 101.64303 },
]

async function fetchBuffer(url: string): Promise<Buffer> {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'KiviloBuild/1.0' },
    signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok) {
    throw new Error(`GET ${url} failed with HTTP ${response.status}`)
  }
  return Buffer.from(await response.arrayBuffer())
}

async function buildPostcodes(): Promise<Record<string, PostcodeEntry>> {
  console.log('Downloading Malaysia postcodes dataset...')
  const raw = JSON.parse((await fetchBuffer(POSTCODES_URL)).toString('utf8')) as {
    state?: Array<{
      name?: string
      city?: Array<{ name?: string; postcode?: string[] }>
    }>
  }

  const out: Record<string, PostcodeEntry> = {}
  for (const state of raw.state ?? []) {
    const rawState = (state.name ?? '').trim()
    const normalizedState = STATE_RENAMES[rawState] ?? rawState
    if (!normalizedState) continue
    const isKv = KLANG_VALLEY_STATES.has(normalizedState)
    for (const city of state.city ?? []) {
      const cityName = (city.name ?? '').trim()
      if (!cityName) continue
      for (const pc of city.postcode ?? []) {
        const cleanPc = pc.trim()
        if (!/^\d{5}$/.test(cleanPc)) continue
        if (!out[cleanPc]) {
          out[cleanPc] = isKv
            ? { c: cityName, s: normalizedState, kv: 1 }
            : { c: cityName, s: normalizedState }
        }
      }
    }
  }

  const count = Object.keys(out).length
  if (count < 2900) {
    throw new Error(`Expected >2900 Malaysian postcodes, got ${count}`)
  }
  const checks: Array<[string, string]> = [
    ['50480', 'Kuala Lumpur'],
    ['47500', 'Selangor'],
    ['63000', 'Selangor'],
    ['10200', 'Penang'],
    ['80000', 'Johor'],
  ]
  for (const [pc, expectedState] of checks) {
    const hit = out[pc]
    if (!hit || hit.s !== expectedState) {
      throw new Error(`Postcode spot-check failed for ${pc}: ${JSON.stringify(hit)}`)
    }
  }
  console.log(`  Postcodes: ${count}`)
  return out
}

async function buildRapidKlStations(): Promise<RailStationEntry[]> {
  console.log('Downloading Prasarana rapid-rail-kl GTFS...')
  const zip = unzipEntries(await fetchBuffer(PRASARANA_RAIL_URL))
  const stopsBuf = zip.get('stops.txt')
  if (!stopsBuf) throw new Error('Prasarana GTFS missing stops.txt')
  const rows = parseCsv(stopsBuf.toString('utf8'))

  const stations: RailStationEntry[] = []
  for (const row of rows) {
    const id = (row.stop_id ?? '').trim().toUpperCase()
    const rawName = (row.stop_name ?? '').trim()
    const lat = Number(row.stop_lat)
    const lng = Number(row.stop_lon)
    if (!id || !rawName) continue
    assertMyBounds(lat, lng, `Prasarana ${id} ${rawName}`, true)
    stations.push({
      id,
      n: titleCaseMalaysianName(rawName),
      k: prasaranaKindFromId(id),
      lat: round5(lat),
      lng: round5(lng),
    })
  }
  console.log(`  Prasarana rail stops: ${stations.length}`)
  return stations
}

async function buildKtmbKomuterStations(): Promise<RailStationEntry[]> {
  console.log('Downloading KTMB GTFS...')
  const zip = unzipEntries(await fetchBuffer(KTMB_URL))
  const tripsBuf = zip.get('trips.txt')
  const stopTimesBuf = zip.get('stop_times.txt')
  const stopsBuf = zip.get('stops.txt')
  if (!tripsBuf || !stopTimesBuf || !stopsBuf) {
    throw new Error('KTMB GTFS missing required trips/stop_times/stops files')
  }

  const kvTripIds = new Set<string>()
  for (const row of parseCsv(tripsBuf.toString('utf8'))) {
    if (KTMB_KLANG_VALLEY_ROUTES.has((row.route_id ?? '').trim())) {
      kvTripIds.add((row.trip_id ?? '').trim())
    }
  }

  const kvStopIds = new Set<string>()
  for (const row of parseCsv(stopTimesBuf.toString('utf8'))) {
    if (kvTripIds.has((row.trip_id ?? '').trim())) {
      kvStopIds.add((row.stop_id ?? '').trim())
    }
  }

  const stations: RailStationEntry[] = []
  for (const row of parseCsv(stopsBuf.toString('utf8'))) {
    const stopId = (row.stop_id ?? '').trim()
    if (!kvStopIds.has(stopId)) continue
    const rawName = (row.stop_name ?? '').trim()
    const lat = Number(row.stop_lat)
    const lng = Number(row.stop_lon)
    if (!rawName) continue
    assertMyBounds(lat, lng, `KTMB ${stopId} ${rawName}`, false)
    const override = KTMB_NAME_OVERRIDES[rawName.toUpperCase()]
    stations.push({
      id: 'KTM',
      n: override ?? titleCaseMalaysianName(rawName),
      k: 'KTM',
      lat: round5(lat),
      lng: round5(lng),
    })
  }
  console.log(`  KTMB Klang Valley Komuter stops: ${stations.length}`)
  return stations
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true })

  const [postcodes, rapidKl, ktmb] = await Promise.all([
    buildPostcodes(),
    buildRapidKlStations(),
    buildKtmbKomuterStations(),
  ])

  const railStations = [...rapidKl, ...ktmb, ...ERL_STATIONS]
  for (const st of ERL_STATIONS) {
    assertMyBounds(st.lat, st.lng, `ERL ${st.n}`, true)
  }
  for (const hw of HIGHWAYS) {
    assertMyBounds(hw.lat, hw.lng, `Highway ${hw.n}`, true)
  }
  for (const sc of SCHOOLS) {
    assertMyBounds(sc.lat, sc.lng, `School ${sc.n}`, true)
  }
  for (const mall of MALLS) {
    assertMyBounds(mall.lat, mall.lng, `Mall ${mall.n}`, true)
  }
  for (const hosp of HOSPITALS) {
    assertMyBounds(hosp.lat, hosp.lng, `Hospital ${hosp.n}`, true)
  }
  for (const park of PARKS) {
    assertMyBounds(park.lat, park.lng, `Park ${park.n}`, true)
  }

  const postcodesJson = JSON.stringify(postcodes)
  writeFileSync(POSTCODES_OUT, postcodesJson)
  console.log(`Wrote ${POSTCODES_OUT} (${(postcodesJson.length / 1024).toFixed(1)} KB)`)

  const landmarksPayload = {
    generatedAt: new Date().toISOString().slice(0, 10),
    sources: [
      'api.data.gov.my Prasarana rapid-rail-kl GTFS',
      'api.data.gov.my KTMB GTFS',
      'Klang Valley ERL, Expressways, International Schools, Universities, Malls, Hospitals, Parks (OSM verified)',
    ],
    railStations,
    highways: HIGHWAYS,
    schools: SCHOOLS,
    malls: MALLS,
    hospitals: HOSPITALS,
    parks: PARKS,
  }
  const landmarksJson = JSON.stringify(landmarksPayload)
  writeFileSync(LANDMARKS_OUT, landmarksJson)
  console.log(`Wrote ${LANDMARKS_OUT} (${(landmarksJson.length / 1024).toFixed(1)} KB)`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
