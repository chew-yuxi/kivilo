import { describe, expect, it, vi } from 'vitest'

const findFirstMock = vi.fn()
const findManyMock = vi.fn()
const groupByMock = vi.fn<(...args: unknown[]) => Promise<unknown[]>>(async () => [])
const stagingUsageMock = vi.fn()

vi.mock('@/lib/db', () => ({
  db: {
    propertyListing: {
      findFirst: (...args: unknown[]) => findFirstMock(...args),
    },
    property: {
      findMany: (...args: unknown[]) => findManyMock(...args),
    },
    marketingStagingJob: {
      groupBy: (...args: unknown[]) => groupByMock(...args),
    },
  },
}))

vi.mock('@/lib/marketing-media', () => ({
  marketingPropertyScope: vi.fn(() => ({})),
  stagingUsageForActor: (...args: unknown[]) => stagingUsageMock(...args),
}))

vi.mock('@/lib/storage', () => ({
  createDownloadUrls: vi.fn(async (paths: string[]) => new Map(paths.map((p) => [p, `https://cdn.test/${p}`]))),
}))

import { getPublicListing, getStudioOverview } from '@/lib/listings'

describe('public listing hero selection and studio root-shot counts', () => {
  it('picks one hero photo per root group preferring latest STAGED > ENHANCED > ORIGINAL in room order', async () => {
    findFirstMock.mockResolvedValue({
      id: 'listing-1',
      slug: 'scotts-1',
      title: 'Scotts Condo',
      listingType: 'RENT',
      askingPrice: 6800,
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 900,
      furnishing: 'FULLY_FURNISHED',
      availableFrom: null,
      description: 'Bright home',
      whatsappNumber: '+6590000000',
      agentName: 'Agent',
      agentCea: 'R012345A',
      agencyName: 'Agency',
      featuredAssetIds: [],
      property: {
        line1: '8 Scotts Road',
        unit: '#10-01',
        postalCode: '228238',
        type: 'PRIVATE_NON_LANDED',
        country: 'SG',
        marketingAssets: [
          {
            id: 'root-living',
            roomLabel: 'Living room',
            variant: 'ORIGINAL',
            sourceAssetId: null,
            storagePath: 'p/living-orig.jpg',
            posterPath: null,
            createdAt: new Date('2026-12-01T01:00:00Z'),
          },
          {
            id: 'root-bed',
            roomLabel: 'Bedroom',
            variant: 'ORIGINAL',
            sourceAssetId: null,
            storagePath: 'p/bed-orig.jpg',
            posterPath: null,
            createdAt: new Date('2026-12-01T02:00:00Z'),
          },
          {
            id: 'root-kitchen',
            roomLabel: 'Kitchen',
            variant: 'ORIGINAL',
            sourceAssetId: null,
            storagePath: 'p/kitchen-orig.jpg',
            posterPath: null,
            createdAt: new Date('2026-12-01T03:00:00Z'),
          },
          {
            id: 'living-enh',
            roomLabel: 'Living room',
            variant: 'ENHANCED',
            sourceAssetId: 'root-living',
            storagePath: 'p/living-enh.jpg',
            posterPath: null,
            createdAt: new Date('2026-12-01T04:00:00Z'),
          },
          {
            id: 'living-staged-old',
            roomLabel: 'Living room',
            variant: 'STAGED',
            sourceAssetId: 'root-living',
            storagePath: 'p/living-staged-old.jpg',
            posterPath: null,
            createdAt: new Date('2026-12-01T05:00:00Z'),
          },
          {
            id: 'living-staged-new',
            roomLabel: 'Living room',
            variant: 'STAGED',
            sourceAssetId: 'root-living',
            storagePath: 'p/living-staged-new.jpg',
            posterPath: null,
            createdAt: new Date('2026-12-01T06:00:00Z'),
          },
          {
            id: 'bed-enh',
            roomLabel: 'Bedroom',
            variant: 'ENHANCED',
            sourceAssetId: 'root-bed',
            storagePath: 'p/bed-enh.jpg',
            posterPath: null,
            createdAt: new Date('2026-12-01T07:00:00Z'),
          },
        ],
        floorPlans: [
          {
            id: 'fp-1',
            label: 'Level 1',
            mimeType: 'image/png',
            width: 800,
            height: 600,
            areaSqm: 92,
            storagePath: 'fp/l1.png',
            posterPath: null,
            pins: [{ id: 'pin-1', x: 0.3, y: 0.4, label: 'Living room', roomKey: 'living room' }],
          },
        ],
      },
    })

    const listing = await getPublicListing('scotts-1')
    expect(listing?.photos.map((p) => p.id)).toEqual([
      'living-staged-new',
      'bed-enh',
      'root-kitchen',
    ])
    expect(listing?.floorPlans).toEqual([
      {
        id: 'fp-1',
        label: 'Level 1',
        mimeType: 'image/png',
        width: 800,
        height: 600,
        areaSqm: 92,
        url: 'https://cdn.test/fp/l1.png',
        posterUrl: null,
        pins: [{ id: 'pin-1', x: 0.3, y: 0.4, label: 'Living room', roomKey: 'living room' }],
      },
    ])
  })

  it('computes totalPhotos as root shots and stagedCount as root shots with a STAGED variant', async () => {
    stagingUsageMock.mockResolvedValue({
      used: 2,
      limit: 60,
      remaining: 58,
      plan: 'PRO',
      isTrial: false,
      unlimited: false,
    })
    findManyMock.mockResolvedValue([
      {
        id: 'prop-1',
        line1: '8 Scotts Road',
        unit: null,
        postalCode: '228238',
        country: 'SG',
        type: 'PRIVATE_NON_LANDED',
        agency: null,
        tenancies: [],
        listing: null,
        updatedAt: new Date('2026-12-01T00:00:00Z'),
        marketingAssets: [
          { id: 'r1', sourceAssetId: null, variant: 'ORIGINAL', storagePath: 'r1.jpg', posterPath: null },
          { id: 'r1-e', sourceAssetId: 'r1', variant: 'ENHANCED', storagePath: 'r1e.jpg', posterPath: null },
          { id: 'r1-s1', sourceAssetId: 'r1', variant: 'STAGED', storagePath: 'r1s1.jpg', posterPath: null },
          { id: 'r1-s2', sourceAssetId: 'r1', variant: 'STAGED', storagePath: 'r1s2.jpg', posterPath: null },
          { id: 'r2', sourceAssetId: null, variant: 'ORIGINAL', storagePath: 'r2.jpg', posterPath: null },
        ],
      },
    ])

    const studio = await getStudioOverview('agent-1')
    expect(studio.properties[0].totalPhotos).toBe(2)
    expect(studio.properties[0].stagedCount).toBe(1)
    expect(studio.properties[0].pendingStagingCount).toBe(0)
  })
})
