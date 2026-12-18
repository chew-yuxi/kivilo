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
  signRentalChecklist,
  signRentalChecklistOwn,
} from './rental-checklist'
import { rentalChecklistPdfUrl } from './rental-checklist-pdf'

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
    occupiers: [],
    evidenceFiles: [],
    landlordResSignature: null,
    tenantResSignature: null,
    landlordAcknowledgement: null,
    tenantAcknowledgement: null,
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
      idNumber: null,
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
      tenancy: { agencyId: 'agency_2', landlordId: 'landlord_1', tenantId: 'tenant_1', landlord: { name: 'LL' }, tenant: { name: 'TN' } },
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
