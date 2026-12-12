import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  captureInfoMock,
  copyCaptureMock,
  createDownloadUrlMock,
  downloadCapturePrefixMock,
  removeCapturesMock,
  dbMock,
  txMock,
} = vi.hoisted(() => {
  const tx = {
    $queryRaw: vi.fn(async () => []),
    maintenanceCase: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
    },
    storagePurge: {
      findUnique: vi.fn(async () => null),
    },
    maintenanceEvidence: {
      findUnique: vi.fn(async () => null),
      create: vi.fn(),
    },
  }
  return {
    captureInfoMock: vi.fn(),
    copyCaptureMock: vi.fn<(from: string, to: string, contentType?: string) => Promise<string>>(
      async (_from, to) => to,
    ),
    createDownloadUrlMock: vi.fn(async (path: string) => `https://cdn.test/${path}`),
    downloadCapturePrefixMock: vi.fn(),
    removeCapturesMock: vi.fn(async () => undefined),
    txMock: tx,
    dbMock: {
      maintenanceCase: {
        findFirst: vi.fn(),
      },
      maintenanceEvidence: {
        findUnique: vi.fn<() => Promise<unknown>>(async () => null),
      },
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    },
  }
})

vi.mock('@/lib/db', () => ({ db: dbMock }))
vi.mock('@/lib/storage', () => ({
  captureExists: vi.fn(async () => true),
  captureInfo: captureInfoMock,
  copyCapture: copyCaptureMock,
  createDownloadUrl: createDownloadUrlMock,
  createUploadUrl: vi.fn(async (path: string) => ({ signedUrl: `https://upload.test/${path}`, path, token: 's3' })),
  downloadCapturePrefix: downloadCapturePrefixMock,
  removeCaptures: removeCapturesMock,
}))
vi.mock('@/lib/poster-urls', () => ({
  posterUrls: vi.fn(async () => new Map<string, string>()),
}))
vi.mock('@/lib/agency', () => ({
  lockAgencyTenancy: vi.fn(async () => undefined),
}))
vi.mock('@/lib/move-in-defects', () => ({
  moveInDefectIntent: vi.fn(async () => null),
  moveInDefectOptions: vi.fn(async () => ({ checkInId: null, checkOutSigned: false, targets: [] })),
}))
vi.mock('@/lib/supporting-documents', () => ({
  tenancyMaintenanceTerms: vi.fn(async () => null),
}))

import {
  MAINTENANCE_EVIDENCE_MAX_BYTES,
  assertMaintenanceTransition,
  canDeleteMaintenanceCase,
  costShares,
  costStanding,
  createCaseInput,
  describeProposal,
  evidenceInput,
  maintenanceCaseDetail,
  maintenanceEvidenceMagicMatches,
  proposalAnswerInput,
  proposalInput,
  registerMaintenanceEvidence,
  repairBucket,
  repeatRepairThresholdReached,
  sortPortfolioRepairs,
} from '@/lib/maintenance'
import { Prisma } from '@/generated/prisma'

describe('maintenance rules', () => {
  it('requires the explicit workflow and a reason for no action', () => {
    expect(() => assertMaintenanceTransition('REPORTED', 'RESOLVED')).toThrow(
      'Invalid maintenance status transition',
    )
    expect(() => assertMaintenanceTransition('SCHEDULED', 'AWAITING_CONFIRMATION')).toThrow(
      'Invalid maintenance status transition',
    )
    expect(() => assertMaintenanceTransition('REPORTED', 'CLOSED_NO_ACTION')).toThrow(
      'requires a reason',
    )
    expect(() => assertMaintenanceTransition(
      'REPORTED',
      'CLOSED_NO_ACTION',
      'Building-wide shutdown',
    )).not.toThrow()
  })

  it('raises the repeat-repair signal at four completed visits', () => {
    expect(repeatRepairThresholdReached(3)).toBe(false)
    expect(repeatRepairThresholdReached(4)).toBe(true)
    expect(repeatRepairThresholdReached(9)).toBe(true)
  })

  it('validates idempotent cases and deterministic evidence registration', () => {
    expect(createCaseInput.parse({
      clientId: 'a18db5f2-05a4-4e14-a9bb-4756f8fef312',
      category: 'PLUMBING',
      title: 'Pipe leak',
      description: 'Water beneath the kitchen sink.',
    })).toMatchObject({ priority: 'ROUTINE', propertyAssetId: null })
    expect(() => evidenceInput.parse({
      clientId: 'not-a-uuid',
      purpose: 'BEFORE',
      storagePath: 'maintenance/case/file.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 10,
    })).toThrow()
  })

  it('states a proposal in one sentence both sides read the same way', () => {
    expect(describeProposal({ arrangedBy: 'LANDLORD', payer: 'SHARED', tenantCap: '150.00' }, 'SG'))
      .toBe('Tenant pays the first S$150.00, landlord pays the rest. Landlord arranges the repair.')
    expect(describeProposal({ arrangedBy: 'TENANT', payer: 'TENANT', tenantCap: null }, 'SG'))
      .toBe('Tenant pays. Tenant arranges the repair.')
  })

  it('states a Malaysian split in ringgit', () => {
    expect(describeProposal({ arrangedBy: 'TENANT', payer: 'SHARED', tenantCap: '150.00' }, 'MY'))
      .toBe('Tenant pays the first RM150.00, landlord pays the rest. Tenant arranges the repair.')
  })

  it('splits the recorded cost without ever charging the tenant past the cap', () => {
    const total = (value: string) => new Prisma.Decimal(value)
    const shared = { payer: 'SHARED' as const, tenantCap: '150' }
    expect(costShares(shared, total('420'))).toEqual({ total: '420.00', tenant: '150.00', landlord: '270.00' })
    expect(costShares(shared, total('80.50'))).toEqual({ total: '80.50', tenant: '80.50', landlord: '0.00' })
    expect(costShares({ payer: 'LANDLORD', tenantCap: null }, total('420')))
      .toEqual({ total: '420.00', tenant: '0.00', landlord: '420.00' })
    expect(costShares({ payer: 'TENANT', tenantCap: null }, total('420')))
      .toEqual({ total: '420.00', tenant: '420.00', landlord: '0.00' })
  })

  it('requires a cap on a shared split only, and a reason to reject', () => {
    const base = { arrangedBy: 'LANDLORD', basis: 'MINOR_REPAIR_CLAUSE', reason: 'Clause 5(c)' }
    expect(() => proposalInput.parse({ ...base, payer: 'SHARED' })).toThrow('tenant pays')
    expect(() => proposalInput.parse({ ...base, payer: 'LANDLORD', tenantCap: '150' })).toThrow('tenant pays')
    expect(proposalInput.parse({ ...base, payer: 'SHARED', tenantCap: '150' }))
      .toMatchObject({ tenantCap: '150', clauseRef: null })
    expect(() => proposalAnswerInput.parse({ decision: 'REJECT' })).toThrow()
    expect(proposalAnswerInput.parse({ decision: 'ACCEPT' })).toEqual({ decision: 'ACCEPT', note: null })
  })

  it('flags every repair cost that check-out still has to settle', () => {
    expect(costStanding('CLOSED_NO_ACTION', [])).toBeNull()
    expect(costStanding('RESOLVED', [])).toBe('NOT_PROPOSED')
    expect(costStanding('RESOLVED', [{ status: 'WITHDRAWN' }])).toBe('NOT_PROPOSED')
    expect(costStanding('ACKNOWLEDGED', [{ status: 'REJECTED' }, { status: 'PENDING' }])).toBe('PENDING')
    expect(costStanding('RESOLVED', [{ status: 'PENDING' }, { status: 'REJECTED' }])).toBe('DISPUTED')
    expect(costStanding('RESOLVED', [{ status: 'ACCEPTED' }, { status: 'REJECTED' }])).toBe('AGREED')
  })

  it('allows agents, landlords, and unworked reporters to delete a maintenance case unless linked to a move-in addendum', () => {
    const base = {
      status: 'REPORTED',
      reportedById: 'tenant-1',
      moveInDefectAddendum: null,
      visits: [],
      responsibilityProposals: [],
    }
    expect(canDeleteMaintenanceCase(base, 'AGENT', 'agent-1')).toBe(true)
    expect(canDeleteMaintenanceCase(base, 'LANDLORD', 'landlord-1')).toBe(true)
    expect(canDeleteMaintenanceCase(base, 'TENANT', 'tenant-1')).toBe(true)
    expect(canDeleteMaintenanceCase({ ...base, status: 'ACKNOWLEDGED' }, 'TENANT', 'tenant-1')).toBe(false)
    expect(canDeleteMaintenanceCase({ ...base, status: 'ACKNOWLEDGED' }, 'AGENT', 'agent-1')).toBe(true)
    expect(canDeleteMaintenanceCase({ ...base, moveInDefectAddendum: { id: 'add-1' } }, 'AGENT', 'agent-1')).toBe(false)
  })

  it('partitions repairs cleanly into open, waiting, and resolved buckets', () => {
    expect(repairBucket('RESOLVED', null)).toBe('resolved')
    expect(repairBucket('CLOSED_NO_ACTION', null)).toBe('resolved')
    expect(repairBucket('REPORTED', { step: 'ACKNOWLEDGE', waitingOn: 'LANDLORD', mine: true })).toBe('open')
    expect(repairBucket('ACKNOWLEDGED', { step: 'ANSWER_COST', waitingOn: 'TENANT', mine: false })).toBe('waiting')
    expect(repairBucket('ACKNOWLEDGED', { step: 'ANSWER_COST', waitingOn: 'LANDLORD', mine: true })).toBe('open')
    expect(repairBucket('SCHEDULED', null)).toBe('waiting')
    expect(repairBucket('AWAITING_CONFIRMATION', { step: 'CONFIRM', waitingOn: 'TENANT', mine: false })).toBe('waiting')
    expect(repairBucket('ACKNOWLEDGED', null)).toBe('open')
  })

  it('sorts past-due and safety/urgent repairs ahead of routine and resolved cases', () => {
    const sorted = sortPortfolioRepairs([
      { id: 'resolved-new', bucket: 'resolved', pastDue: false, priority: 'SAFETY_EMERGENCY', nextStep: null, status: 'RESOLVED', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-12T00:00:00Z' },
      { id: 'routine-open', bucket: 'open', pastDue: false, priority: 'ROUTINE', nextStep: { step: 'ACKNOWLEDGE', waitingOn: 'LANDLORD', mine: true }, status: 'REPORTED', createdAt: '2026-12-10T00:00:00Z', updatedAt: '2026-12-10T00:00:00Z' },
      { id: 'urgent-open', bucket: 'open', pastDue: false, priority: 'URGENT', nextStep: { step: 'ACKNOWLEDGE', waitingOn: 'LANDLORD', mine: true }, status: 'REPORTED', createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z' },
      { id: 'past-due-routine', bucket: 'open', pastDue: true, priority: 'ROUTINE', nextStep: { step: 'ACKNOWLEDGE', waitingOn: 'LANDLORD', mine: true }, status: 'REPORTED', createdAt: '2026-12-08T00:00:00Z', updatedAt: '2026-12-08T00:00:00Z' },
      { id: 'past-due-safety', bucket: 'open', pastDue: true, priority: 'SAFETY_EMERGENCY', nextStep: { step: 'ACKNOWLEDGE', waitingOn: 'LANDLORD', mine: true }, status: 'REPORTED', createdAt: '2026-12-12T01:00:00Z', updatedAt: '2026-12-12T01:00:00Z' },
    ])
    expect(sorted.map((item) => item.id)).toEqual([
      'past-due-safety',
      'past-due-routine',
      'urgent-open',
      'routine-open',
      'resolved-new',
    ])
  })

  it('validates maintenance evidence magic bytes for JPEG, PNG, WebP, PDF, and MP4', () => {
    expect(maintenanceEvidenceMagicMatches(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), 'image/jpeg')).toBe(true)
    expect(maintenanceEvidenceMagicMatches(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'image/png')).toBe(true)
    expect(
      maintenanceEvidenceMagicMatches(
        new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]),
        'image/webp',
      ),
    ).toBe(true)
    expect(maintenanceEvidenceMagicMatches(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]), 'application/pdf')).toBe(true)
    expect(
      maintenanceEvidenceMagicMatches(
        new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]),
        'video/mp4',
      ),
    ).toBe(true)

    // Spoofed HTML or mismatched MIME types must fail
    const html = new TextEncoder().encode('<!doctype html><script>alert(1)</script>')
    expect(maintenanceEvidenceMagicMatches(html, 'application/pdf')).toBe(false)
    expect(maintenanceEvidenceMagicMatches(html, 'image/jpeg')).toBe(false)
    expect(maintenanceEvidenceMagicMatches(new Uint8Array([0xff, 0xd8, 0xff]), 'application/pdf')).toBe(false)
  })
})

describe('maintenance evidence security', () => {
  const caseId = 'case-sec-1'
  const stakeholderId = 'tenant-1'
  const clientId = 'a18db5f2-05a4-4e14-a9bb-4756f8fef312'
  const stagingPath = `maintenance/${caseId}/${clientId}.pdf`

  const mockCaseRow = {
    id: caseId,
    tenancyId: 'tenancy-1',
    propertyAssetId: null,
    propertyAsset: null,
    itemName: null,
    category: 'PLUMBING',
    priority: 'ROUTINE',
    title: 'Sink leak',
    description: 'Dripping under sink',
    status: 'REPORTED',
    resolutionReason: null,
    reportedById: stakeholderId,
    reportedBy: { id: stakeholderId, name: 'Tenant' },
    wasPresentAtMoveIn: false,
    moveInDefectInspectionId: null,
    moveInDefectAddendum: null,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    updatedAt: new Date('2026-12-01T00:00:00Z'),
    tenancy: {
      id: 'tenancy-1',
      propertyId: 'prop-1',
      landlordId: 'landlord-1',
      tenantId: stakeholderId,
      agentId: 'agent-1',
      startDate: new Date('2026-01-01T00:00:00Z'),
      endDate: new Date('2027-01-01T00:00:00Z'),
      minorRepairCap: null,
      agentMayAgreeCosts: false,
      defectWindowDays: 14,
      property: { line1: '10 Orchard Road', unit: '#05-01', country: 'SG' },
      landlord: { name: 'Landlord' },
      collaborators: [],
    },
    events: [],
    visits: [],
    evidence: [],
    responsibilityProposals: [],
  }

  beforeEach(() => {
    vi.clearAllMocks()
    dbMock.maintenanceCase.findFirst.mockResolvedValue(mockCaseRow)
    dbMock.maintenanceEvidence.findUnique.mockResolvedValue(null)
    txMock.maintenanceCase.findFirst.mockResolvedValue(mockCaseRow)
    txMock.storagePurge.findUnique.mockResolvedValue(null)
    txMock.maintenanceEvidence.findUnique.mockResolvedValue(null)
    txMock.maintenanceEvidence.create.mockResolvedValue({ id: 'ev-1' })
  })

  it('removes staging object and rejects oversized evidence', async () => {
    captureInfoMock.mockResolvedValue({
      size: MAINTENANCE_EVIDENCE_MAX_BYTES + 1,
      contentType: 'application/pdf',
    })

    await expect(
      registerMaintenanceEvidence(caseId, stakeholderId, {
        clientId,
        purpose: 'RECEIPT',
        mimeType: 'application/pdf',
        storagePath: stagingPath,
        sizeBytes: 1024,
      }),
    ).rejects.toThrow('Uploaded file exceeds the maximum allowed size.')

    expect(removeCapturesMock).toHaveBeenCalledWith([stagingPath])
    expect(copyCaptureMock).not.toHaveBeenCalled()
    expect(txMock.maintenanceEvidence.create).not.toHaveBeenCalled()
  })

  it('removes staging object and rejects spoofed HTML claiming to be a PDF', async () => {
    captureInfoMock.mockResolvedValue({ size: 128, contentType: 'text/html' })
    downloadCapturePrefixMock.mockResolvedValue(
      new TextEncoder().encode('<!doctype html><script>alert(1)</script>'),
    )

    await expect(
      registerMaintenanceEvidence(caseId, stakeholderId, {
        clientId,
        purpose: 'RECEIPT',
        mimeType: 'application/pdf',
        storagePath: stagingPath,
        sizeBytes: 128,
      }),
    ).rejects.toThrow('Uploaded file does not match its declared type.')

    expect(removeCapturesMock).toHaveBeenCalledWith([stagingPath])
    expect(copyCaptureMock).not.toHaveBeenCalled()
    expect(txMock.maintenanceEvidence.create).not.toHaveBeenCalled()
  })

  it('copies validated evidence to an immutable verified key with forced content type and removes staging', async () => {
    captureInfoMock.mockResolvedValue({ size: 512, contentType: 'text/html' })
    downloadCapturePrefixMock.mockResolvedValue(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]))

    const result = await registerMaintenanceEvidence(caseId, stakeholderId, {
      clientId,
      purpose: 'RECEIPT',
      mimeType: 'application/pdf',
      storagePath: stagingPath,
      sizeBytes: 512,
    })

    expect(result).toEqual({ id: 'ev-1', annotationsApplied: true })
    expect(copyCaptureMock).toHaveBeenCalledTimes(1)
    const [fromPath, toPath, contentType] = copyCaptureMock.mock.calls[0]
    expect(fromPath).toBe(stagingPath)
    expect(toPath).toMatch(new RegExp(`^maintenance/${caseId}/verified-[0-9a-f-]+\\.pdf$`))
    expect(contentType).toBe('application/pdf')

    const createdData = (txMock.maintenanceEvidence.create.mock.calls[0] as [{ data: { storagePath: string } }])[0].data
    expect(createdData.storagePath).toBe(toPath)
    expect(removeCapturesMock).toHaveBeenCalledWith([stagingPath])
  })

  it('accepts idempotent retries after staging has been moved to a verified key', async () => {
    const verifiedPath = `maintenance/${caseId}/verified-11111111-1111-1111-1111-111111111111.pdf`
    dbMock.maintenanceEvidence.findUnique.mockResolvedValue({
      id: 'ev-1',
      caseId,
      storagePath: verifiedPath,
      mimeType: 'application/pdf',
      annotations: null,
    })

    const result = await registerMaintenanceEvidence(caseId, stakeholderId, {
      clientId,
      purpose: 'RECEIPT',
      mimeType: 'application/pdf',
      storagePath: stagingPath,
      sizeBytes: 512,
    })

    expect(result).toEqual({ id: 'ev-1', annotationsApplied: true })
    expect(captureInfoMock).not.toHaveBeenCalled()
    expect(copyCaptureMock).not.toHaveBeenCalled()
  })

  it('signs maintenance evidence downloads with ResponseContentType set to the validated mimeType', async () => {
    dbMock.maintenanceCase.findFirst.mockResolvedValue({
      ...mockCaseRow,
      evidence: [
        {
          id: 'ev-img',
          visitId: null,
          purpose: 'BEFORE',
          mimeType: 'image/jpeg',
          sizeBytes: 100,
          note: null,
          annotations: null,
          uploadedById: stakeholderId,
          storagePath: `maintenance/${caseId}/verified-img.jpg`,
          createdAt: new Date('2026-12-01T01:00:00Z'),
        },
        {
          id: 'ev-pdf',
          visitId: null,
          purpose: 'RECEIPT',
          mimeType: 'application/pdf',
          sizeBytes: 200,
          note: null,
          annotations: null,
          uploadedById: stakeholderId,
          storagePath: `maintenance/${caseId}/verified-doc.pdf`,
          createdAt: new Date('2026-12-01T02:00:00Z'),
        },
      ],
    })

    await maintenanceCaseDetail(caseId, stakeholderId)

    expect(createDownloadUrlMock).toHaveBeenCalledWith(
      `maintenance/${caseId}/verified-img.jpg`,
      3600,
      undefined,
      'image/jpeg',
    )
    expect(createDownloadUrlMock).toHaveBeenCalledWith(
      `maintenance/${caseId}/verified-doc.pdf`,
      3600,
      'repair-evidence-ev-pdf.pdf',
      'application/pdf',
    )
  })
})
