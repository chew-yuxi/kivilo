import { createHash } from 'node:crypto'
import { Resend } from 'resend'
import { z } from 'zod'
import { Prisma, type CeaAgencyAgreement, type CeaAgencyFormCode, type CeaDocumentStatus, type Stakeholder } from '@/generated/prisma'
import { actsAsAgent, managedTenancies } from '@/lib/auth'
import { decryptIdNumber, encryptIdNumber, maskIdNumber } from '@/lib/cdd/crypto'
import { CddInputError, CddStateError } from '@/lib/cdd/errors'
import { normalizeIdNumber } from '@/lib/cdd/id-number'
import { dueDiligenceApplies } from '@/lib/country'
import { db } from '@/lib/db'
import { recordServerError } from '@/lib/errors'
import { propertyLabel } from '@/lib/format'
import { recordEvent } from '@/lib/property-history'
import { reportBranding } from '@/lib/report-agent'
import {
  CEA_FORMS,
  formatCeaDate,
  formatUtcIsoDate,
  isWithinThreeCalendarMonths,
  maxExclusiveExpiryDate,
  parseUtcCalendarDate,
  sanitizeIpAddress,
  stripTrailingRenewal,
} from './statutory-text'

/// Pack 1: CEA Prescribed Estate Agency Agreements (Forms 3, 4, 7, 8).
/// All authorization happens in the data layer with uniform "Agreement not found"
/// refusals so IDs cannot be enumerated. Every client, interpreter, and salesperson ID
/// number is encrypted at rest with AES-256-GCM, returned masked in API responses,
/// and decrypted strictly on the server when rendering the official CEA Form PDF.

const AGREEMENT_NOT_FOUND = 'Agreement not found'
const TENANCY_NOT_FOUND = 'Tenancy not found'
const NOT_SINGAPORE = 'CEA prescribed estate agency agreements apply to residential properties in Singapore only'
const PNG_SIGNATURE_RE = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/
const PNG_DATA_URL_PREFIX = 'data:image/png;base64,'
const PNG_MAGIC_BYTES = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const
const MAX_SIGNATURE_LEN = 2_000_000
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const MAX_SENDS_PER_24H = 8
const RESEND_COOLDOWN_MS = 2 * 60 * 1000
const MAX_ACTIVE_AGREEMENTS_PER_TENANCY = 10

export type StoredCeaClient = {
  slot: 1 | 2 | 3 | 4
  name: string
  idNumberEncrypted: string
  idNumberLast4: string
  address: string
  email: string | null
  hasInterpreter: boolean
  interpreterName: string | null
  interpreterIdNumberEncrypted: string | null
  interpreterIdNumberLast4: string | null
}

export type CeaAgreementPayload = {
  clients: StoredCeaClient[]
  estateAgent: {
    name: string
    licenceNo: string
    address: string
  }
  propertyDescription: string
  commencementOnAgreementDate: boolean
  expectedRental: {
    amountWords: string
    amountNumeric: string
    period: string
  } | null
  commission: {
    leasePeriod: string
    mode: 'FIXED_AMOUNT' | 'RENT_EQUIVALENT'
    fixedAmount: string | null
    rentEquivalent: string | null
    gstPayable: boolean
    gstTreatment: 'INCLUSIVE' | 'EXCLUSIVE' | null
    leaseRecord: string | null
    renewalPayable: boolean
    renewalOrdinal: string | null
    renewalMode: 'FIXED_AMOUNT' | 'RENT_EQUIVALENT' | null
    renewalFixedAmount: string | null
    renewalRentEquivalent: string | null
    renewalLeasePeriod: string | null
  }
  disclosure: {
    hasConflict: boolean
    conflictDetails: string | null
  }
  coBroking: {
    allowed: boolean
  }
  landlordWarranty: 'OWNER' | 'DULY_AUTHORISED' | null
  additionalTerms: string | null
  additionalTermsDate: string | null
  salesperson: {
    capacity: 'SALESPERSON' | 'ESTATE_AGENT'
    name: string
    idNumberEncrypted: string | null
    idNumberLast4: string | null
    address: string
    registrationNo: string
    telephone: string
  }
}

export type StoredAgreementSignature = {
  imageData: string
  initialsImageData: string | null
  initialsText: string
  signedAt: string
  signedById: string | null
  signerName: string
  signingMethod: 'IN_PERSON' | 'REMOTE_OTP'
  ipAddress: string | null
}

export type StoredClientSignature = StoredAgreementSignature & {
  slot: 1 | 2 | 3 | 4
  interpreterSignature: {
    imageData: string
    signedAt: string
    interpreterName: string
  } | null
}

export type SerializedCeaClient = {
  slot: 1 | 2 | 3 | 4
  name: string
  idNumberLast4: string
  idNumberMasked: string
  address: string
  email: string | null
  hasInterpreter: boolean
  interpreterName: string | null
  interpreterIdNumberLast4: string | null
  interpreterIdNumberMasked: string | null
}

export type SerializedAgreementSignature = Omit<StoredAgreementSignature, 'ipAddress'>

export type SerializedClientSignature = Omit<StoredClientSignature, 'ipAddress'>

export type SerializedCeaAgreement = {
  id: string
  tenancyId: string | null
  propertyId: string
  agentId: string
  agencyId: string | null
  formCode: CeaAgencyFormCode
  formNumber: '3' | '4' | '7' | '8'
  exclusive: boolean
  clientRole: 'LANDLORD' | 'TENANT'
  status: CeaDocumentStatus
  isRenewalAgreement: boolean
  renewalOrdinal: string | null
  agreementDate: string
  commencementDate: string | null
  expiryDate: string | null
  signingRound: number
  contentHash: string | null
  hasPdf: boolean
  sentAt: string | null
  completedAt: string | null
  createdAt: string
  updatedAt: string
  payload: Omit<CeaAgreementPayload, 'clients' | 'salesperson'> & {
    clients: SerializedCeaClient[]
    salesperson: {
      capacity: 'SALESPERSON' | 'ESTATE_AGENT'
      name: string
      idNumberLast4: string | null
      idNumberMasked: string | null
      address: string
      registrationNo: string
      telephone: string
    }
  }
  salespersonSignature: SerializedAgreementSignature | null
  clientSignatures: SerializedClientSignature[]
}

const clientInputSchema = z.object({
  slot: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  name: z.string().trim().min(1, 'Client name is required').max(200),
  idNumber: z.string().trim().min(4, 'Client NRIC/FIN/Passport or UEN must be at least 4 characters').max(64).optional(),
  address: z.string().trim().min(1, 'Client address is required').max(500),
  email: z.string().trim().email('Enter a valid client email address').nullable().optional(),
  hasInterpreter: z.boolean().default(false),
  interpreterName: z.string().trim().max(200).nullable().optional(),
  interpreterIdNumber: z.string().trim().min(4).max(64).nullable().optional(),
})

const agreementBaseSchema = z.object({
  formCode: z.enum(['FORM_3', 'FORM_4', 'FORM_7', 'FORM_8']),
  isRenewalAgreement: z.boolean().default(false),
  renewalOrdinal: z.string().trim().max(40).nullable().optional(),
  agreementDate: z.string().regex(ISO_DATE_RE, 'Agreement date must be YYYY-MM-DD'),
  commencementOnAgreementDate: z.boolean().default(true),
  commencementDate: z.string().regex(ISO_DATE_RE, 'Commencement date must be YYYY-MM-DD').nullable().optional(),
  expiryDate: z.string().regex(ISO_DATE_RE, 'Expiry date must be YYYY-MM-DD').nullable().optional(),
  clients: z.array(clientInputSchema).min(1, 'At least one client is required').max(4, 'At most four clients are supported'),
  estateAgent: z.object({
    name: z.string().trim().min(1, 'Estate Agent name is required').max(200),
    licenceNo: z.string().trim().min(1, 'Estate Agent licence number is required').max(64),
    address: z.string().trim().min(1, 'Estate Agent address is required').max(500),
  }),
  propertyDescription: z.string().trim().min(1, 'Property address or description is required').max(600),
  expectedRental: z
    .object({
      amountWords: z.string().trim().min(1, 'Expected rental in words is required').max(200),
      amountNumeric: z.string().trim().min(1, 'Expected rental amount is required').max(60),
      period: z.string().trim().min(1, 'Expected rental period is required').max(60),
    })
    .nullable()
    .optional(),
  commission: z.object({
    leasePeriod: z.string().trim().min(1, 'Lease period is required').max(80),
    mode: z.enum(['FIXED_AMOUNT', 'RENT_EQUIVALENT']),
    fixedAmount: z.string().trim().max(60).nullable().optional(),
    rentEquivalent: z.string().trim().max(80).nullable().optional(),
    gstPayable: z.boolean(),
    gstTreatment: z.enum(['INCLUSIVE', 'EXCLUSIVE']).nullable().optional(),
    leaseRecord: z.string().trim().max(400).nullable().optional(),
    renewalPayable: z.boolean().default(false),
    renewalOrdinal: z.string().trim().max(40).nullable().optional(),
    renewalMode: z.enum(['FIXED_AMOUNT', 'RENT_EQUIVALENT']).nullable().optional(),
    renewalFixedAmount: z.string().trim().max(60).nullable().optional(),
    renewalRentEquivalent: z.string().trim().max(80).nullable().optional(),
    renewalLeasePeriod: z.string().trim().max(80).nullable().optional(),
  }),
  disclosure: z.object({
    hasConflict: z.boolean().default(false),
    conflictDetails: z.string().trim().max(1000).nullable().optional(),
  }),
  coBroking: z.object({
    allowed: z.boolean().default(true),
  }),
  landlordWarranty: z.enum(['OWNER', 'DULY_AUTHORISED']).nullable().optional(),
  additionalTerms: z.string().max(10_000).nullable().optional(),
  additionalTermsDate: z.string().regex(ISO_DATE_RE, 'Additional terms date must be YYYY-MM-DD').nullable().optional(),
  salesperson: z.object({
    capacity: z.enum(['SALESPERSON', 'ESTATE_AGENT']).default('SALESPERSON'),
    name: z.string().trim().min(1, 'Salesperson or Estate Agent name is required').max(200),
    idNumber: z.string().trim().min(4).max(64).nullable().optional(),
    address: z.string().trim().min(1, 'Salesperson or Estate Agent address is required').max(500),
    registrationNo: z.string().trim().min(1, 'CEA Registration or Licence number is required').max(64),
    telephone: z.string().trim().min(1, 'Telephone number is required').max(40),
  }),
})

export type AgreementDraftInput = z.infer<typeof agreementBaseSchema>

const signInPersonSchema = z.discriminatedUnion('role', [
  z.object({
    role: z.literal('SALESPERSON'),
    imageData: z.string(),
    initialsImageData: z.string().nullable().optional(),
    initialsText: z.string().trim().max(8).optional(),
    expectedUpdatedAt: z.iso.datetime().optional(),
  }),
  z.object({
    role: z.literal('CLIENT'),
    slot: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
    imageData: z.string(),
    initialsImageData: z.string().nullable().optional(),
    initialsText: z.string().trim().max(8).optional(),
    interpreterImageData: z.string().nullable().optional(),
    expectedUpdatedAt: z.iso.datetime().optional(),
  }),
])

const signOwnSchema = z.object({
  slot: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
  signingRound: z.number().int().min(1),
  imageData: z.string(),
  initialsImageData: z.string().nullable().optional(),
  initialsText: z.string().trim().max(8).optional(),
  interpreterImageData: z.string().nullable().optional(),
})

export function canonicalJsonHash(value: unknown): string {
  const canonical = (item: unknown): unknown =>
    Array.isArray(item)
      ? item.map(canonical)
      : item && typeof item === 'object'
        ? Object.fromEntries(
            Object.keys(item)
              .sort()
              .map((key) => [key, canonical((item as Record<string, unknown>)[key])]),
          )
        : item
  return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex')
}

export function extractInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (parts.length === 0) return 'NA'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return parts
    .slice(0, 4)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
}

export function assertValidSignatureImage(imageData: string, label = 'signature') {
  if (!PNG_SIGNATURE_RE.test(imageData) || imageData.length > MAX_SIGNATURE_LEN) {
    throw new CddInputError(`Invalid ${label} image`)
  }
  const base64 = imageData.slice(PNG_DATA_URL_PREFIX.length)
  if (base64.length < 12 || base64.length % 4 !== 0) {
    throw new CddInputError(`Invalid ${label} image`)
  }
  if (/=/.test(base64.slice(0, -2)) || (base64.endsWith('=') && !/^[A-Za-z0-9+/]+={1,2}$/.test(base64))) {
    throw new CddInputError(`Invalid ${label} image`)
  }
  const prefixBytes = Buffer.from(base64.slice(0, 16), 'base64')
  if (
    prefixBytes.length < PNG_MAGIC_BYTES.length ||
    !PNG_MAGIC_BYTES.every((byte, idx) => prefixBytes[idx] === byte)
  ) {
    throw new CddInputError(`Invalid ${label} image`)
  }
}

/// Strips a leading currency symbol (`S$`, `$`, `SGD`) and commas, validates a positive
/// decimal money amount (up to 2 decimal places), and returns a clean formatted string
/// so inputs like `S$S$2,000`, `-500`, or `abc` can never be stored or printed.
export function cleanPositiveMoneyAmount(raw: string, label = 'Amount'): string {
  const stripped = raw
    .trim()
    .replace(/^(?:SGD|S\$|\$)\s*/i, '')
    .trim()
  if (!stripped || !/^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$/.test(stripped)) {
    throw new CddInputError(`${label} must be a valid positive amount in Singapore Dollars`)
  }
  const compact = stripped.replace(/,/g, '')
  const numeric = Number(compact)
  if (!Number.isFinite(numeric) || numeric <= 0) {
    throw new CddInputError(`${label} must be greater than zero`)
  }
  const [intPart, decPart] = compact.split('.')
  const formattedInt = intPart.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return decPart !== undefined ? `${formattedInt}.${decPart}` : formattedInt
}

function encryptValidatedIdNumber(raw: string, label: string) {
  const normalized = normalizeIdNumber(raw)
  if (normalized.length < 4) {
    throw new CddInputError(`${label} must contain at least 4 letters or digits`)
  }
  return encryptIdNumber(raw.trim())
}

/// Validates and compiles raw agreement input into Prisma columns + encrypted payload.
/// Reuses existing encrypted IDs on draft updates only when the role and person match.
export function validateAndPrepareAgreement(
  rawInput: unknown,
  existingPayload?: CeaAgreementPayload | null,
  existingFormCode?: CeaAgencyFormCode | null,
): {
  formCode: CeaAgencyFormCode
  isRenewalAgreement: boolean
  renewalOrdinal: string | null
  agreementDate: Date
  commencementDate: Date | null
  expiryDate: Date | null
  payload: CeaAgreementPayload
} {
  const parsedResult = agreementBaseSchema.safeParse(rawInput)
  if (!parsedResult.success) {
    const first = parsedResult.error.issues[0]
    throw new CddInputError(first ? first.message : 'Invalid agreement details')
  }
  const input = parsedResult.data
  const form = CEA_FORMS[input.formCode]

  let agreementDate: Date
  try {
    agreementDate = parseUtcCalendarDate(input.agreementDate)
  } catch (err) {
    throw new CddInputError(err instanceof Error ? err.message : 'Agreement date is not valid')
  }

  // Exclusive Forms 7 & 8 validity checks (strict UTC 3-calendar-month statutory cap)
  let commencementDate: Date | null = null
  let expiryDate: Date | null = null
  let isRenewalAgreement = false
  let renewalOrdinal: string | null = null

  if (form.exclusive) {
    isRenewalAgreement = input.isRenewalAgreement
    renewalOrdinal = isRenewalAgreement ? (stripTrailingRenewal(input.renewalOrdinal ?? '') || null) : null
    if (isRenewalAgreement && !renewalOrdinal) {
      throw new CddInputError('State which renewal this agreement is (for example, 1st or 2nd)')
    }
    if (!input.commencementOnAgreementDate && !input.commencementDate) {
      throw new CddInputError('Commencement date is required when not commencing on the Agreement Date')
    }
    const startRaw = input.commencementOnAgreementDate
      ? input.agreementDate
      : input.commencementDate!
    try {
      commencementDate = parseUtcCalendarDate(startRaw)
    } catch {
      throw new CddInputError('Commencement date is not valid')
    }
    if (!input.expiryDate) {
      throw new CddInputError('Expiry date is required for an exclusive estate agency agreement')
    }
    try {
      expiryDate = parseUtcCalendarDate(input.expiryDate)
    } catch {
      throw new CddInputError('Expiry date is not valid')
    }
    if (commencementDate.getTime() < agreementDate.getTime()) {
      throw new CddInputError('Commencement date cannot be earlier than the agreement date')
    }
    if (expiryDate.getTime() < agreementDate.getTime()) {
      throw new CddInputError('Expiry date cannot be earlier than the agreement date')
    }
    if (!isWithinThreeCalendarMonths(commencementDate, expiryDate)) {
      const maxEnd = maxExclusiveExpiryDate(commencementDate)
      throw new CddInputError(
        `Exclusive validity period cannot exceed 3 calendar months from the Commencement Date (maximum expiry date is ${formatCeaDate(maxEnd)}).`,
      )
    }
  }

  // Form 7 Clause 5: Expected Rental is mandatory
  let expectedRental: CeaAgreementPayload['expectedRental'] = null
  if (input.formCode === 'FORM_7') {
    if (!input.expectedRental) {
      throw new CddInputError('Expected rental amount in words, figures, and period is required on Form 7')
    }
    expectedRental = {
      amountWords: input.expectedRental.amountWords.trim(),
      amountNumeric: cleanPositiveMoneyAmount(input.expectedRental.amountNumeric, 'Expected rental amount'),
      period: input.expectedRental.period.trim(),
    }
  }

  // Forms 3 & 7: Landlord Warranty is mandatory
  let landlordWarranty: CeaAgreementPayload['landlordWarranty'] = null
  if (form.clientRole === 'LANDLORD') {
    if (!input.landlordWarranty) {
      throw new CddInputError('Select whether the Landlord is the owner or duly authorised to lease the Property')
    }
    landlordWarranty = input.landlordWarranty
  }

  // Commission rules
  let cleanedFixedAmount: string | null = null
  if (input.commission.mode === 'FIXED_AMOUNT') {
    if (!input.commission.fixedAmount?.trim()) {
      throw new CddInputError('Enter the fixed commission amount in Singapore Dollars')
    }
    cleanedFixedAmount = cleanPositiveMoneyAmount(input.commission.fixedAmount, 'Fixed commission amount')
  }
  if (input.commission.mode === 'RENT_EQUIVALENT' && !input.commission.rentEquivalent?.trim()) {
    throw new CddInputError('Enter the commission rate as a portion of rent')
  }
  if (input.commission.gstPayable && !input.commission.gstTreatment) {
    throw new CddInputError('Select whether the commission is inclusive or exclusive of GST')
  }
  let cleanedRenewalOrdinal: string | null = null
  let cleanedRenewalFixedAmount: string | null = null
  if (input.commission.renewalPayable) {
    cleanedRenewalOrdinal = stripTrailingRenewal(input.commission.renewalOrdinal ?? '') || null
    if (!cleanedRenewalOrdinal) {
      throw new CddInputError('State which lease renewal carries further commission (for example, 1st)')
    }
    if (!input.commission.renewalMode) {
      throw new CddInputError('Select how renewal commission is calculated')
    }
    if (input.commission.renewalMode === 'FIXED_AMOUNT') {
      if (!input.commission.renewalFixedAmount?.trim()) {
        throw new CddInputError('Enter the renewal commission amount in Singapore Dollars')
      }
      cleanedRenewalFixedAmount = cleanPositiveMoneyAmount(
        input.commission.renewalFixedAmount,
        'Renewal commission amount',
      )
    }
    if (input.commission.renewalMode === 'RENT_EQUIVALENT' && !input.commission.renewalRentEquivalent?.trim()) {
      throw new CddInputError('Enter the renewal commission as a portion of rent')
    }
    if (!input.commission.renewalLeasePeriod?.trim()) {
      throw new CddInputError('Enter the renewal lease period for further commission')
    }
  }

  // Conflict of interest
  if (input.disclosure.hasConflict && !input.disclosure.conflictDetails?.trim()) {
    throw new CddInputError('Provide full details of the conflict or potential conflict of interest')
  }

  // Clients (1..4, unique slots, unique non-null emails, AES-256-GCM encrypted IDs)
  const seenSlots = new Set<number>()
  const seenEmails = new Set<string>()
  const existingClientBySlot = new Map(
    (existingPayload?.clients ?? []).map((client) => [client.slot, client]),
  )
  const existingFormRole = existingFormCode
    ? CEA_FORMS[existingFormCode].clientRole
    : existingPayload
      ? existingPayload.landlordWarranty !== null
        ? 'LANDLORD'
        : 'TENANT'
      : null
  const canCarryForwardByRole = existingFormRole !== null && existingFormRole === form.clientRole

  const storedClients: StoredCeaClient[] = input.clients
    .slice()
    .sort((a, b) => a.slot - b.slot)
    .map((client) => {
      if (seenSlots.has(client.slot)) {
        throw new CddInputError(`Duplicate client slot ${client.slot}`)
      }
      seenSlots.add(client.slot)
      const normalizedEmail = client.email ? client.email.trim().toLowerCase() : null
      if (normalizedEmail) {
        if (seenEmails.has(normalizedEmail)) {
          throw new CddInputError('Each landlord or tenant must have a unique email address for remote signing')
        }
        seenEmails.add(normalizedEmail)
      }
      const prev = existingClientBySlot.get(client.slot)
      const sameClientIdentity =
        canCarryForwardByRole &&
        Boolean(prev) &&
        prev!.name.trim().toLowerCase() === client.name.trim().toLowerCase()

      let idNumberEncrypted: string
      let idNumberLast4: string
      if (client.idNumber?.trim()) {
        const sealed = encryptValidatedIdNumber(
          client.idNumber,
          `${form.clientLabel} (${client.slot}) NRIC/FIN/Passport or UEN`,
        )
        idNumberEncrypted = sealed.encrypted
        idNumberLast4 = sealed.last4
      } else if (sameClientIdentity && prev?.idNumberEncrypted && prev.idNumberLast4) {
        idNumberEncrypted = prev.idNumberEncrypted
        idNumberLast4 = prev.idNumberLast4
      } else {
        throw new CddInputError(`${form.clientLabel} (${client.slot}) NRIC/FIN/Passport or UEN is required`)
      }

      let interpreterName: string | null = null
      let interpreterIdNumberEncrypted: string | null = null
      let interpreterIdNumberLast4: string | null = null
      if (client.hasInterpreter) {
        interpreterName = client.interpreterName?.trim() || null
        if (!interpreterName) {
          throw new CddInputError(`Enter the interpreter name for ${form.clientLabel} (${client.slot})`)
        }
        const sameInterpreterIdentity =
          sameClientIdentity &&
          Boolean(prev?.interpreterName) &&
          prev!.interpreterName!.trim().toLowerCase() === interpreterName.trim().toLowerCase()
        if (client.interpreterIdNumber?.trim()) {
          const sealed = encryptValidatedIdNumber(
            client.interpreterIdNumber,
            `Interpreter NRIC/FIN/Passport for ${form.clientLabel} (${client.slot})`,
          )
          interpreterIdNumberEncrypted = sealed.encrypted
          interpreterIdNumberLast4 = sealed.last4
        } else if (
          sameInterpreterIdentity &&
          prev?.interpreterIdNumberEncrypted &&
          prev.interpreterIdNumberLast4
        ) {
          interpreterIdNumberEncrypted = prev.interpreterIdNumberEncrypted
          interpreterIdNumberLast4 = prev.interpreterIdNumberLast4
        } else {
          throw new CddInputError(`Enter the interpreter NRIC/FIN/Passport for ${form.clientLabel} (${client.slot})`)
        }
      }

      return {
        slot: client.slot,
        name: client.name.trim(),
        idNumberEncrypted,
        idNumberLast4,
        address: client.address.trim(),
        email: normalizedEmail,
        hasInterpreter: client.hasInterpreter,
        interpreterName,
        interpreterIdNumberEncrypted,
        interpreterIdNumberLast4,
      }
    })

  // Salesperson / Estate Agent ID number (mandatory per statutory Note (3)/(4); preserved on draft update only when name unchanged)
  let salespersonIdNumberEncrypted: string
  let salespersonIdNumberLast4: string
  const sameSalesperson =
    Boolean(existingPayload?.salesperson.name) &&
    existingPayload!.salesperson.name.trim().toLowerCase() === input.salesperson.name.trim().toLowerCase()
  const hasSavedSalespersonId = Boolean(
    existingPayload?.salesperson.idNumberEncrypted && existingPayload.salesperson.idNumberLast4,
  )
  if (input.salesperson.idNumber?.trim()) {
    const sealed = encryptValidatedIdNumber(
      input.salesperson.idNumber,
      'Salesperson or Estate Agent NRIC/FIN/Passport or UEN',
    )
    salespersonIdNumberEncrypted = sealed.encrypted
    salespersonIdNumberLast4 = sealed.last4
  } else if (sameSalesperson && hasSavedSalespersonId) {
    salespersonIdNumberEncrypted = existingPayload!.salesperson.idNumberEncrypted!
    salespersonIdNumberLast4 = existingPayload!.salesperson.idNumberLast4!
  } else if (!sameSalesperson && hasSavedSalespersonId) {
    throw new CddInputError('Enter the salesperson NRIC/FIN/Passport number when changing the salesperson name')
  } else {
    throw new CddInputError('Salesperson or Estate Agent NRIC/FIN/Passport or UEN is required')
  }

  let additionalTermsDate: string | null = null
  if (input.additionalTermsDate) {
    try {
      additionalTermsDate = formatUtcIsoDate(parseUtcCalendarDate(input.additionalTermsDate))
    } catch {
      throw new CddInputError('Additional terms date is not valid')
    }
  }

  const payload: CeaAgreementPayload = {
    clients: storedClients,
    estateAgent: {
      name: input.estateAgent.name.trim(),
      licenceNo: input.estateAgent.licenceNo.trim(),
      address: input.estateAgent.address.trim(),
    },
    propertyDescription: input.propertyDescription.trim(),
    commencementOnAgreementDate: form.exclusive ? input.commencementOnAgreementDate : true,
    expectedRental,
    commission: {
      leasePeriod: input.commission.leasePeriod.trim(),
      mode: input.commission.mode,
      fixedAmount: cleanedFixedAmount,
      rentEquivalent: input.commission.mode === 'RENT_EQUIVALENT' ? input.commission.rentEquivalent!.trim() : null,
      gstPayable: input.commission.gstPayable,
      gstTreatment: input.commission.gstPayable ? input.commission.gstTreatment! : null,
      leaseRecord: !form.exclusive ? (input.commission.leaseRecord?.trim() || null) : null,
      renewalPayable: input.commission.renewalPayable,
      renewalOrdinal: cleanedRenewalOrdinal,
      renewalMode: input.commission.renewalPayable ? input.commission.renewalMode! : null,
      renewalFixedAmount: cleanedRenewalFixedAmount,
      renewalRentEquivalent:
        input.commission.renewalPayable && input.commission.renewalMode === 'RENT_EQUIVALENT'
          ? input.commission.renewalRentEquivalent!.trim()
          : null,
      renewalLeasePeriod: input.commission.renewalPayable ? input.commission.renewalLeasePeriod!.trim() : null,
    },
    disclosure: {
      hasConflict: input.disclosure.hasConflict,
      conflictDetails: input.disclosure.hasConflict ? input.disclosure.conflictDetails!.trim() : null,
    },
    coBroking: {
      allowed: input.coBroking.allowed,
    },
    landlordWarranty,
    additionalTerms: input.additionalTerms?.trim() ? input.additionalTerms.trim() : null,
    additionalTermsDate,
    salesperson: {
      capacity: input.salesperson.capacity,
      name: input.salesperson.name.trim(),
      idNumberEncrypted: salespersonIdNumberEncrypted,
      idNumberLast4: salespersonIdNumberLast4,
      address: input.salesperson.address.trim(),
      registrationNo: input.salesperson.registrationNo.trim(),
      telephone: input.salesperson.telephone.trim(),
    },
  }

  return {
    formCode: input.formCode,
    isRenewalAgreement,
    renewalOrdinal,
    agreementDate,
    commencementDate,
    expiryDate,
    payload,
  }
}

/// Decryption helper for server-only audit or statutory verification checks.
/// Never expose decrypted values in API responses or logs.
export function decryptAgreementIdNumber(encrypted: string): string {
  return decryptIdNumber(encrypted)
}

export function serializeAgencyAgreement(row: CeaAgencyAgreement): SerializedCeaAgreement {
  const form = CEA_FORMS[row.formCode]
  const payload = row.payload as unknown as CeaAgreementPayload
  const rawSalespersonSig = (row.salespersonSignature ?? null) as StoredAgreementSignature | null
  const rawClientSigs = (row.clientSignatures ?? []) as StoredClientSignature[]
  const salespersonSignature: SerializedAgreementSignature | null = rawSalespersonSig
    ? {
        imageData: rawSalespersonSig.imageData,
        initialsImageData: rawSalespersonSig.initialsImageData,
        initialsText: rawSalespersonSig.initialsText,
        signedAt: rawSalespersonSig.signedAt,
        signedById: rawSalespersonSig.signedById,
        signerName: rawSalespersonSig.signerName,
        signingMethod: rawSalespersonSig.signingMethod,
      }
    : null
  const clientSignatures: SerializedClientSignature[] = rawClientSigs.map((sig) => ({
    slot: sig.slot,
    imageData: sig.imageData,
    initialsImageData: sig.initialsImageData,
    initialsText: sig.initialsText,
    signedAt: sig.signedAt,
    signedById: sig.signedById,
    signerName: sig.signerName,
    signingMethod: sig.signingMethod,
    interpreterSignature: sig.interpreterSignature,
  }))

  return {
    id: row.id,
    tenancyId: row.tenancyId,
    propertyId: row.propertyId,
    agentId: row.agentId,
    agencyId: row.agencyId,
    formCode: row.formCode,
    formNumber: form.formNumber,
    exclusive: form.exclusive,
    clientRole: form.clientRole,
    status: row.status,
    isRenewalAgreement: row.isRenewalAgreement,
    renewalOrdinal: row.renewalOrdinal,
    agreementDate: formatUtcIsoDate(row.agreementDate),
    commencementDate: row.commencementDate ? formatUtcIsoDate(row.commencementDate) : null,
    expiryDate: row.expiryDate ? formatUtcIsoDate(row.expiryDate) : null,
    signingRound: row.signingRound,
    contentHash: row.contentHash,
    hasPdf: Boolean(row.pdfPath),
    sentAt: row.sentAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    payload: {
      estateAgent: payload.estateAgent,
      propertyDescription: payload.propertyDescription,
      commencementOnAgreementDate: payload.commencementOnAgreementDate,
      expectedRental: payload.expectedRental,
      commission: payload.commission,
      disclosure: payload.disclosure,
      coBroking: payload.coBroking,
      landlordWarranty: payload.landlordWarranty,
      additionalTerms: payload.additionalTerms,
      additionalTermsDate: payload.additionalTermsDate,
      clients: payload.clients.map((c) => ({
        slot: c.slot,
        name: c.name,
        idNumberLast4: c.idNumberLast4,
        idNumberMasked: maskIdNumber(c.idNumberLast4),
        address: c.address,
        email: c.email,
        hasInterpreter: c.hasInterpreter,
        interpreterName: c.interpreterName,
        interpreterIdNumberLast4: c.interpreterIdNumberLast4,
        interpreterIdNumberMasked: c.interpreterIdNumberLast4 ? maskIdNumber(c.interpreterIdNumberLast4) : null,
      })),
      salesperson: {
        capacity: payload.salesperson.capacity,
        name: payload.salesperson.name,
        idNumberLast4: payload.salesperson.idNumberLast4,
        idNumberMasked: payload.salesperson.idNumberLast4 ? maskIdNumber(payload.salesperson.idNumberLast4) : null,
        address: payload.salesperson.address,
        registrationNo: payload.salesperson.registrationNo,
        telephone: payload.salesperson.telephone,
      },
    },
    salespersonSignature,
    clientSignatures,
  }
}

export function ceaAgreementScope(actorId: string): Prisma.CeaAgencyAgreementWhereInput {
  return {
    property: { trashedAt: null },
    OR: [
      { tenancy: actsAsAgent(actorId) },
      { tenancy: managedTenancies(actorId) },
      { tenancyId: null, agentId: actorId, agencyId: null },
      {
        tenancyId: null,
        agentId: actorId,
        agency: { members: { some: { stakeholderId: actorId, status: 'ACTIVE' } } },
      },
      {
        agency: { members: { some: { stakeholderId: actorId, status: 'ACTIVE', role: { in: ['OWNER', 'MANAGER'] } } } },
      },
    ],
  }
}

async function lockAgreementInOrder(
  tx: Prisma.TransactionClient,
  agreementId: string,
  actorId?: string,
) {
  const meta = await tx.ceaAgencyAgreement.findUnique({
    where: { id: agreementId },
    select: {
      id: true,
      agencyId: true,
      propertyId: true,
      tenancyId: true,
      tenancy: { select: { agencyId: true } },
    },
  })
  if (!meta) throw new Error(AGREEMENT_NOT_FOUND)

  // Strict lock order: distinct agencies (sorted) FOR SHARE -> property FOR KEY SHARE -> tenancy FOR UPDATE -> agreement FOR UPDATE
  const agencyIds = [
    ...new Set([meta.agencyId, meta.tenancy?.agencyId].filter((id): id is string => Boolean(id))),
  ].sort()
  for (const agencyId of agencyIds) {
    await tx.$queryRaw`SELECT "id" FROM "Agency" WHERE "id" = ${agencyId} FOR SHARE`
  }
  await tx.$queryRaw`SELECT "id" FROM "Property" WHERE "id" = ${meta.propertyId} FOR KEY SHARE`
  if (meta.tenancyId) {
    await tx.$queryRaw`SELECT "id" FROM "Tenancy" WHERE "id" = ${meta.tenancyId} FOR UPDATE`
  }
  await tx.$queryRaw`SELECT "id" FROM "CeaAgencyAgreement" WHERE "id" = ${agreementId} FOR UPDATE`

  const current = await tx.ceaAgencyAgreement.findFirst({
    where: actorId
      ? { id: agreementId, ...ceaAgreementScope(actorId) }
      : { id: agreementId, property: { trashedAt: null } },
    include: {
      property: true,
      tenancy: { include: { landlord: true, tenant: true, agent: { include: { branding: true } }, agency: { include: { branding: true } } } },
      agent: { include: { branding: true } },
      agency: { include: { branding: true } },
    },
  })
  if (
    !current ||
    current.agencyId !== meta.agencyId ||
    (current.tenancy?.agencyId ?? null) !== (meta.tenancy?.agencyId ?? null)
  ) {
    throw new Error(AGREEMENT_NOT_FOUND)
  }
  return current
}

export function agreementSigningPath(agreementId: string, signingRound: number, email?: string | null): string {
  const params = new URLSearchParams({ round: String(signingRound) })
  if (email) params.set('email', email)
  return `/sign/cea/${agreementId}?${params.toString()}`
}

function agreementFingerprintPayload(
  row: Pick<
    CeaAgencyAgreement,
    'id' | 'formCode' | 'isRenewalAgreement' | 'renewalOrdinal' | 'agreementDate' | 'commencementDate' | 'expiryDate' | 'signingRound'
  >,
  payload: CeaAgreementPayload,
  salespersonSignature: StoredAgreementSignature | null,
  clientSignatures: StoredClientSignature[],
) {
  return {
    id: row.id,
    formCode: row.formCode,
    isRenewalAgreement: row.isRenewalAgreement,
    renewalOrdinal: row.renewalOrdinal,
    agreementDate: formatUtcIsoDate(row.agreementDate),
    commencementDate: row.commencementDate ? formatUtcIsoDate(row.commencementDate) : null,
    expiryDate: row.expiryDate ? formatUtcIsoDate(row.expiryDate) : null,
    signingRound: row.signingRound,
    payload,
    salespersonSignature,
    clientSignatures: clientSignatures.slice().sort((a, b) => a.slot - b.slot),
  }
}

function isAgreementFullySigned(
  payload: CeaAgreementPayload,
  salespersonSignature: StoredAgreementSignature | null,
  clientSignatures: StoredClientSignature[],
): boolean {
  if (!salespersonSignature) return false
  const signedSlots = new Map(clientSignatures.map((sig) => [sig.slot, sig]))
  for (const client of payload.clients) {
    const sig = signedSlots.get(client.slot)
    if (!sig) return false
    if (client.hasInterpreter && !sig.interpreterSignature) return false
  }
  return true
}

export async function createAgencyAgreement(tenancyId: string, actorId: string, rawInput: unknown) {
  const prepared = validateAndPrepareAgreement(rawInput)

  const created = await db.$transaction(async (tx) => {
    const meta = await tx.tenancy.findUnique({
      where: { id: tenancyId },
      select: { id: true, agencyId: true, propertyId: true },
    })
    if (!meta) throw new Error(TENANCY_NOT_FOUND)

    if (meta.agencyId) {
      await tx.$queryRaw`SELECT "id" FROM "Agency" WHERE "id" = ${meta.agencyId} FOR SHARE`
    }
    await tx.$queryRaw`SELECT "id" FROM "Property" WHERE "id" = ${meta.propertyId} FOR KEY SHARE`
    await tx.$queryRaw`SELECT "id" FROM "Tenancy" WHERE "id" = ${tenancyId} FOR UPDATE`

    const tenancy = await tx.tenancy.findFirst({
      where: { id: tenancyId, ...actsAsAgent(actorId) },
      include: { property: { select: { id: true, country: true } } },
    })
    if (!tenancy || tenancy.agencyId !== meta.agencyId) throw new Error(TENANCY_NOT_FOUND)
    if (!dueDiligenceApplies(tenancy.property.country)) throw new CddInputError(NOT_SINGAPORE)

    const activeCount = await tx.ceaAgencyAgreement.count({
      where: {
        tenancyId: tenancy.id,
        status: { in: ['DRAFT', 'AWAITING_SIGNATURE'] },
      },
    })
    if (activeCount >= MAX_ACTIVE_AGREEMENTS_PER_TENANCY) {
      throw new CddStateError(
        `A tenancy can have at most ${MAX_ACTIVE_AGREEMENTS_PER_TENANCY} active estate agency agreements. Void an unused draft before creating another.`,
      )
    }

    const row = await tx.ceaAgencyAgreement.create({
      data: {
        tenancyId: tenancy.id,
        propertyId: tenancy.propertyId,
        agentId: actorId,
        agencyId: tenancy.agencyId,
        formCode: prepared.formCode,
        status: 'DRAFT',
        isRenewalAgreement: prepared.isRenewalAgreement,
        renewalOrdinal: prepared.renewalOrdinal,
        agreementDate: prepared.agreementDate,
        commencementDate: prepared.commencementDate,
        expiryDate: prepared.expiryDate,
        payload: prepared.payload as unknown as Prisma.InputJsonValue,
        clientSignatures: [],
      },
    })

    const form = CEA_FORMS[prepared.formCode]
    await recordEvent(tx, {
      propertyId: tenancy.propertyId,
      tenancyId: tenancy.id,
      inspectionId: null,
      actorId,
      kind: 'CEA_AGREEMENT_CREATED',
      summary: `created CEA Form ${form.formNumber} estate agency agreement`,
    })

    return row
  })

  return serializeAgencyAgreement(created)
}

export async function getAgencyAgreement(agreementId: string, actorId: string) {
  const row = await db.ceaAgencyAgreement.findFirst({
    where: { id: agreementId, ...ceaAgreementScope(actorId) },
  })
  if (!row) throw new Error(AGREEMENT_NOT_FOUND)
  return serializeAgencyAgreement(row)
}

export async function voidAgencyAgreement(agreementId: string, actorId: string) {
  const updated = await db.$transaction(async (tx) => {
    const current = await lockAgreementInOrder(tx, agreementId, actorId)
    if (current.status === 'COMPLETED') {
      throw new CddStateError('A completed estate agency agreement cannot be voided and must be retained for five years')
    }
    if (current.status === 'VOIDED') {
      return current
    }

    const next = await tx.ceaAgencyAgreement.update({
      where: { id: current.id },
      data: { status: 'VOIDED', signingRound: { increment: 1 } },
    })

    const form = CEA_FORMS[current.formCode]
    await recordEvent(tx, {
      propertyId: current.propertyId,
      tenancyId: current.tenancyId,
      inspectionId: null,
      actorId,
      kind: 'CEA_AGREEMENT_VOIDED',
      summary: `voided CEA Form ${form.formNumber} estate agency agreement`,
    })

    return next
  })

  return serializeAgencyAgreement(updated)
}

export async function updateAgencyAgreement(agreementId: string, actorId: string, rawInput: unknown) {
  if (rawInput && typeof rawInput === 'object' && 'action' in rawInput) {
    const action = (rawInput as { action?: unknown }).action
    if (action === 'void') {
      return voidAgencyAgreement(agreementId, actorId)
    }
    if (action === 'recall') {
      const recalled = await db.$transaction(async (tx) => {
        const current = await lockAgreementInOrder(tx, agreementId, actorId)
        if (current.status !== 'AWAITING_SIGNATURE') {
          throw new CddStateError('Only an agreement awaiting signature can be recalled to draft')
        }
        const clientSigs = (current.clientSignatures ?? []) as StoredClientSignature[]
        if (clientSigs.length > 0) {
          throw new CddStateError('A client has already signed this agreement. Void it instead if changes are needed.')
        }
        const next = await tx.ceaAgencyAgreement.update({
          where: { id: current.id },
          data: {
            status: 'DRAFT',
            salespersonSignature: Prisma.DbNull,
            pdfPath: null,
            signingRound: { increment: 1 },
          },
        })
        const form = CEA_FORMS[current.formCode]
        await recordEvent(tx, {
          propertyId: current.propertyId,
          tenancyId: current.tenancyId,
          inspectionId: null,
          actorId,
          kind: 'CEA_AGREEMENT_RECALLED',
          summary: `recalled CEA Form ${form.formNumber} estate agency agreement to draft`,
        })
        return next
      })
      return serializeAgencyAgreement(recalled)
    }
  }

  const updated = await db.$transaction(async (tx) => {
    const current = await lockAgreementInOrder(tx, agreementId, actorId)
    if (current.status !== 'DRAFT') {
      throw new CddStateError('Only a draft estate agency agreement can be edited')
    }
    const prepared = validateAndPrepareAgreement(
      rawInput,
      current.payload as unknown as CeaAgreementPayload,
      current.formCode,
    )
    const next = await tx.ceaAgencyAgreement.update({
      where: { id: current.id },
      data: {
        formCode: prepared.formCode,
        isRenewalAgreement: prepared.isRenewalAgreement,
        renewalOrdinal: prepared.renewalOrdinal,
        agreementDate: prepared.agreementDate,
        commencementDate: prepared.commencementDate,
        expiryDate: prepared.expiryDate,
        payload: prepared.payload as unknown as Prisma.InputJsonValue,
        pdfPath: null,
      },
    })
    const form = CEA_FORMS[prepared.formCode]
    await recordEvent(tx, {
      propertyId: current.propertyId,
      tenancyId: current.tenancyId,
      inspectionId: null,
      actorId,
      kind: 'CEA_AGREEMENT_UPDATED',
      summary: `updated CEA Form ${form.formNumber} estate agency agreement`,
    })
    return next
  })

  return serializeAgencyAgreement(updated)
}

export async function sendAgencyAgreement(agreementId: string, actorId: string) {
  const result = await db.$transaction(async (tx) => {
    const current = await lockAgreementInOrder(tx, agreementId, actorId)
    if (current.status === 'COMPLETED') {
      throw new CddStateError('This agreement has already been completed')
    }
    if (current.status === 'VOIDED') {
      throw new CddStateError('A voided agreement cannot be sent for signature')
    }

    const now = Date.now()
    const twentyFourHoursAgo = new Date(now - 24 * 60 * 60 * 1000)
    const sendSubjectKey = `cea-agreement:${current.id}`
    const recentSends = await tx.propertyEvent.findMany({
      where: {
        propertyId: current.propertyId,
        subjectKey: sendSubjectKey,
        kind: 'CEA_AGREEMENT_SENT',
        createdAt: { gte: twentyFourHoursAgo },
      },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true, detail: true },
    })
    if (recentSends.length >= MAX_SENDS_PER_24H) {
      throw new CddStateError(
        'You have reached the daily email send limit for this form. Share the signing link directly or try again later.',
      )
    }
    const latestSend = recentSends[0]
    if (latestSend) {
      const latestRound = (latestSend.detail as { signingRound?: number } | null)?.signingRound
      if (
        latestRound === current.signingRound &&
        now - latestSend.createdAt.getTime() < RESEND_COOLDOWN_MS
      ) {
        throw new CddStateError(
          'Signing emails were just sent. Please wait 2 minutes before resending, or copy the signing link directly.',
        )
      }
    }

    const payload = current.payload as unknown as CeaAgreementPayload
    if (!payload.salesperson.idNumberEncrypted || !payload.salesperson.idNumberLast4) {
      throw new CddInputError('Enter the salesperson NRIC/FIN/Passport or UEN before sending this agreement')
    }
    const clientSigs = (current.clientSignatures ?? []) as StoredClientSignature[]
    const signedSlots = new Set(clientSigs.map((s) => s.slot))
    const unsignedClients = payload.clients.filter((c) => !signedSlots.has(c.slot))

    const next = await tx.ceaAgencyAgreement.update({
      where: { id: current.id },
      data: {
        status: 'AWAITING_SIGNATURE',
        sentAt: current.sentAt ?? new Date(),
        pdfPath: null,
      },
    })

    const form = CEA_FORMS[current.formCode]
    const actor = await tx.stakeholder.findUnique({ where: { id: actorId }, select: { name: true } })
    await tx.propertyEvent.create({
      data: {
        propertyId: current.propertyId,
        tenancyId: current.tenancyId,
        inspectionId: null,
        actorId,
        actorName: actor?.name ?? 'Someone',
        kind: 'CEA_AGREEMENT_SENT',
        subjectKey: sendSubjectKey,
        summary: `sent CEA Form ${form.formNumber} estate agency agreement for signature`,
        detail: { signingRound: current.signingRound },
      },
    })

    const branding = reportBranding({
      reportAgentFrozen: false,
      reportAgent: null,
      reportAgency: null,
      tenancy: { agent: current.agent, agency: current.agency },
    })

    return {
      agreement: next,
      unsignedClients,
      propertyAddress: propertyLabel(current.property),
      agentName: current.agent.name,
      agencyName: branding?.agencyName ?? payload.estateAgent.name,
    }
  })

  const origin = (process.env.KIVILO_APP_URL?.trim() || 'https://my.kivilo.app').replace(/\/$/u, '')
  const links = result.unsignedClients.map((client) => {
    const path = agreementSigningPath(result.agreement.id, result.agreement.signingRound, client.email)
    return {
      slot: client.slot,
      name: client.name,
      email: client.email,
      path,
      url: `${origin}${path}`,
      emailed: false,
    }
  })

  if (process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL) {
    const resendClient = new Resend(process.env.RESEND_API_KEY)
    const form = CEA_FORMS[result.agreement.formCode]
    const minuteBucket = Math.floor(Date.now() / 60_000)
    for (const item of links) {
      if (!item.email) continue
      const emailHash = createHash('sha256').update(item.email.toLowerCase()).digest('hex').slice(0, 12)
      const { error } = await resendClient.emails.send(
        {
          from: process.env.RESEND_FROM_EMAIL,
          to: item.email,
          subject: `Please review and sign CEA Form ${form.formNumber} (${result.propertyAddress})`,
          text: [
            `Hi ${item.name},`,
            '',
            `${result.agentName} (${result.agencyName}) has sent you the prescribed CEA Form ${form.formNumber} Estate Agency Agreement for ${result.propertyAddress} to review and sign.`,
            '',
            `Review and sign here: ${item.url}`,
            '',
            `Sign in using the six-digit code sent to ${item.email}. Once all parties have signed, a copy of the signed agreement will be emailed to you immediately.`,
          ].join('\n'),
        },
        { idempotencyKey: `cea-agreement-send-${result.agreement.id}-r${result.agreement.signingRound}-${emailHash}-m${minuteBucket}` },
      )
      if (!error) item.emailed = true
    }
  }

  return {
    agreement: serializeAgencyAgreement(result.agreement),
    signingLinks: links,
  }
}

async function deliverCompletedAgreementCopy(agreementId: string, actorId: string) {
  const { generateAndStoreAgreementPdf } = await import('./agency-agreement-pdf')
  const { pdfBytes, filename, agreement } = await generateAndStoreAgreementPdf(agreementId, actorId, {
    skipAuth: true,
  })

  const payload = agreement.payload as unknown as CeaAgreementPayload
  const recipients = payload.clients
    .filter((client) => Boolean(client.email))
    .map((client) => ({ email: client.email!, name: client.name, slot: client.slot }))

  if (!recipients.length || !process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) {
    return { emailedCount: 0 }
  }

  const resendClient = new Resend(process.env.RESEND_API_KEY)
  const form = CEA_FORMS[agreement.formCode]
  let emailedCount = 0

  for (const recipient of recipients) {
    const { error } = await resendClient.emails.send(
      {
        from: process.env.RESEND_FROM_EMAIL,
        to: recipient.email,
        subject: `Signed copy: CEA Form ${form.formNumber} Estate Agency Agreement`,
        text: [
          `Hi ${recipient.name},`,
          '',
          `All parties have signed your CEA Form ${form.formNumber} Estate Agency Agreement.`,
          'Your signed PDF copy is attached immediately upon signing as required by the Council for Estate Agencies (CEA).',
          '',
          `Document SHA-256 fingerprint: ${agreement.contentHash ?? 'verified'}`,
          'Please keep this record for your files.',
        ].join('\n'),
        attachments: [{ filename, content: Buffer.from(pdfBytes) }],
      },
      { idempotencyKey: `cea-agreement-signed-copy-${agreement.id}-s${recipient.slot}` },
    )
    if (error) {
      await recordServerError(error, {
        context: 'cea_agreement_signed_copy',
        path: `/api/v1/cea/agreements/${agreement.id}/sign`,
        userAgent: null,
        stakeholderId: actorId,
      }).catch(() => undefined)
    } else {
      emailedCount++
    }
  }

  return { emailedCount }
}

export async function signAgencyAgreementInPerson(
  agreementId: string,
  actorId: string,
  rawInput: unknown,
  ipAddress: string | null = null,
) {
  const parsed = signInPersonSchema.safeParse(rawInput)
  if (!parsed.success) {
    throw new CddInputError(parsed.error.issues[0]?.message ?? 'Invalid signature input')
  }
  const input = parsed.data
  assertValidSignatureImage(input.imageData, 'signature')
  if (input.initialsImageData) {
    assertValidSignatureImage(input.initialsImageData, 'initials')
  }
  if (input.role === 'CLIENT' && input.interpreterImageData) {
    assertValidSignatureImage(input.interpreterImageData, 'interpreter signature')
  }

  const cleanIp = sanitizeIpAddress(ipAddress)

  const { updated, justCompleted } = await db.$transaction(async (tx) => {
    const current = await lockAgreementInOrder(tx, agreementId, actorId)
    if (current.status === 'VOIDED') {
      throw new CddStateError('A voided agreement cannot be signed')
    }
    if (current.status === 'COMPLETED') {
      throw new CddStateError('This agreement has already been completed')
    }
    if (input.expectedUpdatedAt && current.updatedAt.toISOString() !== input.expectedUpdatedAt) {
      throw new CddStateError(
        'This agreement was updated while you were viewing it. Refresh and review the latest terms before signing.',
      )
    }

    const payload = current.payload as unknown as CeaAgreementPayload
    if (!payload.salesperson.idNumberEncrypted || !payload.salesperson.idNumberLast4) {
      throw new CddInputError('Enter the salesperson NRIC/FIN/Passport or UEN before signing this agreement')
    }
    const nowIso = new Date().toISOString()
    let salespersonSig = (current.salespersonSignature ?? null) as StoredAgreementSignature | null
    const clientSigs = ((current.clientSignatures ?? []) as StoredClientSignature[]).slice()

    if (input.role === 'SALESPERSON') {
      if (salespersonSig) {
        throw new CddStateError('Salesperson has already signed this agreement')
      }
      const actor = await tx.stakeholder.findUnique({ where: { id: actorId }, select: { name: true } })
      const resolvedSignerName = payload.salesperson.name.trim() || actor?.name?.trim() || 'Salesperson'
      salespersonSig = {
        imageData: input.imageData,
        initialsImageData: input.initialsImageData ?? null,
        initialsText: input.initialsText?.trim() || extractInitials(resolvedSignerName),
        signedAt: nowIso,
        signedById: actorId,
        signerName: resolvedSignerName,
        signingMethod: 'IN_PERSON',
        ipAddress: cleanIp,
      }
    } else {
      const client = payload.clients.find((c) => c.slot === input.slot)
      if (!client) throw new CddInputError(`Client slot ${input.slot} is not on this agreement`)
      if (client.hasInterpreter && !input.interpreterImageData) {
        throw new CddInputError(`Interpreter signature is required for ${client.name}`)
      }
      const existingIdx = clientSigs.findIndex((s) => s.slot === input.slot)
      if (existingIdx >= 0) {
        throw new CddStateError(`${client.name} has already signed this agreement`)
      }
      clientSigs.push({
        slot: input.slot,
        imageData: input.imageData,
        initialsImageData: input.initialsImageData ?? null,
        initialsText: input.initialsText?.trim() || extractInitials(client.name),
        signedAt: nowIso,
        signedById: actorId,
        signerName: client.name,
        signingMethod: 'IN_PERSON',
        ipAddress: cleanIp,
        interpreterSignature:
          client.hasInterpreter && input.interpreterImageData
            ? {
                imageData: input.interpreterImageData,
                signedAt: nowIso,
                interpreterName: client.interpreterName ?? 'Interpreter',
              }
            : null,
      })
    }

    const completedNow = isAgreementFullySigned(payload, salespersonSig, clientSigs)
    const contentHash = completedNow
      ? canonicalJsonHash(agreementFingerprintPayload(current, payload, salespersonSig, clientSigs))
      : null

    const next = await tx.ceaAgencyAgreement.update({
      where: { id: current.id },
      data: {
        status: completedNow ? 'COMPLETED' : 'AWAITING_SIGNATURE',
        salespersonSignature: salespersonSig as unknown as Prisma.InputJsonValue,
        clientSignatures: clientSigs as unknown as Prisma.InputJsonValue,
        pdfPath: null,
        ...(completedNow ? { completedAt: new Date(), contentHash } : {}),
      },
    })

    const form = CEA_FORMS[current.formCode]
    await recordEvent(tx, {
      propertyId: current.propertyId,
      tenancyId: current.tenancyId,
      inspectionId: null,
      actorId,
      kind: completedNow ? 'CEA_AGREEMENT_COMPLETED' : 'CEA_AGREEMENT_SIGNED',
      summary: completedNow
        ? `completed CEA Form ${form.formNumber} estate agency agreement`
        : input.role === 'SALESPERSON'
          ? `signed CEA Form ${form.formNumber} as salesperson`
          : `recorded in-person client signature on CEA Form ${form.formNumber}`,
    })

    return { updated: next, justCompleted: completedNow }
  })

  if (justCompleted) {
    try {
      await deliverCompletedAgreementCopy(updated.id, actorId)
    } catch (err) {
      console.error('Failed to deliver completed CEA agreement PDF copy:', err)
      await recordServerError(err, {
        context: 'cea_agreement_signed_copy',
        path: `/api/v1/cea/agreements/${updated.id}/sign`,
        userAgent: null,
        stakeholderId: actorId,
      }).catch(() => undefined)
    }
  }

  const fresh = await db.ceaAgencyAgreement.findUniqueOrThrow({ where: { id: updated.id } })
  return serializeAgencyAgreement(fresh)
}

/// Resolves which client slot(s) a signed-in stakeholder is authorized to sign on a CEA agreement.
/// Matching requires either the client's verified email on the agreement OR (for slot 1 when no email
/// was specified on the client row) being the tenancy's landlord (Forms 3/7) or tenant (Forms 4/8).
export function matchingClientSlotsForStakeholder(
  agreement: Pick<CeaAgencyAgreement, 'formCode' | 'payload'> & {
    tenancy: { landlordId: string; tenantId: string } | null
  },
  stakeholder: Pick<Stakeholder, 'id' | 'email'>,
): StoredCeaClient[] {
  const payload = agreement.payload as unknown as CeaAgreementPayload
  const form = CEA_FORMS[agreement.formCode]
  const email = stakeholder.email?.trim().toLowerCase() ?? null

  const byEmail = email
    ? payload.clients.filter((client) => client.email?.trim().toLowerCase() === email)
    : []
  if (byEmail.length > 0) return byEmail

  if (agreement.tenancy) {
    const isParty =
      (form.clientRole === 'LANDLORD' && agreement.tenancy.landlordId === stakeholder.id) ||
      (form.clientRole === 'TENANT' && agreement.tenancy.tenantId === stakeholder.id)
    if (isParty && payload.clients.length > 0 && payload.clients[0].slot === 1 && !payload.clients[0].email) {
      return [payload.clients[0]]
    }
  }
  return []
}

/// Remote OTP own-account signing by the client on `/sign/cea/[agreementId]`.
/// The signer identity comes strictly from the verified session (`currentStakeholder()`).
export async function signAgencyAgreementOwn(
  agreementId: string,
  signer: Pick<Stakeholder, 'id' | 'name' | 'email'>,
  rawInput: unknown,
  ipAddress: string | null = null,
) {
  const parsed = signOwnSchema.safeParse(rawInput)
  if (!parsed.success) {
    throw new CddInputError(parsed.error.issues[0]?.message ?? 'Invalid signature input')
  }
  const input = parsed.data
  assertValidSignatureImage(input.imageData, 'signature')
  if (input.initialsImageData) {
    assertValidSignatureImage(input.initialsImageData, 'initials')
  }
  if (input.interpreterImageData) {
    assertValidSignatureImage(input.interpreterImageData, 'interpreter signature')
  }

  const cleanIp = sanitizeIpAddress(ipAddress)

  const { updated, justCompleted } = await db.$transaction(async (tx) => {
    const current = await lockAgreementInOrder(tx, agreementId)
    if (signer.id === current.agentId) {
      throw new CddStateError('The agent who prepared this agreement cannot sign remotely as a client')
    }
    const matched = matchingClientSlotsForStakeholder(current, signer)
    if (matched.length === 0) throw new Error(AGREEMENT_NOT_FOUND)

    if (current.status === 'VOIDED') {
      throw new CddStateError('This signing request is no longer active')
    }
    if (current.status === 'COMPLETED') {
      throw new CddStateError('This agreement has already been completed')
    }
    if (current.status !== 'AWAITING_SIGNATURE') {
      throw new Error(AGREEMENT_NOT_FOUND)
    }
    if (input.signingRound !== current.signingRound) {
      throw new CddStateError('This signing request has changed. Open the latest link from your email.')
    }

    const payload = current.payload as unknown as CeaAgreementPayload
    const clientSigs = ((current.clientSignatures ?? []) as StoredClientSignature[]).slice()
    const signedSlots = new Set(clientSigs.map((s) => s.slot))

    const targetClient = input.slot
      ? matched.find((c) => c.slot === input.slot)
      : matched.find((c) => !signedSlots.has(c.slot)) ?? matched[0]
    if (!targetClient) throw new Error(AGREEMENT_NOT_FOUND)

    if (signedSlots.has(targetClient.slot)) {
      throw new CddStateError('You have already signed this agreement')
    }
    if (targetClient.hasInterpreter && !input.interpreterImageData) {
      throw new CddInputError('Interpreter signature is required for this signer')
    }

    const nowIso = new Date().toISOString()
    clientSigs.push({
      slot: targetClient.slot,
      imageData: input.imageData,
      initialsImageData: input.initialsImageData ?? null,
      initialsText: input.initialsText?.trim() || extractInitials(targetClient.name),
      signedAt: nowIso,
      signedById: signer.id,
      signerName: targetClient.name,
      signingMethod: 'REMOTE_OTP',
      ipAddress: cleanIp,
      interpreterSignature:
        targetClient.hasInterpreter && input.interpreterImageData
          ? {
              imageData: input.interpreterImageData,
              signedAt: nowIso,
              interpreterName: targetClient.interpreterName ?? 'Interpreter',
            }
          : null,
    })

    const salespersonSig = (current.salespersonSignature ?? null) as StoredAgreementSignature | null
    const completedNow = isAgreementFullySigned(payload, salespersonSig, clientSigs)
    const contentHash = completedNow
      ? canonicalJsonHash(agreementFingerprintPayload(current, payload, salespersonSig, clientSigs))
      : null

    const next = await tx.ceaAgencyAgreement.update({
      where: { id: current.id },
      data: {
        status: completedNow ? 'COMPLETED' : 'AWAITING_SIGNATURE',
        clientSignatures: clientSigs as unknown as Prisma.InputJsonValue,
        pdfPath: null,
        ...(completedNow ? { completedAt: new Date(), contentHash } : {}),
      },
    })

    const form = CEA_FORMS[current.formCode]
    await recordEvent(tx, {
      propertyId: current.propertyId,
      tenancyId: current.tenancyId,
      inspectionId: null,
      actorId: signer.id,
      kind: completedNow ? 'CEA_AGREEMENT_COMPLETED' : 'CEA_AGREEMENT_SIGNED',
      summary: completedNow
        ? `completed CEA Form ${form.formNumber} estate agency agreement`
        : `signed CEA Form ${form.formNumber} estate agency agreement`,
    })

    return { updated: next, justCompleted: completedNow }
  })

  if (justCompleted) {
    try {
      await deliverCompletedAgreementCopy(updated.id, signer.id)
    } catch (err) {
      console.error('Failed to deliver completed CEA agreement PDF copy:', err)
      await recordServerError(err, {
        context: 'cea_agreement_signed_copy',
        path: `/sign/cea/${updated.id}`,
        userAgent: null,
        stakeholderId: signer.id,
      }).catch(() => undefined)
    }
  }

  const fresh = await db.ceaAgencyAgreement.findUniqueOrThrow({ where: { id: updated.id } })
  return serializeAgencyAgreement(fresh)
}
