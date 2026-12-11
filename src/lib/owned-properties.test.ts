import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockFindManyProperty,
  mockFindFirstProperty,
  mockFindFirstTenancy,
  mockFindFirstGrant,
  mockFindFirstMembership,
  mockCreateDownloadUrl,
} = vi.hoisted(() => ({
  mockFindManyProperty: vi.fn(),
  mockFindFirstProperty: vi.fn(),
  mockFindFirstTenancy: vi.fn(),
  mockFindFirstGrant: vi.fn(),
  mockFindFirstMembership: vi.fn(),
  mockCreateDownloadUrl: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  db: {
    property: {
      findMany: mockFindManyProperty,
      findFirst: mockFindFirstProperty,
    },
    tenancy: { findFirst: mockFindFirstTenancy },
    inspectionAccessGrant: { findFirst: mockFindFirstGrant },
    agencyMembership: { findFirst: mockFindFirstMembership },
  },
}))

vi.mock('@/lib/storage', () => ({
  createDownloadUrl: mockCreateDownloadUrl,
}))

import { homeContexts } from '@/lib/home-tasks'
import { listOwnedProperties } from '@/lib/owned-properties'

describe('listOwnedProperties and pre-lease homeContexts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockFindFirstProperty.mockResolvedValue(null)
    mockFindFirstTenancy.mockResolvedValue(null)
    mockFindFirstGrant.mockResolvedValue(null)
    mockFindFirstMembership.mockResolvedValue(null)
    mockCreateDownloadUrl.mockImplementation(async (path: string) => `https://signed.example/${path}`)
  })

  it('scopes owned properties to Property.landlordId with no landlord tenancy and prefers staged cover photos', async () => {
    mockFindManyProperty.mockResolvedValueOnce([
      {
        id: 'prop-1',
        line1: '18 Cairnhill Circle',
        unit: '#04-02',
        postalCode: '229767',
        country: 'SG',
        type: 'PRIVATE_NON_LANDED',
        bedrooms: 3,
        bathrooms: 2,
        areaSqft: 1200,
        archivedAt: null,
        trashedAt: null,
        createdBy: { name: 'Sarah Lim' },
        agency: { name: 'Cairnhill Realty' },
        _count: { marketingAssets: 2, floorPlans: 1 },
        marketingAssets: [
          { variant: 'ORIGINAL', storagePath: 'raw.jpg', posterPath: null },
          { variant: 'STAGED', storagePath: 'staged.jpg', posterPath: 'staged-poster.jpg' },
        ],
        listing: {
          slug: '18-cairnhill',
          published: true,
          _count: { events: 14, enquiries: 3 },
        },
      },
    ])

    const rows = await listOwnedProperties('landlord-1')

    expect(mockFindManyProperty).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        landlordId: 'landlord-1',
        trashedAt: null,
        tenancies: { none: { landlordId: 'landlord-1' } },
      },
    }))
    expect(rows).toEqual([
      {
        id: 'prop-1',
        address: '#04-02, 18 Cairnhill Circle, Singapore 229767',
        country: 'SG',
        propertyType: 'PRIVATE_NON_LANDED',
        state: 'ACTIVE',
        bedrooms: 3,
        bathrooms: 2,
        areaSqft: 1200,
        agentName: 'Sarah Lim',
        agencyName: 'Cairnhill Realty',
        coverUrl: 'https://signed.example/staged-poster.jpg',
        marketingPhotoCount: 2,
        floorPlanCount: 1,
        listingSlug: '18-cairnhill',
        listingPublished: true,
        listingViews: 14,
        listingEnquiries: 3,
      },
    ])
  })

  it('marks landlord context true when actor owns a pre-lease Property even with zero tenancies', async () => {
    mockFindFirstProperty
      .mockResolvedValueOnce(null) // standalonePropertyScope
      .mockResolvedValueOnce(null) // a manageable property in Recently deleted
      .mockResolvedValueOnce({ id: 'prop-owned-prelease' }) // Property.landlordId

    const contexts = await homeContexts('landlord-only')

    expect(contexts).toEqual({ work: false, landlord: true, tenant: false })
  })
})
