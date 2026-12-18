import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockCallOrder,
  mockFindFirstAccountDeletion,
  mockFindUniqueProperty,
  mockFindFirstProperty,
  mockUpdateProperty,
  mockFindUniqueStakeholder,
  mockCreateStakeholder,
  mockFindUniqueActor,
  mockCreateTenancy,
  mockFindFirstTenancy,
  mockFindManyAgencyMembership,
  mockCreateManyCollaborator,
  mockCreateAgencyActivity,
  mockCreateManyNotification,
  mockCreateInspection,
  mockQueryRaw,
  mockLockAgency,
  mockLockAgencyTenancy,
  mockRequireAgencyMembership,
  mockAssertCanAddProperty,
  mockCreateStarterRooms,
  mockCurrentState,
  mockRoomBaselines,
  mockRecordEvent,
  mockTenancyPlace,
  mockInspectionPlace,
} = vi.hoisted(() => ({
  mockCallOrder: [] as string[],
  mockFindFirstAccountDeletion: vi.fn(),
  mockFindUniqueProperty: vi.fn(),
  mockFindFirstProperty: vi.fn(),
  mockUpdateProperty: vi.fn(),
  mockFindUniqueStakeholder: vi.fn(),
  mockCreateStakeholder: vi.fn(),
  mockFindUniqueActor: vi.fn(),
  mockCreateTenancy: vi.fn(),
  mockFindFirstTenancy: vi.fn(),
  mockFindManyAgencyMembership: vi.fn(),
  mockCreateManyCollaborator: vi.fn(),
  mockCreateAgencyActivity: vi.fn(),
  mockCreateManyNotification: vi.fn(),
  mockCreateInspection: vi.fn(),
  mockQueryRaw: vi.fn(),
  mockLockAgency: vi.fn(),
  mockLockAgencyTenancy: vi.fn(),
  mockRequireAgencyMembership: vi.fn(),
  mockAssertCanAddProperty: vi.fn(),
  mockCreateStarterRooms: vi.fn(),
  mockCurrentState: vi.fn(),
  mockRoomBaselines: vi.fn(),
  mockRecordEvent: vi.fn(),
  mockTenancyPlace: vi.fn(),
  mockInspectionPlace: vi.fn(),
}))

const mockTx = {
  accountDeletionRequest: { findFirst: mockFindFirstAccountDeletion },
  property: {
    findUnique: mockFindUniqueProperty,
    findFirst: mockFindFirstProperty,
    update: mockUpdateProperty,
  },
  stakeholder: {
    findUnique: vi.fn((args: { where: { id?: string; email?: string } }) =>
      args.where.email ? mockFindUniqueStakeholder(args) : mockFindUniqueActor(args)),
    create: mockCreateStakeholder,
  },
  tenancy: {
    create: mockCreateTenancy,
    findFirst: mockFindFirstTenancy,
  },
  agencyMembership: { findMany: mockFindManyAgencyMembership },
  tenancyCollaborator: { createMany: mockCreateManyCollaborator },
  agencyActivity: { create: mockCreateAgencyActivity },
  notification: { createMany: mockCreateManyNotification },
  inspection: { create: mockCreateInspection },
  $queryRaw: mockQueryRaw,
}

vi.mock('@/lib/db', () => ({
  db: {
    $transaction: vi.fn(async (callback: (tx: typeof mockTx) => unknown) => callback(mockTx)),
  },
}))

vi.mock('@/lib/agency', () => ({
  lockAgency: mockLockAgency,
  lockAgencyTenancy: mockLockAgencyTenancy,
  requireAgencyMembership: mockRequireAgencyMembership,
}))

vi.mock('@/lib/plan', () => ({
  assertCanAddProperty: mockAssertCanAddProperty,
}))

vi.mock('@/lib/starter-rooms', () => ({
  createStarterRooms: mockCreateStarterRooms,
}))

vi.mock('@/lib/addenda', () => ({
  currentState: mockCurrentState,
}))

vi.mock('@/lib/check-in-reference', () => ({
  roomBaselines: mockRoomBaselines,
}))

vi.mock('@/lib/notification-recipients', () => ({
  activeNotificationRecipients: vi.fn(async (_tx: unknown, ids: string[]) => ids),
}))

vi.mock('@/lib/i18n', () => ({
  inRecipientLanguage: vi.fn(async (_tx: unknown, items: unknown[]) => items),
}))

vi.mock('@/lib/property-history', async () => {
  const actual = await vi.importActual<typeof import('@/lib/property-history')>('@/lib/property-history')
  return {
    ...actual,
    recordEvent: mockRecordEvent,
    tenancyPlace: mockTenancyPlace,
    inspectionPlace: mockInspectionPlace,
  }
})

import { createOngoingTenancy, startTenancyInspection } from '@/lib/tenancies'

describe('createOngoingTenancy', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockCallOrder.length = 0
    mockFindFirstAccountDeletion.mockResolvedValue(null)
    mockLockAgency.mockImplementation(async () => { mockCallOrder.push('lockAgency') })
    mockRequireAgencyMembership.mockImplementation(async () => { mockCallOrder.push('requireAgencyMembership') })
    mockQueryRaw.mockImplementation(async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const sql = strings.join('?')
      if (sql.includes('"Agency"') && sql.includes('FOR SHARE')) {
        mockCallOrder.push(`agencyShare:${String(values[0])}`)
      } else if (sql.includes('"Property"')) {
        mockCallOrder.push(`propertyLock:${String(values[0])}`)
      }
      return []
    })
    mockFindUniqueActor.mockResolvedValue({ id: 'agent-1', name: 'Agent Lee', teamId: null })
    mockFindUniqueProperty.mockResolvedValue({
      agencyId: null,
      tenancies: [],
    })
    mockFindFirstProperty.mockResolvedValue({
      id: 'prop-1',
      country: 'SG',
      line1: '10 Marina Way',
      unit: '#05-01',
      postalCode: '018983',
      agencyId: null,
      landlordId: 'landlord-pre',
      landlord: { id: 'landlord-pre', name: 'Owner Tan', email: 'owner@example.com' },
      tenancies: [],
    })
    mockFindUniqueStakeholder.mockResolvedValue(null)
    mockCreateStakeholder.mockResolvedValue({ id: 'tenant-new', name: 'Tenant Ng', email: 'tenant@example.com' })
    mockCreateTenancy.mockResolvedValue({
      id: 'tenancy-1',
      startDate: new Date('2026-01-01T00:00:00.000Z'),
      endDate: new Date('2027-12-31T00:00:00.000Z'),
    })
    mockTenancyPlace.mockResolvedValue({ propertyId: 'prop-1', tenancyId: 'tenancy-1', inspectionId: null })
  })

  it('reuses a pre-lease landlord when sameLandlord is true and creates the tenancy without reports', async () => {
    const result = await createOngoingTenancy('prop-1', 'agent-1', {
      sameLandlord: true,
      tenantName: 'Tenant Ng',
      tenantEmail: 'TENANT@example.com',
      startDate: '2026-01-01',
      endDate: '2027-12-31',
      preservesBlankAmounts: true,
    })

    expect(mockCreateTenancy).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        propertyId: 'prop-1',
        landlordId: 'landlord-pre',
        tenantId: 'tenant-new',
        agentId: 'agent-1',
        monthlyRentEntered: false,
        depositEntered: false,
      }),
    }))
    expect(mockUpdateProperty).not.toHaveBeenCalled()
    expect(mockCreateInspection).not.toHaveBeenCalled()
    expect(mockRecordEvent).toHaveBeenCalledWith(
      mockTx,
      expect.objectContaining({ kind: 'TENANCY_CREATED', tenancyId: 'tenancy-1' }),
    )
    expect(result).toMatchObject({
      id: 'tenancy-1',
      landlord: 'Owner Tan',
      tenant: 'Tenant Ng',
    })
  })

  it('syncs Property.landlordId when assigning a new landlord and locks legacy tenancy agency before property', async () => {
    mockFindUniqueProperty.mockResolvedValueOnce({
      agencyId: null,
      tenancies: [{ agencyId: 'agency-1' }],
    })
    mockFindFirstProperty.mockResolvedValueOnce({
      id: 'prop-1',
      country: 'SG',
      line1: '10 Marina Way',
      unit: '#05-01',
      postalCode: '018983',
      agencyId: null,
      landlordId: null,
      landlord: null,
      tenancies: [{ agencyId: 'agency-1', landlordId: 'landlord-old', landlord: { id: 'landlord-old', name: 'Old Owner', email: null } }],
    })
    mockCreateStakeholder
      .mockResolvedValueOnce({ id: 'landlord-new', name: 'New Owner', email: null })
      .mockResolvedValueOnce({ id: 'tenant-new', name: 'Tenant Ng', email: null })

    await createOngoingTenancy('prop-1', 'agent-1', {
      landlordName: 'New Owner',
      tenantName: 'Tenant Ng',
      startDate: '2026-01-01',
      endDate: '2027-12-31',
    })

    expect(mockCallOrder.indexOf('agencyShare:agency-1')).toBeGreaterThanOrEqual(0)
    expect(mockCallOrder.indexOf('agencyShare:agency-1')).toBeLessThan(mockCallOrder.indexOf('propertyLock:prop-1'))
    expect(mockLockAgency).not.toHaveBeenCalled()
    expect(mockUpdateProperty).toHaveBeenCalledWith({
      where: { id: 'prop-1' },
      data: { landlordId: 'landlord-new' },
    })
  })

  it('rejects invalid dates and identical landlord/tenant email addresses', async () => {
    await expect(createOngoingTenancy('prop-1', 'agent-1', {
      landlordName: 'Owner',
      tenantName: 'Tenant',
      startDate: '2027-01-01',
      endDate: '2026-12-31',
    })).rejects.toThrow('The tenancy must end after it starts')

    await expect(createOngoingTenancy('prop-1', 'agent-1', {
      landlordName: 'Owner',
      landlordEmail: 'same@example.com',
      tenantName: 'Tenant',
      tenantEmail: 'SAME@example.com',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
    })).rejects.toThrow('The landlord and tenant need different email addresses')
  })

  it('persists isRenewal on standalone ongoing renewal tenancies', async () => {
    const result = await createOngoingTenancy('prop-1', 'agent-1', {
      sameLandlord: true,
      tenantName: 'Tenant Ng',
      startDate: '2027-01-01',
      endDate: '2028-12-31',
      isRenewal: true,
    })
    expect(mockCreateTenancy).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        isRenewal: true,
      }),
    }))
    expect(result.isRenewal).toBe(true)
  })
})

describe('startTenancyInspection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockFindFirstAccountDeletion.mockResolvedValue(null)
    mockInspectionPlace.mockResolvedValue({ propertyId: 'prop-1', tenancyId: 'tenancy-1', inspectionId: 'insp-1' })
  })

  it('starts a DRAFT CHECK_IN on an ongoing tenancy using starter rooms', async () => {
    mockFindFirstTenancy.mockResolvedValueOnce({ id: 'tenancy-1', propertyId: 'prop-1', inspections: [] })
    mockCreateInspection.mockResolvedValueOnce({ id: 'insp-1' })

    const res = await startTenancyInspection('tenancy-1', 'agent-1', { kind: 'CHECK_IN' })

    expect(res).toEqual({ id: 'insp-1' })
    expect(mockCreateStarterRooms).toHaveBeenCalledWith(mockTx, 'insp-1', [], 'FULLY_FURNISHED', 'agent-1')
    expect(mockRecordEvent).toHaveBeenCalledWith(mockTx, expect.objectContaining({ kind: 'CHECK_IN_STARTED' }))
  })

  it('copies baseline from a completed CHECK_IN when starting CHECK_OUT, or creates standalone DRAFT CHECK_OUT', async () => {
    mockFindFirstTenancy.mockResolvedValueOnce({
      id: 'tenancy-1',
      propertyId: 'prop-1',
      inspections: [{
        id: 'ci-done',
        kind: 'CHECK_IN',
        status: 'COMPLETED',
        fullyFurnished: true,
        furnishingLevel: 'FULLY_FURNISHED',
      }],
    })
    mockCurrentState.mockResolvedValueOnce([
      {
        name: 'Living Room',
        lines: [{
          name: 'Sofa',
          category: 'FURNITURE',
          condition: 'GOOD',
          quantity: 1,
          notes: null,
          identifier: null,
          meterReading: null,
          propertyAssetId: null,
          key: 'line-1',
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
        }],
      },
    ])
    mockRoomBaselines.mockResolvedValueOnce([{ version: 1 }])
    mockCreateInspection.mockResolvedValueOnce({ id: 'co-from-ci' })

    const fromCheckIn = await startTenancyInspection('tenancy-1', 'agent-1', { kind: 'CHECK_OUT' })
    expect(fromCheckIn).toEqual({ id: 'co-from-ci' })
    expect(mockCreateInspection).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ kind: 'CHECK_OUT', baselineId: 'ci-done' }),
    }))

    mockCreateStarterRooms.mockClear()
    mockFindFirstTenancy.mockResolvedValueOnce({ id: 'tenancy-1', propertyId: 'prop-1', inspections: [] })
    mockCreateInspection.mockResolvedValueOnce({ id: 'co-standalone' })

    const standalone = await startTenancyInspection('tenancy-1', 'agent-1', { kind: 'CHECK_OUT' })
    expect(standalone).toEqual({ id: 'co-standalone' })
    expect(mockCreateStarterRooms).toHaveBeenCalledWith(mockTx, 'co-standalone', [], 'FULLY_FURNISHED', 'agent-1')
  })
})
