import sharp from 'sharp'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FREE_MONTHLY_STAGINGS, PRO_MONTHLY_STAGINGS } from '@/lib/plan-limits'

const state = vi.hoisted(() => ({
  plan: 'FREE' as 'FREE' | 'PRO',
  needsMoreSeats: false,
  ledger: [] as Array<{
    id: string
    stakeholderId: string
    agencyId: string | null
    assetId: string | null
    delta: number
    bucket: string
    status: string
    reason: string
    qualityTier: string | null
    createdAt: Date
  }>,
  assets: [] as Array<{
    id: string
    propertyId: string
    roomLabel: string
    sortOrder: number
    variant: string
    storagePath: string
    posterPath: string | null
    mimeType: string
  }>,
  removedPaths: [] as string[],
  uploadedPaths: [] as string[],
}))

vi.mock('@/lib/plan', () => ({
  workspacePlan: vi.fn(async () => ({
    plan: state.plan,
    seats: state.plan === 'PRO' ? 1 : 1,
    needsMoreSeats: state.needsMoreSeats,
  })),
  subscriptionIsLive: vi.fn(() => state.plan === 'PRO'),
}))

vi.mock('@/lib/storage-quota', () => ({
  StorageQuotaError: class StorageQuotaError extends Error {},
  assertWithinStorageQuota: vi.fn(async () => ({})),
}))

vi.mock('@/lib/property-history', () => ({
  recordEvent: vi.fn(async () => {}),
}))

vi.mock('@/lib/storage', () => ({
  CAPTURE_BUCKET: 'captures',
  createUploadUrl: vi.fn(async (path: string) => ({ signedUrl: `https://r2.test/${path}`, token: '' })),
  captureExists: vi.fn(async () => true),
  captureInfo: vi.fn(async () => ({ size: 1000, contentType: 'image/jpeg' })),
  downloadCapture: vi.fn(async () => {
    const buf = await sharp({
      create: { width: 64, height: 48, channels: 3, background: { r: 90, g: 90, b: 90 } },
    })
      .jpeg({ quality: 85 })
      .toBuffer()
    return new Uint8Array(buf)
  }),
  uploadBytes: vi.fn(async (path: string) => {
    state.uploadedPaths.push(path)
    return path
  }),
  removeCaptures: vi.fn(async (paths: string[]) => {
    state.removedPaths.push(...paths)
  }),
  createDownloadUrls: vi.fn(async (paths: string[]) => {
    return new Map(paths.map((p) => [p, `https://r2.test/signed/${p}`]))
  }),
}))

vi.mock('@/lib/db', () => {
  const sumDelta = (
    where: {
      stakeholderId?: string
      bucket?: string
      status?: { in: string[] }
      delta?: { lt: number }
      createdAt?: { gte: Date }
    },
  ) => {
    let total = 0
    for (const row of state.ledger) {
      if (where.stakeholderId && row.stakeholderId !== where.stakeholderId) continue
      if (where.bucket && row.bucket !== where.bucket) continue
      if (where.status && !where.status.in.includes(row.status)) continue
      if (where.delta && !(row.delta < where.delta.lt)) continue
      if (where.createdAt && row.createdAt < where.createdAt.gte) continue
      total += row.delta
    }
    return total
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mockDb: any = {
    $executeRaw: vi.fn(async () => 0),
    $queryRaw: vi.fn(async () => []),
    $transaction: async <T>(fn: (tx: typeof mockDb) => Promise<T>) => fn(mockDb),
    stakeholder: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({
        id: where.id,
        teamId: null,
        email: 'agent@kivilo.test',
      })),
    },
    accountDeletionRequest: {
      findFirst: vi.fn(async () => null),
    },
    property: {
      findUnique: vi.fn(async () => ({ agencyId: null })),
      findFirst: vi.fn(async ({ where }: { where: { AND?: Array<{ id?: string }> } }) => {
        const id = where.AND?.[0]?.id ?? 'prop-1'
        return {
          id,
          line1: '10 Scotts Road',
          unit: null,
          postalCode: '228211',
          country: 'SG',
          agencyId: null,
          createdById: 'agent-1',
          agency: null,
          tenancies: [],
        }
      }),
    },
    tenancy: {
      findMany: vi.fn(async () => []),
    },
    marketingAsset: {
      findFirst: vi.fn(async ({ where }: { where: { id: string; propertyId: string } }) => {
        return state.assets.find((a) => a.id === where.id && a.propertyId === where.propertyId) ?? null
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          createdAt: new Date(),
          sourceAssetId: null,
          stagingStyle: null,
          qualityTier: 'STANDARD',
          creditsCost: 0,
          width: 64,
          height: 48,
          ...data,
        }
        state.assets.push(row as unknown as (typeof state.assets)[number])
        return row
      }),
    },
    stagingCreditLedger: {
      aggregate: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        const sum = sumDelta(where as Parameters<typeof sumDelta>[0])
        return { _sum: { delta: sum } }
      }),
      count: vi.fn(async ({ where }: { where: Parameters<typeof sumDelta>[0] }) => {
        return state.ledger.filter(
          (row) =>
            (!where.stakeholderId || row.stakeholderId === where.stakeholderId) &&
            (!where.status || where.status.in.includes(row.status)) &&
            (!where.delta || row.delta < where.delta.lt) &&
            (!where.createdAt || row.createdAt >= where.createdAt.gte),
        ).length
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: `led_${state.ledger.length + 1}`,
          assetId: null,
          agencyId: null,
          qualityTier: null,
          createdAt: new Date(),
          ...data,
        } as (typeof state.ledger)[number]
        state.ledger.push(row)
        return row
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = state.ledger.find((r) => r.id === where.id)!
        Object.assign(row, data)
        return row
      }),
      updateMany: vi.fn(async ({ where, data }: { where: { id: { in: string[] }; status?: string }; data: Record<string, unknown> }) => {
        let count = 0
        for (const row of state.ledger) {
          if (where.id.in.includes(row.id) && (!where.status || row.status === where.status)) {
            Object.assign(row, data)
            count += 1
          }
        }
        return { count }
      }),
    },
  }
  return { db: mockDb }
})

import { MarketingMediaError } from '@/lib/marketing-media-errors'
import { stageMarketingAsset, stagingUsageForActor } from '@/lib/marketing-media'

async function sampleJpeg() {
  const buf = await sharp({
    create: { width: 64, height: 48, channels: 3, background: { r: 160, g: 150, b: 140 } },
  })
    .jpeg({ quality: 85 })
    .toBuffer()
  return new Uint8Array(buf)
}

describe('immutable StagingCreditLedger reservation and burn order', () => {
  beforeEach(() => {
    state.plan = 'FREE'
    state.needsMoreSeats = false
    state.ledger = []
    state.uploadedPaths = []
    state.removedPaths = []
    state.assets = [
      {
        id: 'orig-1',
        propertyId: 'prop-1',
        roomLabel: 'Living room',
        sortOrder: 0,
        variant: 'ORIGINAL',
        storagePath: 'marketing/prop-1/orig-1.jpg',
        posterPath: 'marketing/prop-1/orig-1.poster.webp',
        mimeType: 'image/jpeg',
      },
    ]
  })

  it('commits ledger debit that survives asset deletion and refunds failed Gemini staging + uploads', async () => {
    const stagedJpg = await sampleJpeg()
    await stageMarketingAsset(
      'prop-1',
      'orig-1',
      'agent-1',
      { style: 'JAPANDI', quality: 'STANDARD' },
      { transport: async () => ({ bytes: stagedJpg, mimeType: 'image/jpeg' }) },
    )

    expect(state.ledger).toHaveLength(1)
    expect(state.ledger[0]).toMatchObject({ bucket: 'ALLOWANCE', status: 'COMMITTED', delta: -1 })

    // Simulate deleting the asset row: ledger stays and remaining stays FREE_MONTHLY_STAGINGS - 1.
    state.assets = state.assets.filter((a) => a.variant === 'ORIGINAL')
    expect(await stagingUsageForActor('agent-1', null)).toMatchObject({ used: 1, remaining: FREE_MONTHLY_STAGINGS - 1 })

    // Simulate failed Gemini transport on Pro: reserves then refunds, zero leaked charges.
    state.plan = 'PRO'
    state.ledger = []
    await expect(
      stageMarketingAsset(
        'prop-1',
        'orig-1',
        'agent-1',
        { style: 'MINIMALIST', quality: 'STUDIO_HD' },
        {
          transport: async () => {
            expect(state.ledger[0].status).toBe('RESERVED')
            throw new Error('Gemini 500')
          },
        },
      ),
    ).rejects.toThrow('Gemini 500')
    expect(state.ledger[0]).toMatchObject({ status: 'REFUNDED', reason: 'STAGE_FAILED' })
    expect(await stagingUsageForActor('agent-1', null)).toMatchObject({
      used: 0,
      remaining: PRO_MONTHLY_STAGINGS,
    })
  })

  it('blocks staging when needsMoreSeats and burns monthly allowance before top-up credits', async () => {
    state.plan = 'PRO'
    state.needsMoreSeats = true
    expect(await stagingUsageForActor('agent-1', 'agency-1')).toMatchObject({
      limit: 0,
      remaining: 0,
      needsMoreSeats: true,
    })
    const stagedJpg = await sampleJpeg()
    await expect(
      stageMarketingAsset(
        'prop-1',
        'orig-1',
        'agent-1',
        { style: 'MODERN_CONDO', quality: 'STANDARD' },
        { transport: async () => ({ bytes: stagedJpg, mimeType: 'image/jpeg' }) },
      ),
    ).rejects.toMatchObject({ code: 'staging_limit_reached' })

    // Restore seats, leave 1 monthly allowance credit + 5 top-up credits, and run 2-credit HD staging.
    state.needsMoreSeats = false
    state.ledger.push(
      {
        id: 'used_allowance',
        stakeholderId: 'agent-1',
        agencyId: null,
        assetId: 'prev-a',
        delta: -(PRO_MONTHLY_STAGINGS - 1),
        bucket: 'ALLOWANCE',
        status: 'COMMITTED',
        reason: 'STAGE_COMMIT',
        qualityTier: 'STANDARD',
        createdAt: new Date(),
      },
      {
        id: 'topup_5',
        stakeholderId: 'agent-1',
        agencyId: null,
        assetId: null,
        delta: 5,
        bucket: 'TOPUP',
        status: 'COMMITTED',
        reason: 'TOPUP_GRANT',
        qualityTier: null,
        createdAt: new Date(),
      },
    )

    expect(await stagingUsageForActor('agent-1', null)).toMatchObject({
      used: PRO_MONTHLY_STAGINGS - 1,
      limit: PRO_MONTHLY_STAGINGS,
      topupRemaining: 5,
      remaining: 6,
    })

    const res = await stageMarketingAsset(
      'prop-1',
      'orig-1',
      'agent-1',
      { style: 'LUXURY_GCB', quality: 'STUDIO_HD' },
      { transport: async () => ({ bytes: stagedJpg, mimeType: 'image/jpeg' }) },
    )
    expect(res.creditsCost).toBe(2)

    const usageAfter = await stagingUsageForActor('agent-1', null)
    expect(usageAfter).toMatchObject({ used: PRO_MONTHLY_STAGINGS, topupRemaining: 4, remaining: 4 })
  })

  it('retries once with correction note when verifier detects missing windows and commits 1 credit on pass', async () => {
    const stagedJpg = await sampleJpeg()
    const seenPrompts: string[] = []
    let verifyCalls = 0

    const asset = await stageMarketingAsset(
      'prop-1',
      'orig-1',
      'agent-1',
      { style: 'LUXURY_GCB', quality: 'STANDARD' },
      {
        transport: async ({ prompt }) => {
          seenPrompts.push(prompt)
          return { bytes: stagedJpg, mimeType: 'image/jpeg' }
        },
        verifier: async () => {
          verifyCalls += 1
          if (verifyCalls === 1) {
            return {
              windowsPreserved: false,
              openingsPreserved: true,
              violation: 'The sheer-curtained window behind the sofa was replaced with a solid wall.',
            }
          }
          return {
            windowsPreserved: true,
            openingsPreserved: true,
            violation: null,
          }
        },
      },
    )

    expect(asset.variant).toBe('STAGED')
    expect(seenPrompts).toHaveLength(2)
    expect(seenPrompts[0]).not.toContain('CORRECTION REQUIRED')
    expect(seenPrompts[1]).toContain('CORRECTION REQUIRED (PREVIOUS RENDER REJECTED)')
    expect(seenPrompts[1]).toContain(
      'The sheer-curtained window behind the sofa was replaced with a solid wall.',
    )
    expect(state.ledger).toHaveLength(1)
    expect(state.ledger[0]).toMatchObject({ status: 'COMMITTED', delta: -1 })
    expect(await stagingUsageForActor('agent-1', null)).toMatchObject({ used: 1, remaining: FREE_MONTHLY_STAGINGS - 1 })
    expect(state.uploadedPaths).toHaveLength(2)
  })

  it('rejects and refunds credit with zero storage uploads when both staging attempts fail window verification', async () => {
    const stagedJpg = await sampleJpeg()
    let transportCalls = 0
    let verifyCalls = 0

    await expect(
      stageMarketingAsset(
        'prop-1',
        'orig-1',
        'agent-1',
        { style: 'LUXURY_GCB', quality: 'STANDARD' },
        {
          transport: async () => {
            transportCalls += 1
            return { bytes: stagedJpg, mimeType: 'image/jpeg' }
          },
          verifier: async () => {
            verifyCalls += 1
            return {
              windowsPreserved: false,
              openingsPreserved: true,
              violation: 'The window was replaced with framed art.',
            }
          },
        },
      ),
    ).rejects.toMatchObject({
      name: 'MarketingMediaError',
      code: 'staging_failed',
      message: expect.stringContaining('Your credit was not used'),
    } satisfies Partial<MarketingMediaError>)

    expect(transportCalls).toBe(2)
    expect(verifyCalls).toBe(2)
    expect(state.ledger).toHaveLength(1)
    expect(state.ledger[0]).toMatchObject({ status: 'REFUNDED', reason: 'STAGE_FAILED' })
    expect(await stagingUsageForActor('agent-1', null)).toMatchObject({ used: 0, remaining: FREE_MONTHLY_STAGINGS })
    expect(state.uploadedPaths).toEqual([])
  })
})
