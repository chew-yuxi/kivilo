import hdbData from '@/data/sg-hdb-blocks.json'
import landedData from '@/data/sg-landed-zones.json'
import commercialData from '@/data/sg-commercial-zones.json'

export type SuggestedPropertyType = 'HDB' | 'PRIVATE_NON_LANDED' | 'LANDED' | 'COMMERCIAL'
export type SuggestedSubType = 'GCB' | 'LANDED' | 'CONDO' | 'HDB' | 'COMMERCIAL'

export type PropertyTypeSuggestion = {
  suggestedPropertyType: SuggestedPropertyType | null
  suggestedSubType: SuggestedSubType | null
  suggestedBedrooms: number | null
  suggestedBathrooms: number | null
  suggestionReason: string | null
}

export type SingaporeAddressInput = {
  blkNo?: string | null
  roadName?: string | null
  building?: string | null
  postalCode?: string | null
  latitude?: number | null
  longitude?: number | null
}

type CompactZone = {
  k: string
  n?: string
  b: number[]
  p: number[][]
}

type ZoneDataset = {
  scale: number
  zones: CompactZone[]
}

const HDB_BLOCKS = hdbData.blocks as Record<string, string>
const LANDED_ZONES = landedData as ZoneDataset
const COMMERCIAL_ZONES = commercialData as ZoneDataset

const STREET_ABBR: Record<string, string> = {
  AVENUE: 'AVE',
  BOULEVARD: 'BLVD',
  BUKIT: 'BT',
  CENTRAL: 'CTRL',
  CLOSE: 'CL',
  COMMONWEALTH: "C'WEALTH",
  COURT: 'CT',
  CRESCENT: 'CRES',
  DRIVE: 'DR',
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
  ROAD: 'RD',
  SAINT: 'ST',
  SOUTH: 'STH',
  SQUARE: 'SQ',
  STREET: 'ST',
  TANJONG: 'TG',
  TERRACE: 'TER',
  UPPER: 'UPP',
  WALK: 'WK',
}

export function normalizeSingaporeStreet(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map((word) => STREET_ABBR[word] ?? word)
    .join(' ')
}

function pointInRing(x: number, y: number, ring: number[]): boolean {
  let inside = false
  const len = ring.length
  for (let i = 0, j = len - 2; i < len; j = i, i += 2) {
    const xi = ring[i]
    const yi = ring[i + 1]
    const xj = ring[j]
    const yj = ring[j + 1]
    const intersects = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi
    if (intersects) inside = !inside
  }
  return inside
}

function findZone(dataset: ZoneDataset, latitude: number, longitude: number): CompactZone | null {
  const x = longitude * dataset.scale
  const y = latitude * dataset.scale
  for (const zone of dataset.zones) {
    const [minX, minY, maxX, maxY] = zone.b
    if (x < minX || x > maxX || y < minY || y > maxY) continue
    if (!pointInRing(x, y, zone.p[0])) continue
    let inHole = false
    for (let h = 1; h < zone.p.length; h++) {
      if (pointInRing(x, y, zone.p[h])) {
        inHole = true
        break
      }
    }
    if (!inHole) return zone
  }
  return null
}

const HDB_FLAT_HINTS: Record<string, { bedrooms: number; bathrooms: number; label: string }> = {
  '1R': { bedrooms: 1, bathrooms: 1, label: '1-room' },
  '2R': { bedrooms: 1, bathrooms: 1, label: '2-room' },
  '3R': { bedrooms: 2, bathrooms: 2, label: '3-room' },
  '4R': { bedrooms: 3, bathrooms: 2, label: '4-room' },
  '5R': { bedrooms: 3, bathrooms: 2, label: '5-room' },
  EX: { bedrooms: 3, bathrooms: 2, label: 'Executive' },
}

const RESIDENTIAL_BUILDING_PATTERN =
  /\b(CONDOMINIUM|CONDO|RESIDENCES|RESIDENCE|APARTMENTS|APARTMENT|MANSIONS|MANSION|SUITES|LOFTS|LOFT|VILLE|REGENCY|PARKVIEW|WATERFRONT|INTERLACE|REFLECTIONS)\b/i

const COMMERCIAL_BUILDING_PATTERN =
  /\b(BUSINESS PARK|INDUSTRIAL|TECHPARK|WAREHOUSE|FACTORY|SHOPPING CENTRE|SHOPPING CENTER|MALL|FINANCIAL CENTRE|OFFICE TOWER|COMMERCIAL|PLAZA|TOWER|TOWERS|BUILDING|CENTRE|CENTER|EXCHANGE|HUB)\b/i

const NON_RESIDENTIAL_CIVIC_PATTERN =
  /\b(SCHOOL|COLLEGE|UNIVERSITY|CHURCH|TEMPLE|MOSQUE|HOSPITAL|CLINIC|POLYCLINIC|COMMUNITY CLUB|COMMUNITY CENTRE|STATION|MRT|LRT|FIRE STATION|POLICE|POST OFFICE|LIBRARY|MUSEUM|EMBASSY|COURT|PRISON|DEPOT|TERMINAL|CARPARK|CAR PARK)\b/i

const EMPTY_SUGGESTION: PropertyTypeSuggestion = {
  suggestedPropertyType: null,
  suggestedSubType: null,
  suggestedBedrooms: null,
  suggestedBathrooms: null,
  suggestionReason: null,
}

function finiteCoord(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/// Pure Singapore property-type best-guess classifier backed by official static
/// data.gov.sg datasets (HDB Property Information, URA Master Plan SDCP Landed Housing
/// Area, and URA Master Plan Land Use). Zero external API calls at runtime.
export function classifySingaporeAddress(input: SingaporeAddressInput): PropertyTypeSuggestion {
  const blk = input.blkNo?.trim().toUpperCase() ?? ''
  const road = input.roadName ? normalizeSingaporeStreet(input.roadName) : ''
  const building = input.building?.trim() ?? ''
  const lat = finiteCoord(input.latitude)
  const lng = finiteCoord(input.longitude)

  // 1. Official HDB block lookup (block + normalized street).
  if (blk && road) {
    const key = `${blk}|${road}`
    if (Object.prototype.hasOwnProperty.call(HDB_BLOCKS, key)) {
      const code = HDB_BLOCKS[key]
      if (code === 'C') {
        return {
          suggestedPropertyType: 'COMMERCIAL',
          suggestedSubType: 'COMMERCIAL',
          suggestedBedrooms: null,
          suggestedBathrooms: null,
          suggestionReason: 'HDB commercial block',
        }
      }
      const hint = HDB_FLAT_HINTS[code]
      return {
        suggestedPropertyType: 'HDB',
        suggestedSubType: 'HDB',
        suggestedBedrooms: hint?.bedrooms ?? null,
        suggestedBathrooms: hint?.bathrooms ?? null,
        suggestionReason: hint ? `HDB block (${hint.label})` : 'HDB block',
      }
    }
  }

  // 2. Official URA Master Plan SDCP Landed Housing Area polygons (GCBA vs Landed).
  if (lat !== null && lng !== null) {
    const landed = findZone(LANDED_ZONES, lat, lng)
    if (landed) {
      if (landed.k === 'G') {
        return {
          suggestedPropertyType: 'LANDED',
          suggestedSubType: 'GCB',
          suggestedBedrooms: null,
          suggestedBathrooms: null,
          suggestionReason: landed.n ? `Good Class Bungalow area (${landed.n})` : 'Good Class Bungalow area',
        }
      }
      return {
        suggestedPropertyType: 'LANDED',
        suggestedSubType: 'LANDED',
        suggestedBedrooms: null,
        suggestedBathrooms: null,
        suggestionReason: 'Landed housing area',
      }
    }
  }

  // 3. Explicit residential condominium / apartment building names win before commercial
  // zoning so mixed-use condo towers (e.g. Marina One Residences) stay Condo.
  if (building && RESIDENTIAL_BUILDING_PATTERN.test(building) && !/\bSERVICED OFFICE\b/i.test(building)) {
    return {
      suggestedPropertyType: 'PRIVATE_NON_LANDED',
      suggestedSubType: 'CONDO',
      suggestedBedrooms: null,
      suggestedBathrooms: null,
      suggestionReason: 'Private condo or apartment',
    }
  }

  // 4. Official URA Master Plan Land Use Commercial / Business polygons.
  if (lat !== null && lng !== null) {
    const commercial = findZone(COMMERCIAL_ZONES, lat, lng)
    if (commercial) {
      return {
        suggestedPropertyType: 'COMMERCIAL',
        suggestedSubType: 'COMMERCIAL',
        suggestedBedrooms: null,
        suggestedBathrooms: null,
        suggestionReason: commercial.k === 'C' ? 'Commercial zone' : 'Business or industrial zone',
      }
    }
  }

  // 5. Fallback building-name hints when outside the polygon layers above.
  if (building) {
    if (COMMERCIAL_BUILDING_PATTERN.test(building)) {
      return {
        suggestedPropertyType: 'COMMERCIAL',
        suggestedSubType: 'COMMERCIAL',
        suggestedBedrooms: null,
        suggestedBathrooms: null,
        suggestionReason: 'Commercial building',
      }
    }
    if (!NON_RESIDENTIAL_CIVIC_PATTERN.test(building)) {
      return {
        suggestedPropertyType: 'PRIVATE_NON_LANDED',
        suggestedSubType: 'CONDO',
        suggestedBedrooms: null,
        suggestedBathrooms: null,
        suggestionReason: 'Private condo or apartment',
      }
    }
  }

  return EMPTY_SUGGESTION
}
