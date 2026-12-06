import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockFindUniqueProperty,
  mockFindFirstProperty,
  mockUpdateProperty,
  mockFindManyTenancy,
  mockFindFirstTenancy,
  mockCountInspection,
  mockFindFirstAccountDeletion,
  mockQueryRaw,
  mockRecordEvent,
} = vi.hoisted(() => ({
  mockFindUniqueProperty: vi.fn(),
  mockFindFirstProperty: vi.fn(),
  mockUpdateProperty: vi.fn(),
  mockFindManyTenancy: vi.fn(),
  mockFindFirstTenancy: vi.fn(),
  mockCountInspection: vi.fn(),
  mockFindFirstAccountDeletion: vi.fn(),
  mockQueryRaw: vi.fn(),
  mockRecordEvent: vi.fn(),
}))

const mockTx = {
  property: {
    findUnique: mockFindUniqueProperty,
    findFirst: mockFindFirstProperty,
    update: mockUpdateProperty,
  },
  tenancy: {
    findMany: mockFindManyTenancy,
    findFirst: mockFindFirstTenancy,
  },
  inspection: {
    count: mockCountInspection,
  },
  accountDeletionRequest: {
    findFirst: mockFindFirstAccountDeletion,
  },
  $queryRaw: mockQueryRaw,
}

vi.mock('@/lib/db', () => ({
  db: {
    $transaction: vi.fn(async (callback: (tx: typeof mockTx) => unknown) => callback(mockTx)),
  },
}))

vi.mock('@/lib/property-history', async () => {
  const actual = await vi.importActual<typeof import('@/lib/property-history')>('@/lib/property-history')
  return {
    ...actual,
    recordEvent: mockRecordEvent,
  }
})

import { updatePropertyDetails } from '@/lib/properties'

const baseProperty = {
  id: 'prop-1',
  line1: '10 Marina Way',
  unit: '#05-01',
  postalCode: '018983',
  type: 'PRIVATE_NON_LANDED' as const,
  country: 'SG' as const,
  agencyId: null as string | null,
  bedrooms: 2,
  bathrooms: 2,
  areaSqft: 900,
  trashedAt: null as Date | null,
}

describe('updatePropertyDetails', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockFindManyTenancy.mockResolvedValue([])
    mockFindFirstAccountDeletion.mockResolvedValue(null)
    mockQueryRaw.mockResolvedValue([])
    mockCountInspection.mockResolvedValue(0)
    mockFindFirstTenancy.mockResolvedValue(null)
    mockFindFirstProperty.mockResolvedValue({ id: 'prop-1' })
    mockFindUniqueProperty
      .mockResolvedValueOnce({ agencyId: null })
      .mockResolvedValueOnce({ ...baseProperty })
    mockUpdateProperty.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      ...baseProperty,
      ...data,
    }))
  })

  it('updates a pre-lease property and records PROPERTY_DETAILS_CHANGED', async () => {
    const updated = await updatePropertyDetails('prop-1', 'agent-1', {
      line1: '12 Marina Way',
      unit: '#08-02',
      postalCode: '018984',
      propertyType: 'HDB',
      bedrooms: 3,
      bathrooms: 2,
      areaSqft: 1100,
    })

    expect(updated).toMatchObject({
      id: 'prop-1',
      address: '#08-02, 12 Marina Way, Singapore 018984',
      line1: '12 Marina Way',
      unit: '#08-02',
      postalCode: '018984',
      propertyType: 'HDB',
      bedrooms: 3,
      bathrooms: 2,
      areaSqft: 1100,
    })
    expect(mockUpdateProperty).toHaveBeenCalledTimes(1)
    expect(mockRecordEvent).toHaveBeenCalledWith(
      mockTx,
      expect.objectContaining({
        propertyId: 'prop-1',
        tenancyId: null,
        inspectionId: null,
        actorId: 'agent-1',
        kind: 'PROPERTY_DETAILS_CHANGED',
        summary: 'changed the property details',
      }),
    )
  })

  it('updates a property with an active draft tenancy when actor acts as agent', async () => {
    mockFindUniqueProperty.mockReset()
    mockFindUniqueProperty
      .mockResolvedValueOnce({ agencyId: 'agency-1' })
      .mockResolvedValueOnce({ ...baseProperty, agencyId: 'agency-1' })
    mockFindManyTenancy.mockResolvedValue([{ agencyId: 'agency-2' }])
    mockFindFirstTenancy
      .mockResolvedValueOnce({ id: 'tenancy-2' })
      .mockResolvedValueOnce({ id: 'tenancy-2' })
    mockFindFirstProperty.mockResolvedValue(null)

    const updated = await updatePropertyDetails('prop-1', 'agent-1', {
      line1: '14 Marina Way',
      unit: '',
      postalCode: '018985',
      propertyType: 'PRIVATE_NON_LANDED',
    })

    expect(updated.unit).toBeNull()
    expect(updated.address).toBe('14 Marina Way, Singapore 018985')
    expect(mockQueryRaw).toHaveBeenCalledTimes(5)
    expect(mockRecordEvent).toHaveBeenCalledTimes(1)
  })

  it('refuses unauthorized actors and trashed properties with Property not found', async () => {
    mockFindFirstProperty.mockResolvedValue(null)
    await expect(
      updatePropertyDetails('prop-1', 'stranger', {
        line1: '14 Marina Way',
        postalCode: '018985',
        propertyType: 'PRIVATE_NON_LANDED',
      }),
    ).rejects.toThrow('Property not found')

    mockFindUniqueProperty.mockReset()
    mockFindUniqueProperty
      .mockResolvedValueOnce({ agencyId: null })
      .mockResolvedValueOnce({ ...baseProperty, trashedAt: new Date() })
    await expect(
      updatePropertyDetails('prop-1', 'agent-1', {
        line1: '14 Marina Way',
        postalCode: '018985',
        propertyType: 'PRIVATE_NON_LANDED',
      }),
    ).rejects.toThrow('Property not found')

    mockFindUniqueProperty.mockReset()
    mockFindUniqueProperty
      .mockResolvedValueOnce({ agencyId: null })
      .mockResolvedValueOnce({ ...baseProperty, agencyId: 'agency-moved' })
    await expect(
      updatePropertyDetails('prop-1', 'agent-1', {
        line1: '14 Marina Way',
        postalCode: '018985',
        propertyType: 'PRIVATE_NON_LANDED',
      }),
    ).rejects.toThrow('Property not found')
  })

  it('refuses edits after a report is sent for signature', async () => {
    mockCountInspection.mockResolvedValue(1)
    await expect(
      updatePropertyDetails('prop-1', 'agent-1', {
        line1: '14 Marina Way',
        postalCode: '018985',
        propertyType: 'PRIVATE_NON_LANDED',
      }),
    ).rejects.toThrow('Property details are fixed after a report is sent for signature')
    expect(mockUpdateProperty).not.toHaveBeenCalled()
  })

  it('enforces Malaysian property types and 5-digit postcodes', async () => {
    mockFindUniqueProperty.mockReset()
    mockFindUniqueProperty
      .mockResolvedValueOnce({ agencyId: null })
      .mockResolvedValueOnce({ ...baseProperty, country: 'MY', postalCode: '50450' })
    await expect(
      updatePropertyDetails('prop-1', 'agent-1', {
        line1: '14 Jalan Ampang',
        postalCode: '50450',
        propertyType: 'HDB',
      }),
    ).rejects.toThrow('That property type is not offered in Malaysia')

    mockFindUniqueProperty.mockReset()
    mockFindUniqueProperty
      .mockResolvedValueOnce({ agencyId: null })
      .mockResolvedValueOnce({ ...baseProperty, country: 'MY', postalCode: '50450' })
    await expect(
      updatePropertyDetails('prop-1', 'agent-1', {
        line1: '14 Jalan Ampang',
        postalCode: '1234',
        propertyType: 'PRIVATE_NON_LANDED',
      }),
    ).rejects.toThrow('A Malaysian postcode has 5 digits')
  })

  it('skips DB update and history event when nothing changed', async () => {
    const result = await updatePropertyDetails('prop-1', 'agent-1', {
      line1: baseProperty.line1,
      unit: baseProperty.unit,
      postalCode: baseProperty.postalCode,
      propertyType: baseProperty.type,
      bedrooms: baseProperty.bedrooms,
      bathrooms: baseProperty.bathrooms,
      areaSqft: baseProperty.areaSqft,
    })

    expect(result.address).toBe('#05-01, 10 Marina Way, Singapore 018983')
    expect(mockUpdateProperty).not.toHaveBeenCalled()
    expect(mockRecordEvent).not.toHaveBeenCalled()
  })
})
