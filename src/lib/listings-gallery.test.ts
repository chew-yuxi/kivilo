import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  findFirstListingMock,
  findUniqueListingMock,
  updateListingMock,
  createListingMock,
  findManyPropertyMock,
  findFirstPropertyMock,
  findUniquePropertyMock,
  findManyTenancyMock,
  findUniqueStakeholderMock,
  findManyMarketingAssetMock,
  findManyCeaAgreementMock,
  findManySocialChannelMock,
  findUniqueCobrokeGrantMock,
  createCobrokeGrantMock,
  updateManyCobrokeGrantMock,
  updateManyPlacementMock,
  updatePlacementMock,
  upsertPlacementMock,
  findUniquePlacementMock,
  findManyPlacementMock,
  countPlacementMock,
  groupByListingEventMock,
  countEnquiryMock,
  queryRawMock,
  groupByJobMock,
  stagingUsageMock,
  getBrandingMock,
  listFloorPlansMock,
  recordEventMock,
  findFirstAccountDeletionMock,
} = vi.hoisted(() => ({
  findFirstListingMock: vi.fn(),
  findUniqueListingMock: vi.fn(),
  updateListingMock: vi.fn(),
  createListingMock: vi.fn(),
  findManyPropertyMock: vi.fn(),
  findFirstPropertyMock: vi.fn(),
  findUniquePropertyMock: vi.fn(),
  findManyTenancyMock: vi.fn<(...args: unknown[]) => Promise<unknown[]>>(async () => []),
  findUniqueStakeholderMock: vi.fn(),
  findManyMarketingAssetMock: vi.fn<(...args: unknown[]) => Promise<unknown[]>>(async () => []),
  findManyCeaAgreementMock: vi.fn<(...args: unknown[]) => Promise<unknown[]>>(async () => []),
  findManySocialChannelMock: vi.fn<(...args: unknown[]) => Promise<unknown[]>>(async () => []),
  findUniqueCobrokeGrantMock: vi.fn(),
  createCobrokeGrantMock: vi.fn(),
  updateManyCobrokeGrantMock: vi.fn(),
  updateManyPlacementMock: vi.fn(),
  updatePlacementMock: vi.fn(),
  upsertPlacementMock: vi.fn(),
  findUniquePlacementMock: vi.fn(),
  findManyPlacementMock: vi.fn<(...args: unknown[]) => Promise<unknown[]>>(async () => []),
  countPlacementMock: vi.fn<(...args: unknown[]) => Promise<number>>(async () => 0),
  groupByListingEventMock: vi.fn<(...args: unknown[]) => Promise<unknown[]>>(async () => []),
  countEnquiryMock: vi.fn<(...args: unknown[]) => Promise<number>>(async () => 0),
  queryRawMock: vi.fn<(...args: unknown[]) => Promise<unknown[]>>(async () => [{ count: BigInt(0) }]),
  groupByJobMock: vi.fn<(...args: unknown[]) => Promise<unknown[]>>(async () => []),
  stagingUsageMock: vi.fn(),
  getBrandingMock: vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => null),
  listFloorPlansMock: vi.fn<(...args: unknown[]) => Promise<{ floorPlans: unknown[]; canEdit: boolean }>>(async () => ({ floorPlans: [], canEdit: false })),
  recordEventMock: vi.fn<(...args: unknown[]) => Promise<void>>(async () => undefined),
  findFirstAccountDeletionMock: vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => null),
}))

const mockTx = {
  accountDeletionRequest: { findFirst: findFirstAccountDeletionMock },
  property: {
    findUnique: findUniquePropertyMock,
    findFirst: findFirstPropertyMock,
  },
  tenancy: { findMany: findManyTenancyMock },
  stakeholder: { findUnique: findUniqueStakeholderMock },
  propertyListing: {
    findUnique: findUniqueListingMock,
    update: updateListingMock,
    create: createListingMock,
  },
  ceaAgencyAgreement: {
    findMany: findManyCeaAgreementMock,
  },
  agentSocialChannel: {
    findMany: findManySocialChannelMock,
  },
  cobrokeGrant: {
    create: createCobrokeGrantMock,
    updateMany: updateManyCobrokeGrantMock,
  },
  listingPlacement: {
    updateMany: updateManyPlacementMock,
    update: updatePlacementMock,
    upsert: upsertPlacementMock,
    findUnique: findUniquePlacementMock,
    findMany: findManyPlacementMock,
    count: countPlacementMock,
  },
  $queryRaw: queryRawMock,
}

vi.mock('@/lib/db', () => ({
  db: {
    $transaction: vi.fn(async (fn: (tx: typeof mockTx) => Promise<unknown>) => fn(mockTx)),
    propertyListing: {
      findFirst: (...args: unknown[]) => findFirstListingMock(...args),
      findUnique: (...args: unknown[]) => findUniqueListingMock(...args),
    },
    property: {
      findMany: (...args: unknown[]) => findManyPropertyMock(...args),
      findFirst: (...args: unknown[]) => findFirstPropertyMock(...args),
    },
    marketingAsset: {
      findMany: (...args: unknown[]) => findManyMarketingAssetMock(...args),
    },
    ceaAgencyAgreement: {
      findMany: (...args: unknown[]) => findManyCeaAgreementMock(...args),
    },
    agentSocialChannel: {
      findMany: (...args: unknown[]) => findManySocialChannelMock(...args),
    },
    cobrokeGrant: {
      findUnique: (...args: unknown[]) => findUniqueCobrokeGrantMock(...args),
    },
    listingEvent: {
      groupBy: (...args: unknown[]) => groupByListingEventMock(...args),
    },
    listingEnquiry: {
      count: (...args: unknown[]) => countEnquiryMock(...args),
    },
    stakeholder: {
      findUnique: (...args: unknown[]) => findUniqueStakeholderMock(...args),
    },
    marketingStagingJob: {
      groupBy: (...args: unknown[]) => groupByJobMock(...args),
    },
    $queryRaw: (...args: unknown[]) => queryRawMock(...args),
  },
}))

vi.mock('@/lib/marketing-media', () => ({
  marketingPropertyScope: vi.fn(() => ({})),
  stagingUsageForActor: (...args: unknown[]) => stagingUsageMock(...args),
}))

vi.mock('@/lib/branding', () => ({
  getBranding: (...args: unknown[]) => getBrandingMock(...args),
}))

vi.mock('@/lib/floor-plans', () => ({
  listPropertyFloorPlans: (...args: unknown[]) => listFloorPlansMock(...args),
}))

vi.mock('@/lib/property-history', () => ({
  recordEvent: (...args: unknown[]) => recordEventMock(...args),
}))

vi.mock('@/lib/storage', () => ({
  createDownloadUrls: vi.fn(async (paths: string[]) => new Map(paths.map((p) => [p, `https://cdn.test/${p}`]))),
}))

import { createCobrokeToken } from '@/lib/cobroke-token'
import {
  ListingValidationError,
  closeActiveListingForProperty,
  createCobrokeGrant,
  getPropertyListingWorkspace,
  getPublicListing,
  getStudioOverview,
  loadPublicCobrokeListing,
  stopListingMarketing,
  updateListingPlacement,
  upsertPropertyListing,
} from '@/lib/listings'

describe('public listing gallery, compliance hydration, cobroke grants, and kill-switch', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    findManyTenancyMock.mockResolvedValue([])
    findManyMarketingAssetMock.mockResolvedValue([])
    findManyCeaAgreementMock.mockResolvedValue([])
    findManySocialChannelMock.mockResolvedValue([])
    findManyPlacementMock.mockResolvedValue([])
    findUniquePlacementMock.mockResolvedValue(null)
    countPlacementMock.mockResolvedValue(0)
    groupByListingEventMock.mockResolvedValue([])
    countEnquiryMock.mockResolvedValue(0)
    queryRawMock.mockResolvedValue([{ count: BigInt(0) }])
    getBrandingMock.mockResolvedValue(null)
    listFloorPlansMock.mockResolvedValue({ floorPlans: [], canEdit: false })
    findFirstAccountDeletionMock.mockResolvedValue(null)
  })

  it('picks one hero photo per root group with originalUrl on staged shots and masks unit number', async () => {
    findFirstListingMock.mockResolvedValue({
      id: 'listing-1',
      slug: 'scotts-1',
      title: 'Scotts Condo #10-01',
      listingType: 'RENT',
      askingPrice: 6800,
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 900,
      furnishing: 'FULLY_FURNISHED',
      floorLevel: 'HIGH_FLOOR',
      hideUnitNumber: true,
      availableFrom: null,
      description: 'Bright home at #10-01 and bare 10-01.',
      closedReason: null,
      closedAt: null,
      whatsappNumber: '+6590000000',
      agentName: 'Agent',
      agentCea: 'R012345A',
      agencyName: 'Agency',
      agencyLicence: 'L3008022J',
      agencyPhone: null,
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
    expect(listing?.title).toBe('Scotts Condo')
    expect(listing?.address).toBe('8 Scotts Road, High Floor, Singapore 228238')
    expect(listing?.description).not.toContain('10-01')
    expect(listing?.photos.map((p) => p.id)).toEqual([
      'living-staged-new',
      'bed-enh',
      'root-kitchen',
    ])
    expect(listing?.photos[0].originalUrl).toBe('https://cdn.test/p/living-orig.jpg')
    expect(listing?.photos[1].originalUrl).toBeNull()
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
    findManyPropertyMock.mockResolvedValue([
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

  it('resolves both neutral HMAC tokens and active CobrokeGrant tokens, and renders closed state on closed listings', async () => {
    const activeListingRow = {
      id: 'listing-2',
      slug: 'marina-2',
      title: 'Marina One 2BR',
      listingType: 'RENT',
      askingPrice: 5500,
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 1033,
      furnishing: 'FULLY_FURNISHED',
      floorLevel: 'MID_FLOOR',
      hideUnitNumber: true,
      availableFrom: null,
      description: 'Bay facing unit.',
      closedReason: null,
      closedAt: null,
      whatsappNumber: '+6591112222',
      agentName: 'Listing Agent',
      agentCea: 'R011111A',
      agencyName: 'Origin Realty',
      agencyLicence: 'L3008022J',
      agencyPhone: null,
      featuredAssetIds: [],
      property: {
        line1: '21 Marina Way',
        unit: '#18-04',
        postalCode: '018978',
        type: 'PRIVATE_NON_LANDED',
        country: 'SG',
        marketingAssets: [],
        floorPlans: [],
      },
    }

    // 1. Active CobrokeGrant token -> returns co-broker's attribution and hides listing agent contact
    findUniqueCobrokeGrantMock.mockResolvedValueOnce({
      listingId: 'listing-2',
      status: 'ACTIVE',
      expiresAt: null,
      cobrokeName: 'Ben Lee',
      cobrokeCea: 'R065432B',
      cobrokePhone: '+65 9876 5432',
      cobrokeAgencyName: 'CoBroke Realty',
      cobrokeAgencyLicence: 'L3009999K',
      listing: { closedReason: null },
    })
    findFirstListingMock.mockResolvedValueOnce(activeListingRow)

    const grantResult = await loadPublicCobrokeListing('cb_active_grant_token_123456')
    expect(grantResult?.cobrokeAttribution).toEqual({
      name: 'Ben Lee',
      cea: 'R065432B',
      phone: '+65 9876 5432',
      agencyName: 'CoBroke Realty',
      agencyLicence: 'L3009999K',
      agencyPhone: null,
    })
    expect(grantResult?.whatsappNumber).toBeNull()
    expect(grantResult?.agentName).toBeNull()
    expect(grantResult?.slug).toBe('')
    expect(grantResult?.address).toBe('21 Marina Way, Mid Floor, Singapore 018978')

    // 2. Revoked grant on active listing -> 404 (null)
    findUniqueCobrokeGrantMock.mockResolvedValueOnce({
      listingId: 'listing-2',
      status: 'REVOKED',
      expiresAt: null,
      cobrokeName: 'Ben Lee',
      cobrokeCea: 'R065432B',
      cobrokePhone: '+65 9876 5432',
      cobrokeAgencyName: 'CoBroke Realty',
      cobrokeAgencyLicence: 'L3009999K',
      cobrokeAgencyPhone: null,
      listing: { closedReason: null },
    })
    expect(await loadPublicCobrokeListing('cb_revoked_grant_token_123456')).toBeNull()

    // 3. Neutral HMAC token -> quiet statutory attribution (including registered phone), zero top-level WhatsApp CTA leak
    const neutralToken = createCobrokeToken('listing-2')
    findUniqueCobrokeGrantMock.mockResolvedValueOnce(null)
    findFirstListingMock.mockResolvedValueOnce(activeListingRow)
    const neutralResult = await loadPublicCobrokeListing(neutralToken)
    expect(neutralResult?.cobrokeAttribution).toBeNull()
    expect(neutralResult?.whatsappNumber).toBeNull()
    expect(neutralResult?.statutoryAttribution).toEqual({
      agentName: 'Listing Agent',
      agentCea: 'R011111A',
      agentPhone: '+6591112222',
      agencyName: 'Origin Realty',
      agencyLicence: 'L3008022J',
      agencyPhone: null,
    })

    // 4. Closed listing -> calm closed state with zero photos or contact info
    findFirstListingMock.mockResolvedValueOnce({
      ...activeListingRow,
      published: false,
      closedReason: 'RENTED',
      closedAt: new Date('2026-12-20T00:00:00Z'),
    })
    const closedResult = await getPublicListing('marina-2')
    expect(closedResult?.closedReason).toBe('RENTED')
    expect(closedResult?.photos).toEqual([])
    expect(closedResult?.whatsappNumber).toBeNull()
    expect(closedResult?.askingPrice).toBeNull()
  })

  it('separates portalPhotos (no staged by default) from showcasePhotos and omits encryptedToken on socialChannels', async () => {
    findFirstPropertyMock.mockResolvedValue({
      id: 'prop-1',
      line1: '2 Marina Boulevard',
      unit: '#28-05',
      postalCode: '018987',
      country: 'SG',
      type: 'PRIVATE_NON_LANDED',
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 1050,
      agency: {
        id: 'ag-1',
        name: 'Harbour Homes Realty',
        branding: { agencyLicence: 'L3008022J', phone: '+65 6123 4567' },
      },
      tenancies: [],
    })
    findUniqueListingMock.mockResolvedValue({
      id: 'list-1',
      propertyId: 'prop-1',
      slug: '2-marina-boulevard-abc123',
      published: true,
      listingType: 'RENT',
      title: '2 Marina Boulevard 2BR High Floor',
      askingPrice: 6200,
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 1050,
      furnishing: 'FULLY_FURNISHED',
      availableFrom: new Date('2027-01-15T00:00:00Z'),
      description: 'Bright corner unit near Downtown MRT. Visit https://kivilo.app/l/x.',
      whatsappNumber: '+65 9123 4567',
      agentName: 'Jacq Tan',
      agentCea: 'R012345A',
      agencyName: null,
      agencyLicence: null,
      agencyPhone: null,
      floorLevel: 'HIGH_FLOOR',
      hideUnitNumber: true,
      authorityConfirmedAt: new Date('2026-12-01T00:00:00Z'),
      authorityFormCode: 'EXTERNAL_SIGNED',
      featuredAssetIds: [],
      portalPhotoAssetIds: [],
      allowStagedOnPortals: false,
      closedReason: null,
      closedAt: null,
      lastPublishedRevisionAt: null,
      preferredBlastChannels: ['propertyguru'],
      publishedAt: new Date('2026-12-10T00:00:00Z'),
      enquiries: [],
      placements: [
        {
          channelKey: 'propertyguru',
          status: 'LIVE',
          externalUrl: 'https://www.propertyguru.com.sg/listing/1',
          externalId: null,
          blastedAt: new Date('2026-12-10T01:00:00Z'),
          lastRefreshedAt: new Date('2026-12-10T01:00:00Z'),
          removedAt: null,
          note: null,
        },
      ],
      cobrokeGrants: [],
    })
    findUniqueStakeholderMock.mockResolvedValue({ name: 'Jacq Tan', phone: '+65 9123 4567' })
    findManyMarketingAssetMock.mockResolvedValue([
      {
        id: 'orig-1',
        roomLabel: 'Living room',
        variant: 'ORIGINAL',
        sourceAssetId: null,
        storagePath: 'p/living-orig.jpg',
        posterPath: null,
        mimeType: 'image/jpeg',
        createdAt: new Date('2026-12-01T00:00:00Z'),
      },
      {
        id: 'staged-1',
        roomLabel: 'Living room',
        variant: 'STAGED',
        sourceAssetId: 'orig-1',
        storagePath: 'p/living-staged.jpg',
        posterPath: null,
        mimeType: 'image/jpeg',
        createdAt: new Date('2026-12-02T00:00:00Z'),
      },
    ])
    findManyCeaAgreementMock.mockResolvedValue([
      { formCode: 'FORM_7', status: 'COMPLETED', completedAt: new Date('2026-12-05T00:00:00Z') },
    ])
    findManySocialChannelMock.mockResolvedValue([
      {
        id: 'sc-1',
        provider: 'TELEGRAM_CHANNEL',
        displayName: 'D01 Rental Deals',
        externalTargetId: '@d01deals',
        enabled: true,
      },
    ])

    const workspace = await getPropertyListingWorkspace('prop-1', 'agent-1')
    expect(workspace.listing.publicAddress).toBe('2 Marina Boulevard, High Floor, Singapore 018987')
    expect(workspace.listing.agencyLicence).toBe('L3008022J')
    expect(workspace.listing.authorityFormCode).toBe('FORM_7')
    expect(workspace.preflight.ready).toBe(true)
    expect(workspace.preflight.authoritySource).toBe('FORM_7')
    expect(workspace.portalPhotos.map((p) => p.id)).toEqual(['orig-1'])
    expect(workspace.portalPhotos.every((p) => !p.isVirtuallyStaged)).toBe(true)
    expect(workspace.showcasePhotos[0]).toMatchObject({
      id: 'staged-1',
      isVirtuallyStaged: true,
      url: 'https://cdn.test/p/living-staged.jpg',
      originalUrl: 'https://cdn.test/p/living-orig.jpg',
    })
    expect(workspace.listing.portalCleanDescription).not.toContain('https://')
    expect(workspace.listing.whatsappCoBrokeCopy).toContain('L3008022J')
    expect(workspace.listing.whatsappCoBrokeCopy).toContain('CEA R012345A')
    expect(workspace.socialChannels).toEqual([
      {
        id: 'sc-1',
        provider: 'TELEGRAM_CHANNEL',
        displayName: 'D01 Rental Deals',
        externalTargetId: '@d01deals',
        enabled: true,
      },
    ])
    expect(findManySocialChannelMock).toHaveBeenCalledWith(
      expect.objectContaining({
        select: {
          id: true,
          provider: true,
          displayName: true,
          externalTargetId: true,
          enabled: true,
        },
      }),
    )
    const pgPlacement = workspace.placements.find((p) => p.channelKey === 'propertyguru')
    expect(pgPlacement?.status).toBe('LIVE')
  })

  it('closes active listing inside transaction via closeActiveListingForProperty', async () => {
    findUniqueListingMock.mockResolvedValue({
      id: 'list-active',
      published: true,
      closedReason: null,
    })

    const closed = await closeActiveListingForProperty(mockTx as never, 'prop-1', 'agent-1', 'RENTED')
    expect(closed).toBe(true)
    expect(updateListingMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'list-active' },
        data: expect.objectContaining({
          published: false,
          closedReason: 'RENTED',
        }),
      }),
    )
    expect(updateManyCobrokeGrantMock).toHaveBeenCalledWith({
      where: { listingId: 'list-active', status: 'ACTIVE' },
      data: { status: 'REVOKED' },
    })
    expect(updateManyPlacementMock).toHaveBeenCalledWith({
      where: { listingId: 'list-active', status: { in: ['LIVE', 'UPDATE_REQUIRED'] } },
      data: { status: 'REMOVAL_REQUIRED' },
    })
    expect(recordEventMock).toHaveBeenCalledWith(
      mockTx,
      expect.objectContaining({
        propertyId: 'prop-1',
        kind: 'LISTING_CLOSED',
      }),
    )
  })

  it('marks LIVE placements UPDATE_REQUIRED on price change and protects closed listings from silent republish', async () => {
    const propertyStub = {
      id: 'prop-1',
      line1: '2 Marina Boulevard',
      unit: '#28-05',
      postalCode: '018987',
      country: 'SG',
      type: 'PRIVATE_NON_LANDED',
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 1050,
      agency: null,
      tenancies: [],
    }
    findFirstPropertyMock.mockResolvedValue(propertyStub)
    findUniquePropertyMock.mockResolvedValue({ agencyId: null })
    findUniqueStakeholderMock.mockResolvedValue({ name: 'Jacq', phone: '+6591234567' })

    // Case 1: Published listing price changes -> marks LIVE placements UPDATE_REQUIRED
    findUniqueListingMock.mockResolvedValue({
      id: 'list-1',
      propertyId: 'prop-1',
      slug: '2-marina-boulevard-abc123',
      published: true,
      listingType: 'RENT',
      title: '2 Marina Boulevard',
      askingPrice: 6000,
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 1050,
      furnishing: 'FULLY_FURNISHED',
      availableFrom: null,
      description: 'Great unit',
      whatsappNumber: '+6591234567',
      agentName: 'Jacq',
      agentCea: 'R012345A',
      agencyName: 'Harbour Homes',
      agencyLicence: 'L3008022J',
      agencyPhone: null,
      floorLevel: 'HIGH_FLOOR',
      hideUnitNumber: true,
      authorityConfirmedAt: new Date('2026-12-01T00:00:00Z'),
      authorityFormCode: 'EXTERNAL_SIGNED',
      featuredAssetIds: [],
      portalPhotoAssetIds: [],
      allowStagedOnPortals: false,
      closedReason: null,
      closedAt: null,
      lastPublishedRevisionAt: null,
      preferredBlastChannels: [],
      publishedAt: new Date('2026-12-01T00:00:00Z'),
      enquiries: [],
      placements: [],
      cobrokeGrants: [],
    })

    await upsertPropertyListing('prop-1', 'agent-1', {
      title: '2 Marina Boulevard',
      askingPrice: 5800,
    })
    expect(updateManyPlacementMock).toHaveBeenCalledWith({
      where: { listingId: 'list-1', status: 'LIVE' },
      data: { status: 'UPDATE_REQUIRED' },
    })

    vi.clearAllMocks()
    findFirstPropertyMock.mockResolvedValue(propertyStub)
    findUniquePropertyMock.mockResolvedValue({ agencyId: null })
    findUniqueStakeholderMock.mockResolvedValue({ name: 'Jacq', phone: '+6591234567' })

    // Case 2: Closed listing edited without published: true -> stays unpublished & closed
    findUniqueListingMock.mockResolvedValue({
      id: 'list-1',
      propertyId: 'prop-1',
      slug: '2-marina-boulevard-abc123',
      published: false,
      listingType: 'RENT',
      title: '2 Marina Boulevard',
      askingPrice: 5800,
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 1050,
      furnishing: 'FULLY_FURNISHED',
      availableFrom: null,
      description: 'Great unit',
      whatsappNumber: '+6591234567',
      agentName: 'Jacq',
      agentCea: 'R012345A',
      agencyName: 'Harbour Homes',
      agencyLicence: 'L3008022J',
      agencyPhone: null,
      floorLevel: 'HIGH_FLOOR',
      hideUnitNumber: true,
      authorityConfirmedAt: new Date('2026-12-01T00:00:00Z'),
      authorityFormCode: 'EXTERNAL_SIGNED',
      featuredAssetIds: [],
      portalPhotoAssetIds: [],
      allowStagedOnPortals: false,
      closedReason: 'RENTED',
      closedAt: new Date('2026-12-15T00:00:00Z'),
      lastPublishedRevisionAt: null,
      preferredBlastChannels: [],
      publishedAt: new Date('2026-12-01T00:00:00Z'),
      enquiries: [],
      placements: [],
      cobrokeGrants: [],
    })

    await upsertPropertyListing('prop-1', 'agent-1', {
      title: 'Updated draft title',
    })
    expect(updateListingMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          published: false,
        }),
      }),
    )
    const updateData = updateListingMock.mock.calls[0][0].data
    expect(updateData.closedReason).toBeUndefined()
  })

  it('enforces server-side preflight on publish and live edits, and guards closed listings with reopenClosed', async () => {
    const propertyStub = {
      id: 'prop-1',
      line1: '2 Marina Boulevard',
      unit: '#28-05',
      postalCode: '018987',
      country: 'SG',
      type: 'PRIVATE_NON_LANDED',
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 1050,
      agency: null,
      tenancies: [],
    }
    findFirstPropertyMock.mockResolvedValue(propertyStub)
    findUniquePropertyMock.mockResolvedValue({ agencyId: null })
    findUniqueStakeholderMock.mockResolvedValue({ name: 'Jacq', phone: '+6591234567' })
    findUniqueListingMock.mockResolvedValue(null)

    // 1. Publishing without authority or identity fails before DB write with ListingValidationError
    await expect(
      upsertPropertyListing('prop-1', 'agent-1', {
        published: true,
        title: '2 Marina Boulevard',
      }),
    ).rejects.toBeInstanceOf(ListingValidationError)
    expect(createListingMock).not.toHaveBeenCalled()
    expect(updateListingMock).not.toHaveBeenCalled()

    // 2. Publishing SALE listing with only lease Form 7 fails preflight
    findManyCeaAgreementMock.mockResolvedValue([
      {
        formCode: 'FORM_7',
        status: 'COMPLETED',
        commencementDate: new Date('2026-11-01T00:00:00Z'),
        expiryDate: new Date('2027-02-01T00:00:00Z'),
      },
    ])
    await expect(
      upsertPropertyListing('prop-1', 'agent-1', {
        published: true,
        listingType: 'SALE',
        title: '2 Marina Boulevard For Sale',
        agentName: 'Jacq',
        agentCea: 'R012345A',
        whatsappNumber: '+6591234567',
        agencyName: 'Harbour Homes',
        agencyLicence: 'L3008022J',
      }),
    ).rejects.toBeInstanceOf(ListingValidationError)
    expect(createListingMock).not.toHaveBeenCalled()

    // 3. Stale edit with published: true on closed listing without reopenClosed: true is rejected
    findUniqueListingMock.mockResolvedValue({
      id: 'list-closed',
      propertyId: 'prop-1',
      slug: 'marina-closed',
      published: false,
      listingType: 'RENT',
      title: '2 Marina Boulevard',
      askingPrice: 6000,
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 1050,
      furnishing: 'FULLY_FURNISHED',
      availableFrom: null,
      description: 'Great unit',
      whatsappNumber: '+6591234567',
      agentName: 'Jacq',
      agentCea: 'R012345A',
      agencyName: 'Harbour Homes',
      agencyLicence: 'L3008022J',
      agencyPhone: null,
      floorLevel: 'HIGH_FLOOR',
      hideUnitNumber: true,
      authorityConfirmedAt: new Date('2026-12-01T00:00:00Z'),
      authorityFormCode: 'EXTERNAL_SIGNED',
      featuredAssetIds: [],
      portalPhotoAssetIds: [],
      allowStagedOnPortals: false,
      closedReason: 'RENTED',
      closedAt: new Date('2026-12-15T00:00:00Z'),
      lastPublishedRevisionAt: null,
      preferredBlastChannels: [],
      publishedAt: new Date('2026-12-01T00:00:00Z'),
      enquiries: [],
      placements: [],
      cobrokeGrants: [],
    })
    await expect(
      upsertPropertyListing('prop-1', 'agent-1', {
        published: true,
        title: 'Stale tab edit',
      }),
    ).rejects.toThrow(/closed/i)
    expect(updateListingMock).not.toHaveBeenCalled()

    // 4. Explicit reopenClosed: true && published: true clears closure and resets removed placements
    await upsertPropertyListing('prop-1', 'agent-1', {
      published: true,
      reopenClosed: true,
      title: 'Fresh campaign',
    })
    expect(updateListingMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          published: true,
          closedReason: null,
          closedAt: null,
        }),
      }),
    )
    expect(updateManyPlacementMock).toHaveBeenCalledWith({
      where: { listingId: 'list-closed', status: 'REMOVED' },
      data: { status: 'PREPARED', externalUrl: null, externalId: null, removedAt: null },
    })
  })

  it('skips unpublished drafts in closeActiveListingForProperty unless live placements exist', async () => {
    findUniqueListingMock.mockResolvedValueOnce({
      id: 'list-draft',
      published: false,
      closedReason: null,
    })
    countPlacementMock.mockResolvedValueOnce(0)
    expect(await closeActiveListingForProperty(mockTx as never, 'prop-1', 'agent-1', 'RENTED')).toBe(false)
    expect(updateListingMock).not.toHaveBeenCalled()

    findUniqueListingMock.mockResolvedValueOnce({
      id: 'list-draft-live-placement',
      published: false,
      closedReason: null,
    })
    countPlacementMock.mockResolvedValueOnce(1)
    expect(await closeActiveListingForProperty(mockTx as never, 'prop-1', 'agent-1', 'RENTED')).toBe(true)
    expect(updateListingMock).toHaveBeenCalledTimes(1)
  })

  it('guards updateListingPlacement LIVE on closed/unpublished listings, clears externalUrl on null, and records event', async () => {
    const propertyStub = {
      id: 'prop-1',
      line1: '2 Marina Boulevard',
      unit: '#28-05',
      postalCode: '018987',
      country: 'SG',
      type: 'PRIVATE_NON_LANDED',
      agency: null,
      tenancies: [],
    }
    findFirstPropertyMock.mockResolvedValue(propertyStub)
    findUniquePropertyMock.mockResolvedValue({ agencyId: null })

    // Closed listing rejects LIVE
    findUniqueListingMock.mockResolvedValueOnce({
      id: 'list-1',
      published: false,
      closedReason: 'AUTHORITY_ENDED',
    })
    await expect(
      updateListingPlacement('prop-1', 'agent-1', {
        channelKey: 'propertyguru',
        status: 'LIVE',
      }),
    ).rejects.toThrow(/This listing is closed/i)
    expect(upsertPlacementMock).not.toHaveBeenCalled()

    // Unpublished draft rejects LIVE
    findUniqueListingMock.mockResolvedValueOnce({
      id: 'list-1',
      published: false,
      closedReason: null,
    })
    await expect(
      updateListingPlacement('prop-1', 'agent-1', {
        channelKey: 'propertyguru',
        status: 'LIVE',
      }),
    ).rejects.toThrow(/Publish this listing/i)

    // Explicit externalUrl: null clears saved URL and records LISTING_PLACEMENT_UPDATED
    findUniqueListingMock.mockResolvedValueOnce({
      id: 'list-1',
      published: true,
      closedReason: null,
    })
    findManyPlacementMock.mockResolvedValueOnce([
      {
        channelKey: 'propertyguru',
        status: 'PREPARED',
        externalUrl: null,
        externalId: null,
        blastedAt: null,
        lastRefreshedAt: null,
        removedAt: null,
        note: null,
      },
    ])
    await updateListingPlacement('prop-1', 'agent-1', {
      channelKey: 'propertyguru',
      status: 'PREPARED',
      externalUrl: null,
    })
    expect(upsertPlacementMock).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          status: 'PREPARED',
          externalUrl: null,
        }),
      }),
    )
    expect(recordEventMock).toHaveBeenCalledWith(
      mockTx,
      expect.objectContaining({
        propertyId: 'prop-1',
        kind: 'LISTING_PLACEMENT_UPDATED',
      }),
    )
  })

  it('clears authority on AUTHORITY_ENDED stop and reports final REMOVAL_REQUIRED channels in manualRemovalRequired', async () => {
    const propertyStub = {
      id: 'prop-1',
      line1: '2 Marina Boulevard',
      unit: '#28-05',
      postalCode: '018987',
      country: 'SG',
      type: 'PRIVATE_NON_LANDED',
      agency: null,
      tenancies: [],
    }
    findFirstPropertyMock.mockResolvedValue(propertyStub)
    findUniquePropertyMock.mockResolvedValue({ agencyId: null })

    // Step 1 preListing has LIVE Instagram placement
    findUniqueListingMock.mockResolvedValueOnce({
      id: 'list-1',
      propertyId: 'prop-1',
      placements: [
        {
          id: 'pl-ig',
          listingId: 'list-1',
          channelKey: 'social:instagram:ig-1',
          status: 'LIVE',
          externalId: 'ig_post_123',
          externalUrl: 'https://instagram.com/p/123',
        },
      ],
    })
    // Step 2 tx listing sees placement ALREADY marked REMOVAL_REQUIRED by withdrawSocialPlacement
    findUniqueListingMock.mockResolvedValueOnce({
      id: 'list-1',
      propertyId: 'prop-1',
      hideUnitNumber: true,
      floorLevel: 'HIGH_FLOOR',
      agentName: 'Jacq Tan',
      agentCea: 'R012345A',
      whatsappNumber: '+65 9123 4567',
      agencyName: 'Harbour Homes',
      agencyLicence: 'L3008022J',
      agencyPhone: null,
      placements: [
        {
          id: 'pl-ig',
          listingId: 'list-1',
          channelKey: 'social:instagram:ig-1',
          status: 'REMOVAL_REQUIRED',
          externalId: 'ig_post_123',
          externalUrl: 'https://instagram.com/p/123',
          blastedAt: new Date('2026-12-10T00:00:00Z'),
          lastRefreshedAt: new Date('2026-12-10T00:00:00Z'),
          removedAt: null,
          note: 'Instagram API does not support automatic post deletion.',
        },
      ],
    })
    findManyPlacementMock.mockResolvedValueOnce([
      {
        id: 'pl-ig',
        listingId: 'list-1',
        channelKey: 'social:instagram:ig-1',
        status: 'REMOVAL_REQUIRED',
        externalId: 'ig_post_123',
        externalUrl: 'https://instagram.com/p/123',
        blastedAt: new Date('2026-12-10T00:00:00Z'),
        lastRefreshedAt: new Date('2026-12-10T00:00:00Z'),
        removedAt: null,
        note: 'Instagram API does not support automatic post deletion.',
      },
    ])
    findManySocialChannelMock.mockResolvedValueOnce([
      { id: 'ig-1', provider: 'INSTAGRAM_PRO', displayName: 'Jacq IG Pro' },
    ])

    const res = await stopListingMarketing(
      'prop-1',
      'agent-1',
      { reason: 'AUTHORITY_ENDED', autoWithdrawSocial: true },
      { withdrawSocialPlacement: async () => false },
    )
    expect(updateListingMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          published: false,
          closedReason: 'AUTHORITY_ENDED',
          authorityConfirmedAt: null,
          authorityFormCode: null,
        }),
      }),
    )
    expect(res.manualRemovalRequired).toEqual(['social:instagram:ig-1'])
    expect(res.placements.find((p) => p.channelKey === 'social:instagram:ig-1')?.label).toBe('Jacq IG Pro')
  })

  it('uses canonical social labels with saved.note teammate fallback, active cobrokeGrants filter, and withdrawalNoticeCopy on reload', async () => {
    findFirstPropertyMock.mockResolvedValue({
      id: 'prop-1',
      line1: '2 Marina Boulevard',
      unit: '#28-05',
      postalCode: '018987',
      country: 'SG',
      type: 'PRIVATE_NON_LANDED',
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 1050,
      agency: null,
      tenancies: [],
    })
    findUniqueListingMock.mockResolvedValue({
      id: 'list-1',
      propertyId: 'prop-1',
      slug: 'marina-closed',
      published: false,
      listingType: 'RENT',
      title: '#28-05',
      askingPrice: 6200,
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 1050,
      furnishing: 'FULLY_FURNISHED',
      availableFrom: null,
      description: 'Nice unit at 28-05',
      whatsappNumber: '+65 9123 4567',
      agentName: 'Jacq Tan',
      agentCea: 'R012345A',
      agencyName: 'Harbour Homes',
      agencyLicence: 'L3008022J',
      agencyPhone: null,
      floorLevel: 'HIGH_FLOOR',
      hideUnitNumber: true,
      authorityConfirmedAt: null,
      authorityFormCode: null,
      featuredAssetIds: [],
      portalPhotoAssetIds: [],
      allowStagedOnPortals: false,
      closedReason: 'RENTED',
      closedAt: new Date('2026-12-20T00:00:00Z'),
      lastPublishedRevisionAt: null,
      preferredBlastChannels: [],
      publishedAt: new Date('2026-12-01T00:00:00Z'),
      enquiries: [],
      placements: [
        {
          channelKey: 'social:facebook:fb-1',
          status: 'REMOVAL_REQUIRED',
          externalUrl: null,
          externalId: 'fb_1',
          blastedAt: null,
          lastRefreshedAt: null,
          removedAt: null,
          note: 'Harbour FB Page',
        },
        {
          channelKey: 'social:instagram:ig-teammate',
          status: 'REMOVAL_REQUIRED',
          externalUrl: null,
          externalId: 'ig_2',
          blastedAt: null,
          lastRefreshedAt: null,
          removedAt: null,
          note: 'Teammate IG Showcase',
        },
      ],
      cobrokeGrants: [],
    })
    findUniqueStakeholderMock.mockResolvedValue({ name: 'Jacq Tan', phone: '+65 9123 4567' })
    findManySocialChannelMock.mockResolvedValue([
      {
        id: 'fb-1',
        provider: 'FACEBOOK_PAGE',
        displayName: 'Harbour FB Page',
        externalTargetId: '123456789',
        enabled: true,
      },
    ])

    const workspace = await getPropertyListingWorkspace('prop-1', 'agent-1')
    expect(findUniqueListingMock).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          cobrokeGrants: {
            where: { status: 'ACTIVE' },
            orderBy: [{ createdAt: 'desc' }],
            take: 50,
          },
        }),
      }),
    )
    expect(workspace.placements.find((p) => p.channelKey === 'social:facebook:fb-1')?.label).toBe('Harbour FB Page')
    expect(workspace.placements.find((p) => p.channelKey === 'social:instagram:ig-teammate')?.label).toBe('Teammate IG Showcase')
    expect(workspace.listing.withdrawalNoticeCopy).toContain('Jacq Tan | CEA R012345A | +65 9123 4567 | Harbour Homes | Licence L3008022J')
    expect(workspace.listing.whatsappCoBrokeCopy).not.toContain('28-05')
  })

  it('invalidates external authority when listingType, agentCea, or agencyName changes without fresh confirmation, and persists agencyAddress', async () => {
    const propertyStub = {
      id: 'prop-1',
      line1: 'Jalan Kerinchi',
      unit: 'A-12-3',
      postalCode: '59200',
      country: 'MY',
      type: 'PRIVATE_NON_LANDED',
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 900,
      agency: null,
      tenancies: [],
    }
    const confirmedExisting = {
      id: 'list-1',
      propertyId: 'prop-1',
      slug: 'jalan-kerinchi-abc123',
      published: true,
      listingType: 'RENT',
      title: 'Bangsar South 2BR',
      askingPrice: 3500,
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 900,
      furnishing: 'FULLY_FURNISHED',
      availableFrom: null,
      description: 'Corner unit near LRT.',
      whatsappNumber: '+60 12 345 6789',
      agentName: 'Aina Rahman',
      agentCea: 'REN12345',
      agencyName: 'Kivilo Realty Sdn Bhd',
      agencyLicence: 'E(1)1234',
      agencyPhone: '+60 3 2123 4567',
      agencyAddress: null,
      floorLevel: 'HIGH_FLOOR',
      hideUnitNumber: true,
      authorityConfirmedAt: new Date('2026-12-01T00:00:00Z'),
      authorityFormCode: 'EXTERNAL_SIGNED',
      featuredAssetIds: [],
      portalPhotoAssetIds: [],
      allowStagedOnPortals: false,
      closedReason: null,
      closedAt: null,
      lastPublishedRevisionAt: null,
      preferredBlastChannels: [],
      publishedAt: new Date('2026-12-01T00:00:00Z'),
      enquiries: [],
      placements: [],
      cobrokeGrants: [],
    }

    findFirstPropertyMock.mockResolvedValue(propertyStub)
    findUniquePropertyMock.mockResolvedValue({ agencyId: null })
    findUniqueStakeholderMock.mockResolvedValue({ name: 'Aina Rahman', phone: '+60 12 345 6789' })
    findUniqueListingMock.mockResolvedValue(confirmedExisting)

    // Switching RENT -> SALE without confirmExternalAuthority: true invalidates authority and blocks publish
    await expect(
      upsertPropertyListing('prop-1', 'agent-1', {
        published: true,
        listingType: 'SALE',
        title: 'Bangsar South 2BR For Sale',
      }),
    ).rejects.toBeInstanceOf(ListingValidationError)
    expect(updateListingMock).not.toHaveBeenCalled()

    // Changing agentCea without confirmExternalAuthority: true invalidates authority and blocks publish
    await expect(
      upsertPropertyListing('prop-1', 'agent-1', {
        published: true,
        agentCea: 'REN99999',
        title: 'Bangsar South 2BR',
      }),
    ).rejects.toBeInstanceOf(ListingValidationError)
    expect(updateListingMock).not.toHaveBeenCalled()

    // Changing agencyName without confirmExternalAuthority: true invalidates authority on draft save
    await upsertPropertyListing('prop-1', 'agent-1', {
      published: false,
      agencyName: 'Other Realty Sdn Bhd',
      agencyAddress: 'Level 12, Menara KL, 50450 Kuala Lumpur',
      title: 'Bangsar South 2BR',
    })
    expect(updateListingMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          authorityConfirmedAt: null,
          authorityFormCode: null,
          agencyAddress: 'Level 12, Menara KL, 50450 Kuala Lumpur',
        }),
      }),
    )

    // Providing fresh confirmExternalAuthority: true stamps a new timestamp and allows SALE publish
    updateListingMock.mockClear()
    await upsertPropertyListing('prop-1', 'agent-1', {
      published: true,
      listingType: 'SALE',
      confirmExternalAuthority: true,
      agencyAddress: 'Level 12, Menara KL, 50450 Kuala Lumpur',
      title: 'Bangsar South 2BR For Sale',
    })
    const savedData = updateListingMock.mock.calls[0][0].data
    expect(savedData.authorityFormCode).toBe('EXTERNAL_SIGNED')
    expect(savedData.authorityConfirmedAt).toBeInstanceOf(Date)
    expect(savedData.authorityConfirmedAt.getTime()).toBeGreaterThan(
      confirmedExisting.authorityConfirmedAt.getTime(),
    )
    expect(savedData.agencyAddress).toBe('Level 12, Menara KL, 50450 Kuala Lumpur')
  })

  it('blocks reopening AUTHORITY_ENDED with a pre-termination CEA agreement and allows fresh agreement or external confirmation', async () => {
    const propertyStub = {
      id: 'prop-1',
      line1: '2 Marina Boulevard',
      unit: '#28-05',
      postalCode: '018987',
      country: 'SG',
      type: 'PRIVATE_NON_LANDED',
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 1050,
      agency: null,
      tenancies: [],
    }
    const endedAt = new Date('2026-12-20T10:00:00Z')
    const endedListing = {
      id: 'list-ended',
      propertyId: 'prop-1',
      slug: 'marina-ended',
      published: false,
      listingType: 'RENT',
      title: '2 Marina Boulevard',
      askingPrice: 6000,
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 1050,
      furnishing: 'FULLY_FURNISHED',
      availableFrom: null,
      description: 'Great unit',
      whatsappNumber: '+6591234567',
      agentName: 'Jacq',
      agentCea: 'R012345A',
      agencyName: 'Harbour Homes',
      agencyLicence: 'L3008022J',
      agencyPhone: null,
      agencyAddress: null,
      floorLevel: 'HIGH_FLOOR',
      hideUnitNumber: true,
      authorityConfirmedAt: null,
      authorityFormCode: null,
      featuredAssetIds: [],
      portalPhotoAssetIds: [],
      allowStagedOnPortals: false,
      closedReason: 'AUTHORITY_ENDED',
      closedAt: endedAt,
      lastPublishedRevisionAt: null,
      preferredBlastChannels: [],
      publishedAt: new Date('2026-12-01T00:00:00Z'),
      enquiries: [],
      placements: [],
      cobrokeGrants: [],
    }

    findFirstPropertyMock.mockResolvedValue(propertyStub)
    findUniquePropertyMock.mockResolvedValue({ agencyId: null })
    findUniqueStakeholderMock.mockResolvedValue({ name: 'Jacq', phone: '+6591234567' })
    findUniqueListingMock.mockResolvedValue(endedListing)

    // Old Form 7 completed BEFORE closedAt cannot reopen the listing
    findManyCeaAgreementMock.mockResolvedValue([
      {
        formCode: 'FORM_7',
        status: 'COMPLETED',
        completedAt: new Date('2026-12-05T00:00:00Z'),
        updatedAt: new Date('2026-12-05T00:00:00Z'),
        commencementDate: new Date('2026-12-01T00:00:00Z'),
        expiryDate: new Date('2027-02-28T00:00:00Z'),
      },
    ])
    await expect(
      upsertPropertyListing('prop-1', 'agent-1', {
        published: true,
        reopenClosed: true,
        title: 'Attempted reopen with old Form 7',
      }),
    ).rejects.toBeInstanceOf(ListingValidationError)
    expect(updateListingMock).not.toHaveBeenCalled()

    // Workspace also reports preflight.ready: false while AUTHORITY_ENDED with only old Form 7
    const ws = await getPropertyListingWorkspace('prop-1', 'agent-1')
    expect(ws.preflight.ready).toBe(false)
    expect(ws.preflight.authorityVerified).toBe(false)

    // New Form 7 completed AFTER closedAt succeeds
    findManyCeaAgreementMock.mockResolvedValue([
      {
        formCode: 'FORM_7',
        status: 'COMPLETED',
        completedAt: new Date('2026-12-21T08:00:00Z'),
        updatedAt: new Date('2026-12-21T08:00:00Z'),
        commencementDate: new Date('2026-12-21T00:00:00Z'),
        expiryDate: new Date('2027-03-20T00:00:00Z'),
      },
    ])
    await upsertPropertyListing('prop-1', 'agent-1', {
      published: true,
      reopenClosed: true,
      title: 'Reopened with new Form 7',
    })
    expect(updateListingMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          published: true,
          closedReason: null,
          closedAt: null,
        }),
      }),
    )
  })

  it('renders published listings relying solely on expired CEA Form 3/7 as AUTHORITY_ENDED and masks unit numbers in public photo/floorplan labels', async () => {
    const expiredOnlyListing = {
      id: 'listing-cea',
      propertyId: 'prop-cea',
      slug: 'marina-cea',
      published: true,
      listingType: 'RENT',
      title: 'Marina One 2BR',
      askingPrice: 6000,
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 1033,
      furnishing: 'FULLY_FURNISHED',
      floorLevel: 'HIGH_FLOOR',
      hideUnitNumber: true,
      availableFrom: null,
      description: 'Bright bay view.',
      authorityConfirmedAt: null,
      authorityFormCode: null,
      closedReason: null,
      closedAt: null,
      whatsappNumber: '+6591234567',
      agentName: 'Jacq Tan',
      agentCea: 'R012345A',
      agencyName: 'Harbour Homes',
      agencyLicence: 'L3008022J',
      agencyPhone: null,
      agencyAddress: null,
      featuredAssetIds: [],
      property: {
        line1: '21 Marina Way',
        unit: '#12-34',
        postalCode: '018978',
        type: 'PRIVATE_NON_LANDED',
        country: 'SG',
        marketingAssets: [
          {
            id: 'a-1',
            roomLabel: 'Living room #12-34',
            variant: 'ORIGINAL',
            sourceAssetId: null,
            storagePath: 'p/living.jpg',
            posterPath: null,
            createdAt: new Date('2026-12-01T00:00:00Z'),
          },
        ],
        floorPlans: [
          {
            id: 'fp-1',
            label: 'Unit #12-34 Layout',
            mimeType: 'image/png',
            width: 800,
            height: 600,
            areaSqm: 96,
            storagePath: 'fp/unit.png',
            posterPath: null,
            pins: [{ id: 'pin-1', x: 0.5, y: 0.5, label: 'Master 12-34', roomKey: 'master #12-34' }],
          },
        ],
      },
    }

    // 1. Expired Form 7 -> public view immediately renders as AUTHORITY_ENDED with suppressed contact/photos
    findFirstListingMock.mockResolvedValueOnce(expiredOnlyListing)
    findManyCeaAgreementMock.mockResolvedValueOnce([
      {
        formCode: 'FORM_7',
        status: 'COMPLETED',
        completedAt: new Date('2025-01-01T00:00:00Z'),
        updatedAt: new Date('2025-01-01T00:00:00Z'),
        commencementDate: new Date('2025-01-01T00:00:00Z'),
        expiryDate: new Date('2025-03-31T00:00:00Z'),
      },
    ])
    const expiredPublic = await getPublicListing('marina-cea')
    expect(expiredPublic?.closedReason).toBe('AUTHORITY_ENDED')
    expect(expiredPublic?.whatsappNumber).toBeNull()
    expect(expiredPublic?.askingPrice).toBeNull()
    expect(expiredPublic?.photos).toEqual([])

    // 2. Active in-force Form 7 -> public view renders with unit numbers masked from photo & floor plan labels
    findFirstListingMock.mockResolvedValueOnce(expiredOnlyListing)
    findManyCeaAgreementMock.mockResolvedValueOnce([
      {
        formCode: 'FORM_7',
        status: 'COMPLETED',
        completedAt: new Date('2026-12-01T00:00:00Z'),
        updatedAt: new Date('2026-12-01T00:00:00Z'),
        commencementDate: new Date('2026-01-01T00:00:00Z'),
        expiryDate: new Date('2029-12-31T00:00:00Z'),
      },
    ])
    const activePublic = await getPublicListing('marina-cea')
    expect(activePublic?.closedReason).toBeNull()
    expect(activePublic?.photos[0].roomLabel).toBe('Living room')
    expect(activePublic?.floorPlans[0].label).toBe('Layout')
    expect(activePublic?.floorPlans[0].pins[0].label).toBe('Master')
    expect(JSON.stringify(activePublic)).not.toContain('12-34')
  })

  it('requires cobrokeAgencyPhone for Malaysian co-broke grants, stores it, and returns it on public co-broke load', async () => {
    const myProperty = {
      id: 'prop-my',
      line1: 'Jalan Kerinchi',
      unit: 'A-12-3',
      postalCode: '59200',
      country: 'MY',
      type: 'PRIVATE_NON_LANDED',
      agency: null,
      tenancies: [],
    }
    findFirstPropertyMock.mockResolvedValue(myProperty)
    findUniquePropertyMock.mockResolvedValue({ agencyId: null })
    findUniqueListingMock.mockResolvedValue({
      id: 'list-my',
      propertyId: 'prop-my',
      closedReason: null,
    })

    // Missing cobrokeAgencyPhone on MY property fails with ListingValidationError
    await expect(
      createCobrokeGrant('prop-my', 'agent-1', {
        cobrokeName: 'Farah Lee',
        cobrokeCea: 'REN54321',
        cobrokePhone: '+60 12 888 9999',
        cobrokeAgencyName: 'KL Premier Realty Sdn Bhd',
        cobrokeAgencyLicence: 'E(1)5678',
      }),
    ).rejects.toBeInstanceOf(ListingValidationError)
    expect(createCobrokeGrantMock).not.toHaveBeenCalled()

    // With cobrokeAgencyPhone -> creates grant and returns cobrokeAgencyPhone
    createCobrokeGrantMock.mockResolvedValueOnce({
      id: 'grant-my-1',
      token: 'cb_my_token_1234567890',
      cobrokeName: 'Farah Lee',
      cobrokeCea: 'REN54321',
      cobrokePhone: '+60 12 888 9999',
      cobrokeAgencyName: 'KL Premier Realty Sdn Bhd',
      cobrokeAgencyLicence: 'E(1)5678',
      cobrokeAgencyPhone: '+60 3 2123 4567',
      status: 'ACTIVE',
      createdAt: new Date('2026-12-22T00:00:00Z'),
    })
    const created = await createCobrokeGrant('prop-my', 'agent-1', {
      cobrokeName: 'Farah Lee',
      cobrokeCea: 'REN54321',
      cobrokePhone: '+60 12 888 9999',
      cobrokeAgencyName: 'KL Premier Realty Sdn Bhd',
      cobrokeAgencyLicence: 'E(1)5678',
      cobrokeAgencyPhone: '+60 3 2123 4567',
    })
    expect(created.grant.cobrokeAgencyPhone).toBe('+60 3 2123 4567')

    // loadPublicCobrokeListing exposes agencyPhone on cobrokeAttribution
    findUniqueCobrokeGrantMock.mockResolvedValueOnce({
      listingId: 'list-my',
      status: 'ACTIVE',
      expiresAt: null,
      cobrokeName: 'Farah Lee',
      cobrokeCea: 'REN54321',
      cobrokePhone: '+60 12 888 9999',
      cobrokeAgencyName: 'KL Premier Realty Sdn Bhd',
      cobrokeAgencyLicence: 'E(1)5678',
      cobrokeAgencyPhone: '+60 3 2123 4567',
      listing: { closedReason: null },
    })
    findFirstListingMock.mockResolvedValueOnce({
      id: 'list-my',
      propertyId: 'prop-my',
      slug: 'jalan-kerinchi-1',
      published: true,
      authorityConfirmedAt: new Date('2026-12-01T00:00:00Z'),
      title: 'Bangsar South 2BR',
      listingType: 'RENT',
      askingPrice: 3200,
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 900,
      furnishing: 'FULLY_FURNISHED',
      floorLevel: 'HIGH_FLOOR',
      hideUnitNumber: true,
      availableFrom: null,
      description: 'Near LRT.',
      closedReason: null,
      closedAt: null,
      whatsappNumber: '+60 12 345 6789',
      agentName: 'Aina Rahman',
      agentCea: 'REN12345',
      agencyName: 'Kivilo Realty Sdn Bhd',
      agencyLicence: 'E(1)1234',
      agencyPhone: '+60 3 2000 1111',
      agencyAddress: null,
      featuredAssetIds: [],
      property: {
        line1: 'Jalan Kerinchi',
        unit: 'A-12-3',
        postalCode: '59200',
        type: 'PRIVATE_NON_LANDED',
        country: 'MY',
        marketingAssets: [],
        floorPlans: [],
      },
    })
    const loaded = await loadPublicCobrokeListing('cb_my_token_1234567890')
    expect(loaded?.cobrokeAttribution?.agencyPhone).toBe('+60 3 2123 4567')
  })

  it('acquires FOR UPDATE row locks on PropertyListing across mutations and prevents stale edits from restoring authority after AUTHORITY_ENDED', async () => {
    const propertyStub = {
      id: 'prop-1',
      line1: '2 Marina Boulevard',
      unit: '#28-05',
      postalCode: '018987',
      country: 'SG',
      type: 'PRIVATE_NON_LANDED',
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 1050,
      agency: null,
      tenancies: [],
    }
    findFirstPropertyMock.mockResolvedValue(propertyStub)
    findUniquePropertyMock.mockResolvedValue({ agencyId: null })
    findUniqueStakeholderMock.mockResolvedValue({ name: 'Jacq', phone: '+6591234567' })

    // Simulate a stale draft edit with confirmExternalAuthority: true racing behind stopListingMarketing('AUTHORITY_ENDED')
    findUniqueListingMock.mockResolvedValue({
      id: 'list-1',
      propertyId: 'prop-1',
      slug: 'marina-1',
      published: false,
      listingType: 'RENT',
      title: '2 Marina Boulevard',
      askingPrice: 6000,
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 1050,
      furnishing: 'FULLY_FURNISHED',
      availableFrom: null,
      description: 'Great unit',
      whatsappNumber: '+6591234567',
      agentName: 'Jacq',
      agentCea: 'R012345A',
      agencyName: 'Harbour Homes',
      agencyLicence: 'L3008022J',
      agencyPhone: null,
      agencyAddress: null,
      floorLevel: 'HIGH_FLOOR',
      hideUnitNumber: true,
      authorityConfirmedAt: null,
      authorityFormCode: null,
      featuredAssetIds: [],
      portalPhotoAssetIds: [],
      allowStagedOnPortals: false,
      closedReason: 'AUTHORITY_ENDED',
      closedAt: new Date('2026-12-20T10:00:00Z'),
      lastPublishedRevisionAt: null,
      preferredBlastChannels: [],
      publishedAt: new Date('2026-12-01T00:00:00Z'),
      enquiries: [],
      placements: [],
      cobrokeGrants: [],
    })

    await upsertPropertyListing('prop-1', 'agent-1', {
      title: 'Stale edit after stop',
      confirmExternalAuthority: true,
    })

    const rawSqlCalls = queryRawMock.mock.calls.map((call) =>
      Array.isArray(call[0]) ? call[0].join('?') : String(call[0]),
    )
    expect(
      rawSqlCalls.some((sql) => sql.includes('"PropertyListing"') && sql.includes('FOR UPDATE')),
    ).toBe(true)

    expect(updateListingMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          published: false,
          authorityConfirmedAt: null,
          authorityFormCode: null,
        }),
      }),
    )

    // Verify closeActiveListingForProperty also acquires FOR UPDATE on PropertyListing
    queryRawMock.mockClear()
    findUniqueListingMock.mockResolvedValueOnce({
      id: 'list-active',
      published: true,
      closedReason: null,
    })
    await closeActiveListingForProperty(mockTx as never, 'prop-1', 'agent-1', 'SOLD')
    const closeSqlCalls = queryRawMock.mock.calls.map((call) =>
      Array.isArray(call[0]) ? call[0].join('?') : String(call[0]),
    )
    expect(
      closeSqlCalls.some((sql) => sql.includes('"PropertyListing"') && sql.includes('FOR UPDATE')),
    ).toBe(true)
  })
})
