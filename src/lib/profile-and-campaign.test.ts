import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  stakeholder: {
    id: 'agent-1',
    name: 'old-name',
    email: 'agent@example.com',
    phone: null as string | null,
    country: 'SG' as 'SG' | 'MY' | null,
  },
  authorizedProperty: true,
  assets: [
    { id: 'a1', storagePath: 'marketing/p1/a1.jpg', posterPath: null as string | null },
    { id: 'a2', storagePath: 'marketing/p1/a2.jpg', posterPath: 'marketing/p1/a2.poster.webp' },
  ],
  listing: { id: 'list-1' } as { id: string } | null,
  deletedListingsWhere: null as unknown,
  deletedAssetsWhere: null as unknown,
  purges: [] as Array<{ path: string; isPrefix: boolean }>,
  events: [] as Array<{ kind: string; summary: string; propertyId: string }>,
  propertyDeleted: false,
  stakeholderUpdates: [] as unknown[],
  inspections: [] as unknown[],
  standaloneProperties: [] as unknown[],
}))

const txMock = {
  property: {
    findUnique: vi.fn(async () => ({ agencyId: null })),
    findFirst: vi.fn(async () =>
      state.authorizedProperty
        ? {
            id: 'p1',
            line1: '8 Farrer Road',
            unit: '#05-04',
            postalCode: '268820',
            country: 'SG',
            agencyId: null,
            createdById: 'agent-1',
            agency: null,
            tenancies: [],
          }
        : null,
    ),
    delete: vi.fn(async () => {
      state.propertyDeleted = true
    }),
  },
  tenancy: {
    findMany: vi.fn(async () => []),
  },
  accountDeletionRequest: {
    findFirst: vi.fn(async () => null),
  },
  marketingAsset: {
    findMany: vi.fn(async () => state.assets),
    deleteMany: vi.fn(async (args: { where: unknown }) => {
      state.deletedAssetsWhere = args.where
      return { count: state.assets.length }
    }),
  },
  stagingCreditLedger: {
    updateMany: vi.fn(async () => ({ count: 0 })),
  },
  propertyListing: {
    findUnique: vi.fn(async () => state.listing),
    deleteMany: vi.fn(async (args: { where: unknown }) => {
      state.deletedListingsWhere = args.where
      return { count: state.listing ? 1 : 0 }
    }),
  },
  storagePurge: {
    createMany: vi.fn(async (args: { data: Array<{ path: string; isPrefix: boolean }> }) => {
      state.purges.push(...args.data)
      return { count: args.data.length }
    }),
  },
  $queryRaw: vi.fn(async () => []),
}

vi.mock('@/lib/db', () => ({
  db: {
    property: {
      findFirst: (...args: unknown[]) => txMock.property.findFirst(...(args as [])),
      findMany: vi.fn(async () => state.standaloneProperties),
    },
    inspection: {
      findMany: vi.fn(async () => state.inspections),
    },
    room: {
      groupBy: vi.fn(async () => []),
    },
    signature: {
      findMany: vi.fn(async () => []),
    },
    reportAddendum: {
      groupBy: vi.fn(async () => []),
    },
    maintenanceCase: {
      groupBy: vi.fn(async () => []),
    },
    assessmentResponse: {
      findMany: vi.fn(async () => []),
    },
    stakeholder: {
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.stakeholderUpdates.push(data)
        state.stakeholder = { ...state.stakeholder, ...data }
        return state.stakeholder
      }),
      findUniqueOrThrow: vi.fn(async () => state.stakeholder),
    },
    tenancy: {
      findMany: vi.fn(async () => []),
    },
    agencyMembership: {
      findFirst: vi.fn(async () => null),
    },
    $queryRaw: vi.fn(async () => []),
    $transaction: vi.fn(async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock)),
  },
}))

vi.mock('@/lib/property-history', () => ({
  recordEvent: vi.fn(async (_tx: unknown, event: { kind: string; summary: string; propertyId: string }) => {
    state.events.push(event)
  }),
}))

vi.mock('@/lib/auth', () => ({
  actsAsAgent: vi.fn(() => ({})),
  managedTenancies: vi.fn(() => ({})),
  standalonePropertyScope: vi.fn(() => ({})),
  tenancyScope: vi.fn(() => ({})),
  inspectionScope: vi.fn(() => ({})),
  inspectionWorkScope: vi.fn(() => ({})),
  managedStandalonePropertyScope: vi.fn(() => ({})),
  listTenancies: vi.fn(async () => []),
  propertyState: vi.fn((p: { trashedAt?: Date | null; archivedAt?: Date | null }) =>
    p.trashedAt ? 'TRASHED' : p.archivedAt ? 'ARCHIVED' : 'ACTIVE',
  ),
  propertyStage: vi.fn(() => ({ stage: 'RUNNING', next: null })),
  stageLabels: { RUNNING: 'Tenancy running', PRE_LEASE: 'Ready to lease' },
}))

vi.mock('@/lib/home-tasks', () => ({
  homeContexts: vi.fn(async () => ({ work: true, landlord: false, tenant: false })),
}))

vi.mock('@/lib/storage', () => ({
  CAPTURE_BUCKET: 'captures',
  captureExists: vi.fn(async () => true),
  createDownloadUrl: vi.fn(async () => null),
  createDownloadUrls: vi.fn(async () => new Map()),
  createUploadUrl: vi.fn(async () => 'https://upload.test'),
  downloadCapture: vi.fn(),
  captureInfo: vi.fn(),
  removeCaptures: vi.fn(),
  uploadBytes: vi.fn(),
}))

import { deleteMarketingCampaign } from '@/lib/marketing-media'
import { updateAccountProfile } from '@/lib/account-profile'
import { propertyWork } from '@/lib/property-work'

describe('deleteMarketingCampaign, updateAccountProfile, and landlord work search metadata', () => {
  beforeEach(() => {
    state.authorizedProperty = true
    state.deletedListingsWhere = null
    state.deletedAssetsWhere = null
    state.purges = []
    state.events = []
    state.propertyDeleted = false
    state.stakeholderUpdates = []
    state.inspections = []
    state.standaloneProperties = []
    state.stakeholder = {
      id: 'agent-1',
      name: 'old-name',
      email: 'agent@example.com',
      phone: null,
      country: 'SG',
    }
  })

  it('deletes listing and marketing assets, schedules storage purge, records history, and keeps property intact', async () => {
    const result = await deleteMarketingCampaign('p1', 'agent-1')

    expect(result).toEqual({ ok: true, deletedPhotos: 2, deletedListing: true })
    expect(state.deletedListingsWhere).toEqual({ propertyId: 'p1' })
    expect(state.deletedAssetsWhere).toEqual({ propertyId: 'p1' })
    expect(state.purges.map((item) => item.path)).toEqual([
      'marketing/p1/a1.jpg',
      'marketing/p1/a2.jpg',
      'marketing/p1/a2.poster.webp',
    ])
    expect(state.events).toEqual([
      {
        propertyId: 'p1',
        tenancyId: null,
        inspectionId: null,
        actorId: 'agent-1',
        kind: 'MARKETING_CAMPAIGN_DELETED',
        summary: 'deleted the marketing campaign',
      },
    ])
    expect(state.propertyDeleted).toBe(false)
  })

  it('refuses unauthorized campaign deletion with Property not found', async () => {
    state.authorizedProperty = false
    await expect(deleteMarketingCampaign('p1', 'outsider')).rejects.toThrow('Property not found')
  })

  it('updates profile name, phone, and country without requiring agency branding', async () => {
    const updated = await updateAccountProfile('agent-1', {
      name: '  Yuxi Lin ',
      phone: ' +65 9123 4567 ',
      country: 'MY',
    })

    expect(state.stakeholderUpdates).toEqual([
      { name: 'Yuxi Lin', phone: '+65 9123 4567', country: 'MY' },
    ])
    expect(updated).toMatchObject({
      id: 'agent-1',
      name: 'Yuxi Lin',
      email: 'agent@example.com',
      phone: '+65 9123 4567',
      country: 'MY',
    })

    const clearedPhone = await updateAccountProfile('agent-1', { phone: '   ' })
    expect(clearedPhone.phone).toBeNull()

    await expect(updateAccountProfile('agent-1', { name: '   ' })).rejects.toThrow()
  })

  it('includes landlord name in propertyWork results for search', async () => {
    state.inspections = [
      {
        id: 'insp-1',
        kind: 'CHECK_IN',
        status: 'DRAFT',
        createdAt: new Date('2026-12-01T00:00:00Z'),
        conductedAt: null,
        tenancy: {
          id: 'ten-1',
          startDate: new Date('2026-12-01T00:00:00Z'),
          endDate: new Date('2027-11-30T00:00:00Z'),
          createdAt: new Date('2026-12-01T00:00:00Z'),
          landlordId: 'll-1',
          tenantId: 'tt-1',
          landlord: { name: 'Kelvin Lim' },
          tenant: { name: 'Tan Wei Ming' },
          agency: { name: 'PropNex Team' },
          agent: { name: 'Yuxi Lin' },
          property: {
            id: 'prop-1',
            line1: '38 Cairnhill',
            unit: '#12-04',
            postalCode: '229658',
            country: 'SG',
            trashedAt: null,
            archivedAt: null,
            trashExpiresAt: null,
          },
        },
      },
    ]

    const rows = await propertyWork('agent-1')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      id: 'prop-1',
      landlord: 'Kelvin Lim',
      tenant: 'Tan Wei Ming',
    })
  })
})
