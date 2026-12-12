import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockFindUniqueProperty,
  mockFindFirstProperty,
  mockCreateProperty,
  mockUpdateProperty,
  mockCountProperty,
  mockFindManyTenancy,
  mockFindFirstTenancy,
  mockCountTenancy,
  mockCountInspection,
  mockFindUniqueStakeholder,
  mockCreateStakeholder,
  mockUpdateStakeholder,
  mockFindUniqueActorStakeholder,
  mockFindFirstMembership,
  mockFindFirstAccountDeletion,
  mockQueryRaw,
  mockRecordEvent,
  mockFindFirstPropertyEvent,
  mockCreatePropertyEvent,
  mockSendLandlordInvite,
  mockSendTenantInvite,
} = vi.hoisted(() => ({
  mockFindUniqueProperty: vi.fn(),
  mockFindFirstProperty: vi.fn(),
  mockCreateProperty: vi.fn(),
  mockUpdateProperty: vi.fn(),
  mockCountProperty: vi.fn(),
  mockFindManyTenancy: vi.fn(),
  mockFindFirstTenancy: vi.fn(),
  mockCountTenancy: vi.fn(),
  mockCountInspection: vi.fn(),
  mockFindUniqueStakeholder: vi.fn(),
  mockCreateStakeholder: vi.fn(),
  mockUpdateStakeholder: vi.fn(),
  mockFindUniqueActorStakeholder: vi.fn(),
  mockFindFirstMembership: vi.fn(),
  mockFindFirstAccountDeletion: vi.fn(),
  mockQueryRaw: vi.fn(),
  mockRecordEvent: vi.fn(),
  mockFindFirstPropertyEvent: vi.fn(),
  mockCreatePropertyEvent: vi.fn(),
  mockSendLandlordInvite: vi.fn(),
  mockSendTenantInvite: vi.fn(),
}))

const mockTx = {
  property: {
    findUnique: mockFindUniqueProperty,
    findFirst: mockFindFirstProperty,
    create: mockCreateProperty,
    update: mockUpdateProperty,
    count: mockCountProperty,
  },
  tenancy: {
    findMany: mockFindManyTenancy,
    findFirst: mockFindFirstTenancy,
    count: mockCountTenancy,
  },
  inspection: {
    count: mockCountInspection,
  },
  stakeholder: {
    findUnique: mockFindUniqueStakeholder,
    create: mockCreateStakeholder,
    update: mockUpdateStakeholder,
  },
  agencyMembership: {
    findFirst: mockFindFirstMembership,
    findMany: vi.fn(async () => []),
  },
  subscription: {
    findUnique: vi.fn(async () => null),
  },
  accountDeletionRequest: {
    findFirst: mockFindFirstAccountDeletion,
  },
  $queryRaw: mockQueryRaw,
}

vi.mock('@/lib/db', () => ({
  db: {
    stakeholder: {
      findUnique: mockFindUniqueActorStakeholder,
    },
    accountDeletionRequest: {
      findFirst: mockFindFirstAccountDeletion,
    },
    property: {
      findFirst: mockFindFirstProperty,
    },
    propertyEvent: {
      findFirst: mockFindFirstPropertyEvent,
      create: mockCreatePropertyEvent,
    },
    $transaction: vi.fn(async (callback: (tx: typeof mockTx) => unknown) => callback(mockTx)),
  },
}))

vi.mock('@/lib/email', () => ({
  sendLandlordInvite: mockSendLandlordInvite,
  sendTenantInvite: mockSendTenantInvite,
}))

vi.mock('@/lib/property-history', async () => {
  const actual = await vi.importActual<typeof import('@/lib/property-history')>('@/lib/property-history')
  return {
    ...actual,
    recordEvent: mockRecordEvent,
  }
})

import {
  createStandaloneProperty,
  invitePropertyLandlord,
  invitePropertyTenant,
  updatePropertyDetails,
} from '@/lib/properties'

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
    mockFindUniqueActorStakeholder.mockResolvedValue({ id: 'agent-1', teamId: null, country: 'SG' })
    mockFindFirstMembership.mockResolvedValue(null)
    mockFindUniqueStakeholder.mockResolvedValue(null)
    mockCreateStakeholder.mockResolvedValue({ id: 'landlord-new', name: 'Owner Tan', email: 'owner@example.com' })
    mockUpdateStakeholder.mockResolvedValue({ id: 'landlord-1', name: 'Updated Owner', email: null })
    mockCountTenancy.mockResolvedValue(0)
    mockCountProperty.mockResolvedValue(1)
    mockQueryRaw.mockResolvedValue([])
    mockCountInspection.mockResolvedValue(0)
    mockFindFirstTenancy.mockResolvedValue(null)
    mockFindFirstProperty.mockResolvedValue({ id: 'prop-1' })
    mockFindUniqueProperty
      .mockResolvedValueOnce({ agencyId: null })
      .mockResolvedValueOnce({ ...baseProperty, landlordId: null, landlord: null })
    mockCreateProperty.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'prop-new',
      ...data,
      landlord: data.landlordId ? { id: data.landlordId, name: 'Owner Tan', email: 'owner@example.com' } : null,
    }))
    mockUpdateProperty.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      ...baseProperty,
      landlordId: null,
      landlord: null,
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

  it('sets, edits, clears, and freezes pre-lease landlord assignment cleanly', async () => {
    // Setting a new landlord updates Property.landlordId and records diff.
    mockUpdateProperty.mockResolvedValueOnce({
      ...baseProperty,
      landlordId: 'landlord-new',
      landlord: { id: 'landlord-new', name: 'Owner Tan', email: 'owner@example.com', authUserId: null },
    })
    const setResult = await updatePropertyDetails('prop-1', 'agent-1', {
      line1: baseProperty.line1,
      unit: baseProperty.unit,
      postalCode: baseProperty.postalCode,
      propertyType: baseProperty.type,
      bedrooms: baseProperty.bedrooms,
      bathrooms: baseProperty.bathrooms,
      areaSqft: baseProperty.areaSqft,
      landlordName: 'Owner Tan',
      landlordEmail: 'Owner@Example.com',
    })
    expect(mockCreateStakeholder).toHaveBeenCalledWith({
      data: { name: 'Owner Tan', email: 'owner@example.com' },
    })
    expect(mockUpdateProperty).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ landlordId: 'landlord-new' }),
    }))
    expect(setResult.landlordId).toBe('landlord-new')
    expect(setResult.landlordEmail).toBe('owner@example.com')

    // Clearing the pre-lease landlord sets Property.landlordId to null.
    mockFindUniqueProperty.mockReset()
    mockFindUniqueProperty
      .mockResolvedValueOnce({ agencyId: null })
      .mockResolvedValueOnce({
        ...baseProperty,
        landlordId: 'landlord-1',
        landlord: { id: 'landlord-1', name: 'Owner Tan', email: 'owner@example.com', authUserId: null },
      })
    mockUpdateProperty.mockResolvedValueOnce({
      ...baseProperty,
      landlordId: null,
      landlord: null,
    })
    const cleared = await updatePropertyDetails('prop-1', 'agent-1', {
      line1: baseProperty.line1,
      unit: baseProperty.unit,
      postalCode: baseProperty.postalCode,
      propertyType: baseProperty.type,
      bedrooms: baseProperty.bedrooms,
      bathrooms: baseProperty.bathrooms,
      areaSqft: baseProperty.areaSqft,
      landlordName: '',
      landlordEmail: '',
    })
    expect(cleared.landlordId).toBeNull()

    // Once a tenancy exists, landlord edits on property details are ignored.
    mockFindUniqueProperty.mockReset()
    mockFindUniqueProperty
      .mockResolvedValueOnce({ agencyId: null })
      .mockResolvedValueOnce({
        ...baseProperty,
        landlordId: 'landlord-1',
        landlord: { id: 'landlord-1', name: 'Owner Tan', email: 'owner@example.com', authUserId: null },
      })
    mockFindFirstTenancy
      .mockReset()
      .mockResolvedValueOnce({ id: 'tenancy-1' })
      .mockResolvedValueOnce({ id: 'tenancy-1' })
    mockUpdateProperty.mockClear()
    const locked = await updatePropertyDetails('prop-1', 'agent-1', {
      line1: baseProperty.line1,
      unit: baseProperty.unit,
      postalCode: baseProperty.postalCode,
      propertyType: baseProperty.type,
      bedrooms: baseProperty.bedrooms,
      bathrooms: baseProperty.bathrooms,
      areaSqft: baseProperty.areaSqft,
      landlordName: 'Another Owner',
      landlordEmail: 'other@example.com',
    })
    expect(locked.landlordId).toBe('landlord-1')
    expect(mockUpdateProperty).not.toHaveBeenCalled()
  })
})

describe('createStandaloneProperty with pre-lease landlord', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockFindFirstAccountDeletion.mockResolvedValue(null)
    mockFindUniqueActorStakeholder.mockResolvedValue({ id: 'agent-1', teamId: null, country: 'SG' })
    mockFindUniqueStakeholder.mockResolvedValue(null)
    mockCreateStakeholder.mockResolvedValue({ id: 'landlord-new', name: 'Owner Lim', email: 'owner@example.com' })
    mockCreateProperty.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'prop-new',
      ...data,
      landlord: data.landlordId ? { id: data.landlordId, name: 'Owner Lim', email: 'owner@example.com' } : null,
    }))
  })

  it('creates a property with a new landlord and returns landlord fields', async () => {
    const created = await createStandaloneProperty('agent-1', {
      line1: '15 Orchard Turn',
      postalCode: '238801',
      propertyType: 'PRIVATE_NON_LANDED',
      landlordName: 'Owner Lim',
      landlordEmail: 'OWNER@example.com',
    })

    expect(mockCreateStakeholder).toHaveBeenCalledWith({
      data: { name: 'Owner Lim', email: 'owner@example.com' },
    })
    expect(created).toMatchObject({
      id: 'prop-new',
      landlordId: 'landlord-new',
      landlordName: 'Owner Lim',
      landlordEmail: 'owner@example.com',
    })
  })

  it('reuses an existing stakeholder by email even when a different display name is entered', async () => {
    mockFindUniqueStakeholder.mockResolvedValueOnce({
      id: 'existing-landlord',
      name: 'Alice Tan',
      email: 'alice@example.com',
    })
    mockCreateProperty.mockImplementationOnce(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'prop-new',
      ...data,
      landlord: { id: 'existing-landlord', name: 'Alice Tan', email: 'alice@example.com' },
    }))

    const created = await createStandaloneProperty('agent-1', {
      line1: '20 Cairnhill Road',
      postalCode: '229653',
      propertyType: 'PRIVATE_NON_LANDED',
      landlordName: 'A. Tan',
      landlordEmail: 'alice@example.com',
    })

    expect(mockCreateStakeholder).not.toHaveBeenCalled()
    expect(created.landlordId).toBe('existing-landlord')
    expect(created.landlordName).toBe('Alice Tan')
  })
})

describe('invitePropertyLandlord', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockFindFirstAccountDeletion.mockResolvedValue(null)
    mockFindUniqueActorStakeholder.mockResolvedValue({ name: 'Sarah Lim' })
    mockFindFirstPropertyEvent.mockResolvedValue(null)
    mockSendLandlordInvite.mockResolvedValue(undefined)
    mockCreatePropertyEvent.mockResolvedValue({
      createdAt: new Date('2026-12-08T10:00:00.000Z'),
    })
  })

  it('sends an invite email for a pre-lease landlord and records LANDLORD_INVITED', async () => {
    mockFindFirstProperty.mockResolvedValue({
      id: 'prop-1',
      line1: '18 Cairnhill Circle',
      unit: '#08-01',
      postalCode: '229767',
      country: 'SG',
      agency: { name: 'Cairnhill Realty' },
      landlord: { id: 'landlord-1', name: 'Owner Tan', email: 'owner@example.com' },
      tenancies: [],
    })

    const result = await invitePropertyLandlord('prop-1', 'agent-1')

    expect(mockSendLandlordInvite).toHaveBeenCalledWith(
      'owner@example.com',
      {
        landlordName: 'Owner Tan',
        agentName: 'Sarah Lim',
        agencyName: 'Cairnhill Realty',
        address: '#08-01, 18 Cairnhill Circle, Singapore 229767',
        email: 'owner@example.com',
      },
      expect.stringMatching(/^landlord-invite-prop-1-\d+$/),
    )
    expect(mockCreatePropertyEvent).toHaveBeenCalledWith({
      data: {
        propertyId: 'prop-1',
        tenancyId: null,
        inspectionId: null,
        actorId: 'agent-1',
        actorName: 'Sarah Lim',
        kind: 'LANDLORD_INVITED',
        summary: 'sent a Kivilo invite to Owner Tan',
        detail: { email: 'owner@example.com' },
      },
      select: { createdAt: true },
    })
    expect(result).toEqual({
      sentTo: 'owner@example.com',
      invitedAt: '2026-12-08T10:00:00.000Z',
    })
  })

  it('prefers the latest visible tenancy landlord over the property fallback', async () => {
    mockFindFirstProperty.mockResolvedValue({
      id: 'prop-1',
      line1: '18 Cairnhill Circle',
      unit: null,
      postalCode: '229767',
      country: 'SG',
      agency: null,
      landlord: { id: 'old-landlord', name: 'Old Owner', email: 'old@example.com' },
      tenancies: [
        {
          id: 'tenancy-2',
          agency: { name: 'Cairnhill Realty' },
          landlord: { id: 'landlord-2', name: 'Current Owner', email: 'current@example.com' },
        },
      ],
    })

    const result = await invitePropertyLandlord('prop-1', 'agent-1')

    expect(result.sentTo).toBe('current@example.com')
    expect(mockCreatePropertyEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenancyId: 'tenancy-2',
          detail: { email: 'current@example.com' },
        }),
      }),
    )
  })

  it('refuses when the landlord has no email address', async () => {
    mockFindFirstProperty.mockResolvedValue({
      id: 'prop-1',
      line1: '18 Cairnhill Circle',
      unit: null,
      postalCode: '229767',
      country: 'SG',
      agency: null,
      landlord: { id: 'landlord-1', name: 'Owner Tan', email: null },
      tenancies: [],
    })

    await expect(invitePropertyLandlord('prop-1', 'agent-1')).rejects.toThrow(
      'Add the landlord email before sending an invite',
    )
    expect(mockSendLandlordInvite).not.toHaveBeenCalled()
  })

  it('enforces the 5-minute cooldown between invites', async () => {
    mockFindFirstProperty.mockResolvedValue({
      id: 'prop-1',
      line1: '18 Cairnhill Circle',
      unit: null,
      postalCode: '229767',
      country: 'SG',
      agency: null,
      landlord: { id: 'landlord-1', name: 'Owner Tan', email: 'owner@example.com' },
      tenancies: [],
    })
    mockFindFirstPropertyEvent.mockResolvedValue({ id: 'evt-recent' })

    await expect(invitePropertyLandlord('prop-1', 'agent-1')).rejects.toThrow(
      'An invite was just sent. Wait a few minutes before sending another.',
    )
    expect(mockSendLandlordInvite).not.toHaveBeenCalled()
  })

  it('refuses unauthorized actors with Property not found', async () => {
    mockFindFirstProperty.mockResolvedValue(null)

    await expect(invitePropertyLandlord('prop-1', 'stranger-1')).rejects.toThrow('Property not found')
    expect(mockSendLandlordInvite).not.toHaveBeenCalled()
  })
})

describe('invitePropertyTenant', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockFindFirstAccountDeletion.mockResolvedValue(null)
    mockFindUniqueActorStakeholder.mockResolvedValue({ name: 'Sarah Lim' })
    mockFindFirstPropertyEvent.mockResolvedValue(null)
    mockSendTenantInvite.mockResolvedValue(undefined)
    mockCreatePropertyEvent.mockResolvedValue({
      createdAt: new Date('2026-12-10T03:00:00.000Z'),
    })
  })

  it('sends an invite email to the newest tenancy tenant and records TENANT_INVITED', async () => {
    mockFindFirstProperty.mockResolvedValue({
      id: 'prop-1',
      line1: '18 Cairnhill Circle',
      unit: '#08-01',
      postalCode: '229767',
      country: 'SG',
      agency: { name: 'Cairnhill Realty' },
      landlord: null,
      tenancies: [
        {
          id: 'tenancy-1',
          agency: { name: 'Cairnhill Realty' },
          landlord: { id: 'landlord-1', name: 'Owner Tan', email: 'owner@example.com' },
          tenant: { id: 'tenant-1', name: 'Tenant Ng', email: 'tenant@example.com' },
        },
      ],
    })

    const result = await invitePropertyTenant('prop-1', 'agent-1')

    expect(mockSendTenantInvite).toHaveBeenCalledWith(
      'tenant@example.com',
      {
        tenantName: 'Tenant Ng',
        agentName: 'Sarah Lim',
        agencyName: 'Cairnhill Realty',
        address: '#08-01, 18 Cairnhill Circle, Singapore 229767',
        email: 'tenant@example.com',
      },
      expect.stringMatching(/^tenant-invite-prop-1-\d+$/),
    )
    expect(mockCreatePropertyEvent).toHaveBeenCalledWith({
      data: {
        propertyId: 'prop-1',
        tenancyId: 'tenancy-1',
        inspectionId: null,
        actorId: 'agent-1',
        actorName: 'Sarah Lim',
        kind: 'TENANT_INVITED',
        summary: 'sent a Kivilo invite to Tenant Ng',
        detail: { email: 'tenant@example.com' },
      },
      select: { createdAt: true },
    })
    expect(result).toEqual({
      sentTo: 'tenant@example.com',
      invitedAt: '2026-12-10T03:00:00.000Z',
    })
  })

  it('refuses when the tenant has no email address', async () => {
    mockFindFirstProperty.mockResolvedValue({
      id: 'prop-1',
      line1: '18 Cairnhill Circle',
      unit: null,
      postalCode: '229767',
      country: 'SG',
      agency: null,
      landlord: null,
      tenancies: [
        {
          id: 'tenancy-1',
          agency: null,
          landlord: { id: 'landlord-1', name: 'Owner Tan', email: 'owner@example.com' },
          tenant: { id: 'tenant-1', name: 'Tenant Ng', email: null },
        },
      ],
    })

    await expect(invitePropertyTenant('prop-1', 'agent-1')).rejects.toThrow(
      'Add the tenant email before sending an invite',
    )
    expect(mockSendTenantInvite).not.toHaveBeenCalled()
  })

  it('enforces the 5-minute cooldown between tenant invites', async () => {
    mockFindFirstProperty.mockResolvedValue({
      id: 'prop-1',
      line1: '18 Cairnhill Circle',
      unit: null,
      postalCode: '229767',
      country: 'SG',
      agency: null,
      landlord: null,
      tenancies: [
        {
          id: 'tenancy-1',
          agency: null,
          landlord: { id: 'landlord-1', name: 'Owner Tan', email: 'owner@example.com' },
          tenant: { id: 'tenant-1', name: 'Tenant Ng', email: 'tenant@example.com' },
        },
      ],
    })
    mockFindFirstPropertyEvent.mockResolvedValue({ id: 'evt-recent' })

    await expect(invitePropertyTenant('prop-1', 'agent-1')).rejects.toThrow(
      'An invite was just sent. Wait a few minutes before sending another.',
    )
    expect(mockSendTenantInvite).not.toHaveBeenCalled()
  })

  it('refuses pre-lease properties or unauthorized actors with Property not found', async () => {
    mockFindFirstProperty.mockResolvedValue({
      id: 'prop-pre',
      line1: '18 Cairnhill Circle',
      unit: null,
      postalCode: '229767',
      country: 'SG',
      agency: null,
      landlord: { id: 'landlord-1', name: 'Owner Tan', email: 'owner@example.com' },
      tenancies: [],
    })

    await expect(invitePropertyTenant('prop-pre', 'agent-1')).rejects.toThrow('Property not found')
    mockFindFirstProperty.mockResolvedValue(null)
    await expect(invitePropertyTenant('prop-1', 'stranger-1')).rejects.toThrow('Property not found')
    expect(mockSendTenantInvite).not.toHaveBeenCalled()
  })
})
