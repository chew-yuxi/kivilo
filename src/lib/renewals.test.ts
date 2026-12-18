import { afterEach, describe, expect, it, vi } from 'vitest'

const txInspectionCreateMock = vi.fn()
const txTenancyCreateMock = vi.fn()
const txFindUniqueOrThrowMock = vi.fn()
const txStakeholderFindUniqueOrThrowMock = vi.fn()
const mockRecordEvent = vi.fn()

vi.mock('@/lib/db', () => ({
  db: {
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        tenancy: {
          findUniqueOrThrow: (...args: unknown[]) => txFindUniqueOrThrowMock(...args),
          create: (...args: unknown[]) => txTenancyCreateMock(...args),
        },
        stakeholder: { findUniqueOrThrow: (...args: unknown[]) => txStakeholderFindUniqueOrThrowMock(...args) },
        inspection: { create: (...args: unknown[]) => txInspectionCreateMock(...args) },
      }),
    ),
  },
}))

vi.mock('@/lib/auth', () => ({
  requireAgent: vi.fn(async () => ({ id: 'agent-1', name: 'Agent', email: 'a@example.com' })),
  authorizeAgentTenancy: vi.fn(async () => undefined),
  authorizeLeadTenancy: vi.fn(async () => undefined),
}))

vi.mock('@/lib/agency', () => ({
  lockAgencyTenancy: vi.fn(async () => undefined),
}))

vi.mock('@/lib/plan', () => ({
  assertCanAddProperty: vi.fn(async () => undefined),
}))

vi.mock('@/lib/starter-rooms', () => ({
  createStarterRooms: vi.fn(async () => undefined),
}))

vi.mock('@/lib/property-history', () => ({
  recordEvent: (...args: unknown[]) => mockRecordEvent(...args),
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

import { renewalDueAt } from './renewals'
import { renewalReminderEmail } from './email'
import { createRenewal } from './renewal-actions'

describe('renewal reminder timing', () => {
  it.each([
    ['2027-01-17', '2026-10-17'],
    ['2027-05-31', '2027-02-28'],
    ['2028-05-31', '2028-02-29'],
    ['2027-03-31', '2026-12-31'],
    ['2027-07-31', '2027-04-30'],
  ])('reminds three calendar months before %s on %s', (end, due) => {
    expect(renewalDueAt(new Date(end)).toISOString()).toBe(`${due}T00:00:00.000Z`)
  })

  it('uses renewal wording in the email and carries no report credential', () => {
    const { subject, text } = renewalReminderEmail({ title: 'Renewal due', body: 'Unit 12 ends 2027-01-17.' })
    expect(subject).toBe('Renewal due')
    expect(text).toContain('start the renewal')
    expect(text).not.toContain('maintenance')
    expect(text).not.toContain('/reports/')
  })
})

describe('createRenewal blank amounts handling', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  function seedSource() {
    txFindUniqueOrThrowMock.mockResolvedValue({
      id: 'ten-1',
      propertyId: 'prop-1',
      landlordId: 'll-1',
      tenantId: 'tn-1',
      agentId: 'agent-1',
      agencyId: null,
      endDate: new Date('2026-12-31T00:00:00Z'),
      minorRepairCap: null,
      agentMayAgreeCosts: false,
      renewedAs: null,
      inspections: [{ fullyFurnished: true, furnishingLevel: 'FULLY_FURNISHED' }],
      collaborators: [],
    })
    txInspectionCreateMock.mockResolvedValue({
      id: 'insp-renewal-1',
      furnishingLevel: 'FULLY_FURNISHED',
    })
  }

  it('allows blank monthlyRent and deposit when preservesBlankAmounts is true', async () => {
    seedSource()
    const id = await createRenewal('ten-1', {
      startDate: '2027-01-01',
      endDate: '2028-01-01',
      monthlyRent: '',
      deposit: '',
      preservesBlankAmounts: true,
    })
    expect(id).toBe('insp-renewal-1')
    expect(txInspectionCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenancy: {
            create: expect.objectContaining({
              isRenewal: true,
              monthlyRent: '0',
              deposit: '0',
              monthlyRentEntered: false,
              depositEntered: false,
            }),
          },
        }),
      }),
    )
  })

  it('rejects blank monthlyRent and deposit when preservesBlankAmounts is not true', async () => {
    seedSource()
    await expect(
      createRenewal('ten-1', {
        startDate: '2027-01-01',
        endDate: '2028-01-01',
        monthlyRent: '',
        deposit: '',
      }),
    ).rejects.toThrow()
  })

  it('creates a renewed ongoing tenancy without a check-in inspection when mode is ONGOING', async () => {
    txFindUniqueOrThrowMock.mockResolvedValue({
      id: 'ten-1',
      propertyId: 'prop-1',
      landlordId: 'll-1',
      tenantId: 'tn-1',
      agentId: 'agent-1',
      agencyId: null,
      endDate: new Date('2026-12-31T00:00:00Z'),
      monthlyRent: '3500',
      deposit: '7000',
      monthlyRentEntered: true,
      depositEntered: true,
      minorRepairCap: '150',
      agentMayAgreeCosts: true,
      renewedAs: null,
      inspections: [],
      collaborators: [{ stakeholderId: 'collab-1' }],
    })
    txTenancyCreateMock.mockResolvedValue({ id: 'ten-renewal-2' })

    const res = await createRenewal('ten-1', {
      mode: 'ONGOING',
      startDate: '2027-01-01',
      endDate: '2028-12-31',
      keepCollaborators: true,
    })

    expect(res).toEqual({ tenancyId: 'ten-renewal-2', inspectionId: null })
    expect(txInspectionCreateMock).not.toHaveBeenCalled()
    expect(txTenancyCreateMock).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        renewedFromId: 'ten-1',
        isRenewal: true,
        landlordId: 'll-1',
        tenantId: 'tn-1',
        monthlyRent: '3500',
        deposit: '7000',
        collaborators: {
          create: [{ stakeholderId: 'collab-1', grantedById: 'agent-1' }],
        },
      }),
    }))
    expect(mockRecordEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        propertyId: 'prop-1',
        tenancyId: 'ten-renewal-2',
        inspectionId: null,
        kind: 'TENANCY_RENEWED',
      }),
    )
  })
})
