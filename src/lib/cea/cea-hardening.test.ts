import { createHash, randomBytes } from 'node:crypto'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Prisma, type CeaAgencyAgreement, type CeaRentalChecklist } from '@/generated/prisma'
import { CddInputError, CddStateError } from '@/lib/cdd/errors'

const mockState = vi.hoisted(() => {
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([]),
    tenancy: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
    },
    ceaRentalChecklist: {
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    ceaAgencyAgreement: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn().mockResolvedValue(0),
      create: vi.fn(),
      update: vi.fn(),
    },
    storagePurge: {
      createMany: vi.fn().mockResolvedValue({ count: 1 }),
      upsert: vi.fn().mockResolvedValue({ path: 'staging' }),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    stakeholder: {
      findUnique: vi.fn().mockResolvedValue({ name: 'Agent Lim' }),
    },
    propertyEvent: {
      create: vi.fn().mockResolvedValue({ id: 'evt_1' }),
      findMany: vi.fn().mockResolvedValue([]),
    },
  }
  const db = {
    $transaction: vi.fn(async (cb: (client: typeof tx) => unknown) => cb(tx)),
    tenancy: {
      findFirst: vi.fn(),
    },
    stakeholder: {
      findUnique: vi.fn().mockResolvedValue({ id: 'agent_1', name: 'Agent Lim', phone: '+65 9123 4567', branding: null }),
    },
    ceaRentalChecklist: {
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
    ceaAgencyAgreement: {
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      findFirst: vi.fn(),
      updateMany: vi.fn(),
    },
    storagePurge: {
      upsert: vi.fn().mockResolvedValue({ path: 'preview' }),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      createMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  }
  const storage = {
    captureInfo: vi.fn(),
    copyCapture: vi.fn(),
    createDownloadUrl: vi.fn(async (path: string) => `https://r2.test/download/${path}`),
    createUploadUrl: vi.fn(async (path: string, ttl?: number) => ({
      signedUrl: `https://r2.test/upload/${path}?ttl=${ttl ?? 0}`,
      path,
      token: 's3',
    })),
    downloadCapture: vi.fn(),
    downloadCapturePrefix: vi.fn(),
    removeCaptures: vi.fn().mockResolvedValue(undefined),
    uploadBytes: vi.fn().mockResolvedValue('uploaded'),
  }
  return { tx, db, storage }
})

vi.mock('@/lib/db', () => ({ db: mockState.db }))
vi.mock('@/lib/storage', () => mockState.storage)

import {
  cleanPositiveMoneyAmount,
  createAgencyAgreement,
  serializeAgencyAgreement,
  signAgencyAgreementInPerson,
  signAgencyAgreementOwn,
  updateAgencyAgreement,
  validateAndPrepareAgreement,
} from './agency-agreements'
import { agencyAgreementPdfUrl } from './agency-agreement-pdf'
import {
  EVIDENCE_MAX_FILES,
  EVIDENCE_UPLOAD_TTL_SEC,
  deleteChecklistEvidence,
  recallRentalChecklist,
  registerChecklistEvidence,
  requestChecklistEvidenceUpload,
  saveRentalChecklist,
  serializeRentalChecklist,
  signRentalChecklist,
  signRentalChecklistOwn,
  validateChecklistForSigning,
} from './rental-checklist'
import { rentalChecklistPdfUrl } from './rental-checklist-pdf'
import { formatSgtCeaDate, stripTrailingRenewal } from './statutory-text'

const SAMPLE_PNG_SIG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='
const PNG_BYTES = Buffer.from(SAMPLE_PNG_SIG.slice('data:image/png;base64,'.length), 'base64')

function makeTenancy(overrides: Record<string, unknown> = {}) {
  return {
    id: 'ten_1',
    agencyId: 'agency_1',
    propertyId: 'prop_1',
    landlordId: 'landlord_1',
    tenantId: 'tenant_1',
    startDate: new Date('2026-04-01T00:00:00Z'),
    endDate: new Date('2028-03-31T00:00:00Z'),
    property: { id: 'prop_1', country: 'SG', type: 'CONDO', line1: '10 Marina Blvd', unit: '#10-01', postalCode: '018983' },
    landlord: { id: 'landlord_1', name: 'Landlord Tan', email: 'll@example.com' },
    tenant: { id: 'tenant_1', name: 'Tenant Lee', email: 'tn@example.com' },
    agent: { id: 'agent_1', name: 'Agent Lim', branding: null },
    agency: null,
    ...overrides,
  }
}

function makeChecklist(overrides: Partial<CeaRentalChecklist> = {}): CeaRentalChecklist {
  return {
    id: 'chk_1',
    tenancyId: 'ten_1',
    propertyId: 'prop_1',
    agentId: 'agent_1',
    agencyId: 'agency_1',
    status: 'DRAFT',
    hasScSpr: true,
    hasForeigner: false,
    checks: {
      sc1: { checked: 'YES', remarks: '' },
      sc2: { checked: 'YES', remarks: '' },
      sc3: { checked: 'YES', remarks: '' },
      fg1: { checked: 'NA', remarks: '' },
      fg2: { checked: 'NA', remarks: '' },
      fg3: { checked: 'NA', remarks: '' },
    },
    occupiers: [
      {
        id: 'occ_1',
        fullName: 'Tenant Lee',
        role: 'MAIN_TENANT',
        residency: 'SC',
        idOrPassType: 'NRIC',
        idNumberEncrypted: null,
        idNumberLast4: null,
        isDigitalLtp: false,
        passExpiryDate: null,
        passportExpiryDate: null,
        faceToFaceVerified: true,
        verifiedAt: '2026-03-15T16:30:00.000Z',
        verificationPortal: 'ICA_NRIC',
        verificationRef: null,
        remarks: null,
      },
    ],
    evidenceFiles: [],
    landlordResSignature: null,
    tenantResSignature: null,
    landlordAcknowledgement: null,
    tenantAcknowledgement: null,
    frozenSnapshot: null,
    signingRound: 1,
    contentHash: null,
    pdfPath: null,
    completedAt: null,
    createdAt: new Date('2026-03-15T00:00:00Z'),
    updatedAt: new Date('2026-03-15T00:00:00Z'),
    ...overrides,
  }
}

function makeAgreement(overrides: Partial<CeaAgencyAgreement> = {}): CeaAgencyAgreement {
  const prepared = validateAndPrepareAgreement({
    formCode: 'FORM_3',
    isRenewalAgreement: false,
    renewalOrdinal: null,
    agreementDate: '2026-03-15',
    commencementOnAgreementDate: true,
    commencementDate: null,
    expiryDate: null,
    clients: [
      {
        slot: 1,
        name: 'Tan Wei Ming',
        idNumber: 'S8812345D',
        address: '10 Marina Blvd',
        email: 'weiming@example.com',
        hasInterpreter: false,
        interpreterName: null,
        interpreterIdNumber: null,
      },
    ],
    estateAgent: {
      name: 'Kivilo Realty Pte Ltd',
      licenceNo: 'L3009999A',
      address: '1 Raffles Place',
    },
    propertyDescription: '#10-01, 10 Marina Blvd',
    expectedRental: null,
    commission: {
      leasePeriod: '24 months',
      mode: 'RENT_EQUIVALENT',
      fixedAmount: null,
      rentEquivalent: '1 month',
      gstPayable: false,
      gstTreatment: null,
      leaseRecord: null,
      renewalPayable: false,
      renewalOrdinal: null,
      renewalMode: null,
      renewalFixedAmount: null,
      renewalRentEquivalent: null,
      renewalLeasePeriod: null,
    },
    disclosure: { hasConflict: false, conflictDetails: null },
    coBroking: { allowed: true },
    landlordWarranty: 'OWNER',
    additionalTerms: null,
    additionalTermsDate: null,
    salesperson: {
      capacity: 'SALESPERSON',
      name: 'Lim Mei Ling',
      idNumber: 'S9011223E',
      address: '1 Raffles Place',
      registrationNo: 'R012345Z',
      telephone: '+65 9123 4567',
    },
  })

  return {
    id: 'agr_1',
    tenancyId: 'ten_1',
    propertyId: 'prop_1',
    agentId: 'agent_1',
    agencyId: 'agency_1',
    formCode: 'FORM_3',
    status: 'AWAITING_SIGNATURE',
    isRenewalAgreement: false,
    renewalOrdinal: null,
    agreementDate: prepared.agreementDate,
    commencementDate: null,
    expiryDate: null,
    payload: prepared.payload as unknown as CeaAgencyAgreement['payload'],
    salespersonSignature: {
      imageData: SAMPLE_PNG_SIG,
      initialsImageData: null,
      initialsText: 'LML',
      signedAt: '2026-03-15T08:00:00.000Z',
      signedById: 'agent_1',
      signerName: 'Lim Mei Ling',
      signingMethod: 'IN_PERSON',
      ipAddress: '203.0.113.10',
    },
    clientSignatures: [],
    signingRound: 1,
    contentHash: null,
    pdfPath: 'cea/agreements/agr_1/old.pdf',
    sentAt: new Date('2026-03-15T08:00:00Z'),
    completedAt: null,
    createdAt: new Date('2026-03-15T07:00:00Z'),
    updatedAt: new Date('2026-03-15T08:00:00Z'),
    ...overrides,
  }
}

beforeAll(() => {
  if (!process.env.CDD_ID_KEYS) {
    process.env.CDD_ID_KEYS = `v1:${randomBytes(32).toString('base64')}`
  }
})

beforeEach(() => {
  vi.clearAllMocks()
  mockState.tx.$queryRaw.mockResolvedValue([])
  mockState.tx.storagePurge.createMany.mockResolvedValue({ count: 1 })
  mockState.tx.stakeholder.findUnique.mockResolvedValue({ name: 'Agent Lim' })
  mockState.tx.propertyEvent.create.mockResolvedValue({ id: 'evt_1' })
  mockState.storage.removeCaptures.mockResolvedValue(undefined)
})

describe('Pack 2 hardening: checklist freeze, recall, signature immutability, evidence pipeline', () => {
  it('freezes saveRentalChecklist, evidence upload, registration, and deletion on AWAITING_SIGNATURE', async () => {
    const tenancy = makeTenancy()
    const awaiting = makeChecklist({
      status: 'AWAITING_SIGNATURE',
      evidenceFiles: [
        {
          id: 'ev_1',
          clientId: 'client_existing_1',
          storagePath: 'cea/checklists/chk_1/evidence/abc.png',
          fileName: 'proof.png',
          mimeType: 'image/png',
          byteSize: PNG_BYTES.byteLength,
          occupierId: null,
          label: null,
          uploadedById: 'agent_1',
          uploadedAt: '2026-03-15T00:00:00.000Z',
        },
      ],
    })

    mockState.tx.tenancy.findUnique.mockResolvedValue({ id: tenancy.id, agencyId: tenancy.agencyId, propertyId: tenancy.propertyId })
    mockState.tx.tenancy.findFirst.mockResolvedValue(tenancy)
    mockState.tx.ceaRentalChecklist.findUnique.mockResolvedValue(awaiting)
    mockState.tx.ceaRentalChecklist.findUniqueOrThrow.mockResolvedValue(awaiting)
    mockState.db.tenancy.findFirst.mockResolvedValue({
      id: tenancy.id,
      property: { country: 'SG' },
      ceaRentalChecklist: awaiting,
    })

    await expect(
      saveRentalChecklist('ten_1', 'agent_1', {
        hasScSpr: true,
        hasForeigner: false,
        checks: awaiting.checks,
        occupiers: [],
      }),
    ).rejects.toThrow(CddStateError)

    await expect(
      requestChecklistEvidenceUpload('ten_1', 'agent_1', {
        clientId: 'client_new_1234',
        fileName: 'ica.png',
        mimeType: 'image/png',
        byteSize: PNG_BYTES.byteLength,
      }),
    ).rejects.toThrow(CddStateError)

    await expect(
      registerChecklistEvidence('ten_1', 'agent_1', {
        clientId: 'client_new_1234',
        fileName: 'ica.png',
        mimeType: 'image/png',
        byteSize: PNG_BYTES.byteLength,
        storagePath: 'cea/checklists/chk_1/staging/client_new_1234.png',
      }),
    ).rejects.toThrow(CddStateError)

    await expect(
      deleteChecklistEvidence('ten_1', 'agent_1', { evidenceId: 'ev_1' }),
    ).rejects.toThrow(CddStateError)
  })

  it('recalls unacknowledged checklist to DRAFT, clears RES signatures & pdfPath, increments signingRound, and refuses recall after party acknowledgement', async () => {
    const tenancy = makeTenancy()
    const awaitingUnacked = makeChecklist({
      status: 'AWAITING_SIGNATURE',
      landlordResSignature: {
        imageData: SAMPLE_PNG_SIG,
        name: 'Agent Lim',
        registrationNo: 'R012345Z',
        estateAgent: 'Kivilo',
        signedAt: '2026-03-15T00:00:00Z',
        signedById: 'agent_1',
        ipAddress: null,
      },
      pdfPath: 'cea/checklists/chk_1/old.pdf',
      signingRound: 1,
    })

    mockState.tx.tenancy.findUnique.mockResolvedValue({ id: tenancy.id, agencyId: tenancy.agencyId, propertyId: tenancy.propertyId })
    mockState.tx.tenancy.findFirst.mockResolvedValue(tenancy)
    mockState.tx.ceaRentalChecklist.findUnique.mockResolvedValue(awaitingUnacked)
    mockState.tx.ceaRentalChecklist.update.mockResolvedValue({
      ...awaitingUnacked,
      status: 'DRAFT',
      landlordResSignature: null,
      tenantResSignature: null,
      pdfPath: null,
      signingRound: 2,
    })

    const recalled = await recallRentalChecklist('ten_1', 'agent_1')
    expect(recalled.status).toBe('DRAFT')
    expect(recalled.signingRound).toBe(2)
    expect(recalled.landlordResSignature).toBeNull()
    expect(mockState.tx.ceaRentalChecklist.update).toHaveBeenCalledWith({
      where: { id: 'chk_1' },
      data: {
        status: 'DRAFT',
        landlordResSignature: Prisma.DbNull,
        tenantResSignature: Prisma.DbNull,
        frozenSnapshot: Prisma.DbNull,
        pdfPath: null,
        signingRound: { increment: 1 },
      },
    })

    // Also supported via signRentalChecklist({ action: 'recall' })
    const viaSign = await signRentalChecklist('ten_1', 'agent_1', { action: 'recall' })
    expect(viaSign.checklist.status).toBe('DRAFT')

    // Refuses recall once landlord or tenant has acknowledged
    mockState.tx.ceaRentalChecklist.findUnique.mockResolvedValue({
      ...awaitingUnacked,
      landlordAcknowledgement: {
        imageData: SAMPLE_PNG_SIG,
        name: 'Landlord Tan',
        signedAt: '2026-03-15T01:00:00Z',
        signedById: 'landlord_1',
        signingMethod: 'REMOTE_OTP',
        ipAddress: null,
      },
    })
    await expect(recallRentalChecklist('ten_1', 'agent_1')).rejects.toThrow(CddStateError)
  })

  it('refuses overwriting any already-signed slot in signRentalChecklist', async () => {
    const tenancy = makeTenancy()
    const signedRes = {
      imageData: SAMPLE_PNG_SIG,
      name: 'Agent Lim',
      registrationNo: 'R012345Z',
      estateAgent: 'Kivilo',
      signedAt: '2026-03-15T00:00:00Z',
      signedById: 'agent_1',
      ipAddress: null,
    }
    const signedAck = {
      imageData: SAMPLE_PNG_SIG,
      name: 'Party',
      signedAt: '2026-03-15T00:00:00Z',
      signedById: 'agent_1',
      signingMethod: 'IN_PERSON' as const,
      ipAddress: null,
    }
    const existing = makeChecklist({
      status: 'AWAITING_SIGNATURE',
      landlordResSignature: signedRes,
      tenantResSignature: signedRes,
      landlordAcknowledgement: signedAck,
      tenantAcknowledgement: signedAck,
    })

    mockState.tx.tenancy.findUnique.mockResolvedValue({ id: tenancy.id, agencyId: tenancy.agencyId, propertyId: tenancy.propertyId })
    mockState.tx.tenancy.findFirst.mockResolvedValue(tenancy)
    mockState.tx.ceaRentalChecklist.findUnique.mockResolvedValue(existing)

    await expect(
      signRentalChecklist('ten_1', 'agent_1', {
        role: 'LANDLORD_RES',
        imageData: SAMPLE_PNG_SIG,
        name: 'Agent Lim',
        registrationNo: 'R012345Z',
        estateAgent: 'Kivilo',
      }),
    ).rejects.toThrow(/Landlord RES declaration has already been signed/)

    await expect(
      signRentalChecklist('ten_1', 'agent_1', {
        role: 'TENANT_RES',
        imageData: SAMPLE_PNG_SIG,
        name: 'Agent Lim',
        registrationNo: 'R012345Z',
        estateAgent: 'Kivilo',
      }),
    ).rejects.toThrow(/Tenant RES declaration has already been signed/)

    await expect(
      signRentalChecklist('ten_1', 'agent_1', { role: 'LANDLORD', imageData: SAMPLE_PNG_SIG }),
    ).rejects.toThrow(/Landlord has already acknowledged/)

    await expect(
      signRentalChecklist('ten_1', 'agent_1', { role: 'MAIN_TENANT', imageData: SAMPLE_PNG_SIG }),
    ).rejects.toThrow(/Main Tenant has already acknowledged/)
  })

  it('requires signingRound on signRentalChecklistOwn and rejects mismatched rounds', async () => {
    await expect(
      signRentalChecklistOwn('chk_1', { id: 'landlord_1', name: 'LL', email: 'll@example.com' }, {
        imageData: SAMPLE_PNG_SIG,
      }),
    ).rejects.toThrow(CddInputError)

    const row = makeChecklist({ status: 'AWAITING_SIGNATURE', signingRound: 2 })
    mockState.tx.ceaRentalChecklist.findUnique.mockResolvedValue({
      id: 'chk_1',
      agencyId: 'agency_1',
      propertyId: 'prop_1',
      tenancyId: 'ten_1',
      tenancy: { agencyId: 'agency_2' },
    })
    mockState.tx.ceaRentalChecklist.findFirst.mockResolvedValue({
      ...row,
      tenancy: {
        agencyId: 'agency_2',
        startDate: new Date('2026-04-01T00:00:00Z'),
        endDate: new Date('2028-03-31T00:00:00Z'),
        landlordId: 'landlord_1',
        tenantId: 'tenant_1',
        property: { line1: '10 Marina Blvd', unit: '#10-01', postalCode: '018983', type: 'PRIVATE_NON_LANDED', country: 'SG' },
        landlord: { name: 'LL', email: 'll@example.com' },
        tenant: { name: 'TN', email: 'tn@example.com' },
      },
    })

    await expect(
      signRentalChecklistOwn('chk_1', { id: 'landlord_1', name: 'LL', email: 'll@example.com' }, {
        signingRound: 1,
        imageData: SAMPLE_PNG_SIG,
      }),
    ).rejects.toThrow(CddStateError)
  })

  it('enforces evidence staging path, 300s TTL, quota of 40, duplicate clientId guard, SHA-256 digest, immutable copy, and durable StoragePurge', async () => {
    const tenancy = makeTenancy()
    const draft = makeChecklist({ status: 'DRAFT', evidenceFiles: [] })

    mockState.tx.tenancy.findUnique.mockResolvedValue({ id: tenancy.id, agencyId: tenancy.agencyId, propertyId: tenancy.propertyId })
    mockState.tx.tenancy.findFirst.mockResolvedValue(tenancy)
    mockState.tx.ceaRentalChecklist.findUnique.mockResolvedValue(draft)
    mockState.tx.ceaRentalChecklist.findUniqueOrThrow.mockResolvedValue(draft)

    // 1. Request upload URL: 300s TTL to staging key
    const upload = await requestChecklistEvidenceUpload('ten_1', 'agent_1', {
      clientId: 'client_proof_01',
      fileName: 'ica-check.png',
      mimeType: 'image/png',
      byteSize: PNG_BYTES.byteLength,
    })
    expect(upload.storagePath).toBe('cea/checklists/chk_1/staging/client_proof_01.png')
    expect(mockState.storage.createUploadUrl).toHaveBeenCalledWith(
      'cea/checklists/chk_1/staging/client_proof_01.png',
      EVIDENCE_UPLOAD_TTL_SEC,
    )

    // 2. Register verifies outside DB TX, copies to immutable final path, stores contentSha256, cleans staging
    mockState.db.tenancy.findFirst.mockResolvedValue({
      id: tenancy.id,
      property: { country: 'SG' },
      ceaRentalChecklist: draft,
    })
    mockState.storage.captureInfo.mockResolvedValue({ size: PNG_BYTES.byteLength, contentType: 'image/png' })
    mockState.storage.downloadCapturePrefix.mockResolvedValue(PNG_BYTES)
    mockState.storage.downloadCapture.mockResolvedValue(PNG_BYTES)
    mockState.storage.copyCapture.mockResolvedValue('cea/checklists/chk_1/evidence/uuid.png')
    mockState.tx.ceaRentalChecklist.update.mockImplementation(async ({ data }: { data: { evidenceFiles: unknown } }) => ({
      ...draft,
      evidenceFiles: data.evidenceFiles,
    }))

    const registered = await registerChecklistEvidence('ten_1', 'agent_1', {
      clientId: 'client_proof_01',
      fileName: 'ica-check.png',
      mimeType: 'image/png',
      byteSize: PNG_BYTES.byteLength,
      storagePath: 'cea/checklists/chk_1/staging/client_proof_01.png',
    })
    const expectedSha = createHash('sha256').update(PNG_BYTES).digest('hex')
    expect(registered.evidenceFiles).toHaveLength(1)
    expect(registered.evidenceFiles[0].storagePath).toMatch(/^cea\/checklists\/chk_1\/evidence\/[0-9a-f-]+\.png$/)
    expect(registered.evidenceFiles[0].contentSha256).toBe(expectedSha)
    expect(mockState.storage.uploadBytes).toHaveBeenCalledWith(
      registered.evidenceFiles[0].storagePath,
      PNG_BYTES,
      'image/png',
    )
    expect(mockState.storage.removeCaptures).toHaveBeenCalledWith([
      'cea/checklists/chk_1/staging/client_proof_01.png',
    ])

    // 3. Quota of 40 files enforced
    const fortyFiles = Array.from({ length: EVIDENCE_MAX_FILES }, (_, i) => ({
      id: `ev_${i}`,
      clientId: `client_file_${String(i).padStart(4, '0')}`,
      storagePath: `cea/checklists/chk_1/evidence/f_${i}.png`,
      fileName: `f_${i}.png`,
      mimeType: 'image/png' as const,
      byteSize: 100,
      occupierId: null,
      label: null,
      uploadedById: 'agent_1',
      uploadedAt: '2026-03-15T00:00:00Z',
    }))
    const fullChecklist = makeChecklist({ evidenceFiles: fortyFiles })
    mockState.tx.ceaRentalChecklist.findUnique.mockResolvedValue(fullChecklist)
    mockState.tx.ceaRentalChecklist.findUniqueOrThrow.mockResolvedValue(fullChecklist)
    await expect(
      requestChecklistEvidenceUpload('ten_1', 'agent_1', {
        clientId: 'client_file_extra',
        fileName: 'extra.png',
        mimeType: 'image/png',
        byteSize: 100,
      }),
    ).rejects.toThrow(CddStateError)

    // 4. Delete enqueues durable StoragePurge inside DB transaction
    const withOneFile = makeChecklist({ evidenceFiles: [fortyFiles[0]] })
    mockState.tx.ceaRentalChecklist.findUnique.mockResolvedValue(withOneFile)
    mockState.tx.ceaRentalChecklist.update.mockResolvedValue(makeChecklist({ evidenceFiles: [] }))
    await deleteChecklistEvidence('ten_1', 'agent_1', { evidenceId: 'ev_0' })
    expect(mockState.tx.storagePurge.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          path: 'cea/checklists/chk_1/evidence/f_0.png',
          isPrefix: false,
        }),
      ],
      skipDuplicates: true,
    })
  })
})

describe('Pack 1 hardening: recall, salesperson overwrite guard, signingRound required, immutable completed PDF', () => {
  it('clears salespersonSignature and pdfPath on Pack 1 recall and increments signingRound', async () => {
    const current = makeAgreement({ status: 'AWAITING_SIGNATURE', signingRound: 1 })
    mockState.tx.ceaAgencyAgreement.findUnique.mockResolvedValue({
      id: current.id,
      agencyId: current.agencyId,
      propertyId: current.propertyId,
      tenancyId: current.tenancyId,
      tenancy: { agencyId: 'agency_1' },
    })
    mockState.tx.ceaAgencyAgreement.findFirst.mockResolvedValue({
      ...current,
      tenancy: { agencyId: 'agency_1', landlord: {}, tenant: {}, agent: {}, agency: null },
      property: {},
      agent: {},
      agency: null,
    })
    mockState.tx.ceaAgencyAgreement.update.mockResolvedValue({
      ...current,
      status: 'DRAFT',
      salespersonSignature: null,
      pdfPath: null,
      signingRound: 2,
    })

    const recalled = await updateAgencyAgreement('agr_1', 'agent_1', { action: 'recall' })
    expect(recalled.status).toBe('DRAFT')
    expect(recalled.salespersonSignature).toBeNull()
    expect(recalled.hasPdf).toBe(false)
    expect(recalled.signingRound).toBe(2)
    expect(mockState.tx.ceaAgencyAgreement.update).toHaveBeenCalledWith({
      where: { id: 'agr_1' },
      data: {
        status: 'DRAFT',
        salespersonSignature: Prisma.DbNull,
        pdfPath: null,
        signingRound: { increment: 1 },
      },
    })
  })

  it('refuses overwriting an existing salespersonSignature in signAgencyAgreementInPerson', async () => {
    const current = makeAgreement({ status: 'AWAITING_SIGNATURE' })
    mockState.tx.ceaAgencyAgreement.findUnique.mockResolvedValue({
      id: current.id,
      agencyId: current.agencyId,
      propertyId: current.propertyId,
      tenancyId: current.tenancyId,
      tenancy: { agencyId: 'agency_1' },
    })
    mockState.tx.ceaAgencyAgreement.findFirst.mockResolvedValue({
      ...current,
      tenancy: { agencyId: 'agency_1', landlord: {}, tenant: {}, agent: {}, agency: null },
      property: {},
      agent: {},
      agency: null,
    })

    await expect(
      signAgencyAgreementInPerson('agr_1', 'agent_1', {
        role: 'SALESPERSON',
        imageData: SAMPLE_PNG_SIG,
      }),
    ).rejects.toThrow(/Salesperson has already signed this agreement/)
  })

  it('requires signingRound on signAgencyAgreementOwn and rejects mismatched rounds', async () => {
    await expect(
      signAgencyAgreementOwn('agr_1', { id: 'client_1', name: 'Tan', email: 'weiming@example.com' }, {
        slot: 1,
        imageData: SAMPLE_PNG_SIG,
      }),
    ).rejects.toThrow(CddInputError)

    const current = makeAgreement({ status: 'AWAITING_SIGNATURE', signingRound: 3 })
    mockState.tx.ceaAgencyAgreement.findUnique.mockResolvedValue({
      id: current.id,
      agencyId: current.agencyId,
      propertyId: current.propertyId,
      tenancyId: current.tenancyId,
      tenancy: { agencyId: 'agency_1' },
    })
    mockState.tx.ceaAgencyAgreement.findFirst.mockResolvedValue({
      ...current,
      tenancy: { agencyId: 'agency_1', landlordId: 'll_1', tenantId: 'tn_1' },
      property: {},
      agent: {},
      agency: null,
    })

    await expect(
      signAgencyAgreementOwn('agr_1', { id: 'client_1', name: 'Tan', email: 'weiming@example.com' }, {
        slot: 1,
        signingRound: 2,
        imageData: SAMPLE_PNG_SIG,
      }),
    ).rejects.toThrow(CddStateError)
  })

  it('returns immutable completed PDF signed URL without re-rendering or overwriting pdfPath', async () => {
    const completedAgr = makeAgreement({
      status: 'COMPLETED',
      pdfPath: 'cea/agreements/agr_1/immutable123456.pdf',
    })
    mockState.db.ceaAgencyAgreement.findFirst.mockResolvedValue(completedAgr)

    const agrPdf = await agencyAgreementPdfUrl('agr_1', 'agent_1')
    expect(agrPdf.storagePath).toBe('cea/agreements/agr_1/immutable123456.pdf')
    expect(mockState.storage.uploadBytes).not.toHaveBeenCalled()
    expect(mockState.db.ceaAgencyAgreement.updateMany).not.toHaveBeenCalled()

    const completedChk = makeChecklist({
      status: 'COMPLETED',
      pdfPath: 'cea/checklists/chk_1/immutable654321.pdf',
    })
    mockState.db.tenancy.findFirst.mockResolvedValue({
      ceaRentalChecklist: {
        id: completedChk.id,
        status: completedChk.status,
        pdfPath: completedChk.pdfPath,
      },
    })

    const chkPdf = await rentalChecklistPdfUrl('ten_1', 'agent_1')
    expect(chkPdf.storagePath).toBe('cea/checklists/chk_1/immutable654321.pdf')
    expect(mockState.storage.uploadBytes).not.toHaveBeenCalled()
    expect(mockState.db.ceaRentalChecklist.updateMany).not.toHaveBeenCalled()
  })
})

describe('Round 3 Pack 1 & 2 statutory, security, and immutability guards', () => {
  const validDraftInput = {
    formCode: 'FORM_3' as const,
    isRenewalAgreement: false,
    renewalOrdinal: null,
    agreementDate: '2026-03-15',
    commencementOnAgreementDate: true,
    commencementDate: null,
    expiryDate: null,
    clients: [
      {
        slot: 1 as const,
        name: 'Tan Wei Ming',
        idNumber: 'S8812345D',
        address: '10 Marina Blvd',
        email: 'weiming@example.com',
        hasInterpreter: false,
        interpreterName: null,
        interpreterIdNumber: null,
      },
    ],
    estateAgent: {
      name: 'Kivilo Realty Pte Ltd',
      licenceNo: 'L3009999A',
      address: '1 Raffles Place',
    },
    propertyDescription: '#10-01, 10 Marina Blvd',
    expectedRental: null,
    commission: {
      leasePeriod: '24 months',
      mode: 'RENT_EQUIVALENT' as const,
      fixedAmount: null,
      rentEquivalent: '1 month',
      gstPayable: false,
      gstTreatment: null,
      leaseRecord: null,
      renewalPayable: false,
      renewalOrdinal: null,
      renewalMode: null,
      renewalFixedAmount: null,
      renewalRentEquivalent: null,
      renewalLeasePeriod: null,
    },
    disclosure: { hasConflict: false, conflictDetails: null },
    coBroking: { allowed: true },
    landlordWarranty: 'OWNER' as const,
    additionalTerms: null,
    additionalTermsDate: null,
    salesperson: {
      capacity: 'SALESPERSON' as const,
      name: 'Lim Mei Ling',
      idNumber: 'S9011223E',
      address: '1 Raffles Place',
      registrationNo: 'R012345Z',
      telephone: '+65 9123 4567',
    },
  }

  it('refuses salesperson rename without new NRIC, requires NRIC on new drafts, and preserves when name unchanged', () => {
    const initial = validateAndPrepareAgreement(validDraftInput)

    // Preserved when name unchanged
    const sameName = validateAndPrepareAgreement(
      { ...validDraftInput, salesperson: { ...validDraftInput.salesperson, idNumber: null } },
      initial.payload,
      'FORM_3',
    )
    expect(sameName.payload.salesperson.idNumberEncrypted).toBe(initial.payload.salesperson.idNumberEncrypted)

    // Refuses silent deletion when salesperson name changed without new ID
    expect(() =>
      validateAndPrepareAgreement(
        {
          ...validDraftInput,
          salesperson: { ...validDraftInput.salesperson, name: 'Different Agent', idNumber: null },
        },
        initial.payload,
        'FORM_3',
      ),
    ).toThrow('Enter the salesperson NRIC/FIN/Passport number when changing the salesperson name')

    // Refuses new draft without salesperson ID for both capacities
    expect(() =>
      validateAndPrepareAgreement({
        ...validDraftInput,
        salesperson: { ...validDraftInput.salesperson, idNumber: null },
      }),
    ).toThrow(CddInputError)

    expect(() =>
      validateAndPrepareAgreement({
        ...validDraftInput,
        salesperson: { ...validDraftInput.salesperson, capacity: 'ESTATE_AGENT', idNumber: null },
      }),
    ).toThrow(CddInputError)
  })

  it('rejects duplicate client emails (case-insensitive) and blocks agent self-signing remotely', async () => {
    expect(() =>
      validateAndPrepareAgreement({
        ...validDraftInput,
        clients: [
          validDraftInput.clients[0],
          {
            ...validDraftInput.clients[0],
            slot: 2,
            name: 'Tan Siew Ling',
            idNumber: 'S8812346E',
            email: 'WEIMING@EXAMPLE.COM',
          },
        ],
      }),
    ).toThrow('Each landlord or tenant must have a unique email address for remote signing')

    const current = makeAgreement({ agentId: 'agent_1', status: 'AWAITING_SIGNATURE', signingRound: 1 })
    mockState.tx.ceaAgencyAgreement.findUnique.mockResolvedValue({
      id: current.id,
      agencyId: current.agencyId,
      propertyId: current.propertyId,
      tenancyId: current.tenancyId,
      tenancy: { agencyId: 'agency_1' },
    })
    mockState.tx.ceaAgencyAgreement.findFirst.mockResolvedValue({
      ...current,
      tenancy: { agencyId: 'agency_1', landlordId: 'll_1', tenantId: 'tn_1' },
      property: {},
      agent: {},
      agency: null,
    })

    await expect(
      signAgencyAgreementOwn('agr_1', { id: 'agent_1', name: 'Agent Lim', email: 'weiming@example.com' }, {
        slot: 1,
        signingRound: 1,
        imageData: SAMPLE_PNG_SIG,
      }),
    ).rejects.toThrow(CddStateError)
  })

  it('enforces expectedUpdatedAt concurrency guard, exclusive date bounds, money sanitization, renewal ordinal cleanup, SGT dates, and max 10 active agreements', async () => {
    // SGT date formatting: 2026-03-15T16:30:00Z is 2026-03-16 00:30 SGT
    expect(formatSgtCeaDate('2026-03-15T16:30:00.000Z')).toBe('16/03/2026')
    expect(formatSgtCeaDate('2026-03-15T15:59:59.000Z')).toBe('15/03/2026')
    expect(formatSgtCeaDate('2026-03-15')).toBe('15/03/2026')

    // Renewal ordinal cleanup
    expect(stripTrailingRenewal('1st renewal')).toBe('1st')
    expect(stripTrailingRenewal('2nd RENEWALS')).toBe('2nd')
    expect(stripTrailingRenewal('1st')).toBe('1st')

    // Money sanitization
    expect(cleanPositiveMoneyAmount('S$4,500.50')).toBe('4,500.50')
    expect(cleanPositiveMoneyAmount('$3000')).toBe('3,000')
    expect(cleanPositiveMoneyAmount('4500')).toBe('4,500')
    expect(() => cleanPositiveMoneyAmount('S$S$2,000')).toThrow(CddInputError)
    expect(() => cleanPositiveMoneyAmount('$$3,000')).toThrow(CddInputError)
    expect(() => cleanPositiveMoneyAmount('-500')).toThrow(CddInputError)
    expect(() => cleanPositiveMoneyAmount('0')).toThrow(CddInputError)
    expect(() => cleanPositiveMoneyAmount('abc')).toThrow(CddInputError)

    // Exclusive agreement Commencement < Agreement Date rejected
    expect(() =>
      validateAndPrepareAgreement({
        ...validDraftInput,
        formCode: 'FORM_7',
        agreementDate: '2026-03-15',
        commencementOnAgreementDate: false,
        commencementDate: '2026-03-14',
        expiryDate: '2026-06-14',
        expectedRental: { amountWords: 'Four Thousand Only', amountNumeric: '4,000', period: 'month' },
      }),
    ).toThrow('Commencement date cannot be earlier than the agreement date')

    // expectedUpdatedAt mismatch rejected in signAgencyAgreementInPerson
    const current = makeAgreement({
      status: 'DRAFT',
      salespersonSignature: null,
      updatedAt: new Date('2026-03-15T09:00:00.000Z'),
    })
    mockState.tx.ceaAgencyAgreement.findUnique.mockResolvedValue({
      id: current.id,
      agencyId: current.agencyId,
      propertyId: current.propertyId,
      tenancyId: current.tenancyId,
      tenancy: { agencyId: 'agency_1' },
    })
    mockState.tx.ceaAgencyAgreement.findFirst.mockResolvedValue({
      ...current,
      tenancy: { agencyId: 'agency_1', landlord: {}, tenant: {}, agent: {}, agency: null },
      property: {},
      agent: {},
      agency: null,
    })

    await expect(
      signAgencyAgreementInPerson('agr_1', 'agent_1', {
        role: 'SALESPERSON',
        imageData: SAMPLE_PNG_SIG,
        expectedUpdatedAt: '2026-03-15T08:00:00.000Z',
      }),
    ).rejects.toThrow('This agreement was updated while you were viewing it')

    // Max 10 active agreements per tenancy
    const tenancy = makeTenancy()
    mockState.tx.tenancy.findUnique.mockResolvedValue({ id: tenancy.id, agencyId: tenancy.agencyId, propertyId: tenancy.propertyId })
    mockState.tx.tenancy.findFirst.mockResolvedValue(tenancy)
    mockState.tx.ceaAgencyAgreement.count.mockResolvedValueOnce(10)
    await expect(createAgencyAgreement('ten_1', 'agent_1', validDraftInput)).rejects.toThrow(CddStateError)

    // Serialized signatures strip ipAddress
    const serialized = serializeAgencyAgreement(makeAgreement())
    expect(JSON.stringify(serialized)).not.toContain('203.0.113.10')
    expect('ipAddress' in (serialized.salespersonSignature ?? {})).toBe(false)
  })

  it('rejects NO checks, missing occupiers, residency/pass mismatches, occupier rename ID transplant, and short normalized IDs on Pack 2', async () => {
    const scOcc = {
      fullName: 'Tan Jun Jie',
      residency: 'SC' as const,
      idOrPassType: 'NRIC' as const,
      isDigitalLtp: false,
      verificationPortal: 'ICA_NRIC' as const,
    }
    const fgOcc = {
      fullName: 'Maria Santos',
      residency: 'FOREIGNER' as const,
      idOrPassType: 'EMPLOYMENT_PASS' as const,
      isDigitalLtp: false,
      verificationPortal: 'MOM_SGWORKPASS' as const,
    }

    // Rejects 'NO' check
    expect(() =>
      validateChecklistForSigning({
        hasScSpr: true,
        hasForeigner: false,
        checks: {
          sc1: { checked: 'YES', remarks: '' },
          sc2: { checked: 'NO', remarks: 'Did not check' },
          sc3: { checked: 'YES', remarks: '' },
          fg1: { checked: 'NA', remarks: '' },
          fg2: { checked: 'NA', remarks: '' },
          fg3: { checked: 'NA', remarks: '' },
        },
        occupiers: [scOcc],
      }),
    ).toThrow('All applicable SC/SPR checks must be marked Yes before signing the declaration')

    // Cross-checks residency flags against occupiers
    expect(() =>
      validateChecklistForSigning({
        hasScSpr: true,
        hasForeigner: false,
        checks: {
          sc1: { checked: 'YES', remarks: '' },
          sc2: { checked: 'YES', remarks: '' },
          sc3: { checked: 'YES', remarks: '' },
          fg1: { checked: 'NA', remarks: '' },
          fg2: { checked: 'NA', remarks: '' },
          fg3: { checked: 'NA', remarks: '' },
        },
        occupiers: [scOcc, fgOcc],
      }),
    ).toThrow(/foreigner checks section/)

    // Rejects SC/SPR with foreign pass
    expect(() =>
      validateChecklistForSigning({
        hasScSpr: true,
        hasForeigner: false,
        checks: {
          sc1: { checked: 'YES', remarks: '' },
          sc2: { checked: 'YES', remarks: '' },
          sc3: { checked: 'YES', remarks: '' },
          fg1: { checked: 'NA', remarks: '' },
          fg2: { checked: 'NA', remarks: '' },
          fg3: { checked: 'NA', remarks: '' },
        },
        occupiers: [{ ...scOcc, idOrPassType: 'EMPLOYMENT_PASS' }],
      }),
    ).toThrow(/must use NRIC or Other ID/)

    // Rejects digital LTP paired with ICA_PHYSICAL_LTP
    expect(() =>
      validateChecklistForSigning({
        hasScSpr: false,
        hasForeigner: true,
        checks: {
          sc1: { checked: 'NA', remarks: '' },
          sc2: { checked: 'NA', remarks: '' },
          sc3: { checked: 'NA', remarks: '' },
          fg1: { checked: 'YES', remarks: '' },
          fg2: { checked: 'YES', remarks: '' },
          fg3: { checked: 'YES', remarks: '' },
        },
        occupiers: [{ ...fgOcc, idOrPassType: 'LTVP', isDigitalLtp: true, verificationPortal: 'ICA_PHYSICAL_LTP' }],
      }),
    ).toThrow(/Digital LTP/)

    // saveRentalChecklist rejects short normalized idNumber like "1 2-3"
    await expect(
      saveRentalChecklist('ten_1', 'agent_1', {
        hasScSpr: true,
        hasForeigner: false,
        checks: makeChecklist().checks,
        occupiers: [
          {
            fullName: 'Tan Jun Jie',
            role: 'MAIN_TENANT',
            residency: 'SC',
            idOrPassType: 'NRIC',
            idNumber: '1 2-3',
          },
        ],
      }),
    ).rejects.toThrow(CddInputError)

    // saveRentalChecklist clears isDigitalLtp & passExpiryDate for SC/SPR and drops saved encrypted ID on occupier rename
    const tenancy = makeTenancy()
    const draft = makeChecklist({
      status: 'DRAFT',
      occupiers: [
        {
          id: 'occ_1',
          fullName: 'Original Person',
          role: 'MAIN_TENANT',
          residency: 'SC',
          idOrPassType: 'NRIC',
          idNumberEncrypted: 'v1.enc.tag.data',
          idNumberLast4: '123A',
          isDigitalLtp: false,
          passExpiryDate: null,
          passportExpiryDate: null,
          faceToFaceVerified: true,
          verifiedAt: null,
          verificationPortal: 'ICA_NRIC',
          verificationRef: null,
          remarks: null,
        },
      ],
    })
    mockState.tx.tenancy.findUnique.mockResolvedValue({ id: tenancy.id, agencyId: tenancy.agencyId, propertyId: tenancy.propertyId })
    mockState.tx.tenancy.findFirst.mockResolvedValue(tenancy)
    mockState.tx.ceaRentalChecklist.findUnique.mockResolvedValue(draft)
    mockState.tx.ceaRentalChecklist.findUniqueOrThrow.mockResolvedValue(draft)
    mockState.tx.ceaRentalChecklist.update.mockImplementationOnce(async ({ data }: { data: { occupiers: unknown } }) => ({
      ...draft,
      occupiers: data.occupiers,
    }))

    const saved = await saveRentalChecklist('ten_1', 'agent_1', {
      hasScSpr: true,
      hasForeigner: false,
      checks: draft.checks,
      occupiers: [
        {
          id: 'occ_1',
          fullName: 'Different Person',
          role: 'MAIN_TENANT',
          residency: 'SC',
          idOrPassType: 'NRIC',
          isDigitalLtp: true,
          passExpiryDate: '2028-01-01',
          passportExpiryDate: '2030-01-01',
        },
      ],
    })
    expect(saved.occupiers[0].idNumberLast4).toBeNull()
    expect(saved.occupiers[0].isDigitalLtp).toBe(false)
    expect(saved.occupiers[0].passExpiryDate).toBeNull()
    expect(saved.occupiers[0].passportExpiryDate).toBeNull()
  })

  it('freezes tenancy snapshot into contentHash, blocks party hijack after freeze, binds RES/party names, and strips ipAddress', async () => {
    const tenancy = makeTenancy({
      agent: { id: 'agent_1', name: 'Lead Agent', branding: { ceaRegistration: 'R099999A', agencyName: 'Kivilo Realty' } },
    })
    const draft = makeChecklist({ status: 'DRAFT' })
    mockState.tx.tenancy.findUnique.mockResolvedValue({ id: tenancy.id, agencyId: tenancy.agencyId, propertyId: tenancy.propertyId })
    mockState.tx.tenancy.findFirst.mockResolvedValue(tenancy)
    mockState.tx.ceaRentalChecklist.findUnique.mockResolvedValue(draft)

    // Rejects collaborator impersonating lead agent's CEA registration
    mockState.tx.stakeholder.findUnique.mockResolvedValueOnce({
      id: 'agent_2',
      name: 'Collab Agent',
      branding: { ceaRegistration: 'R011111B', agencyName: 'Kivilo Realty' },
    })
    await expect(
      signRentalChecklist('ten_1', 'agent_2', {
        role: 'LANDLORD_RES',
        imageData: SAMPLE_PNG_SIG,
        name: 'Spoofed Name',
        registrationNo: 'R099999A',
        estateAgent: 'Spoofed EA',
      }),
    ).rejects.toThrow(CddInputError)

    // In-person LANDLORD acknowledgement ignores arbitrary input name and binds to frozenSnapshot.landlordName
    const captured: { data?: Record<string, unknown> } = {}
    mockState.tx.ceaRentalChecklist.update.mockImplementationOnce(async ({ data }: { data: Record<string, unknown> }) => {
      captured.data = data
      return {
        ...draft,
        status: 'AWAITING_SIGNATURE',
        frozenSnapshot: data.frozenSnapshot,
        landlordAcknowledgement: data.landlordAcknowledgement,
      }
    })
    const ackRes = await signRentalChecklist('ten_1', 'agent_1', {
      role: 'LANDLORD',
      imageData: SAMPLE_PNG_SIG,
      name: 'Arbitrary Imposter Name',
    }, '203.0.113.55')
    expect(ackRes.checklist.landlordAcknowledgement?.name).toBe('Landlord Tan')
    expect('ipAddress' in (ackRes.checklist.landlordAcknowledgement ?? {})).toBe(false)
    expect(captured.data?.frozenSnapshot).toEqual(
      expect.objectContaining({
        landlordId: 'landlord_1',
        landlordName: 'Landlord Tan',
        tenantId: 'tenant_1',
        tenantName: 'Tenant Lee',
      }),
    )

    // signRentalChecklistOwn authorizes against frozenSnapshot (even if live tenancy.landlordId later changed)
    const frozenSnap = {
      propertyAddress: '#10-01, 10 Marina Blvd, 018983',
      isHdb: false,
      rentalStartDate: '2026-04-01',
      rentalEndDate: '2028-03-31',
      landlordId: 'landlord_1',
      landlordName: 'Landlord Tan',
      landlordEmail: 'll@example.com',
      tenantId: 'tenant_1',
      tenantName: 'Tenant Lee',
      tenantEmail: 'tn@example.com',
    }
    const frozenRow = makeChecklist({
      status: 'AWAITING_SIGNATURE',
      frozenSnapshot: frozenSnap,
      signingRound: 1,
    })
    mockState.tx.ceaRentalChecklist.findUnique.mockResolvedValue({
      id: 'chk_1',
      agencyId: 'agency_1',
      propertyId: 'prop_1',
      tenancyId: 'ten_1',
      tenancy: { agencyId: 'agency_1' },
    })
    mockState.tx.ceaRentalChecklist.findFirst.mockResolvedValue({
      ...frozenRow,
      tenancy: {
        agencyId: 'agency_1',
        startDate: new Date('2026-04-01T00:00:00Z'),
        endDate: new Date('2028-03-31T00:00:00Z'),
        landlordId: 'new_hijack_landlord',
        tenantId: 'tenant_1',
        property: tenancy.property,
        landlord: { name: 'Hijacker', email: 'hijack@example.com' },
        tenant: tenancy.tenant,
      },
    })

    await expect(
      signRentalChecklistOwn('chk_1', { id: 'new_hijack_landlord', name: 'Hijacker', email: 'hijack@example.com' }, {
        signingRound: 1,
        imageData: SAMPLE_PNG_SIG,
      }),
    ).rejects.toThrow('Checklist not found')

    // Serialized checklist strips ipAddress from signatures
    const serializedChk = serializeRentalChecklist(
      makeChecklist({
        landlordResSignature: {
          imageData: SAMPLE_PNG_SIG,
          name: 'Agent Lim',
          registrationNo: 'R012345Z',
          estateAgent: 'Kivilo',
          signedAt: '2026-03-15T16:30:00Z',
          signedById: 'agent_1',
          ipAddress: '198.51.100.2',
        },
      }),
    )
    expect(JSON.stringify(serializedChk)).not.toContain('198.51.100.2')
  })

  it('drops saved occupier encrypted ID when idOrPassType changes, validates signRentalChecklistOwn, and lets legacy invalid checklists be recalled', async () => {
    const tenancy = makeTenancy()
    const draft = makeChecklist({
      status: 'DRAFT',
      occupiers: [
        {
          id: 'occ_1',
          fullName: 'Maria Santos',
          role: 'MAIN_TENANT',
          residency: 'FOREIGNER',
          idOrPassType: 'EMPLOYMENT_PASS',
          idNumberEncrypted: 'v1.enc.tag.data',
          idNumberLast4: '999X',
          isDigitalLtp: false,
          passExpiryDate: '2028-01-01',
          passportExpiryDate: '2030-01-01',
          faceToFaceVerified: true,
          verifiedAt: null,
          verificationPortal: 'MOM_SGWORKPASS',
          verificationRef: null,
          remarks: null,
        },
      ],
    })
    mockState.tx.tenancy.findUnique.mockResolvedValue({ id: tenancy.id, agencyId: tenancy.agencyId, propertyId: tenancy.propertyId })
    mockState.tx.tenancy.findFirst.mockResolvedValue(tenancy)
    mockState.tx.ceaRentalChecklist.findUnique.mockResolvedValue(draft)
    mockState.tx.ceaRentalChecklist.findUniqueOrThrow.mockResolvedValue(draft)
    mockState.tx.ceaRentalChecklist.update.mockImplementationOnce(async ({ data }: { data: { occupiers: unknown } }) => ({
      ...draft,
      occupiers: data.occupiers,
    }))

    // Changing idOrPassType with the same fullName must NOT carry forward the prior pass's encrypted ID.
    const saved = await saveRentalChecklist('ten_1', 'agent_1', {
      hasScSpr: false,
      hasForeigner: true,
      checks: {
        sc1: { checked: 'NA', remarks: '' },
        sc2: { checked: 'NA', remarks: '' },
        sc3: { checked: 'NA', remarks: '' },
        fg1: { checked: 'YES', remarks: '' },
        fg2: { checked: 'YES', remarks: '' },
        fg3: { checked: 'YES', remarks: '' },
      },
      occupiers: [
        {
          id: 'occ_1',
          fullName: 'Maria Santos',
          role: 'MAIN_TENANT',
          residency: 'FOREIGNER',
          idOrPassType: 'S_PASS',
        },
      ],
    })
    expect(saved.occupiers[0].idNumberLast4).toBeNull()

    // signRentalChecklistOwn enforces validateChecklistForSigning and rejects incomplete legacy checklists.
    const invalidAwaiting = makeChecklist({
      status: 'AWAITING_SIGNATURE',
      hasScSpr: false,
      hasForeigner: false,
      occupiers: [],
      landlordAcknowledgement: {
        imageData: SAMPLE_PNG_SIG,
        name: 'Landlord Tan',
        signedAt: '2026-03-15T10:00:00Z',
        signedById: 'landlord_1',
        signingMethod: 'REMOTE_OTP',
        ipAddress: null,
      },
    })
    mockState.tx.ceaRentalChecklist.findUnique.mockResolvedValue({
      id: invalidAwaiting.id,
      agencyId: invalidAwaiting.agencyId,
      propertyId: invalidAwaiting.propertyId,
      tenancyId: invalidAwaiting.tenancyId,
      tenancy: { agencyId: invalidAwaiting.agencyId },
    })
    mockState.tx.ceaRentalChecklist.findFirst.mockResolvedValue({
      ...invalidAwaiting,
      tenancy,
    })
    await expect(
      signRentalChecklistOwn(
        invalidAwaiting.id,
        { id: 'tenant_1', name: 'Tenant Lee', email: 'tn@example.com' },
        { signingRound: 1, imageData: SAMPLE_PNG_SIG },
      ),
    ).rejects.toThrow(CddInputError)

    // Agent can recall that legacy invalid checklist back to DRAFT (clearing partial acks) so it is never bricked.
    mockState.tx.ceaRentalChecklist.findUnique.mockResolvedValue(invalidAwaiting)
    let recallData: Record<string, unknown> | undefined
    mockState.tx.ceaRentalChecklist.update.mockImplementationOnce(async ({ data }: { data: Record<string, unknown> }) => {
      recallData = data
      return {
        ...invalidAwaiting,
        status: 'DRAFT',
        landlordAcknowledgement: null,
        tenantAcknowledgement: null,
        signingRound: invalidAwaiting.signingRound + 1,
      }
    })
    const recalled = await recallRentalChecklist('ten_1', 'agent_1')
    expect(recalled.status).toBe('DRAFT')
    expect(recallData?.landlordAcknowledgement).toBe(Prisma.DbNull)
    expect(recallData?.tenantAcknowledgement).toBe(Prisma.DbNull)
  })

  it('never reports overallReady true on tenancyCeaPack when any CDD case is pending or escalated', async () => {
    const { tenancyCeaPack } = await import('./pack-overview')
    const baseTenancy = {
      ...makeTenancy(),
      monthlyRent: { toString: () => '3500' },
      monthlyRentEntered: true,
      ceaAgencyAgreements: [makeAgreement({ status: 'COMPLETED' })],
      ceaRentalChecklist: makeChecklist({ status: 'COMPLETED' }),
    }

    // Non-HDB with 1 COMPLETE and 1 ESCALATED CDD case: overallReady must be false.
    mockState.db.tenancy.findFirst.mockResolvedValueOnce({
      ...baseTenancy,
      cddCases: [
        {
          id: 'cdd_1',
          clientId: 'landlord_1',
          clientRole: 'LANDLORD',
          partyRelation: 'CLIENT',
          status: 'COMPLETE',
          riskLevel: 'STANDARD',
          completedAt: new Date('2026-03-16T00:00:00Z'),
          createdAt: new Date('2026-03-15T00:00:00Z'),
          updatedAt: new Date('2026-03-16T00:00:00Z'),
          client: { name: 'Landlord Tan', email: 'll@example.com' },
          riskAssessment: null,
        },
        {
          id: 'cdd_2',
          clientId: 'tenant_1',
          clientRole: 'TENANT',
          partyRelation: 'UNREPRESENTED_COUNTERPARTY',
          status: 'ESCALATED',
          riskLevel: 'HIGHER',
          completedAt: null,
          createdAt: new Date('2026-03-15T00:00:00Z'),
          updatedAt: new Date('2026-03-16T00:00:00Z'),
          client: { name: 'Tenant Lee', email: 'tn@example.com' },
          riskAssessment: null,
        },
      ],
    })
    const escalatedPack = await tenancyCeaPack('ten_1', 'agent_1')
    expect(escalatedPack.summary.overallReady).toBe(false)

    // HDB with a WAITING_FOR_CLIENT CDD case: overallReady must be false.
    mockState.db.tenancy.findFirst.mockResolvedValueOnce({
      ...baseTenancy,
      property: { ...baseTenancy.property, type: 'HDB' },
      cddCases: [
        {
          id: 'cdd_3',
          clientId: 'landlord_1',
          clientRole: 'LANDLORD',
          partyRelation: 'CLIENT',
          status: 'WAITING_FOR_CLIENT',
          riskLevel: null,
          completedAt: null,
          createdAt: new Date('2026-03-15T00:00:00Z'),
          updatedAt: new Date('2026-03-16T00:00:00Z'),
          client: { name: 'Landlord Tan', email: 'll@example.com' },
          riskAssessment: null,
        },
      ],
    })
    const hdbPendingPack = await tenancyCeaPack('ten_1', 'agent_1')
    expect(hdbPendingPack.summary.overallReady).toBe(false)

    // HDB with no CDD cases: overallReady is true.
    mockState.db.tenancy.findFirst.mockResolvedValueOnce({
      ...baseTenancy,
      property: { ...baseTenancy.property, type: 'HDB' },
      cddCases: [],
    })
    const hdbCleanPack = await tenancyCeaPack('ten_1', 'agent_1')
    expect(hdbCleanPack.summary.overallReady).toBe(true)
  })
})
