import { createHash, randomUUID } from 'node:crypto'
import { Resend } from 'resend'
import { z } from 'zod'
import { Prisma, type CeaDocumentStatus, type CeaRentalChecklist, type Stakeholder } from '@/generated/prisma'
import { actsAsAgent } from '@/lib/auth'
import { encryptIdNumber, maskIdNumber } from '@/lib/cdd/crypto'
import { CddInputError, CddStateError } from '@/lib/cdd/errors'
import { dueDiligenceApplies } from '@/lib/country'
import { db } from '@/lib/db'
import { propertyLabel } from '@/lib/format'
import { recordEvent } from '@/lib/property-history'
import { reportBranding } from '@/lib/report-agent'
import {
  captureInfo,
  createDownloadUrl,
  createUploadUrl,
  downloadCapture,
  downloadCapturePrefix,
  removeCaptures,
  uploadBytes,
} from '@/lib/storage'
import { assertValidSignatureImage, canonicalJsonHash } from './agency-agreements'
import { formatUtcIsoDate, parseUtcCalendarDate, sanitizeIpAddress } from './statutory-text'

/// Pack 2: Official CEA Annex A Checklist for Lease of Residential Properties
/// (Practice Guidelines on Due Diligence Checks under the Women's Charter 1961
/// and Immigration Act 1959, effective 24 March 2023).
/// Lazy creation happens strictly on write, never on read.

const CHECKLIST_NOT_FOUND = 'Checklist not found'
const TENANCY_NOT_FOUND = 'Tenancy not found'
const NOT_SINGAPORE = 'CEA Annex A rental checklists apply to residential properties in Singapore only'
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const CLIENT_ID_RE = /^[A-Za-z0-9_-]{8,64}$/

export const EVIDENCE_MAX_BYTES = 15 * 1024 * 1024
export const EVIDENCE_MAX_FILES = 40
export const EVIDENCE_UPLOAD_TTL_SEC = 300
const STORAGE_PURGE_DELAY_MS = 3 * 60 * 60 * 1000
const MAX_SENDS_PER_24H = 8
const RESEND_COOLDOWN_MS = 2 * 60 * 1000

export const EVIDENCE_EXTENSIONS = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const

export type EvidenceMimeType = keyof typeof EVIDENCE_EXTENSIONS

export type CheckAnswer = 'YES' | 'NO' | 'NA'

export type ChecklistCheckState = {
  checked: CheckAnswer
  remarks: string
}

export type ChecklistChecks = {
  sc1: ChecklistCheckState
  sc2: ChecklistCheckState
  sc3: ChecklistCheckState
  fg1: ChecklistCheckState
  fg2: ChecklistCheckState
  fg3: ChecklistCheckState
}

export type OccupierResidency = 'SC' | 'SPR' | 'FOREIGNER'

export type OccupierPassType =
  | 'NRIC'
  | 'EMPLOYMENT_PASS'
  | 'S_PASS'
  | 'WORK_PERMIT'
  | 'DEPENDANT_PASS'
  | 'STUDENT_PASS'
  | 'LTVP'
  | 'IMMIGRATION_EXEMPTION'
  | 'OTHER'

export type VerificationPortal =
  | 'ICA_NRIC'
  | 'ICA_PHYSICAL_LTP'
  | 'FILESG_DIGITAL_LTP'
  | 'MOM_SGWORKPASS'

export type StoredChecklistOccupier = {
  id: string
  fullName: string
  role: 'MAIN_TENANT' | 'CO_TENANT' | 'OCCUPIER'
  residency: OccupierResidency
  idOrPassType: OccupierPassType
  idNumberEncrypted: string | null
  idNumberLast4: string | null
  isDigitalLtp: boolean
  passExpiryDate: string | null
  passportExpiryDate: string | null
  faceToFaceVerified: boolean
  verifiedAt: string | null
  verificationPortal: VerificationPortal | null
  verificationRef: string | null
  remarks: string | null
}

export type SerializedChecklistOccupier = Omit<StoredChecklistOccupier, 'idNumberEncrypted'> & {
  idNumberMasked: string | null
}

export type StoredChecklistEvidence = {
  id: string
  clientId: string
  storagePath: string
  fileName: string
  mimeType: EvidenceMimeType
  byteSize: number
  contentSha256?: string
  occupierId: string | null
  label: string | null
  uploadedById: string
  uploadedAt: string
}

export type SerializedChecklistEvidence = StoredChecklistEvidence & {
  downloadUrl?: string
}

export type StoredResDeclarationSignature = {
  imageData: string
  name: string
  registrationNo: string
  estateAgent: string
  signedAt: string
  signedById: string
  ipAddress: string | null
}

export type StoredPartyAcknowledgementSignature = {
  imageData: string
  name: string
  signedAt: string
  signedById: string | null
  signingMethod: 'IN_PERSON' | 'REMOTE_OTP'
  ipAddress: string | null
}

export type SerializedRentalChecklist = {
  id: string
  tenancyId: string
  propertyId: string
  agentId: string
  agencyId: string | null
  status: CeaDocumentStatus
  hasScSpr: boolean
  hasForeigner: boolean
  checks: ChecklistChecks
  occupiers: SerializedChecklistOccupier[]
  evidenceFiles: SerializedChecklistEvidence[]
  landlordResSignature: StoredResDeclarationSignature | null
  tenantResSignature: StoredResDeclarationSignature | null
  landlordAcknowledgement: StoredPartyAcknowledgementSignature | null
  tenantAcknowledgement: StoredPartyAcknowledgementSignature | null
  signingRound: number
  contentHash: string | null
  hasPdf: boolean
  completedAt: string | null
  createdAt: string
  updatedAt: string
}

export function defaultChecklistChecks(): ChecklistChecks {
  return {
    sc1: { checked: 'NA', remarks: '' },
    sc2: { checked: 'NA', remarks: '' },
    sc3: { checked: 'NA', remarks: '' },
    fg1: { checked: 'NA', remarks: '' },
    fg2: { checked: 'NA', remarks: '' },
    fg3: { checked: 'NA', remarks: '' },
  }
}

const checkItemSchema = z.object({
  checked: z.enum(['YES', 'NO', 'NA']),
  remarks: z.string().max(1000).default(''),
})

const checklistSaveSchema = z.object({
  hasScSpr: z.boolean(),
  hasForeigner: z.boolean(),
  checks: z.object({
    sc1: checkItemSchema,
    sc2: checkItemSchema,
    sc3: checkItemSchema,
    fg1: checkItemSchema,
    fg2: checkItemSchema,
    fg3: checkItemSchema,
  }),
  occupiers: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(64).optional(),
        fullName: z.string().trim().min(1, 'Occupier full name is required').max(200),
        role: z.enum(['MAIN_TENANT', 'CO_TENANT', 'OCCUPIER']),
        residency: z.enum(['SC', 'SPR', 'FOREIGNER']),
        idOrPassType: z.enum([
          'NRIC',
          'EMPLOYMENT_PASS',
          'S_PASS',
          'WORK_PERMIT',
          'DEPENDANT_PASS',
          'STUDENT_PASS',
          'LTVP',
          'IMMIGRATION_EXEMPTION',
          'OTHER',
        ]),
        idNumber: z.string().trim().min(4).max(64).nullable().optional(),
        isDigitalLtp: z.boolean().default(false),
        passExpiryDate: z.string().regex(ISO_DATE_RE).nullable().optional(),
        passportExpiryDate: z.string().regex(ISO_DATE_RE).nullable().optional(),
        faceToFaceVerified: z.boolean().default(false),
        verifiedAt: z.string().trim().max(40).nullable().optional(),
        verificationPortal: z
          .enum(['ICA_NRIC', 'ICA_PHYSICAL_LTP', 'FILESG_DIGITAL_LTP', 'MOM_SGWORKPASS'])
          .nullable()
          .optional(),
        verificationRef: z.string().trim().max(120).nullable().optional(),
        remarks: z.string().trim().max(500).nullable().optional(),
      }),
    )
    .max(30)
    .default([]),
})

const evidenceUploadRequestSchema = z.object({
  clientId: z.string().regex(CLIENT_ID_RE, 'Invalid evidence client id'),
  fileName: z.string().trim().min(1, 'File name is required').max(240),
  mimeType: z.enum(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
  byteSize: z.number().int().min(1).max(EVIDENCE_MAX_BYTES, 'Evidence file must be under 15 MB'),
  occupierId: z.string().trim().max(64).nullable().optional(),
  label: z.string().trim().max(200).nullable().optional(),
})

const evidenceRegisterSchema = evidenceUploadRequestSchema.extend({
  storagePath: z.string().min(1),
})

const evidenceDeleteSchema = z.object({
  evidenceId: z.string().trim().min(1),
})

const checklistSignSchema = z.discriminatedUnion('role', [
  z.object({
    role: z.literal('SEND'),
    recipients: z.array(z.enum(['LANDLORD', 'MAIN_TENANT'])).min(1).optional(),
  }),
  z.object({
    role: z.literal('LANDLORD_RES'),
    imageData: z.string(),
    name: z.string().trim().min(1, 'Salesperson name is required').max(200),
    registrationNo: z.string().trim().min(1, 'CEA Registration No is required').max(64),
    estateAgent: z.string().trim().min(1, 'Estate Agent name is required').max(200),
  }),
  z.object({
    role: z.literal('TENANT_RES'),
    imageData: z.string(),
    name: z.string().trim().min(1, 'Salesperson name is required').max(200),
    registrationNo: z.string().trim().min(1, 'CEA Registration No is required').max(64),
    estateAgent: z.string().trim().min(1, 'Estate Agent name is required').max(200),
  }),
  z.object({
    role: z.literal('LANDLORD'),
    imageData: z.string(),
    name: z.string().trim().min(1, 'Landlord name is required').max(200).optional(),
  }),
  z.object({
    role: z.literal('MAIN_TENANT'),
    imageData: z.string(),
    name: z.string().trim().min(1, 'Main Tenant name is required').max(200).optional(),
  }),
])

const checklistSignOwnSchema = z.object({
  signingRound: z.number().int().min(1),
  imageData: z.string(),
})

export function assertChecklistDraft(status: CeaDocumentStatus, context: 'edit' | 'evidence' = 'edit') {
  if (status === 'DRAFT') return
  if (status === 'COMPLETED') {
    throw new CddStateError(
      context === 'evidence'
        ? 'Verification proofs on a completed checklist must be retained for five years and cannot be modified'
        : 'A completed Annex A checklist cannot be edited and must be retained for five years',
    )
  }
  if (status === 'AWAITING_SIGNATURE') {
    throw new CddStateError(
      context === 'evidence'
        ? 'Recall this Annex A checklist to draft before adding or removing verification proofs'
        : 'Recall this Annex A checklist to draft before editing it',
    )
  }
  throw new CddStateError('This checklist has been voided')
}

/// Magic-byte check matching `supportingDocumentMagicMatches` so spoofed MIME headers
/// or smuggled HTML/SVG files are never accepted as statutory verification proof.
export function evidenceMagicMatches(bytes: Uint8Array, mimeType: EvidenceMimeType): boolean {
  const starts = (sig: number[], offset = 0) =>
    bytes.length >= offset + sig.length && sig.every((byte, idx) => bytes[offset + idx] === byte)
  if (mimeType === 'application/pdf') return starts([0x25, 0x50, 0x44, 0x46, 0x2d])
  if (mimeType === 'image/jpeg') return starts([0xff, 0xd8, 0xff])
  if (mimeType === 'image/png') return starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  if (mimeType === 'image/webp') return starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)
  return false
}

export async function verifyStoredEvidenceFile(input: {
  storagePath: string
  mimeType: EvidenceMimeType
  byteSize: number
}): Promise<{ contentSha256: string; bytes: Uint8Array }> {
  const cleanupRejected = async () => {
    try {
      await removeCaptures([input.storagePath])
      await db.storagePurge.deleteMany({ where: { path: input.storagePath } }).catch(() => undefined)
    } catch {
      // Leave the staging StoragePurge tombstone queued for delayed removal.
    }
  }

  const info = await captureInfo(input.storagePath)
  if (!info || info.size <= 0) {
    throw new CddStateError('The verification proof has not reached storage yet. Please retry the upload.')
  }
  if (info.size > EVIDENCE_MAX_BYTES || info.size !== input.byteSize) {
    await cleanupRejected()
    throw new CddInputError('The uploaded file size does not match. Please upload the file again.')
  }
  const prefix = await downloadCapturePrefix(input.storagePath, 64)
  if (!evidenceMagicMatches(prefix, input.mimeType)) {
    await cleanupRejected()
    throw new CddInputError('Upload a valid PDF, JPEG, PNG, or WebP file matching its file type.')
  }
  const bytes = await downloadCapture(input.storagePath)
  if (bytes.byteLength <= 0 || bytes.byteLength > EVIDENCE_MAX_BYTES || bytes.byteLength !== input.byteSize) {
    await cleanupRejected()
    throw new CddInputError('The uploaded file size does not match. Please upload the file again.')
  }
  if (!evidenceMagicMatches(bytes, input.mimeType)) {
    await cleanupRejected()
    throw new CddInputError('Upload a valid PDF, JPEG, PNG, or WebP file matching its file type.')
  }
  const contentSha256 = createHash('sha256').update(bytes).digest('hex')
  return { contentSha256, bytes }
}

export function serializeRentalChecklist(
  row: CeaRentalChecklist,
  signedUrls?: Map<string, string>,
): SerializedRentalChecklist {
  const checks = (row.checks as unknown as ChecklistChecks) ?? defaultChecklistChecks()
  const occupiers = ((row.occupiers ?? []) as unknown as StoredChecklistOccupier[]).map((o) => ({
    id: o.id,
    fullName: o.fullName,
    role: o.role,
    residency: o.residency,
    idOrPassType: o.idOrPassType,
    idNumberLast4: o.idNumberLast4,
    idNumberMasked: o.idNumberLast4 ? maskIdNumber(o.idNumberLast4) : null,
    isDigitalLtp: o.isDigitalLtp,
    passExpiryDate: o.passExpiryDate,
    passportExpiryDate: o.passportExpiryDate,
    faceToFaceVerified: o.faceToFaceVerified,
    verifiedAt: o.verifiedAt,
    verificationPortal: o.verificationPortal,
    verificationRef: o.verificationRef,
    remarks: o.remarks,
  }))
  const evidenceFiles = ((row.evidenceFiles ?? []) as unknown as StoredChecklistEvidence[]).map((e) => ({
    ...e,
    ...(signedUrls?.has(e.storagePath) ? { downloadUrl: signedUrls.get(e.storagePath) } : {}),
  }))

  return {
    id: row.id,
    tenancyId: row.tenancyId,
    propertyId: row.propertyId,
    agentId: row.agentId,
    agencyId: row.agencyId,
    status: row.status,
    hasScSpr: row.hasScSpr,
    hasForeigner: row.hasForeigner,
    checks,
    occupiers,
    evidenceFiles,
    landlordResSignature: (row.landlordResSignature ?? null) as StoredResDeclarationSignature | null,
    tenantResSignature: (row.tenantResSignature ?? null) as StoredResDeclarationSignature | null,
    landlordAcknowledgement: (row.landlordAcknowledgement ?? null) as StoredPartyAcknowledgementSignature | null,
    tenantAcknowledgement: (row.tenantAcknowledgement ?? null) as StoredPartyAcknowledgementSignature | null,
    signingRound: row.signingRound,
    contentHash: row.contentHash,
    hasPdf: Boolean(row.pdfPath),
    completedAt: row.completedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export function validateChecklistForSigning(checklist: {
  hasScSpr: boolean
  hasForeigner: boolean
  checks: ChecklistChecks
}) {
  if (!checklist.hasScSpr && !checklist.hasForeigner) {
    throw new CddInputError('Select whether the lease involves Singapore Citizen/SPR or foreigner tenants/occupiers before signing.')
  }
  if (checklist.hasScSpr) {
    for (const key of ['sc1', 'sc2', 'sc3'] as const) {
      if (checklist.checks[key].checked === 'NA') {
        throw new CddInputError('Complete all three SC/SPR due diligence checks (Yes or No) before signing.')
      }
    }
  }
  if (checklist.hasForeigner) {
    for (const key of ['fg1', 'fg2', 'fg3'] as const) {
      if (checklist.checks[key].checked === 'NA') {
        throw new CddInputError('Complete all three foreigner due diligence checks (Yes or No) before signing.')
      }
    }
  }
}

export function isChecklistComplete(row: {
  landlordResSignature: unknown
  tenantResSignature: unknown
  landlordAcknowledgement: unknown
  tenantAcknowledgement: unknown
}): boolean {
  const hasAnyRes = Boolean(row.landlordResSignature || row.tenantResSignature)
  return hasAnyRes && Boolean(row.landlordAcknowledgement) && Boolean(row.tenantAcknowledgement)
}

function checklistFingerprintPayload(row: CeaRentalChecklist) {
  return {
    id: row.id,
    tenancyId: row.tenancyId,
    propertyId: row.propertyId,
    hasScSpr: row.hasScSpr,
    hasForeigner: row.hasForeigner,
    checks: row.checks,
    occupiers: row.occupiers,
    evidenceFiles: row.evidenceFiles,
    landlordResSignature: row.landlordResSignature,
    tenantResSignature: row.tenantResSignature,
    landlordAcknowledgement: row.landlordAcknowledgement,
    tenantAcknowledgement: row.tenantAcknowledgement,
    signingRound: row.signingRound,
  }
}

export function checklistSigningPath(checklistId: string, signingRound: number, email?: string | null): string {
  const params = new URLSearchParams({ round: String(signingRound) })
  if (email) params.set('email', email)
  return `/sign/checklist/${checklistId}?${params.toString()}`
}

async function lockTenancyForChecklist(tx: Prisma.TransactionClient, tenancyId: string, actorId: string) {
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
    include: {
      property: true,
      landlord: true,
      tenant: true,
      agent: { include: { branding: true } },
      agency: { include: { branding: true } },
    },
  })
  if (!tenancy || tenancy.agencyId !== meta.agencyId) throw new Error(TENANCY_NOT_FOUND)
  if (!dueDiligenceApplies(tenancy.property.country)) throw new CddInputError(NOT_SINGAPORE)
  return tenancy
}

async function ensureChecklistDraft(
  tx: Prisma.TransactionClient,
  tenancy: { id: string; propertyId: string; agencyId: string | null },
  actorId: string,
) {
  const existing = await tx.ceaRentalChecklist.findUnique({ where: { tenancyId: tenancy.id } })
  if (existing) {
    await tx.$queryRaw`SELECT "id" FROM "CeaRentalChecklist" WHERE "id" = ${existing.id} FOR UPDATE`
    return tx.ceaRentalChecklist.findUniqueOrThrow({ where: { id: existing.id } })
  }
  return tx.ceaRentalChecklist.create({
    data: {
      tenancyId: tenancy.id,
      propertyId: tenancy.propertyId,
      agentId: actorId,
      agencyId: tenancy.agencyId,
      status: 'DRAFT',
      hasScSpr: false,
      hasForeigner: false,
      checks: defaultChecklistChecks() as unknown as Prisma.InputJsonValue,
      occupiers: [],
      evidenceFiles: [],
    },
  })
}

/// Read-only fetch of the tenancy's Annex A checklist. Never creates a row on read.
export async function getRentalChecklist(tenancyId: string, actorId: string) {
  const tenancy = await db.tenancy.findFirst({
    where: { id: tenancyId, ...actsAsAgent(actorId) },
    include: {
      property: true,
      landlord: { select: { id: true, name: true, email: true } },
      tenant: { select: { id: true, name: true, email: true } },
      agent: { select: { id: true, name: true, branding: true } },
      agency: { select: { id: true, name: true, updatedAt: true, branding: true } },
      ceaRentalChecklist: true,
    },
  })
  if (!tenancy) throw new Error(TENANCY_NOT_FOUND)

  const applicable = dueDiligenceApplies(tenancy.property.country)
  const isHdb = tenancy.property.type === 'HDB'
  const branding = reportBranding({
    reportAgentFrozen: false,
    reportAgent: null,
    reportAgency: null,
    tenancy: { agent: tenancy.agent, agency: tenancy.agency },
  })

  const defaults = {
    propertyAddress: propertyLabel(tenancy.property),
    rentalStartDate: formatUtcIsoDate(tenancy.startDate),
    rentalEndDate: formatUtcIsoDate(tenancy.endDate),
    landlordName: tenancy.landlord.name,
    landlordEmail: tenancy.landlord.email,
    mainTenantName: tenancy.tenant.name,
    mainTenantEmail: tenancy.tenant.email,
    salespersonName: tenancy.agent?.name ?? '',
    salespersonRegistrationNo: branding?.ceaRegistration ?? '',
    estateAgentName: branding?.agencyName ?? '',
  }

  if (!tenancy.ceaRentalChecklist) {
    return {
      exists: false as const,
      applicable,
      isHdb,
      checklist: null,
      defaults,
    }
  }

  const evidence = (tenancy.ceaRentalChecklist.evidenceFiles ?? []) as unknown as StoredChecklistEvidence[]
  const signedUrls = new Map<string, string>()
  if (evidence.length > 0 && process.env.S3_ENDPOINT) {
    for (const file of evidence) {
      const url = await createDownloadUrl(file.storagePath, 10 * 60, file.fileName, file.mimeType)
      signedUrls.set(file.storagePath, url)
    }
  }

  return {
    exists: true as const,
    applicable,
    isHdb,
    checklist: serializeRentalChecklist(tenancy.ceaRentalChecklist, signedUrls),
    defaults,
  }
}

/// Validates and saves (or lazily creates) the Annex A checklist checks & occupier roster.
export async function saveRentalChecklist(tenancyId: string, actorId: string, rawInput: unknown) {
  const parsed = checklistSaveSchema.safeParse(rawInput)
  if (!parsed.success) {
    throw new CddInputError(parsed.error.issues[0]?.message ?? 'Invalid checklist data')
  }
  const input = parsed.data

  for (const occupier of input.occupiers) {
    if (occupier.passExpiryDate) {
      try {
        parseUtcCalendarDate(occupier.passExpiryDate)
      } catch {
        throw new CddInputError(`Invalid pass expiry date for ${occupier.fullName}`)
      }
    }
    if (occupier.passportExpiryDate) {
      try {
        parseUtcCalendarDate(occupier.passportExpiryDate)
      } catch {
        throw new CddInputError(`Invalid passport expiry date for ${occupier.fullName}`)
      }
    }
  }

  const saved = await db.$transaction(async (tx) => {
    const tenancy = await lockTenancyForChecklist(tx, tenancyId, actorId)
    const current = await ensureChecklistDraft(tx, tenancy, actorId)
    assertChecklistDraft(current.status, 'edit')

    const existingOccupiers = new Map(
      ((current.occupiers ?? []) as unknown as StoredChecklistOccupier[]).map((o) => [o.id, o]),
    )

    const storedOccupiers: StoredChecklistOccupier[] = input.occupiers.map((occ) => {
      const id = occ.id?.trim() || randomUUID()
      const prev = existingOccupiers.get(id)
      let idNumberEncrypted: string | null = prev?.idNumberEncrypted ?? null
      let idNumberLast4: string | null = prev?.idNumberLast4 ?? null

      if (occ.idNumber?.trim()) {
        const sealed = encryptIdNumber(occ.idNumber.trim())
        idNumberEncrypted = sealed.encrypted
        idNumberLast4 = sealed.last4
      }

      return {
        id,
        fullName: occ.fullName.trim(),
        role: occ.role,
        residency: occ.residency,
        idOrPassType: occ.idOrPassType,
        idNumberEncrypted,
        idNumberLast4,
        isDigitalLtp: occ.isDigitalLtp,
        passExpiryDate: occ.passExpiryDate ?? null,
        passportExpiryDate: occ.passportExpiryDate ?? null,
        faceToFaceVerified: occ.faceToFaceVerified,
        verifiedAt: occ.verifiedAt?.trim() || null,
        verificationPortal: occ.verificationPortal ?? null,
        verificationRef: occ.verificationRef?.trim() || null,
        remarks: occ.remarks?.trim() || null,
      }
    })

    const next = await tx.ceaRentalChecklist.update({
      where: { id: current.id },
      data: {
        hasScSpr: input.hasScSpr,
        hasForeigner: input.hasForeigner,
        checks: input.checks as unknown as Prisma.InputJsonValue,
        occupiers: storedOccupiers as unknown as Prisma.InputJsonValue,
        pdfPath: null,
      },
    })

    await recordEvent(tx, {
      propertyId: tenancy.propertyId,
      tenancyId: tenancy.id,
      inspectionId: null,
      actorId,
      kind: 'CEA_CHECKLIST_SAVED',
      summary: 'updated CEA Annex A rental due diligence checklist',
    })

    return next
  })

  return serializeRentalChecklist(saved)
}

export async function requestChecklistEvidenceUpload(tenancyId: string, actorId: string, rawInput: unknown) {
  const parsed = evidenceUploadRequestSchema.safeParse(rawInput)
  if (!parsed.success) {
    throw new CddInputError(parsed.error.issues[0]?.message ?? 'Invalid evidence upload request')
  }
  const input = parsed.data

  const { storagePath, checklistId } = await db.$transaction(async (tx) => {
    const tenancy = await lockTenancyForChecklist(tx, tenancyId, actorId)
    const checklist = await ensureChecklistDraft(tx, tenancy, actorId)
    assertChecklistDraft(checklist.status, 'evidence')

    const existing = ((checklist.evidenceFiles ?? []) as unknown as StoredChecklistEvidence[])
    if (existing.some((item) => item.clientId === input.clientId)) {
      throw new CddStateError('This verification proof has already been uploaded')
    }
    if (existing.length >= EVIDENCE_MAX_FILES) {
      throw new CddStateError(`A checklist can hold at most ${EVIDENCE_MAX_FILES} verification proof files`)
    }

    const ext = EVIDENCE_EXTENSIONS[input.mimeType]
    const nextStoragePath = `cea/checklists/${checklist.id}/staging/${input.clientId}.${ext}`
    await tx.storagePurge.createMany({
      data: [
        {
          path: nextStoragePath,
          isPrefix: false,
          readyAt: new Date(Date.now() + STORAGE_PURGE_DELAY_MS),
        },
      ],
      skipDuplicates: true,
    })
    return {
      checklistId: checklist.id,
      storagePath: nextStoragePath,
    }
  })

  const { signedUrl, token } = await createUploadUrl(storagePath, EVIDENCE_UPLOAD_TTL_SEC)
  return { checklistId, storagePath, signedUrl, token }
}

export async function registerChecklistEvidence(tenancyId: string, actorId: string, rawInput: unknown) {
  const parsed = evidenceRegisterSchema.safeParse(rawInput)
  if (!parsed.success) {
    throw new CddInputError(parsed.error.issues[0]?.message ?? 'Invalid evidence registration request')
  }
  const input = parsed.data
  const ext = EVIDENCE_EXTENSIONS[input.mimeType]

  // Pre-check authorization, state, path, and quota without holding a DB lock across S3 I/O.
  const precheck = await db.tenancy.findFirst({
    where: { id: tenancyId, ...actsAsAgent(actorId) },
    select: {
      id: true,
      property: { select: { country: true } },
      ceaRentalChecklist: true,
    },
  })
  if (!precheck) throw new Error(TENANCY_NOT_FOUND)
  if (!dueDiligenceApplies(precheck.property.country)) throw new CddInputError(NOT_SINGAPORE)
  const initialChecklist = precheck.ceaRentalChecklist
  if (!initialChecklist) throw new Error(CHECKLIST_NOT_FOUND)
  assertChecklistDraft(initialChecklist.status, 'evidence')

  const expectedStagingPath = `cea/checklists/${initialChecklist.id}/staging/${input.clientId}.${ext}`
  if (input.storagePath !== expectedStagingPath) {
    throw new CddInputError('Evidence storage path does not match this checklist')
  }

  const preExisting = ((initialChecklist.evidenceFiles ?? []) as unknown as StoredChecklistEvidence[])
  if (preExisting.some((item) => item.clientId === input.clientId)) {
    return serializeRentalChecklist(initialChecklist)
  }
  if (preExisting.length >= EVIDENCE_MAX_FILES) {
    throw new CddStateError(`A checklist can hold at most ${EVIDENCE_MAX_FILES} verification proof files`)
  }

  // Verify size, magic bytes, and SHA-256 digest OUTSIDE the DB transaction, then upload
  // the verified bytes directly into a server-owned immutable path so staging overwrites
  // cannot tamper with the stored evidence (eliminates TOCTOU).
  const { contentSha256, bytes } = await verifyStoredEvidenceFile({
    storagePath: input.storagePath,
    mimeType: input.mimeType,
    byteSize: input.byteSize,
  })
  const finalPath = `cea/checklists/${initialChecklist.id}/evidence/${randomUUID()}.${ext}`
  await uploadBytes(finalPath, bytes, input.mimeType)

  const rollbackOrQueuePurge = async (path: string) => {
    try {
      await removeCaptures([path])
    } catch {
      await db.storagePurge
        .createMany({
          data: [
            {
              path,
              isPrefix: false,
              readyAt: new Date(Date.now() + STORAGE_PURGE_DELAY_MS),
            },
          ],
          skipDuplicates: true,
        })
        .catch(() => undefined)
    }
  }

  let committedNewFile = false
  let updated: CeaRentalChecklist
  try {
    updated = await db.$transaction(async (tx) => {
      const tenancy = await lockTenancyForChecklist(tx, tenancyId, actorId)
      const checklist = await tx.ceaRentalChecklist.findUnique({ where: { tenancyId: tenancy.id } })
      if (!checklist) throw new Error(CHECKLIST_NOT_FOUND)
      await tx.$queryRaw`SELECT "id" FROM "CeaRentalChecklist" WHERE "id" = ${checklist.id} FOR UPDATE`
      assertChecklistDraft(checklist.status, 'evidence')

      const expectedTxPath = `cea/checklists/${checklist.id}/staging/${input.clientId}.${ext}`
      if (input.storagePath !== expectedTxPath) {
        throw new CddInputError('Evidence storage path does not match this checklist')
      }

      const existing = ((checklist.evidenceFiles ?? []) as unknown as StoredChecklistEvidence[])
      if (existing.some((item) => item.clientId === input.clientId)) {
        return checklist
      }
      if (existing.length >= EVIDENCE_MAX_FILES) {
        throw new CddStateError(`A checklist can hold at most ${EVIDENCE_MAX_FILES} verification proof files`)
      }

      const nextEvidence: StoredChecklistEvidence[] = [
        ...existing,
        {
          id: randomUUID(),
          clientId: input.clientId,
          storagePath: finalPath,
          fileName: input.fileName,
          mimeType: input.mimeType,
          byteSize: input.byteSize,
          contentSha256,
          occupierId: input.occupierId ?? null,
          label: input.label ?? null,
          uploadedById: actorId,
          uploadedAt: new Date().toISOString(),
        },
      ]

      const next = await tx.ceaRentalChecklist.update({
        where: { id: checklist.id },
        data: { evidenceFiles: nextEvidence as unknown as Prisma.InputJsonValue },
      })

      await recordEvent(tx, {
        propertyId: tenancy.propertyId,
        tenancyId: tenancy.id,
        inspectionId: null,
        actorId,
        kind: 'CEA_CHECKLIST_EVIDENCE_ADDED',
        summary: `uploaded CEA checklist verification proof (${input.fileName})`,
      })

      committedNewFile = true
      return next
    })
  } catch (err) {
    await rollbackOrQueuePurge(finalPath)
    throw err
  }

  if (!committedNewFile) {
    await rollbackOrQueuePurge(finalPath)
  }
  try {
    await removeCaptures([input.storagePath])
    await db.storagePurge.deleteMany({ where: { path: input.storagePath } }).catch(() => undefined)
  } catch {
    // Leave the staging StoragePurge tombstone queued for delayed removal.
  }

  return serializeRentalChecklist(updated)
}

export async function deleteChecklistEvidence(tenancyId: string, actorId: string, rawInput: unknown) {
  const parsed = evidenceDeleteSchema.safeParse(rawInput)
  if (!parsed.success) {
    throw new CddInputError('Evidence id is required')
  }

  const updated = await db.$transaction(async (tx) => {
    const tenancy = await lockTenancyForChecklist(tx, tenancyId, actorId)
    const checklist = await tx.ceaRentalChecklist.findUnique({ where: { tenancyId: tenancy.id } })
    if (!checklist) throw new Error(CHECKLIST_NOT_FOUND)
    await tx.$queryRaw`SELECT "id" FROM "CeaRentalChecklist" WHERE "id" = ${checklist.id} FOR UPDATE`
    assertChecklistDraft(checklist.status, 'evidence')

    const existing = ((checklist.evidenceFiles ?? []) as unknown as StoredChecklistEvidence[])
    const target = existing.find((item) => item.id === parsed.data.evidenceId)
    if (!target) throw new Error(CHECKLIST_NOT_FOUND)

    const remaining = existing.filter((item) => item.id !== target.id)
    const next = await tx.ceaRentalChecklist.update({
      where: { id: checklist.id },
      data: { evidenceFiles: remaining as unknown as Prisma.InputJsonValue },
    })

    await tx.storagePurge.createMany({
      data: [
        {
          path: target.storagePath,
          isPrefix: false,
          readyAt: new Date(Date.now() + STORAGE_PURGE_DELAY_MS),
        },
      ],
      skipDuplicates: true,
    })

    await recordEvent(tx, {
      propertyId: tenancy.propertyId,
      tenancyId: tenancy.id,
      inspectionId: null,
      actorId,
      kind: 'CEA_CHECKLIST_EVIDENCE_REMOVED',
      summary: `removed CEA checklist verification proof (${target.fileName})`,
    })

    return next
  })

  return serializeRentalChecklist(updated)
}

/// Recalls an unacknowledged Annex A checklist back to DRAFT, clearing RES signatures
/// and incrementing `signingRound` so previously emailed links become invalid.
export async function recallRentalChecklist(tenancyId: string, actorId: string) {
  const recalled = await db.$transaction(async (tx) => {
    const tenancy = await lockTenancyForChecklist(tx, tenancyId, actorId)
    const current = await tx.ceaRentalChecklist.findUnique({ where: { tenancyId: tenancy.id } })
    if (!current) throw new Error(CHECKLIST_NOT_FOUND)
    await tx.$queryRaw`SELECT "id" FROM "CeaRentalChecklist" WHERE "id" = ${current.id} FOR UPDATE`

    if (current.status !== 'AWAITING_SIGNATURE') {
      throw new CddStateError('Only a checklist awaiting signature can be recalled to draft')
    }
    if (current.landlordAcknowledgement !== null || current.tenantAcknowledgement !== null) {
      throw new CddStateError('A party has already acknowledged this checklist and it cannot be recalled')
    }

    const next = await tx.ceaRentalChecklist.update({
      where: { id: current.id },
      data: {
        status: 'DRAFT',
        landlordResSignature: Prisma.DbNull,
        tenantResSignature: Prisma.DbNull,
        pdfPath: null,
        signingRound: { increment: 1 },
      },
    })

    await recordEvent(tx, {
      propertyId: tenancy.propertyId,
      tenancyId: tenancy.id,
      inspectionId: null,
      actorId,
      kind: 'CEA_CHECKLIST_RECALLED',
      summary: 'recalled CEA Annex A rental due diligence checklist to draft',
    })

    return next
  })

  return serializeRentalChecklist(recalled)
}

/// Agent signs RES declaration, captures Landlord/Main Tenant acknowledgement in person,
/// or sends remote OTP acknowledgement links to Landlord and Main Tenant.
export async function signRentalChecklist(
  tenancyId: string,
  actorId: string,
  rawInput: unknown,
  ipAddress: string | null = null,
) {
  if (
    rawInput &&
    typeof rawInput === 'object' &&
    (('action' in rawInput && (rawInput as { action?: unknown }).action === 'recall') ||
      ('role' in rawInput && (rawInput as { role?: unknown }).role === 'RECALL'))
  ) {
    const checklist = await recallRentalChecklist(tenancyId, actorId)
    return { checklist }
  }

  const parsed = checklistSignSchema.safeParse(rawInput)
  if (!parsed.success) {
    throw new CddInputError(parsed.error.issues[0]?.message ?? 'Invalid checklist signature input')
  }
  const input = parsed.data
  if (input.role !== 'SEND') {
    assertValidSignatureImage(input.imageData, 'signature')
  }
  const cleanIp = sanitizeIpAddress(ipAddress)

  const txResult = await db.$transaction(async (tx) => {
    const tenancy = await lockTenancyForChecklist(tx, tenancyId, actorId)
    const current = await tx.ceaRentalChecklist.findUnique({ where: { tenancyId: tenancy.id } })
    if (!current) {
      throw new CddStateError('Save the Annex A checklist checks before signing or sending for acknowledgement.')
    }
    await tx.$queryRaw`SELECT "id" FROM "CeaRentalChecklist" WHERE "id" = ${current.id} FOR UPDATE`

    if (current.status === 'COMPLETED' && input.role !== 'SEND') {
      throw new CddStateError('This Annex A checklist has already been completed')
    }
    if (current.status === 'VOIDED') {
      throw new CddStateError('This checklist has been voided')
    }

    const checks = (current.checks as unknown as ChecklistChecks) ?? defaultChecklistChecks()
    validateChecklistForSigning({
      hasScSpr: current.hasScSpr,
      hasForeigner: current.hasForeigner,
      checks,
    })

    if (input.role === 'SEND') {
      if (current.status === 'COMPLETED') {
        throw new CddStateError('This Annex A checklist has already been completed')
      }
      const now = Date.now()
      const twentyFourHoursAgo = new Date(now - 24 * 60 * 60 * 1000)
      const sendSubjectKey = `cea-checklist:${current.id}`
      const recentSends = await tx.propertyEvent.findMany({
        where: {
          propertyId: tenancy.propertyId,
          subjectKey: sendSubjectKey,
          kind: 'CEA_CHECKLIST_SENT',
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

      const next = await tx.ceaRentalChecklist.update({
        where: { id: current.id },
        data: { status: 'AWAITING_SIGNATURE', pdfPath: null },
      })
      const actor = await tx.stakeholder.findUnique({ where: { id: actorId }, select: { name: true } })
      await tx.propertyEvent.create({
        data: {
          propertyId: tenancy.propertyId,
          tenancyId: tenancy.id,
          inspectionId: null,
          actorId,
          actorName: actor?.name ?? 'Someone',
          kind: 'CEA_CHECKLIST_SENT',
          subjectKey: sendSubjectKey,
          summary: 'sent CEA Annex A rental checklist for acknowledgement',
          detail: { signingRound: current.signingRound },
        },
      })
      return {
        checklist: next,
        sentMode: true as const,
        recipients: input.recipients ?? (['LANDLORD', 'MAIN_TENANT'] as const),
        landlord: tenancy.landlord,
        tenant: tenancy.tenant,
        propertyAddress: propertyLabel(tenancy.property),
        agentName: tenancy.agent?.name ?? 'Your property agent',
      }
    }

    const nowIso = new Date().toISOString()
    let landlordResSignature = current.landlordResSignature
    let tenantResSignature = current.tenantResSignature
    let landlordAcknowledgement = current.landlordAcknowledgement
    let tenantAcknowledgement = current.tenantAcknowledgement

    if (input.role === 'LANDLORD_RES') {
      if (landlordResSignature) {
        throw new CddStateError('Landlord RES declaration has already been signed')
      }
      landlordResSignature = {
        imageData: input.imageData,
        name: input.name,
        registrationNo: input.registrationNo,
        estateAgent: input.estateAgent,
        signedAt: nowIso,
        signedById: actorId,
        ipAddress: cleanIp,
      } satisfies StoredResDeclarationSignature as unknown as Prisma.JsonValue
    } else if (input.role === 'TENANT_RES') {
      if (tenantResSignature) {
        throw new CddStateError('Tenant RES declaration has already been signed')
      }
      tenantResSignature = {
        imageData: input.imageData,
        name: input.name,
        registrationNo: input.registrationNo,
        estateAgent: input.estateAgent,
        signedAt: nowIso,
        signedById: actorId,
        ipAddress: cleanIp,
      } satisfies StoredResDeclarationSignature as unknown as Prisma.JsonValue
    } else if (input.role === 'LANDLORD') {
      if (landlordAcknowledgement) {
        throw new CddStateError('Landlord has already acknowledged this checklist')
      }
      landlordAcknowledgement = {
        imageData: input.imageData,
        name: input.name?.trim() || tenancy.landlord.name,
        signedAt: nowIso,
        signedById: actorId,
        signingMethod: 'IN_PERSON',
        ipAddress: cleanIp,
      } satisfies StoredPartyAcknowledgementSignature as unknown as Prisma.JsonValue
    } else if (input.role === 'MAIN_TENANT') {
      if (tenantAcknowledgement) {
        throw new CddStateError('Main Tenant has already acknowledged this checklist')
      }
      tenantAcknowledgement = {
        imageData: input.imageData,
        name: input.name?.trim() || tenancy.tenant.name,
        signedAt: nowIso,
        signedById: actorId,
        signingMethod: 'IN_PERSON',
        ipAddress: cleanIp,
      } satisfies StoredPartyAcknowledgementSignature as unknown as Prisma.JsonValue
    }

    const candidate: CeaRentalChecklist = {
      ...current,
      landlordResSignature,
      tenantResSignature,
      landlordAcknowledgement,
      tenantAcknowledgement,
    }
    const completedNow = isChecklistComplete(candidate)
    const contentHash = completedNow ? canonicalJsonHash(checklistFingerprintPayload(candidate)) : null

    const next = await tx.ceaRentalChecklist.update({
      where: { id: current.id },
      data: {
        status: completedNow ? 'COMPLETED' : 'AWAITING_SIGNATURE',
        landlordResSignature: landlordResSignature as Prisma.InputJsonValue,
        tenantResSignature: tenantResSignature as Prisma.InputJsonValue,
        landlordAcknowledgement: landlordAcknowledgement as Prisma.InputJsonValue,
        tenantAcknowledgement: tenantAcknowledgement as Prisma.InputJsonValue,
        pdfPath: null,
        ...(completedNow ? { completedAt: new Date(), contentHash } : {}),
      },
    })

    await recordEvent(tx, {
      propertyId: tenancy.propertyId,
      tenancyId: tenancy.id,
      inspectionId: null,
      actorId,
      kind: completedNow ? 'CEA_CHECKLIST_COMPLETED' : 'CEA_CHECKLIST_SIGNED',
      summary: completedNow
        ? 'completed CEA Annex A rental due diligence checklist'
        : `recorded ${input.role.toLowerCase().replace('_', ' ')} signature on CEA Annex A checklist`,
    })

    return { checklist: next, sentMode: false as const }
  })

  if (txResult.sentMode) {
    const origin = (process.env.KIVILO_APP_URL?.trim() || 'https://my.kivilo.app').replace(/\/$/u, '')
    const links: Array<{ role: 'LANDLORD' | 'MAIN_TENANT'; name: string; email: string | null; path: string; url: string; emailed: boolean }> = []

    const targets: Array<{ role: 'LANDLORD' | 'MAIN_TENANT'; person: { name: string; email: string | null }; alreadySigned: boolean }> = [
      { role: 'LANDLORD', person: txResult.landlord, alreadySigned: Boolean(txResult.checklist.landlordAcknowledgement) },
      { role: 'MAIN_TENANT', person: txResult.tenant, alreadySigned: Boolean(txResult.checklist.tenantAcknowledgement) },
    ]

    for (const target of targets) {
      if (!txResult.recipients.includes(target.role) || target.alreadySigned) continue
      const path = checklistSigningPath(txResult.checklist.id, txResult.checklist.signingRound, target.person.email)
      const url = `${origin}${path}`
      let emailed = false

      if (target.person.email && process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL) {
        const resendClient = new Resend(process.env.RESEND_API_KEY)
        const { error } = await resendClient.emails.send(
          {
            from: process.env.RESEND_FROM_EMAIL,
            to: target.person.email,
            subject: `Please acknowledge CEA Rental Due Diligence Checklist (${txResult.propertyAddress})`,
            text: [
              `Hi ${target.person.name},`,
              '',
              `${txResult.agentName} has prepared the CEA Annex A Checklist for Lease of Residential Properties (Women's Charter 1961 and Immigration Act 1959) for ${txResult.propertyAddress} for your acknowledgement.`,
              '',
              `Review and acknowledge here: ${url}`,
              '',
              `Sign in using the six-digit code sent to ${target.person.email}.`,
            ].join('\n'),
          },
          { idempotencyKey: `cea-checklist-send-${txResult.checklist.id}-r${txResult.checklist.signingRound}-${target.role}-${Date.now()}` },
        )
        if (!error) emailed = true
      }

      links.push({
        role: target.role,
        name: target.person.name,
        email: target.person.email,
        path,
        url,
        emailed,
      })
    }

    return {
      checklist: serializeRentalChecklist(txResult.checklist),
      signingLinks: links,
    }
  }

  return { checklist: serializeRentalChecklist(txResult.checklist) }
}

/// Remote OTP own-account acknowledgement by the Landlord or Main Tenant on `/sign/checklist/[checklistId]`.
export async function signRentalChecklistOwn(
  checklistId: string,
  signer: Pick<Stakeholder, 'id' | 'name' | 'email'>,
  rawInput: unknown,
  ipAddress: string | null = null,
) {
  const parsed = checklistSignOwnSchema.safeParse(rawInput)
  if (!parsed.success) {
    throw new CddInputError(parsed.error.issues[0]?.message ?? 'Invalid signature input')
  }
  assertValidSignatureImage(parsed.data.imageData, 'signature')
  const cleanIp = sanitizeIpAddress(ipAddress)

  const updated = await db.$transaction(async (tx) => {
    const meta = await tx.ceaRentalChecklist.findUnique({
      where: { id: checklistId },
      select: {
        id: true,
        agencyId: true,
        propertyId: true,
        tenancyId: true,
        tenancy: { select: { agencyId: true } },
      },
    })
    if (!meta) throw new Error(CHECKLIST_NOT_FOUND)

    const agencyIds = [
      ...new Set([meta.agencyId, meta.tenancy?.agencyId].filter((id): id is string => Boolean(id))),
    ].sort()
    for (const agencyId of agencyIds) {
      await tx.$queryRaw`SELECT "id" FROM "Agency" WHERE "id" = ${agencyId} FOR SHARE`
    }
    await tx.$queryRaw`SELECT "id" FROM "Property" WHERE "id" = ${meta.propertyId} FOR KEY SHARE`
    await tx.$queryRaw`SELECT "id" FROM "Tenancy" WHERE "id" = ${meta.tenancyId} FOR UPDATE`
    await tx.$queryRaw`SELECT "id" FROM "CeaRentalChecklist" WHERE "id" = ${checklistId} FOR UPDATE`

    const current = await tx.ceaRentalChecklist.findFirst({
      where: {
        id: checklistId,
        tenancy: {
          property: { trashedAt: null },
          OR: [{ landlordId: signer.id }, { tenantId: signer.id }],
        },
      },
      include: {
        tenancy: { include: { landlord: true, tenant: true } },
      },
    })
    if (
      !current ||
      current.agencyId !== meta.agencyId ||
      current.tenancy.agencyId !== (meta.tenancy?.agencyId ?? null)
    ) {
      throw new Error(CHECKLIST_NOT_FOUND)
    }

    if (current.status === 'COMPLETED') {
      throw new CddStateError('This checklist has already been completed')
    }
    if (current.status !== 'AWAITING_SIGNATURE') {
      throw new Error(CHECKLIST_NOT_FOUND)
    }
    if (parsed.data.signingRound !== current.signingRound) {
      throw new CddStateError('This acknowledgement link is no longer current. Open the latest email.')
    }

    const role = current.tenancy.landlordId === signer.id ? 'LANDLORD' : 'MAIN_TENANT'
    if (role === 'LANDLORD' && current.landlordAcknowledgement) {
      throw new CddStateError('You have already acknowledged this checklist')
    }
    if (role === 'MAIN_TENANT' && current.tenantAcknowledgement) {
      throw new CddStateError('You have already acknowledged this checklist')
    }

    const ack: StoredPartyAcknowledgementSignature = {
      imageData: parsed.data.imageData,
      name: role === 'LANDLORD' ? current.tenancy.landlord.name : current.tenancy.tenant.name,
      signedAt: new Date().toISOString(),
      signedById: signer.id,
      signingMethod: 'REMOTE_OTP',
      ipAddress: cleanIp,
    }

    const landlordAcknowledgement =
      role === 'LANDLORD' ? (ack as unknown as Prisma.JsonValue) : current.landlordAcknowledgement
    const tenantAcknowledgement =
      role === 'MAIN_TENANT' ? (ack as unknown as Prisma.JsonValue) : current.tenantAcknowledgement

    const candidate: CeaRentalChecklist = {
      ...current,
      landlordAcknowledgement,
      tenantAcknowledgement,
    }
    const completedNow = isChecklistComplete(candidate)
    const contentHash = completedNow ? canonicalJsonHash(checklistFingerprintPayload(candidate)) : null

    const next = await tx.ceaRentalChecklist.update({
      where: { id: current.id },
      data: {
        status: completedNow ? 'COMPLETED' : 'AWAITING_SIGNATURE',
        landlordAcknowledgement: landlordAcknowledgement as Prisma.InputJsonValue,
        tenantAcknowledgement: tenantAcknowledgement as Prisma.InputJsonValue,
        pdfPath: null,
        ...(completedNow ? { completedAt: new Date(), contentHash } : {}),
      },
    })

    await recordEvent(tx, {
      propertyId: current.propertyId,
      tenancyId: current.tenancyId,
      inspectionId: null,
      actorId: signer.id,
      kind: completedNow ? 'CEA_CHECKLIST_COMPLETED' : 'CEA_CHECKLIST_ACKNOWLEDGED',
      summary: completedNow
        ? 'completed CEA Annex A rental due diligence checklist'
        : `acknowledged CEA Annex A rental checklist as ${role === 'LANDLORD' ? 'landlord' : 'main tenant'}`,
    })

    return next
  })

  return serializeRentalChecklist(updated)
}
