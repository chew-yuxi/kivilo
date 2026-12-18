import { afterEach, describe, expect, it, vi } from 'vitest'

const { findFirstMock } = vi.hoisted(() => ({
  findFirstMock: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  db: {
    inspection: {
      findFirst: (...args: unknown[]) => findFirstMock(...args),
    },
  },
}))

vi.mock('@/lib/storage', () => ({
  createDownloadUrls: vi.fn(async () => new Map<string, string>()),
}))

vi.mock('@/lib/poster-urls', () => ({
  posterUrls: vi.fn(async () => new Map<string, string>()),
}))

import { signedReport, verifiedParties } from '@/lib/report'

function makeInspectionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'insp_1',
    kind: 'CHECK_IN',
    standaloneMoveOut: false,
    isAsIs: false,
    asIsFromInspectionId: null,
    status: 'COMPLETED',
    signingRound: 1,
    signingClosedByAgent: false,
    shareToken: 'tok_secret_share_123',
    conductedAt: new Date('2026-12-01T09:00:00.000Z'),
    conductedBy: { name: 'Rachel Tan' },
    reportAgent: { name: 'Rachel Tan', branding: null },
    reportAgency: null,
    reportAgentFrozen: true,
    checkOut: null,
    tenancy: {
      landlordId: 'landlord_1',
      tenantId: 'tenant_1',
      agentId: 'agent_1',
      startDate: new Date('2026-12-01T00:00:00.000Z'),
      endDate: new Date('2027-11-30T00:00:00.000Z'),
      deposit: { toString: () => '4500' },
      depositEntered: true,
      landlord: { name: 'Daniel Lim' },
      tenant: { name: 'Chloe Ng' },
      agent: { name: 'Rachel Tan', branding: null },
      agency: null,
      cddCases: [],
      property: {
        line1: '12 Marina View',
        unit: '#18-04',
        postalCode: '018961',
        country: 'SG',
        floorPlans: [],
      },
    },
    rooms: [],
    signatures: [],
    assessments: [],
    addenda: [],
    ...overrides,
  }
}

describe('signedReport viewerRole & shareToken contract', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('exposes viewerRole AGENT, isAgent true, shareToken, and shareUrl to an authorized agent', async () => {
    findFirstMock.mockResolvedValueOnce(makeInspectionRow())

    const report = await signedReport('insp_1', 'agent_1')

    expect(report.viewerRole).toBe('AGENT')
    expect(report.isAgent).toBe(true)
    expect(report.shareToken).toBe('tok_secret_share_123')
    expect(report.shareUrl).toBe('https://my.kivilo.app/reports/tok_secret_share_123')
  })

  it('returns null shareToken and shareUrl for an agent when the report has no active shareToken', async () => {
    findFirstMock.mockResolvedValueOnce(makeInspectionRow({ shareToken: null }))

    const report = await signedReport('insp_1', 'agent_1')

    expect(report.viewerRole).toBe('AGENT')
    expect(report.isAgent).toBe(true)
    expect(report.shareToken).toBeNull()
    expect(report.shareUrl).toBeNull()
  })

  it('never exposes shareToken or shareUrl to the landlord', async () => {
    findFirstMock.mockResolvedValueOnce(makeInspectionRow())

    const report = await signedReport('insp_1', 'landlord_1')

    expect(report.viewerRole).toBe('LANDLORD')
    expect(report.isAgent).toBe(false)
    expect(report.shareToken).toBeNull()
    expect(report.shareUrl).toBeNull()
  })

  it('never exposes shareToken or shareUrl to the tenant', async () => {
    findFirstMock.mockResolvedValueOnce(makeInspectionRow())

    const report = await signedReport('insp_1', 'tenant_1')

    expect(report.viewerRole).toBe('TENANT')
    expect(report.isAgent).toBe(false)
    expect(report.shareToken).toBeNull()
    expect(report.shareUrl).toBeNull()
  })

  it('verifiedParties matches completed CDD cases by both clientRole and clientId when parties are supplied', () => {
    const landlordAt = new Date('2026-12-01T08:00:00.000Z')
    const strangerAt = new Date('2026-12-02T08:00:00.000Z')
    const cases = [
      { clientId: 'landlord_1', clientRole: 'LANDLORD' as const, completedAt: landlordAt },
      { clientId: 'different_person', clientRole: 'TENANT' as const, completedAt: strangerAt },
    ]
    const matched = verifiedParties(cases, { landlordId: 'landlord_1', tenantId: 'tenant_1' })
    expect(matched.landlord).toEqual(landlordAt)
    expect(matched.tenant).toBeNull()
  })
})
