import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToBuffer } from '@react-pdf/renderer'
import { pdfPageTexts } from '@/lib/report-pdf/pdf-text'

const { mockState, mockTx } = vi.hoisted(() => {
  const mockState = {
    cddCaseFindFirst: vi.fn(),
    cddCaseFindUnique: vi.fn(),
    cddCaseFindUniqueOrThrow: vi.fn(),
    cddCaseFindMany: vi.fn(),
    cddCaseUpdate: vi.fn(),
    cddParticularsFindUnique: vi.fn(),
    cddParticularsCreate: vi.fn(),
    cddParticularsDelete: vi.fn(),
    cddBeneficialOwnerFindMany: vi.fn(),
    cddBeneficialOwnerDeleteMany: vi.fn(),
    cddBeneficialOwnerUpdateMany: vi.fn(),
    cddRiskAssessmentFindUnique: vi.fn(),
    cddRiskAssessmentDeleteMany: vi.fn(),
    cddRiskAssessmentUpsert: vi.fn(),
    cddRiskAssessmentUpdate: vi.fn(),
    screeningRunFindFirst: vi.fn(),
    cddEventFindFirst: vi.fn(),
    cddEventCreate: vi.fn(),
    stakeholderFindUnique: vi.fn(),
    stakeholderFindUniqueOrThrow: vi.fn(),
    stakeholderFindMany: vi.fn(),
    tenancyFindUnique: vi.fn(),
    agencyFindUnique: vi.fn(),
    agencyMembershipFindFirst: vi.fn(),
    queryRaw: vi.fn(),
  }

  const mockTx = {
    cddCase: {
      findFirst: (...args: unknown[]) => mockState.cddCaseFindFirst(...args),
      findUnique: (...args: unknown[]) => mockState.cddCaseFindUnique(...args),
      findUniqueOrThrow: (...args: unknown[]) => mockState.cddCaseFindUniqueOrThrow(...args),
      findMany: (...args: unknown[]) => mockState.cddCaseFindMany(...args),
      update: (...args: unknown[]) => mockState.cddCaseUpdate(...args),
    },
    cddParticulars: {
      findUnique: (...args: unknown[]) => mockState.cddParticularsFindUnique(...args),
      create: (...args: unknown[]) => mockState.cddParticularsCreate(...args),
      delete: (...args: unknown[]) => mockState.cddParticularsDelete(...args),
    },
    cddBeneficialOwner: {
      findMany: (...args: unknown[]) => mockState.cddBeneficialOwnerFindMany(...args),
      deleteMany: (...args: unknown[]) => mockState.cddBeneficialOwnerDeleteMany(...args),
      updateMany: (...args: unknown[]) => mockState.cddBeneficialOwnerUpdateMany(...args),
    },
    cddRiskAssessment: {
      findUnique: (...args: unknown[]) => mockState.cddRiskAssessmentFindUnique(...args),
      deleteMany: (...args: unknown[]) => mockState.cddRiskAssessmentDeleteMany(...args),
      upsert: (...args: unknown[]) => mockState.cddRiskAssessmentUpsert(...args),
      update: (...args: unknown[]) => mockState.cddRiskAssessmentUpdate(...args),
    },
    screeningRun: {
      findFirst: (...args: unknown[]) => mockState.screeningRunFindFirst(...args),
    },
    cddEvent: {
      findFirst: (...args: unknown[]) => mockState.cddEventFindFirst(...args),
      create: (...args: unknown[]) => mockState.cddEventCreate(...args),
    },
    stakeholder: {
      findUnique: (...args: unknown[]) => mockState.stakeholderFindUnique(...args),
      findUniqueOrThrow: (...args: unknown[]) => mockState.stakeholderFindUniqueOrThrow(...args),
      findMany: (...args: unknown[]) => mockState.stakeholderFindMany(...args),
    },
    tenancy: {
      findUnique: (...args: unknown[]) => mockState.tenancyFindUnique(...args),
    },
    agency: {
      findUnique: (...args: unknown[]) => mockState.agencyFindUnique(...args),
    },
    agencyMembership: {
      findFirst: (...args: unknown[]) => mockState.agencyMembershipFindFirst(...args),
    },
    $queryRaw: (...args: unknown[]) => mockState.queryRaw(...args),
  }

  return { mockState, mockTx }
})

vi.mock('@/lib/db', () => ({
  db: {
    ...mockTx,
    $transaction: vi.fn(async (fn: (tx: typeof mockTx) => Promise<unknown>) => fn(mockTx)),
  },
}))

vi.mock('@/lib/cdd/crypto', () => ({
  decryptIdNumber: vi.fn(() => 'S1234567D'),
  encryptIdNumber: vi.fn(() => ({ encrypted: 'enc', last4: '567D' })),
  maskIdNumber: vi.fn((last4: string) => `*****${last4}`),
}))

import {
  caseForAgent,
  caseForClient,
  casesForAgent,
  currentBeneficialOwners,
  submitOwnParticulars,
} from '@/lib/cdd/cases'
import { assessRisk, completeCase, completedRecord, recordOngoingEaReview, requestCorrection } from '@/lib/cdd/review'
import { CddRecordDocument, cddRecordModel } from '@/lib/cdd/record-pdf'
import { riskAnswersInput } from '@/lib/cdd/risk'
import { pepEntries } from '@/lib/screening/dilisense'
import { parseUnConsolidated } from '@/lib/screening/un-list'
import { cddRequestEmail } from '@/lib/email'
import { extractTenancyAgreement, resetAgreementExtractRateLimitForTest } from '@/lib/agreement-ai-extract'
import { addendumHash } from '@/lib/addenda'
import type { Prisma } from '@/generated/prisma'

describe('CDD hardening: post-correction screening, BO archiving, approvals, and PDF snapshot', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockState.queryRaw.mockResolvedValue([])
  })

  it('archives screening-referenced BOs and deletes unreferenced BOs on requestCorrection', async () => {
    const submittedAt = new Date('2026-12-10T08:00:00.000Z')
    const linkage = { agencyId: null, propertyId: 'prop-1', tenancyId: null, tenancy: null }
    mockState.cddCaseFindUnique.mockResolvedValue(linkage)
    mockState.cddCaseFindFirst.mockResolvedValue({
      id: 'case-1',
      status: 'NEEDS_REVIEW',
      agentId: 'agent-1',
      clientId: 'client-1',
    })
    mockState.cddParticularsFindUnique.mockResolvedValue({
      caseId: 'case-1',
      kind: 'ENTITY',
      legalName: 'Old Corp Pte Ltd',
      idType: 'COMPANY_REGISTRATION',
      idNumberEncrypted: 'enc',
      idNumberLast4: '123A',
      nationality: 'Singapore',
      dateOfBirth: null,
      address: '10 Marina Way',
      occupation: 'Holding',
      actingCapacity: 'SELF',
      clientSignatureDataUrl: null,
      pepDeclared: false,
      pepDetails: null,
      submittedAt,
    })

    const res = await requestCorrection('case-1', 'agent-1', 'UEN does not match ACRA profile')
    expect(res).toEqual({ reason: 'UEN does not match ACRA profile' })
    expect(mockState.cddBeneficialOwnerDeleteMany).toHaveBeenCalledWith({
      where: { caseId: 'case-1', screeningRuns: { none: {} } },
    })
    expect(mockState.cddBeneficialOwnerUpdateMany).toHaveBeenCalledWith({
      where: { caseId: 'case-1', archivedAt: null },
      data: { archivedAt: expect.any(Date) },
    })
  })

  it('returns no BOs for INDIVIDUAL particulars and filters strictly by archivedAt: null for ENTITY', async () => {
    const individualBos = await currentBeneficialOwners('case-1', 'INDIVIDUAL')
    expect(individualBos).toEqual([])
    expect(mockState.cddBeneficialOwnerFindMany).not.toHaveBeenCalled()

    mockState.cddBeneficialOwnerFindMany.mockResolvedValueOnce([{ id: 'bo-active', archivedAt: null }])
    const entityBos = await currentBeneficialOwners('case-1', 'ENTITY')
    expect(entityBos).toHaveLength(1)
    expect(mockState.cddBeneficialOwnerFindMany).toHaveBeenCalledWith({
      where: { caseId: 'case-1', archivedAt: null },
      orderBy: [{ ordinal: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    })
  })

  it('blocks assessRisk and completeCase when no screening run exists with ranAt >= particulars.submittedAt', async () => {
    const submittedAt = new Date('2026-12-12T10:00:00.000Z')
    const linkage = { agencyId: null, propertyId: null, tenancyId: null, tenancy: null }
    mockState.cddCaseFindUnique.mockResolvedValue(linkage)
    mockState.cddCaseFindFirst.mockResolvedValue({
      id: 'case-1',
      status: 'NEEDS_REVIEW',
      agentId: 'agent-1',
      clientId: 'client-1',
      version: 1,
    })
    mockState.cddParticularsFindUnique.mockResolvedValue({
      caseId: 'case-1',
      kind: 'INDIVIDUAL',
      legalName: 'Tan Wei Ming',
      idType: 'NRIC',
      idNumberEncrypted: 'enc',
      idNumberLast4: '567D',
      nationality: 'Singapore',
      dateOfBirth: new Date('1985-04-12T00:00:00.000Z'),
      address: '1 Orchard Road',
      occupation: 'Engineer',
      actingCapacity: 'SELF',
      clientSignatureDataUrl: null,
      pepDeclared: false,
      pepDetails: null,
      idSightedById: 'agent-1',
      idSightedAt: new Date('2026-12-12T10:05:00.000Z'),
      submittedAt,
    })
    mockState.screeningRunFindFirst.mockResolvedValue(null)

    await expect(
      assessRisk('case-1', 'agent-1', {
        pep: false,
        highRiskCountry: false,
        cash: false,
        actingForAnother: false,
        unusual: false,
      }),
    ).rejects.toThrow('The client has not been screened yet. Screen them first')

    expect(mockState.screeningRunFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          caseId: 'case-1',
          beneficialOwnerId: null,
          ranAt: { gte: submittedAt },
        },
      }),
    )

    await expect(completeCase('case-1', 'agent-1')).rejects.toThrow(
      'The client has not been screened yet. Screen them first',
    )
  })

  it('rejects completedRecord when only stale pre-correction screening runs exist', async () => {
    const submittedAt = new Date('2026-12-12T10:00:00.000Z')
    mockState.cddCaseFindUniqueOrThrow.mockResolvedValue({
      id: 'case-1',
      version: 1,
      agentId: 'agent-1',
      clientId: 'client-1',
      clientRole: 'TENANT',
      partyRelation: 'CLIENT',
      renewedFromCaseId: null,
      completedAt: new Date('2026-12-12T10:15:00.000Z'),
      particulars: {
        kind: 'INDIVIDUAL',
        legalName: 'Tan Wei Ming',
        idType: 'NRIC',
        idNumberLast4: '567D',
        nationality: 'Singapore',
        dateOfBirth: new Date('1985-04-12T00:00:00.000Z'),
        address: '1 Orchard Road',
        occupation: 'Engineer',
        actingCapacity: 'SELF',
        onBehalfOfDetails: null,
        entityDetails: null,
        clientSignatureDataUrl: null,
        pepDeclared: false,
        pepDetails: null,
        submittedInPerson: false,
        submittedAt,
        idSightedById: 'agent-1',
        idSightedAt: new Date('2026-12-12T10:05:00.000Z'),
      },
      beneficialOwners: [],
      riskAssessment: {
        checklistVersion: 'cea-2025-06-30',
        answers: { pep: false },
        redFlags: null,
        enhancedDetails: null,
        ongoingReview: null,
        resSignatureDataUrl: null,
        level: 'STANDARD',
        assessedById: 'agent-1',
        assessedAt: new Date('2026-12-12T10:10:00.000Z'),
        approvedById: null,
        approvedAt: null,
      },
      screeningRuns: [
        {
          id: 'run-stale',
          beneficialOwnerId: null,
          ranAt: new Date('2026-12-11T09:00:00.000Z'),
          provider: 'kivilo-lists+dilisense',
          listVersions: [],
          candidates: [],
        },
      ],
    })

    await expect(
      completedRecord(mockTx as unknown as Prisma.TransactionClient, 'case-1', 'agent-1'),
    ).rejects.toThrow('The client has not been screened yet. Screen them first')
  })

  it('filters stale runs in casesForAgent and returns canApproveHighRisk and isSoleProprietor on caseForAgent', async () => {
    const submittedAt = new Date('2026-12-12T10:00:00.000Z')
    mockState.cddCaseFindMany.mockResolvedValueOnce([
      {
        id: 'case-1',
        status: 'NEEDS_REVIEW',
        clientRole: 'TENANT',
        partyRelation: 'CLIENT',
        renewedFromCaseId: null,
        createdAt: new Date('2026-12-10T00:00:00.000Z'),
        updatedAt: new Date('2026-12-12T10:00:00.000Z'),
        client: { name: 'Tan Wei Ming' },
        particulars: {
          kind: 'INDIVIDUAL',
          legalName: 'Tan Wei Ming',
          idType: 'NRIC',
          idNumberEncrypted: 'enc',
          idNumberLast4: '567D',
          nationality: 'Singapore',
          dateOfBirth: new Date('1985-04-12T00:00:00.000Z'),
          address: '1 Orchard Road',
          occupation: 'Engineer',
          actingCapacity: 'SELF',
          clientSignatureDataUrl: null,
          pepDeclared: false,
          pepDetails: null,
          idSightedAt: null,
          submittedAt,
        },
        beneficialOwners: [],
        riskAssessment: null,
        property: null,
        tenancy: null,
        screeningRuns: [
          {
            beneficialOwnerId: null,
            ranAt: new Date('2026-12-11T09:00:00.000Z'),
            candidates: [{ id: 'stale-cand' }],
          },
          {
            beneficialOwnerId: 'bo-archived',
            ranAt: new Date('2026-12-12T10:01:00.000Z'),
            candidates: [{ id: 'archived-bo-cand' }],
          },
        ],
      },
    ])

    const list = await casesForAgent('agent-1')
    expect(list[0]).toMatchObject({
      id: 'case-1',
      screened: false,
      openMatches: 0,
    })

    // Sole proprietor lead agent case
    mockState.cddCaseFindFirst.mockResolvedValue({ id: 'case-personal', agentId: 'agent-1' })
    mockState.cddCaseFindUniqueOrThrow.mockResolvedValue({
      id: 'case-personal',
      agentId: 'agent-1',
      agencyId: null,
      status: 'NEEDS_REVIEW',
      client: { id: 'c1', name: 'Tan Wei Ming', email: 't@example.com' },
      property: null,
      tenancy: null,
      particulars: {
        kind: 'INDIVIDUAL',
        legalName: 'Tan Wei Ming',
        idType: 'NRIC',
        idNumberEncrypted: 'enc',
        idNumberLast4: '567D',
        nationality: 'Singapore',
        dateOfBirth: new Date('1985-04-12T00:00:00.000Z'),
        address: '1 Orchard Road',
        occupation: 'Engineer',
        actingCapacity: 'SELF',
        onBehalfOfDetails: null,
        entityDetails: null,
        clientSignatureDataUrl: null,
        pepDeclared: false,
        pepDetails: null,
        submittedInPerson: false,
        idSightedAt: null,
        submittedAt,
      },
      beneficialOwners: [],
      riskAssessment: null,
      events: [],
      screeningRuns: [
        { id: 'stale', beneficialOwnerId: null, ranAt: new Date('2026-12-11T00:00:00.000Z'), candidates: [] },
        { id: 'fresh', beneficialOwnerId: null, ranAt: new Date('2026-12-12T10:01:00.000Z'), candidates: [] },
      ],
    })
    const personalView = await caseForAgent('case-personal', 'agent-1')
    expect(personalView.isSoleProprietor).toBe(true)
    expect(personalView.canApproveHighRisk).toBe(true)
    expect(personalView.screeningRuns.map((r) => r.id)).toEqual(['fresh'])

    // Agency case where viewer is a regular AGENT (not OWNER/MANAGER)
    mockState.cddCaseFindFirst.mockResolvedValue({ id: 'case-team', agentId: 'agent-1', agencyId: 'ag-1' })
    mockState.cddCaseFindUniqueOrThrow.mockResolvedValue({
      id: 'case-team',
      agentId: 'agent-1',
      agencyId: 'ag-1',
      status: 'NEEDS_REVIEW',
      client: { id: 'c1', name: 'Tan Wei Ming', email: 't@example.com' },
      property: null,
      tenancy: { agencyId: 'ag-1', agentId: 'agent-1', property: { type: 'PRIVATE_NON_LANDED' } },
      particulars: null,
      beneficialOwners: [],
      riskAssessment: null,
      events: [],
      screeningRuns: [
        { id: 'stale', beneficialOwnerId: null, ranAt: new Date('2026-12-11T00:00:00.000Z'), candidates: [] },
      ],
    })
    mockState.agencyMembershipFindFirst.mockResolvedValueOnce(null)
    const agentTeamView = await caseForAgent('case-team', 'agent-1')
    expect(agentTeamView.isSoleProprietor).toBe(false)
    expect(agentTeamView.canApproveHighRisk).toBe(false)
    expect(agentTeamView.screeningRuns).toEqual([])

    // Same agency case when viewer is an active MANAGER
    mockState.agencyMembershipFindFirst.mockResolvedValueOnce({ id: 'mem-mgr' })
    const mgrTeamView = await caseForAgent('case-team', 'mgr-1')
    expect(mgrTeamView.isSoleProprietor).toBe(false)
    expect(mgrTeamView.canApproveHighRisk).toBe(true)
  })

  it('guards caseForClient and submitOwnParticulars against trashed properties', async () => {
    mockState.cddCaseFindFirst.mockResolvedValueOnce(null)
    await expect(caseForClient('case-trashed', 'client-1')).rejects.toThrow('Case not found')
    expect(mockState.cddCaseFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'case-trashed',
          clientId: 'client-1',
          AND: [
            { OR: [{ propertyId: null }, { property: { trashedAt: null } }] },
            { OR: [{ tenancyId: null }, { tenancy: { property: { trashedAt: null } } }] },
          ],
        }),
      }),
    )

    const linkage = { agencyId: null, propertyId: 'prop-trashed', tenancyId: null, tenancy: null }
    mockState.cddCaseFindUnique.mockResolvedValue(linkage)
    mockState.cddCaseFindFirst.mockResolvedValueOnce(null)
    await expect(
      submitOwnParticulars('case-trashed', 'client-1', {
        legalName: 'Tan Wei Ming',
        idType: 'NRIC',
        idNumber: 'S1234567D',
        nationality: 'Singapore',
        dateOfBirth: '1985-04-12',
        address: '1 Orchard Road, Singapore 238824',
        occupation: 'Engineer',
        pepDeclared: false,
      }),
    ).rejects.toThrow('Case not found')
    expect(mockState.cddCaseFindFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'case-trashed',
          clientId: 'client-1',
          AND: [
            { OR: [{ propertyId: null }, { property: { trashedAt: null } }] },
            { OR: [{ tenancyId: null }, { tenancy: { property: { trashedAt: null } } }] },
          ],
        }),
      }),
    )
  })

  it('uses COMPLETED event branding snapshot as fallback in cddRecordModel and breaks Form B onto a new page', async () => {
    const submittedAt = new Date('2026-12-01T08:00:00.000Z')
    const ranAt = new Date('2026-12-01T08:01:00.000Z')
    const completedAt = new Date('2026-12-01T08:30:00.000Z')

    const baseCompletedCase = {
      id: 'case-snap',
      version: 1,
      agentId: 'agent-1',
      clientId: 'client-1',
      clientRole: 'TENANT' as const,
      partyRelation: 'CLIENT' as const,
      renewedFromCaseId: null,
      status: 'COMPLETE' as const,
      completedAt,
      particulars: {
        kind: 'INDIVIDUAL' as const,
        legalName: 'Tan Wei Ming',
        idType: 'NRIC' as const,
        idNumberLast4: '567D',
        nationality: 'Singapore',
        dateOfBirth: new Date('1985-04-12T00:00:00.000Z'),
        address: '1 Orchard Road, Singapore 238824',
        occupation: 'Software Engineer',
        actingCapacity: 'SELF' as const,
        onBehalfOfDetails: null,
        entityDetails: null,
        clientSignatureDataUrl: null,
        pepDeclared: false,
        pepDetails: null,
        submittedInPerson: false,
        submittedAt,
        idSightedById: 'agent-1',
        idSightedAt: new Date('2026-12-01T08:10:00.000Z'),
        submittedById: 'client-1',
      },
      beneficialOwners: [],
      riskAssessment: {
        checklistVersion: 'cea-2025-06-30',
        answers: { pep: false, highRiskCountry: false, thirdPartyFunds: false, unusualPayment: false, sourceOfFunds: null },
        redFlags: null,
        enhancedDetails: null,
        ongoingReview: null,
        resSignatureDataUrl: null,
        level: 'STANDARD' as const,
        assessedById: 'agent-1',
        assessedAt: new Date('2026-12-01T08:20:00.000Z'),
        approvedById: null,
        approvedAt: null,
      },
      screeningRuns: [
        {
          id: 'run-fresh',
          beneficialOwnerId: null,
          ranAt,
          provider: 'kivilo-lists+dilisense',
          listVersions: [],
          candidates: [],
        },
      ],
    }

    mockState.cddCaseFindUniqueOrThrow.mockResolvedValueOnce(baseCompletedCase)
    const expectedHash = addendumHash(
      await completedRecord(mockTx as unknown as Prisma.TransactionClient, 'case-snap', 'agent-1'),
    )

    mockState.cddCaseFindFirst.mockResolvedValueOnce({ id: 'case-snap', status: 'COMPLETE' })
    // First findUniqueOrThrow inside cddRecordModel, second inside completedRecord
    mockState.cddCaseFindUniqueOrThrow
      .mockResolvedValueOnce({
        ...baseCompletedCase,
        contentHash: expectedHash,
        // Branding deleted after account deletion and agent name overwritten
        agent: { name: 'Deleted user', branding: null },
        agency: null,
        property: { line1: '10 Marina Way', unit: '#10-01', postalCode: '018983', type: 'PRIVATE_NON_LANDED' },
        tenancy: null,
        events: [
          {
            kind: 'COMPLETED',
            actorId: 'agent-1',
            createdAt: completedAt,
            detail: {
              contentHash: expectedHash,
              version: 1,
              agentName: 'Jane Agent',
              ceaRegistration: 'R012345A',
              agencyName: 'Kivilo Realty Pte Ltd',
              agencyLicence: 'L3009999A',
            },
          },
        ],
      })
      .mockResolvedValueOnce(baseCompletedCase)
    mockState.stakeholderFindMany.mockResolvedValueOnce([{ id: 'agent-1', name: 'Jane Agent' }])
    mockState.cddBeneficialOwnerFindMany.mockResolvedValueOnce([])

    const model = await cddRecordModel('case-snap', 'agent-1')
    expect(model.agent).toBe('Jane Agent')
    expect(model.ceaRegistration).toBe('R012345A')
    expect(model.agency).toBe('Kivilo Realty Pte Ltd')
    expect(model.agencyLicence).toBe('L3009999A')
    expect(model.verified).toBe(true)

    const buffer = await renderToBuffer(<CddRecordDocument model={model} />)
    const pages = await pdfPageTexts(buffer)
    expect(pages.length).toBeGreaterThanOrEqual(2)
    expect(pages[0]).not.toContain('Form B: Risk determination and screening checklist')
    expect(pages[1]).toContain('Form B: Risk determination and screening checklist')
  })

  it('rejects unknown red flag keys and strips forged ongoingReview.eaReview', () => {
    const clear = { pep: false, highRiskCountry: false, cash: false, actingForAnother: false, unusual: false }
    expect(() =>
      riskAnswersInput.parse({
        answers: clear,
        redFlags: { indicators: { rf_999: true } },
      }),
    ).toThrow('official CEA indicator codes')

    const parsed = riskAnswersInput.parse({
      answers: clear,
      ongoingReview: {
        informationStillCurrent: true,
        eaReview: {
          agreesWithRes: true,
          riskRatingAction: 'MAINTAINED',
          approverName: 'Forged Officer',
        },
      } as Record<string, unknown>,
    })
    expect('eaReview' in (parsed.ongoingReview ?? {})).toBe(false)
  })

  it('restricts recordOngoingEaReview to active agency owner/manager and binds server identity', async () => {
    const submittedAt = new Date('2026-12-12T10:00:00.000Z')
    mockState.cddCaseFindUnique.mockResolvedValue({ agencyId: 'ag-1', propertyId: null, tenancyId: null, tenancy: null })
    mockState.cddCaseFindFirst.mockResolvedValue({
      id: 'case-ea',
      status: 'NEEDS_REVIEW',
      agentId: 'agent-1',
      agencyId: 'ag-1',
      tenancyId: null,
    })
    mockState.cddParticularsFindUnique.mockResolvedValue({
      caseId: 'case-ea',
      kind: 'INDIVIDUAL',
      legalName: 'Tan Wei Ming',
      idType: 'NRIC',
      idNumberEncrypted: 'enc',
      idNumberLast4: '567D',
      nationality: 'Singapore',
      dateOfBirth: new Date('1985-04-12T00:00:00.000Z'),
      address: '1 Orchard Road',
      occupation: 'Engineer',
      actingCapacity: 'SELF',
      onBehalfOfDetails: null,
      clientSignatureDataUrl: null,
      pepDeclared: false,
      pepDetails: null,
      submittedAt,
    })
    mockState.cddRiskAssessmentFindUnique.mockResolvedValue({
      caseId: 'case-ea',
      ongoingReview: { informationStillCurrent: true },
    })

    mockState.agencyMembershipFindFirst.mockResolvedValueOnce(null)
    await expect(
      recordOngoingEaReview('case-ea', 'agent-1', { agreesWithRes: true, riskRatingAction: 'MAINTAINED' }),
    ).rejects.toThrow('Only an agency owner or manager can record the Estate Agent ongoing review')

    mockState.agencyMembershipFindFirst.mockResolvedValueOnce({ role: 'MANAGER' })
    mockState.stakeholderFindUniqueOrThrow.mockResolvedValueOnce({ name: 'Manager Tan' })
    const saved = await recordOngoingEaReview('case-ea', 'mgr-1', {
      agreesWithRes: true,
      riskRatingAction: 'MAINTAINED',
      designation: 'Compliance Manager',
    })
    expect(saved).toMatchObject({
      actorId: 'mgr-1',
      approverName: 'Manager Tan',
      designation: 'Compliance Manager',
      agreesWithRes: true,
      riskRatingAction: 'MAINTAINED',
    })
    expect(mockState.cddRiskAssessmentUpdate).toHaveBeenCalled()
    expect(mockState.cddEventCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ kind: 'ONGOING_EA_REVIEWED', actorId: 'mgr-1' }),
      }),
    )
  })

  it('hardens Dilisense truncation/cache, parses UN NAME_ORIGINAL_SCRIPT, formats UCP email, and flags agreement country mismatch', async () => {
    const prevKey = process.env.DILISENSE_API_KEY
    const prevUrl = process.env.KIVILO_APP_URL
    process.env.DILISENSE_API_KEY = 'test-key'
    process.env.KIVILO_APP_URL = 'https://my.kivilo.app'
    try {
      // Dilisense: truncated zero-PEP response throws and is never cached.
      const setSpy = vi.fn()
      const truncatedFetcher = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          timestamp: '2026-12-01T00:00:00Z',
          total_hits: 1500,
          found_records: [],
        }),
      }) as unknown as typeof fetch
      await expect(
        pepEntries('Common Name', null, truncatedFetcher, {
          cache: { get: async () => null, set: setSpy },
        }),
      ).rejects.toThrow('truncated')
      expect(setSpy).not.toHaveBeenCalled()
      const calledUrl = (truncatedFetcher as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0] as URL
      expect(calledUrl.searchParams.get('includes')).toBe('dilisense_pep')
      expect(calledUrl.searchParams.get('source_type')).toBeNull()

      // UN list: NAME_ORIGINAL_SCRIPT is preserved.
      const xml = `<CONSOLIDATED_LIST dateGenerated="2026-12-01T00:00:00Z">
        <INDIVIDUALS>
          <INDIVIDUAL>
            <REFERENCE_NUMBER>QDi.999</REFERENCE_NUMBER>
            <FIRST_NAME>AL-TEST</FIRST_NAME>
            <NAME_ORIGINAL_SCRIPT>الاختبار الأول</NAME_ORIGINAL_SCRIPT>
          </INDIVIDUAL>
        </INDIVIDUALS>
      </CONSOLIDATED_LIST>`
      const parsedUn = parseUnConsolidated(xml)
      expect(parsedUn.entries[0].names).toContainEqual({ name: 'الاختبار الأول', weak: false })

      // UCP email never calls the salesperson "your property agent".
      const ucpMail = cddRequestEmail({
        title: 'Jane Agent needs your details for your rental',
        body: 'Jane Agent is the salesperson facilitating this rental transaction.',
        href: '/cdd/case-ucp',
        partyRelation: 'UNREPRESENTED_COUNTERPARTY',
      })
      expect(ucpMail.html).toContain('salesperson facilitating this transaction')
      expect(ucpMail.html).not.toContain('your property agent')
      expect(ucpMail.html).not.toContain('Your agent')

      // Agreement extract: MYR agreement in SG workspace returns countryMismatch and never relabels MYR -> SGD.
      resetAgreementExtractRateLimitForTest('agent-mismatch-test')
      const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37])
      const extractRes = await extractTenancyAgreement({
        stakeholderId: 'agent-mismatch-test',
        country: 'SG',
        files: [{ bytes: pdfBytes, mimeType: 'application/pdf' }],
        transport: async () =>
          JSON.stringify({
            extracted: {
              country: null,
              currency: 'MYR',
              monthlyRent: 3500,
              postalCode: '50480',
            },
            flags: [],
          }),
      })
      expect(extractRes.extracted.currency).toBe('MYR')
      expect(extractRes.extracted.country).toBe('MY')
      expect(extractRes.countryMismatch).toEqual({
        workspaceCountry: 'SG',
        detectedCountry: 'MY',
        detectedCurrency: 'MYR',
      })
    } finally {
      if (prevKey === undefined) delete process.env.DILISENSE_API_KEY
      else process.env.DILISENSE_API_KEY = prevKey
      if (prevUrl === undefined) delete process.env.KIVILO_APP_URL
      else process.env.KIVILO_APP_URL = prevUrl
    }
  })
})
