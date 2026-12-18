import { createHash, randomBytes } from 'node:crypto'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Prisma, type CeaAgencyAgreement, type CeaRentalChecklist } from '@/generated/prisma'
import { CddInputError, CddStateError } from '@/lib/cdd/errors'
import { pdfPageTexts } from '@/lib/report-pdf/pdf-text'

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
    },
    stakeholder: {
      findUnique: vi.fn().mockResolvedValue({ name: 'Agent Lim' }),
    },
    propertyEvent: {
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn().mockResolvedValue({ id: 'evt_1' }),
    },
  }
  const db = {
    $transaction: vi.fn(async (cb: (client: typeof tx) => unknown) => cb(tx)),
    tenancy: {
      findFirst: vi.fn(),
    },
    stakeholder: {
      findUnique: vi.fn(),
    },
    ceaRentalChecklist: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      updateMany: vi.fn(),
    },
    ceaAgencyAgreement: {
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      updateMany: vi.fn(),
    },
    storagePurge: {
      createMany: vi.fn().mockResolvedValue({ count: 1 }),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      upsert: vi.fn().mockResolvedValue({ id: 'purge_1' }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    capture: { findFirst: vi.fn().mockResolvedValue(null) },
    reportAddendumPhoto: { findFirst: vi.fn().mockResolvedValue(null) },
    findingPhoto: { findFirst: vi.fn().mockResolvedValue(null) },
    maintenanceEvidence: { findFirst: vi.fn().mockResolvedValue(null) },
    supportingDocumentFile: { findFirst: vi.fn().mockResolvedValue(null) },
    propertyFloorPlan: { findFirst: vi.fn().mockResolvedValue(null) },
    marketingAsset: { findFirst: vi.fn().mockResolvedValue(null) },
    assessmentVersion: { findFirst: vi.fn().mockResolvedValue(null) },
    photoPoster: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
  }
  const storage = {
    captureExists: vi.fn().mockResolvedValue(false),
    captureInfo: vi.fn(),
    createDownloadUrl: vi.fn(async (path: string) => `https://r2.test/download/${path}`),
    createUploadUrl: vi.fn(async (path: string, ttl?: number) => ({
      signedUrl: `https://r2.test/upload/${path}?ttl=${ttl ?? 0}`,
      path,
      token: 's3',
    })),
    downloadCapture: vi.fn(),
    downloadCapturePrefix: vi.fn(),
    listPrefix: vi.fn().mockResolvedValue({ keys: [], commonPrefixes: [] }),
    removeCaptures: vi.fn().mockResolvedValue(undefined),
    uploadBytes: vi.fn().mockResolvedValue('uploaded'),
  }
  const auth = {
    currentStakeholder: vi.fn(),
  }
  return { tx, db, storage, auth }
})

vi.mock('@/lib/db', () => ({ db: mockState.db }))
vi.mock('@/lib/storage', async () => {
  const actual = await vi.importActual<typeof import('@/lib/storage')>('@/lib/storage')
  return {
    ...actual,
    ...mockState.storage,
  }
})
vi.mock('@/lib/auth', async () => {
  const actual = await vi.importActual<typeof import('@/lib/auth')>('@/lib/auth')
  return {
    ...actual,
    currentStakeholder: mockState.auth.currentStakeholder,
  }
})

import { contentDispositionHeader } from '@/lib/storage'
import { purgeStorageEntry } from '@/lib/storage-purge'
import { GET as getAgreementPdfRoute } from '@/app/sign/cea/[agreementId]/pdf/route'
import { GET as getChecklistPdfRoute } from '@/app/sign/checklist/[checklistId]/pdf/route'
import {
  sendAgencyAgreement,
  serializeAgencyAgreement,
  signAgencyAgreementInPerson,
  validateAndPrepareAgreement,
} from '../agency-agreements'
import {
  generateAndStoreAgreementPdf,
  renderAgreementPdfBuffer,
} from '../agency-agreement-pdf'
import { tenancyCeaPack } from '../pack-overview'
import {
  EVIDENCE_MAX_BYTES,
  registerChecklistEvidence,
  requestChecklistEvidenceUpload,
  saveRentalChecklist,
  serializeRentalChecklist,
  signRentalChecklist,
} from '../rental-checklist'
import {
  generateAndStoreChecklistPdf,
  renderChecklistPdfBuffer,
} from '../rental-checklist-pdf'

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
    monthlyRent: new Prisma.Decimal(0),
    monthlyRentEntered: false,
    property: {
      id: 'prop_1',
      country: 'SG',
      type: 'PRIVATE_NON_LANDED',
      line1: '10 Marina Blvd',
      unit: '#10-01',
      postalCode: '018983',
    },
    landlord: { id: 'landlord_1', name: 'Landlord Tan', email: 'll@example.com', phone: '+65 9000 1111' },
    tenant: { id: 'tenant_1', name: 'Tenant Lee', email: 'tn@example.com', phone: '+65 9000 2222' },
    agent: { id: 'agent_1', name: 'Agent Lim', email: 'agent@example.com', phone: '+65 9123 4567', branding: null },
    agency: null,
    ...overrides,
  }
}

function makeChecklist(overrides: Partial<CeaRentalChecklist> = {}): CeaRentalChecklist {
  return {
    id: 'chk_12345_678',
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

function makeForm7Agreement(overrides: Partial<CeaAgencyAgreement> = {}): CeaAgencyAgreement {
  const prepared = validateAndPrepareAgreement({
    formCode: 'FORM_7',
    isRenewalAgreement: false,
    renewalOrdinal: null,
    agreementDate: '2026-03-15',
    commencementOnAgreementDate: true,
    commencementDate: '2026-03-15',
    expiryDate: '2026-06-15',
    clients: [
      {
        slot: 1,
        name: 'Tan Wei Ming',
        idNumber: 'S8812345D',
        address: '10 Marina Blvd #10-01, Singapore 018983',
        email: 'weiming@example.com',
        hasInterpreter: false,
        interpreterName: null,
        interpreterIdNumber: null,
      },
    ],
    estateAgent: {
      name: 'Kivilo Realty Pte Ltd',
      licenceNo: 'L3009999A',
      address: '1 Raffles Place #12-01, Singapore 048616',
    },
    propertyDescription: '#10-01, 10 Marina Blvd, Singapore 018983',
    expectedRental: {
      amountWords: 'Four Thousand Five Hundred Singapore Dollars',
      amountNumeric: '4,500',
      period: 'month',
    },
    commission: {
      leasePeriod: '24 months',
      mode: 'RENT_EQUIVALENT',
      fixedAmount: null,
      rentEquivalent: '1 month',
      gstPayable: true,
      gstTreatment: 'EXCLUSIVE',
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
    additionalTerms: 'Standard diplomatic clause applies after 12 months.',
    additionalTermsDate: '2026-03-15',
    salesperson: {
      capacity: 'SALESPERSON',
      name: 'Lim Mei Ling',
      idNumber: 'S9011223E',
      address: '1 Raffles Place #12-01, Singapore 048616',
      registrationNo: 'R012345Z',
      telephone: '+65 9123 4567',
    },
  })

  return {
    id: 'agr_test__9999',
    tenancyId: 'ten_1',
    propertyId: 'prop_1',
    agentId: 'agent_1',
    agencyId: 'agency_1',
    formCode: 'FORM_7',
    status: 'DRAFT',
    isRenewalAgreement: false,
    renewalOrdinal: null,
    agreementDate: prepared.agreementDate,
    commencementDate: prepared.commencementDate,
    expiryDate: prepared.expiryDate,
    payload: prepared.payload as unknown as CeaAgencyAgreement['payload'],
    salespersonSignature: null,
    clientSignatures: [],
    signingRound: 1,
    contentHash: null,
    pdfPath: null,
    sentAt: null,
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
  mockState.tx.propertyEvent.findMany.mockResolvedValue([])
  mockState.tx.propertyEvent.create.mockResolvedValue({ id: 'evt_1' })
  mockState.db.storagePurge.createMany.mockResolvedValue({ count: 1 })
  mockState.db.storagePurge.deleteMany.mockResolvedValue({ count: 1 })
  mockState.db.storagePurge.upsert.mockResolvedValue({ id: 'purge_1' })
  mockState.db.storagePurge.updateMany.mockResolvedValue({ count: 1 })
  mockState.db.ceaAgencyAgreement.findMany.mockResolvedValue([])
  mockState.db.ceaRentalChecklist.findMany.mockResolvedValue([])
  mockState.db.capture.findFirst.mockResolvedValue(null)
  mockState.db.reportAddendumPhoto.findFirst.mockResolvedValue(null)
  mockState.db.findingPhoto.findFirst.mockResolvedValue(null)
  mockState.db.maintenanceEvidence.findFirst.mockResolvedValue(null)
  mockState.db.supportingDocumentFile.findFirst.mockResolvedValue(null)
  mockState.db.propertyFloorPlan.findFirst.mockResolvedValue(null)
  mockState.db.marketingAsset.findFirst.mockResolvedValue(null)
  mockState.db.assessmentVersion.findFirst.mockResolvedValue(null)
  mockState.storage.removeCaptures.mockResolvedValue(undefined)
  mockState.storage.uploadBytes.mockResolvedValue('uploaded')
  mockState.storage.captureExists.mockResolvedValue(false)
})

describe('Round 2 Pack 1 & 2 Hardening: PDF immutability, rendering, TOCTOU, cache headers, rate limits, storage', () => {
  it('never writes pdfPath on DRAFT previews and queues 3-hour StoragePurge; writes pdfPath only on COMPLETED guarded by pdfPath: null', async () => {
    const draftAgr = makeForm7Agreement({ status: 'DRAFT', pdfPath: null })
    mockState.db.ceaAgencyAgreement.findFirst.mockResolvedValueOnce(draftAgr)

    const draftResult = await generateAndStoreAgreementPdf(draftAgr.id, 'agent_1')
    expect(draftResult.storagePath).toMatch(/^cea\/agreements\/agr_test__9999\/[0-9a-f]{16}\.pdf$/)
    const draftPdfText = (await pdfPageTexts(Buffer.from(draftResult.pdfBytes))).join('\n')
    expect(draftPdfText).toContain('S8812345D')
    expect(draftPdfText).toContain('S9011223E')
    expect(mockState.db.ceaAgencyAgreement.updateMany).not.toHaveBeenCalled()
    expect(mockState.db.storagePurge.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { path: draftResult.storagePath },
        create: expect.objectContaining({ path: draftResult.storagePath, isPrefix: false }),
      }),
    )

    const completedAgr = makeForm7Agreement({ status: 'COMPLETED', pdfPath: null })
    mockState.db.ceaAgencyAgreement.findFirst.mockResolvedValueOnce(completedAgr)
    mockState.db.ceaAgencyAgreement.updateMany.mockResolvedValueOnce({ count: 1 })
    mockState.db.ceaAgencyAgreement.findUniqueOrThrow.mockResolvedValueOnce({
      ...completedAgr,
      pdfPath: 'cea/agreements/agr_test__9999/done.pdf',
    })

    await generateAndStoreAgreementPdf(completedAgr.id, 'agent_1')
    expect(mockState.db.ceaAgencyAgreement.updateMany).toHaveBeenCalledWith({
      where: { id: completedAgr.id, status: 'COMPLETED', pdfPath: null },
      data: { pdfPath: expect.stringMatching(/^cea\/agreements\/agr_test__9999\/[0-9a-f]{16}\.pdf$/) },
    })

    // Same invariant for Pack 2 checklist preview vs completed
    const tenancy = makeTenancy()
    const draftChk = makeChecklist({ status: 'DRAFT', pdfPath: null })
    mockState.db.tenancy.findFirst.mockResolvedValueOnce({
      ...tenancy,
      ceaRentalChecklist: draftChk,
    })

    const draftChkPdf = await generateAndStoreChecklistPdf('ten_1', 'agent_1')
    expect(mockState.db.ceaRentalChecklist.updateMany).not.toHaveBeenCalled()
    expect(mockState.db.storagePurge.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { path: draftChkPdf.storagePath },
      }),
    )

    const completedChk = makeChecklist({ status: 'COMPLETED', pdfPath: null })
    mockState.db.tenancy.findFirst.mockResolvedValueOnce({
      ...tenancy,
      ceaRentalChecklist: completedChk,
    })
    mockState.db.ceaRentalChecklist.updateMany.mockResolvedValueOnce({ count: 1 })

    await generateAndStoreChecklistPdf('ten_1', 'agent_1')
    expect(mockState.db.ceaRentalChecklist.updateMany).toHaveBeenCalledWith({
      where: { id: completedChk.id, status: 'COMPLETED', pdfPath: null },
      data: { pdfPath: expect.stringMatching(/^cea\/checklists\/chk_12345_678\/[0-9a-f]{16}\.pdf$/) },
    })
  })

  it('renders SVG checkmark in GST box, shows both parties initials once salesperson signs, cleans Ref header, and fits all 14 Schedule 1 notes on one page', async () => {
    const unsigned = makeForm7Agreement({
      id: 'agr_test__9999',
      salespersonSignature: null,
    })
    const unsignedBuf = await renderAgreementPdfBuffer(serializeAgencyAgreement(unsigned))
    const unsignedPages = await pdfPageTexts(unsignedBuf)
    const unsignedFull = unsignedPages.join('\n')

    // Clean Ref header strips trailing underscore and adds [DRAFT] badge on DRAFT status
    expect(unsignedFull).toContain('Ref: AGR_TEST [DRAFT]')
    expect(unsignedFull).not.toContain('Ref: AGR_TEST__')
    // Unsigned agreement NEVER fabricates initials before a party signs
    expect(unsignedFull).not.toContain('[TWM]')
    expect(unsignedFull).not.toContain('[LML]')
    expect(unsignedFull).not.toContain('[TWM / LML]')
    // GST checkbox no longer prints clipped text 'X'
    expect(unsignedFull).toContain('Yes')
    expect(unsignedFull).toContain('No')

    const signed = makeForm7Agreement({
      id: 'agr_test__9999',
      status: 'COMPLETED',
      contentHash: 'abcdef0123456789abcdef0123456789',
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
      clientSignatures: [
        {
          slot: 1,
          imageData: SAMPLE_PNG_SIG,
          initialsImageData: null,
          initialsText: 'TWM',
          signedAt: '2026-03-15T08:05:00.000Z',
          signedById: 'client_1',
          signerName: 'Tan Wei Ming',
          signingMethod: 'REMOTE_OTP',
          ipAddress: '203.0.113.11',
          interpreterSignature: null,
        },
      ],
    })
    const signedBuf = await renderAgreementPdfBuffer(serializeAgencyAgreement(signed))
    const signedPages = await pdfPageTexts(signedBuf)
    const signedFull = signedPages.join('\n')

    // Both parties initials on deletions once both have signed, and No.(1) appears before [TWM / LML]
    expect(signedFull).toContain('[TWM / LML]')
    expect(signedFull).toMatch(/No\.\(1\)\s+\[TWM \/ LML\]\s*:\s*R012345Z/)
    expect(signedFull).toContain('(1) (12)')
    expect(signedFull).not.toContain('[DRAFT]')
    // Arbitration heading is never orphaned from clause (iii)
    const arbitrationPage = signedPages.find((page) => page.includes('Arbitration'))
    expect(arbitrationPage).toContain('(iii)')

    // All 14 Schedule 1 notes fit on the same page without Note (14) orphaned alone
    const schedule1Page = signedPages.find((page) => page.includes('SCHEDULE 1') && page.includes('EXPLANATORY NOTES'))
    expect(schedule1Page).toBeDefined()
    expect(schedule1Page).toContain('(1)')
    expect(schedule1Page).toContain('(14)')

    // Pack 2 checklist Ref header trims trailing underscores, shows Not recorded for null ID, SGT dates, and official section order
    const chk = makeChecklist({
      id: 'chk_12345_678',
      hasScSpr: true,
      hasForeigner: false,
      checks: {
        sc1: { checked: 'YES', remarks: '' },
        sc2: { checked: 'YES', remarks: '' },
        sc3: { checked: 'YES', remarks: '' },
        fg1: { checked: 'NA', remarks: 'Stale remark that must not print' },
        fg2: { checked: 'NA', remarks: '' },
        fg3: { checked: 'NA', remarks: '' },
      },
      landlordResSignature: {
        imageData: SAMPLE_PNG_SIG,
        name: 'Agent Lim',
        registrationNo: 'R012345Z',
        estateAgent: 'Kivilo Realty',
        signedAt: '2026-03-15T16:30:00.000Z',
        signedById: 'agent_1',
        ipAddress: null,
      },
    })
    const chkBuf = await renderChecklistPdfBuffer({
      propertyAddress: '#10-01, 10 Marina Blvd, Singapore 018983',
      isHdb: false,
      rentalStartDate: '2026-04-01',
      rentalEndDate: '2028-03-31',
      landlordName: 'Landlord Tan',
      mainTenantName: 'Tenant Lee',
      checklist: serializeRentalChecklist(chk),
    })
    const chkText = (await pdfPageTexts(chkBuf)).join('\n')
    expect(chkText).toContain('Ref: CHK_12345 [DRAFT]')
    expect(chkText).not.toContain('Ref: CHK_12345_')
    expect(chkText).toContain('Not recorded')
    expect(chkText).not.toContain('On file')
    expect(chkText).not.toContain('Stale remark that must not print')
    // 2026-03-15T16:30:00Z must render as 16/03/2026 in Asia/Singapore
    expect(chkText).toContain('16/03/2026')
    // Official Annex A order: Important Notes before SC/SPR checks, Appendix after Verification Portals
    expect(chkText.indexOf('Important Notes:')).toBeLessThan(
      chkText.indexOf('Where any tenant or occupier is a Singapore Citizen'),
    )
    expect(chkText.indexOf('Where to conduct the NRIC/pass/permit validity checks')).toBeLessThan(
      chkText.indexOf('Appendix: Occupier Verification Summary & Attached Proofs'),
    )
  })

  it('prevents Pack 2 evidence TOCTOU and RAM DoS by checking captureInfo size first, uploading verified bytes directly, and managing StoragePurge tombstones', async () => {
    const tenancy = makeTenancy()
    const draft = makeChecklist({ status: 'DRAFT', evidenceFiles: [] })

    mockState.tx.tenancy.findUnique.mockResolvedValue({
      id: tenancy.id,
      agencyId: tenancy.agencyId,
      propertyId: tenancy.propertyId,
    })
    mockState.tx.tenancy.findFirst.mockResolvedValue(tenancy)
    mockState.tx.ceaRentalChecklist.findUnique.mockResolvedValue(draft)
    mockState.tx.ceaRentalChecklist.findUniqueOrThrow.mockResolvedValue(draft)

    // 1. requestChecklistEvidenceUpload writes staging StoragePurge tombstone
    const req = await requestChecklistEvidenceUpload('ten_1', 'agent_1', {
      clientId: 'client_proof_99',
      fileName: 'ica.png',
      mimeType: 'image/png',
      byteSize: PNG_BYTES.byteLength,
    })
    expect(mockState.tx.storagePurge.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ path: req.storagePath, isPrefix: false })],
      skipDuplicates: true,
    })

    // 2. Oversized object in storage rejected via captureInfo BEFORE downloading into RAM
    mockState.db.tenancy.findFirst.mockResolvedValue({
      id: tenancy.id,
      property: { country: 'SG' },
      ceaRentalChecklist: draft,
    })
    mockState.storage.captureInfo.mockResolvedValueOnce({ size: EVIDENCE_MAX_BYTES + 1, contentType: 'image/png' })
    await expect(
      registerChecklistEvidence('ten_1', 'agent_1', {
        clientId: 'client_proof_99',
        fileName: 'ica.png',
        mimeType: 'image/png',
        byteSize: PNG_BYTES.byteLength,
        storagePath: req.storagePath,
      }),
    ).rejects.toThrow(CddInputError)
    expect(mockState.storage.downloadCapture).not.toHaveBeenCalled()
    expect(mockState.storage.downloadCapturePrefix).not.toHaveBeenCalled()

    // 3. Valid upload uses uploadBytes with verified buffer directly and cleans up staging tombstone
    mockState.storage.captureInfo.mockResolvedValueOnce({ size: PNG_BYTES.byteLength, contentType: 'image/png' })
    mockState.storage.downloadCapturePrefix.mockResolvedValueOnce(PNG_BYTES)
    mockState.storage.downloadCapture.mockResolvedValueOnce(PNG_BYTES)
    mockState.tx.ceaRentalChecklist.update.mockImplementationOnce(
      async ({ data }: { data: { evidenceFiles: unknown } }) => ({
        ...draft,
        evidenceFiles: data.evidenceFiles,
      }),
    )

    const registered = await registerChecklistEvidence('ten_1', 'agent_1', {
      clientId: 'client_proof_99',
      fileName: 'ica.png',
      mimeType: 'image/png',
      byteSize: PNG_BYTES.byteLength,
      storagePath: req.storagePath,
    })
    const expectedSha = createHash('sha256').update(PNG_BYTES).digest('hex')
    expect(registered.evidenceFiles[0].contentSha256).toBe(expectedSha)
    expect(mockState.storage.uploadBytes).toHaveBeenCalledWith(
      registered.evidenceFiles[0].storagePath,
      PNG_BYTES,
      'image/png',
    )
    expect(mockState.db.storagePurge.deleteMany).toHaveBeenCalledWith({
      where: { path: req.storagePath },
    })

    // 4. Rollback queues StoragePurge tombstone when removeCaptures fails after DB tx error
    mockState.storage.captureInfo.mockResolvedValueOnce({ size: PNG_BYTES.byteLength, contentType: 'image/png' })
    mockState.storage.downloadCapturePrefix.mockResolvedValueOnce(PNG_BYTES)
    mockState.storage.downloadCapture.mockResolvedValueOnce(PNG_BYTES)
    mockState.tx.ceaRentalChecklist.update.mockRejectedValueOnce(new Error('DB write failed'))
    mockState.storage.removeCaptures.mockRejectedValueOnce(new Error('R2 transient error'))

    await expect(
      registerChecklistEvidence('ten_1', 'agent_1', {
        clientId: 'client_proof_99',
        fileName: 'ica.png',
        mimeType: 'image/png',
        byteSize: PNG_BYTES.byteLength,
        storagePath: req.storagePath,
      }),
    ).rejects.toThrow('DB write failed')
    expect(mockState.db.storagePurge.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          path: expect.stringMatching(/^cea\/checklists\/chk_12345_678\/evidence\/[0-9a-f-]+\.png$/),
          isPrefix: false,
        }),
      ],
      skipDuplicates: true,
    })
  })

  it('sets private no-store cache headers on public client PDF 404 and 303 redirect routes', async () => {
    // 404 when signed out
    mockState.auth.currentStakeholder.mockResolvedValueOnce(null)
    const agr404 = await getAgreementPdfRoute(new Request('https://my.kivilo.app/sign/cea/agr_1/pdf'), {
      params: Promise.resolve({ agreementId: 'agr_1' }),
    })
    expect(agr404.status).toBe(404)
    expect(agr404.headers.get('Cache-Control')).toBe('private, no-store, max-age=0')

    mockState.auth.currentStakeholder.mockResolvedValueOnce(null)
    const chk404 = await getChecklistPdfRoute(new Request('https://my.kivilo.app/sign/checklist/chk_1/pdf'), {
      params: Promise.resolve({ checklistId: 'chk_1' }),
    })
    expect(chk404.status).toBe(404)
    expect(chk404.headers.get('Cache-Control')).toBe('private, no-store, max-age=0')

    // 303 redirect with private no-store, Pragma, Vary
    const completedAgr = makeForm7Agreement({
      status: 'COMPLETED',
      pdfPath: 'cea/agreements/agr_test__9999/final.pdf',
    })
    mockState.auth.currentStakeholder.mockResolvedValueOnce({
      id: 'client_1',
      name: 'Tan Wei Ming',
      email: 'weiming@example.com',
    })
    mockState.db.ceaAgencyAgreement.findFirst.mockResolvedValueOnce({
      ...completedAgr,
      tenancy: { landlordId: 'client_1', tenantId: 'tenant_1' },
    })
    mockState.db.ceaAgencyAgreement.findUnique.mockResolvedValueOnce(completedAgr)

    const agr303 = await getAgreementPdfRoute(
      new Request('https://my.kivilo.app/sign/cea/agr_test__9999/pdf'),
      { params: Promise.resolve({ agreementId: 'agr_test__9999' }) },
    )
    expect(agr303.status).toBe(303)
    expect(agr303.headers.get('Location')).toContain('cea/agreements/agr_test__9999/final.pdf')
    expect(agr303.headers.get('Cache-Control')).toBe('private, no-store, max-age=0')
    expect(agr303.headers.get('Pragma')).toBe('no-cache')
    expect(agr303.headers.get('Vary')).toBe('Cookie')

    const tenancyForChk = makeTenancy()
    const completedChk = makeChecklist({
      status: 'COMPLETED',
      pdfPath: 'cea/checklists/chk_12345_678/final.pdf',
      frozenSnapshot: {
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
      },
    })
    mockState.auth.currentStakeholder.mockResolvedValueOnce({
      id: 'landlord_1',
      name: 'Landlord Tan',
      email: 'll@example.com',
    })
    mockState.db.ceaRentalChecklist.findFirst.mockResolvedValueOnce({
      id: completedChk.id,
      tenancyId: completedChk.tenancyId,
      frozenSnapshot: completedChk.frozenSnapshot,
      tenancy: {
        startDate: tenancyForChk.startDate,
        endDate: tenancyForChk.endDate,
        landlordId: 'different_live_landlord',
        tenantId: tenancyForChk.tenantId,
        property: tenancyForChk.property,
        landlord: { name: 'New Landlord', email: 'new@example.com' },
        tenant: tenancyForChk.tenant,
      },
    })
    mockState.db.tenancy.findFirst.mockResolvedValueOnce({
      ceaRentalChecklist: {
        id: completedChk.id,
        status: completedChk.status,
        pdfPath: completedChk.pdfPath,
      },
    })

    const chk303 = await getChecklistPdfRoute(
      new Request('https://my.kivilo.app/sign/checklist/chk_12345_678/pdf'),
      { params: Promise.resolve({ checklistId: 'chk_12345_678' }) },
    )
    expect(chk303.status).toBe(303)
    expect(chk303.headers.get('Location')).toContain('cea/checklists/chk_12345_678/final.pdf')
    expect(chk303.headers.get('Cache-Control')).toBe('private, no-store, max-age=0')
    expect(chk303.headers.get('Pragma')).toBe('no-cache')
    expect(chk303.headers.get('Vary')).toBe('Cookie')

    // Live tenancy landlord who is NOT in frozenSnapshot gets 404
    mockState.auth.currentStakeholder.mockResolvedValueOnce({
      id: 'different_live_landlord',
      name: 'New Landlord',
      email: 'new@example.com',
    })
    mockState.db.ceaRentalChecklist.findFirst.mockResolvedValueOnce({
      id: completedChk.id,
      tenancyId: completedChk.tenancyId,
      frozenSnapshot: completedChk.frozenSnapshot,
      tenancy: {
        startDate: tenancyForChk.startDate,
        endDate: tenancyForChk.endDate,
        landlordId: 'different_live_landlord',
        tenantId: tenancyForChk.tenantId,
        property: tenancyForChk.property,
        landlord: { name: 'New Landlord', email: 'new@example.com' },
        tenant: tenancyForChk.tenant,
      },
    })
    const hijack404 = await getChecklistPdfRoute(
      new Request('https://my.kivilo.app/sign/checklist/chk_12345_678/pdf'),
      { params: Promise.resolve({ checklistId: 'chk_12345_678' }) },
    )
    expect(hijack404.status).toBe(404)
  })

  it('enforces 2-minute same-round cooldown and 8/24h daily limit on Pack 1 and Pack 2 sends, while allowing immediate resend on a new signingRound', async () => {
    const agr = makeForm7Agreement({ status: 'AWAITING_SIGNATURE', signingRound: 2 })
    const lockedAgr = {
      ...agr,
      property: makeTenancy().property,
      tenancy: { agencyId: 'agency_1', landlord: {}, tenant: {}, agent: {}, agency: null },
      agent: { name: 'Agent Lim', branding: null },
      agency: null,
    }
    mockState.tx.ceaAgencyAgreement.findUnique.mockResolvedValue({
      id: agr.id,
      agencyId: agr.agencyId,
      propertyId: agr.propertyId,
      tenancyId: agr.tenancyId,
      tenancy: { agencyId: 'agency_1' },
    })
    mockState.tx.ceaAgencyAgreement.findFirst.mockResolvedValue(lockedAgr)
    mockState.tx.ceaAgencyAgreement.update.mockResolvedValue({ ...agr, pdfPath: null })

    // Same round within 2 minutes -> blocked
    mockState.tx.propertyEvent.findMany.mockResolvedValueOnce([
      { createdAt: new Date(Date.now() - 30_000), detail: { signingRound: 2 } },
    ])
    await expect(sendAgencyAgreement(agr.id, 'agent_1')).rejects.toThrow(
      'Signing emails were just sent. Please wait 2 minutes before resending, or copy the signing link directly.',
    )

    // Prior round within 2 minutes -> allowed (recall -> fix -> resend)
    mockState.tx.propertyEvent.findMany.mockResolvedValueOnce([
      { createdAt: new Date(Date.now() - 30_000), detail: { signingRound: 1 } },
    ])
    await expect(sendAgencyAgreement(agr.id, 'agent_1')).resolves.toBeDefined()
    expect(mockState.tx.propertyEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          kind: 'CEA_AGREEMENT_SENT',
          subjectKey: `cea-agreement:${agr.id}`,
          detail: { signingRound: 2 },
        }),
      }),
    )

    // 8 sends in 24h -> blocked
    mockState.tx.propertyEvent.findMany.mockResolvedValueOnce(
      Array.from({ length: 8 }, (_, idx) => ({
        createdAt: new Date(Date.now() - (idx + 1) * 10 * 60 * 1000),
        detail: { signingRound: 1 },
      })),
    )
    await expect(sendAgencyAgreement(agr.id, 'agent_1')).rejects.toThrow(
      'You have reached the daily email send limit for this form. Share the signing link directly or try again later.',
    )

    // Pack 2 checklist SEND rate limit
    const tenancy = makeTenancy()
    const chk = makeChecklist({ status: 'AWAITING_SIGNATURE', signingRound: 3 })
    mockState.tx.tenancy.findUnique.mockResolvedValue({
      id: tenancy.id,
      agencyId: tenancy.agencyId,
      propertyId: tenancy.propertyId,
    })
    mockState.tx.tenancy.findFirst.mockResolvedValue(tenancy)
    mockState.tx.ceaRentalChecklist.findUnique.mockResolvedValue(chk)
    mockState.tx.ceaRentalChecklist.update.mockResolvedValue({ ...chk, pdfPath: null })

    mockState.tx.propertyEvent.findMany.mockResolvedValueOnce([
      { createdAt: new Date(Date.now() - 20_000), detail: { signingRound: 3 } },
    ])
    await expect(signRentalChecklist('ten_1', 'agent_1', { role: 'SEND' })).rejects.toThrow(CddStateError)

    mockState.tx.propertyEvent.findMany.mockResolvedValueOnce([
      { createdAt: new Date(Date.now() - 20_000), detail: { signingRound: 2 } },
    ])
    await expect(signRentalChecklist('ten_1', 'agent_1', { role: 'SEND' })).resolves.toBeDefined()
    expect(mockState.tx.propertyEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          kind: 'CEA_CHECKLIST_SENT',
          subjectKey: `cea-checklist:${chk.id}`,
          detail: { signingRound: 3 },
        }),
      }),
    )

    // Verify pdfPath: null is cleared on saveRentalChecklist and signAgencyAgreementInPerson
    mockState.tx.ceaRentalChecklist.findUnique.mockResolvedValue(makeChecklist({ status: 'DRAFT' }))
    mockState.tx.ceaRentalChecklist.findUniqueOrThrow.mockResolvedValue(makeChecklist({ status: 'DRAFT' }))
    await saveRentalChecklist('ten_1', 'agent_1', {
      hasScSpr: true,
      hasForeigner: false,
      checks: chk.checks,
      occupiers: [],
    })
    expect(mockState.tx.ceaRentalChecklist.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ pdfPath: null }),
      }),
    )

    mockState.db.ceaAgencyAgreement.findUniqueOrThrow.mockResolvedValueOnce(agr)
    await signAgencyAgreementInPerson(agr.id, 'agent_1', {
      role: 'SALESPERSON',
      imageData: SAMPLE_PNG_SIG,
    })
    expect(mockState.tx.ceaAgencyAgreement.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ pdfPath: null }),
      }),
    )
  })

  it('strips unsafe characters in contentDispositionHeader and passes evidence headers + blank monthlyRent in tenancyCeaPack', async () => {
    const header = contentDispositionHeader('bad\\file;path/name"evil\r\n\x07.pdf')
    expect(header).toContain('filename="badfilepathnameevil.pdf"')
    expect(header).not.toMatch(/filename="[^"]*[\\;/\r\n\x00-\x1f\x7f][^"]*"/)

    const tenancy = makeTenancy({
      monthlyRent: new Prisma.Decimal(0),
      monthlyRentEntered: false,
      ceaAgencyAgreements: [],
      ceaRentalChecklist: makeChecklist({
        evidenceFiles: [
          {
            id: 'ev_1',
            clientId: 'client_ev_1234',
            storagePath: 'cea/checklists/chk_12345_678/evidence/a.pdf',
            fileName: 'ica-proof.pdf',
            mimeType: 'application/pdf',
            byteSize: 1234,
            occupierId: null,
            label: null,
            uploadedById: 'agent_1',
            uploadedAt: '2026-03-15T00:00:00.000Z',
          },
        ],
      }),
      cddCases: [],
    })
    mockState.db.tenancy.findFirst.mockResolvedValueOnce(tenancy)
    mockState.db.stakeholder.findUnique.mockResolvedValueOnce(tenancy.agent)

    const pack = await tenancyCeaPack('ten_1', 'agent_1')
    expect(pack.defaults.monthlyRent).toBe('')
    expect(mockState.storage.createDownloadUrl).toHaveBeenCalledWith(
      'cea/checklists/chk_12345_678/evidence/a.pdf',
      600,
      'ica-proof.pdf',
      'application/pdf',
    )
  })

  it('refuses to purge active CEA agreement PDFs, checklist PDFs, and checklist evidence files in storage-purge inUse()', async () => {
    const past = new Date(Date.now() - 4 * 60 * 60 * 1000)

    mockState.db.ceaAgencyAgreement.findMany.mockResolvedValueOnce([
      { pdfPath: 'cea/agreements/agr_1/final.pdf' },
    ])
    await expect(
      purgeStorageEntry({
        id: 'p1',
        path: 'cea/agreements/agr_1/final.pdf',
        isPrefix: false,
        readyAt: past,
        completedAt: null,
        createdAt: past,
      }),
    ).rejects.toThrow('still belongs to a report')

    mockState.db.ceaRentalChecklist.findMany.mockResolvedValueOnce([
      { pdfPath: 'cea/checklists/chk_1/final.pdf' },
    ])
    await expect(
      purgeStorageEntry({
        id: 'p2',
        path: 'cea/checklists/chk_1/final.pdf',
        isPrefix: false,
        readyAt: past,
        completedAt: null,
        createdAt: past,
      }),
    ).rejects.toThrow('still belongs to a report')

    // First findMany checks pdfPath (empty), second checks evidenceFiles JSON
    mockState.db.ceaRentalChecklist.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: 'chk_1',
          evidenceFiles: [{ storagePath: 'cea/checklists/chk_1/evidence/proof.png' }],
        },
      ])
    await expect(
      purgeStorageEntry({
        id: 'p3',
        path: 'cea/checklists/chk_1/evidence/proof.png',
        isPrefix: false,
        readyAt: past,
        completedAt: null,
        createdAt: past,
      }),
    ).rejects.toThrow('still belongs to a report')
  })

  it('renders SGT signing dates, Form 8 Estate Agent note (4), interpreter colon, VOID badge, renewal ordinal cleanup, and frozenSnapshot PDF override', async () => {
    const form8Prepared = validateAndPrepareAgreement({
      formCode: 'FORM_8',
      isRenewalAgreement: true,
      renewalOrdinal: '1st renewal',
      agreementDate: '2026-03-15',
      commencementOnAgreementDate: true,
      commencementDate: null,
      expiryDate: '2026-06-15',
      clients: [
        {
          slot: 1,
          name: 'Tan Wei Ming',
          idNumber: 'S8812345D',
          address: '10 Marina Blvd',
          email: 'weiming@example.com',
          hasInterpreter: true,
          interpreterName: 'Tan Bee Hoon',
          interpreterIdNumber: 'S8522334G',
        },
      ],
      estateAgent: {
        name: 'Kivilo Realty Pte Ltd',
        licenceNo: 'L3009999A',
        address: '1 Raffles Place',
      },
      propertyDescription: '2-bedroom condo in District 1',
      expectedRental: null,
      commission: {
        leasePeriod: '24 months',
        mode: 'FIXED_AMOUNT',
        fixedAmount: 'S$2,500',
        rentEquivalent: null,
        gstPayable: false,
        gstTreatment: null,
        leaseRecord: null,
        renewalPayable: true,
        renewalOrdinal: '1st renewal',
        renewalMode: 'FIXED_AMOUNT',
        renewalFixedAmount: '$1,250.50',
        renewalRentEquivalent: null,
        renewalLeasePeriod: '12 months',
      },
      disclosure: { hasConflict: false, conflictDetails: null },
      coBroking: { allowed: true },
      landlordWarranty: null,
      additionalTerms: 'Line 1\nLine 2\nLine 3\nLine 4\nLine 5',
      additionalTermsDate: '2026-03-15',
      salesperson: {
        capacity: 'SALESPERSON',
        name: 'Lim Mei Ling',
        idNumber: 'S9011223E',
        address: '1 Raffles Place',
        registrationNo: 'R012345Z',
        telephone: '+65 9123 4567',
      },
    })

    const form8Row: CeaAgencyAgreement = {
      ...makeForm7Agreement(),
      id: 'agr_form8_void',
      formCode: 'FORM_8',
      status: 'VOIDED',
      isRenewalAgreement: true,
      renewalOrdinal: form8Prepared.renewalOrdinal,
      payload: form8Prepared.payload as unknown as CeaAgencyAgreement['payload'],
      salespersonSignature: {
        imageData: SAMPLE_PNG_SIG,
        initialsImageData: null,
        initialsText: 'LML',
        signedAt: '2026-03-15T16:45:00.000Z',
        signedById: 'agent_1',
        signerName: 'Lim Mei Ling',
        signingMethod: 'IN_PERSON',
        ipAddress: '203.0.113.10',
      },
      clientSignatures: [
        {
          slot: 1,
          imageData: SAMPLE_PNG_SIG,
          initialsImageData: null,
          initialsText: 'TWM',
          signedAt: '2026-03-15T16:50:00.000Z',
          signedById: 'client_1',
          signerName: 'Tan Wei Ming',
          signingMethod: 'REMOTE_OTP',
          ipAddress: '203.0.113.11',
          interpreterSignature: {
            imageData: SAMPLE_PNG_SIG,
            signedAt: '2026-03-15T16:51:00.000Z',
            interpreterName: 'Tan Bee Hoon',
          },
        },
      ],
    }

    const buf = await renderAgreementPdfBuffer(serializeAgencyAgreement(form8Row))
    const text = (await pdfPageTexts(buf)).join('\n')
    expect(text).toContain('[VOID]')
    expect(text).toContain('Name of Estate Agent(4):')
    expect(text).toContain('Signed by interpreter:')
    expect(text).toContain('16/03/2026')
    expect(text).toContain('S$2,500')
    expect(text).toContain('S$1,250.50')
    expect(text).not.toContain('S$S$')
    expect(text).not.toMatch(/1st\s+renewal\s*\(2\)\s*renewal/i)
    expect(text).toMatch(/On 1st\s*\(2\)\s*renewal of the lease/)
    expect(text).toContain('Additional Terms attachment (to be printed in black ink on pink paper')

    // Pack 2 generateAndStoreChecklistPdf prefers frozenSnapshot over mutated live tenancy fields
    const frozenChk = makeChecklist({
      status: 'AWAITING_SIGNATURE',
      pdfPath: null,
      frozenSnapshot: {
        propertyAddress: 'FROZEN ADDRESS #01-01, 123456',
        isHdb: true,
        rentalStartDate: '2026-05-01',
        rentalEndDate: '2028-04-30',
        landlordId: 'landlord_1',
        landlordName: 'Frozen Landlord Name',
        landlordEmail: 'frozen-ll@example.com',
        tenantId: 'tenant_1',
        tenantName: 'Frozen Tenant Name',
        tenantEmail: 'frozen-tn@example.com',
      },
    })
    mockState.db.tenancy.findFirst.mockResolvedValueOnce({
      ...makeTenancy({
        property: {
          id: 'prop_1',
          country: 'SG',
          type: 'PRIVATE_NON_LANDED',
          line1: 'MUTATED LIVE ADDRESS',
          unit: '#99-99',
          postalCode: '999999',
        },
        landlord: { name: 'Mutated Landlord' },
        tenant: { name: 'Mutated Tenant' },
      }),
      ceaRentalChecklist: frozenChk,
    })

    const generated = await generateAndStoreChecklistPdf('ten_1', 'agent_1')
    const frozenText = (await pdfPageTexts(Buffer.from(generated.pdfBytes))).join('\n')
    expect(frozenText).toContain('FROZEN ADDRESS #01-01, 123456')
    expect(frozenText).toContain('Frozen Landlord Name')
    expect(frozenText).toContain('Frozen Tenant Name')
    expect(frozenText).toContain('01/05/2026')
    expect(frozenText).not.toContain('MUTATED LIVE ADDRESS')
    expect(frozenText).not.toContain('Mutated Landlord')
  }, 20_000)
})
