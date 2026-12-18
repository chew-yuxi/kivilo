import type { CddActingCapacity, CddIdType } from '@/generated/prisma'
import { COUNTRIES } from '@/lib/countries'
import { ENTITY_TYPES, type EntityType } from './cea-forms'
import { idNumberProblem, normalizeIdNumber } from './id-number'

export type { EntityType }

/// Every rule an individual's or entity's particulars must meet before they are stored and
/// screened. Pure, so the client's form and the agent's in-person form (ported to Dart in
/// `mobile/lib/models/cdd.dart`) run the same checks as the server, which stays the
/// authority. Anything that cannot be right is refused with what to fix, never stored.

export type ParticularsField =
  | 'legalName'
  | 'dateOfBirth'
  | 'nationality'
  | 'address'
  | 'occupation'
  | 'actingCapacity'
  | 'idNumber'
  | 'pepDetails'
  | 'clientSignatureDataUrl'
  | 'entityDetails'
  | 'beneficialOwners'

export type ParticularsProblem = { field: ParticularsField; message: string }

export type OnBehalfOfDetails = {
  authorised?: boolean
  name?: string | null
  idType?: CddIdType | null
  idNumber?: string | null
  idNumberLast4?: string | null
  nationality?: string | null
  dateOfBirth?: string | null
  address?: string | null
  occupation?: string | null
  entityName?: string | null
  registrationNumber?: string | null
  registrationNumberLast4?: string | null
  registrationNumberMasked?: string | null
  notes?: string | null
}

export type IndividualParticulars = {
  legalName: string
  idType: CddIdType
  idNumber: string
  nationality: string
  dateOfBirth?: string | null
  address: string
  occupation?: string | null
  actingCapacity?: CddActingCapacity
  onBehalfOfDetails?: OnBehalfOfDetails | null
  clientSignatureDataUrl?: string | null
  pepDeclared: boolean
  pepDetails?: string | null
}

export type SeniorManagementPerson = {
  designation: string
  fullName: string
  idType?: 'NRIC' | 'FIN' | 'PASSPORT' | null
  idNumber?: string | null
  idNumberLast4?: string | null
  nationality: string
}

export type EntityDetails = {
  entityName: string
  registrationNumber: string
  registeredAddress: string
  principalBusinessAddress?: string | null
  telephone?: string | null
  email?: string | null
  incorporationDate: string
  countryOfIncorporation: string
  businessActivity: string
  entityType: EntityType
  entityTypeOther?: string | null
  representativeAuthorised: boolean
  representativeName?: string | null
  seniorManagementAreBeneficialOwners?: boolean
  seniorManagement: SeniorManagementPerson[]
}

export type BeneficialOwnerInput = {
  legalName: string
  idType: 'NRIC' | 'FIN' | 'PASSPORT'
  idNumber: string
  nationality: string
  dateOfBirth: string
  address?: string | null
  occupation?: string | null
  ownershipPercent?: number | null
  pepDeclared: boolean
}

export type EntityParticulars = {
  entityDetails: EntityDetails
  beneficialOwners: BeneficialOwnerInput[]
  actingCapacity?: CddActingCapacity
  onBehalfOfDetails?: OnBehalfOfDetails | null
  clientSignatureDataUrl?: string | null
  pepDeclared?: boolean
  pepDetails?: string | null
}

const COUNTRY_NAMES = new Set<string>(COUNTRIES)
// Letters in any script, marks, spaces and the punctuation names carry: O'Brien, Siti
// binte Ali, Tan Ah Kow @ Tan Kow, s/o, d/o, Lim (Lin), Jean-Luc.
const NAME = /^[\p{L}\p{M}][\p{L}\p{M} .,'’@/()-]*$/u
const PNG_DATA_URL = /^data:image\/png;base64,([A-Za-z0-9+/=\s]+)$/
const PNG_MAGIC_HEADER = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const
const MAX_SIGNATURE_BYTES = 2 * 1024 * 1024

/// Validates an optional PNG signature data URL (must be valid PNG base64 with an
/// 8-byte PNG magic header and <= 2 MB decoded).
export function signatureDataUrlProblem(dataUrl: string | null | undefined): string | null {
  if (!dataUrl) return null
  const match = PNG_DATA_URL.exec(dataUrl.trim())
  if (!match) return 'Signature must be a PNG image data URL'
  const base64 = match[1].replace(/\s+/g, '')
  if (base64.length < 12 || base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    return 'Signature must be a PNG image data URL'
  }
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0
  const decodedBytes = Math.floor((base64.length * 3) / 4) - padding
  if (decodedBytes < PNG_MAGIC_HEADER.length || decodedBytes > MAX_SIGNATURE_BYTES) {
    return 'Signature image must be 2 MB or smaller'
  }
  let headerBytes: string
  try {
    headerBytes = atob(base64.slice(0, 12))
  } catch {
    return 'Signature must be a PNG image data URL'
  }
  if (headerBytes.length < PNG_MAGIC_HEADER.length) {
    return 'Signature must be a PNG image data URL'
  }
  for (let i = 0; i < PNG_MAGIC_HEADER.length; i++) {
    if (headerBytes.charCodeAt(i) !== PNG_MAGIC_HEADER[i]) {
      return 'Signature must be a PNG image data URL'
    }
  }
  return null
}

/// Returns Singapore civil calendar date (Asia/Singapore) represented at UTC midnight
/// so birth-date and incorporation-date checks follow Singapore time rather than UTC.
function singaporeTodayDate(now: Date): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Singapore',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const part = (type: string) => Number(parts.find((entry) => entry.type === type)?.value ?? '0')
  return new Date(Date.UTC(part('year'), part('month') - 1, part('day')))
}

/// The client's age in whole years on `today`, from an ISO date.
function ageOn(born: Date, today: Date) {
  const age = today.getUTCFullYear() - born.getUTCFullYear()
  const before = today.getUTCMonth() < born.getUTCMonth()
    || (today.getUTCMonth() === born.getUTCMonth() && today.getUTCDate() < born.getUTCDate())
  return before ? age - 1 : age
}

function parseIsoDate(iso: string | null | undefined): Date | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null
  const parsed = new Date(`${iso}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== iso) return null
  return parsed
}

function actingCapacityProblem(
  actingCapacity: CddActingCapacity | undefined,
  onBehalfOfDetails: OnBehalfOfDetails | null | undefined,
): ParticularsProblem | null {
  if (!actingCapacity || actingCapacity === 'SELF') return null
  if (!onBehalfOfDetails) {
    return { field: 'actingCapacity', message: 'Enter the details of the person or entity you are acting on behalf of' }
  }
  const principalName = actingCapacity === 'ON_BEHALF_OF_ENTITY'
    ? (onBehalfOfDetails.entityName?.trim() || onBehalfOfDetails.name?.trim() || '')
    : (onBehalfOfDetails.name?.trim() || onBehalfOfDetails.entityName?.trim() || '')
  if (principalName.length < 2) {
    return {
      field: 'actingCapacity',
      message: actingCapacity === 'ON_BEHALF_OF_ENTITY'
        ? 'Enter the name of the entity you are acting on behalf of'
        : 'Enter the full name of the individual you are acting on behalf of',
    }
  }
  if (onBehalfOfDetails.authorised !== true) {
    return {
      field: 'actingCapacity',
      message: 'Confirm that you are authorised to act on behalf of the named party',
    }
  }
  return null
}

/// The first problem, field by field in the order the form asks, or null.
export function particularsProblem(input: IndividualParticulars, today = new Date()): ParticularsProblem | null {
  const sgToday = singaporeTodayDate(today)
  const name = input.legalName.trim()
  if (name.length < 2 || [...name.matchAll(/\p{L}/gu)].length < 2) {
    return { field: 'legalName', message: 'Enter the full name as it appears on the ID' }
  }
  if (!NAME.test(name) || name.length > 120) {
    return { field: 'legalName', message: 'The name can only have letters, spaces and . , \' - @ / ( )' }
  }

  const born = parseIsoDate(input.dateOfBirth)
  if (!born) {
    return { field: 'dateOfBirth', message: 'Enter the date of birth as it appears on the ID' }
  }
  const age = ageOn(born, sgToday)
  if (born > sgToday) return { field: 'dateOfBirth', message: 'The date of birth cannot be in the future' }
  if (age < 18) return { field: 'dateOfBirth', message: 'A party to a tenancy must be at least 18' }
  if (age > 120) return { field: 'dateOfBirth', message: 'Check the year of birth' }

  if (!COUNTRY_NAMES.has(input.nationality)) {
    return { field: 'nationality', message: 'Choose the nationality from the list' }
  }

  if (input.occupation && input.occupation.trim().length > 120) {
    return { field: 'occupation', message: 'Occupation must be 120 characters or fewer' }
  }

  const address = input.address.trim()
  if (address.length < 10 || !/\p{L}/u.test(address) || !/\d/.test(address)) {
    return { field: 'address', message: 'Enter the full residential address, with the block or house number and postal code' }
  }

  const capacityProblem = actingCapacityProblem(input.actingCapacity, input.onBehalfOfDetails)
  if (capacityProblem) return capacityProblem

  const idProblem = idNumberProblem(input.idType, input.idNumber)
  if (idProblem) return { field: 'idNumber', message: idProblem }
  const id = normalizeIdNumber(input.idNumber)
  // S and T record the century of birth, for citizens and permanent residents alike.
  if (input.idType === 'NRIC') {
    const bornIn2000s = born.getUTCFullYear() >= 2000
    if (id[0] === 'S' && bornIn2000s) {
      return { field: 'idNumber', message: 'An NRIC starting with S is for someone born before 2000. Check the NRIC and date of birth against the card' }
    }
    if (id[0] === 'T' && !bornIn2000s) {
      return { field: 'idNumber', message: 'An NRIC starting with T is for someone born in 2000 or later. Check the NRIC and date of birth against the card' }
    }
  }
  if (input.idType === 'FIN' && input.nationality === 'Singapore') {
    return { field: 'idNumber', message: 'A FIN is issued to foreigners. A Singapore citizen uses their NRIC' }
  }

  if (input.pepDeclared && (input.pepDetails?.trim().length ?? 0) < 5) {
    return { field: 'pepDetails', message: 'Say which public position is held, and by whom' }
  }

  const sigProblem = signatureDataUrlProblem(input.clientSignatureDataUrl)
  if (sigProblem) return { field: 'clientSignatureDataUrl', message: sigProblem }

  return null
}

const VALID_ENTITY_TYPES = new Set<EntityType>(ENTITY_TYPES)

/// Validates Form A2 / U2 company/entity particulars and every beneficial owner.
export function entityParticularsProblem(input: EntityParticulars, today = new Date()): ParticularsProblem | null {
  const sgToday = singaporeTodayDate(today)
  const e = input.entityDetails
  const entityName = e.entityName.trim()
  if (entityName.length < 2 || entityName.length > 200) {
    return { field: 'entityDetails', message: 'Enter the full name of the entity as per ACRA records' }
  }
  const normalizedUen = normalizeIdNumber(e.registrationNumber)
  if (normalizedUen.length < 5) {
    return { field: 'entityDetails', message: 'Check the UEN or company registration number: at least 5 letters and digits' }
  }
  const uenProblem = idNumberProblem('COMPANY_REGISTRATION', e.registrationNumber)
  if (uenProblem) return { field: 'entityDetails', message: uenProblem }

  const regAddr = e.registeredAddress.trim()
  if (regAddr.length < 10 || !/\p{L}/u.test(regAddr) || !/\d/.test(regAddr)) {
    return { field: 'entityDetails', message: 'Enter the full registered office address' }
  }

  const incDate = parseIsoDate(e.incorporationDate)
  if (!incDate || incDate > sgToday) {
    return { field: 'entityDetails', message: 'Enter a valid date of incorporation or registration' }
  }

  if (!COUNTRY_NAMES.has(e.countryOfIncorporation)) {
    return { field: 'entityDetails', message: 'Choose the country or territory of incorporation from the list' }
  }

  if (e.businessActivity.trim().length < 2 || e.businessActivity.trim().length > 200) {
    return { field: 'entityDetails', message: 'Enter the main business activity of the entity' }
  }

  if (!VALID_ENTITY_TYPES.has(e.entityType)) {
    return { field: 'entityDetails', message: 'Choose a valid entity or legal arrangement type' }
  }
  if (e.entityType === 'OTHERS' && !e.entityTypeOther?.trim()) {
    return { field: 'entityDetails', message: 'Specify the entity or legal arrangement type' }
  }

  if (e.representativeAuthorised !== true) {
    return { field: 'entityDetails', message: 'Confirm that the representative is authorised to act for the entity' }
  }
  if (!e.representativeName || e.representativeName.trim().length < 2) {
    return { field: 'entityDetails', message: 'Enter the full name of the authorised representative' }
  }

  if (!e.seniorManagementAreBeneficialOwners && e.seniorManagement.length === 0) {
    return {
      field: 'entityDetails',
      message: 'Add at least one senior management person, or confirm senior management are the beneficial owners',
    }
  }

  for (let i = 0; i < e.seniorManagement.length; i++) {
    const sm = e.seniorManagement[i]
    if (sm.fullName.trim().length < 2 || sm.designation.trim().length < 2) {
      return { field: 'entityDetails', message: `Enter the full name and designation for senior management person ${i + 1}` }
    }
    if (!COUNTRY_NAMES.has(sm.nationality)) {
      return { field: 'entityDetails', message: `Choose the nationality for senior management person ${i + 1}` }
    }
  }

  const capacityProblem = actingCapacityProblem(input.actingCapacity, input.onBehalfOfDetails)
  if (capacityProblem) return capacityProblem

  if (!Array.isArray(input.beneficialOwners) || input.beneficialOwners.length === 0) {
    return { field: 'beneficialOwners', message: 'Add at least one beneficial owner for this entity' }
  }

  for (let i = 0; i < input.beneficialOwners.length; i++) {
    const bo = input.beneficialOwners[i]
    const label = `Beneficial owner ${i + 1}`
    const boName = bo.legalName.trim()
    if (boName.length < 2 || [...boName.matchAll(/\p{L}/gu)].length < 2 || !NAME.test(boName) || boName.length > 120) {
      return { field: 'beneficialOwners', message: `${label}: enter the full name as on the ID` }
    }
    const born = parseIsoDate(bo.dateOfBirth)
    if (!born || born > sgToday) {
      return { field: 'beneficialOwners', message: `${label}: enter a valid date of birth` }
    }
    const age = ageOn(born, sgToday)
    if (age < 18 || age > 120) {
      return { field: 'beneficialOwners', message: `${label}: check the date of birth` }
    }
    if (!COUNTRY_NAMES.has(bo.nationality)) {
      return { field: 'beneficialOwners', message: `${label}: choose the nationality from the list` }
    }
    const boIdProblem = idNumberProblem(bo.idType, bo.idNumber)
    if (boIdProblem) {
      return { field: 'beneficialOwners', message: `${label}: ${boIdProblem}` }
    }
    const boId = normalizeIdNumber(bo.idNumber)
    if (bo.idType === 'NRIC') {
      const bornIn2000s = born.getUTCFullYear() >= 2000
      if (boId[0] === 'S' && bornIn2000s) {
        return { field: 'beneficialOwners', message: `${label}: NRIC starting with S must match a birth year before 2000` }
      }
      if (boId[0] === 'T' && !bornIn2000s) {
        return { field: 'beneficialOwners', message: `${label}: NRIC starting with T must match a birth year from 2000 onwards` }
      }
    }
    if (bo.idType === 'FIN' && bo.nationality === 'Singapore') {
      return { field: 'beneficialOwners', message: `${label}: a Singapore citizen uses their NRIC, not a FIN` }
    }
    if (bo.ownershipPercent !== null && bo.ownershipPercent !== undefined) {
      if (
        !Number.isFinite(bo.ownershipPercent) ||
        bo.ownershipPercent < 0.01 ||
        bo.ownershipPercent > 100
      ) {
        return { field: 'beneficialOwners', message: `${label}: ownership percentage must be between 0.01 and 100` }
      }
      if (Math.abs(Math.round(bo.ownershipPercent * 100) - bo.ownershipPercent * 100) >= 1e-9) {
        return { field: 'beneficialOwners', message: `${label}: ownership percentage can have at most 2 decimal places` }
      }
    }
  }

  const sigProblem = signatureDataUrlProblem(input.clientSignatureDataUrl)
  if (sigProblem) return { field: 'clientSignatureDataUrl', message: sigProblem }

  return null
}
