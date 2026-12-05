import sharp from 'sharp'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MarketingMediaError } from '@/lib/marketing-media-errors'
import { PRO_MONTHLY_STAGINGS } from '@/lib/plan-limits'

const state = vi.hoisted(() => ({
  plan: 'PRO' as 'FREE' | 'PRO',
  needsMoreSeats: false,
  scheduleNotifCalls: 0,
  assets: [] as Array<{
    id: string
    propertyId: string
    uploadedById: string | null
    roomLabel: string
    variant: string
    stagingStyle: string | null
    qualityTier: string
    creditsCost: number
    sourceAssetId: string | null
    storagePath: string
    posterPath: string | null
    mimeType: string
    sizeBytes: number | null
    width: number | null
    height: number | null
    sortOrder: number
    createdAt: Date
  }>,
  jobs: [] as Array<{
    id: string
    batchId: string
    propertyId: string
    sourceAssetId: string
    requestedById: string
    agencyId: string | null
    style: string
    qualityTier: string
    creditsCost: number
    status: string
    attempts: number
    resultAssetId: string | null
    errorMessage: string | null
    leaseUntil: Date | null
    startedAt: Date | null
    completedAt: Date | null
    createdAt: Date
    updatedAt: Date
  }>,
  ledger: [] as Array<{
    id: string
    stakeholderId: string
    agencyId: string | null
    assetId: string | null
    stagingJobId: string | null
    delta: number
    bucket: string
    status: string
    reason: string
    qualityTier: string | null
    createdAt: Date
  }>,
  notifications: [] as Array<Record<string, unknown>>,
  events: [] as Array<Record<string, unknown>>,
  uploadedPaths: [] as string[],
  removedPaths: [] as string[],
}))

vi.mock('next/server', () => ({
  after: vi.fn((fn: () => Promise<void> | void) => {
    void fn
  }),
}))

vi.mock('@/lib/plan', () => ({
  workspacePlan: vi.fn(async () => ({
    plan: state.plan,
    seats: 1,
    needsMoreSeats: state.needsMoreSeats,
  })),
  subscriptionIsLive: vi.fn(() => state.plan === 'PRO'),
}))

vi.mock('@/lib/storage-quota', () => ({
  StorageQuotaError: class StorageQuotaError extends Error {},
  assertWithinStorageQuota: vi.fn(async () => ({})),
}))

vi.mock('@/lib/property-history', () => ({
  recordEvent: vi.fn(async (_tx: unknown, payload: Record<string, unknown>) => {
    state.events.push(payload)
  }),
}))

vi.mock('@/lib/notification-outbox', () => ({
  scheduleNotificationDelivery: vi.fn(() => {
    state.scheduleNotifCalls += 1
  }),
}))

vi.mock('@/lib/storage', () => ({
  CAPTURE_BUCKET: 'captures',
  createUploadUrl: vi.fn(async (path: string) => ({ signedUrl: `https://r2.test/${path}`, token: '' })),
  captureExists: vi.fn(async () => true),
  captureInfo: vi.fn(async () => ({ size: 1000, contentType: 'image/jpeg' })),
  downloadCapture: vi.fn(async () => {
    const buf = await sharp({
      create: { width: 80, height: 60, channels: 3, background: { r: 100, g: 110, b: 120 } },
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
  const sumDelta = (where: Record<string, unknown>) => {
    let total = 0
    for (const row of state.ledger) {
      if (where.stakeholderId && row.stakeholderId !== where.stakeholderId) continue
      if (where.bucket && row.bucket !== where.bucket) continue
      const statusFilter = where.status as { in?: string[] } | undefined
      if (statusFilter?.in && !statusFilter.in.includes(row.status)) continue
      const deltaFilter = where.delta as { lt?: number } | undefined
      if (deltaFilter?.lt !== undefined && !(row.delta < deltaFilter.lt)) continue
      const createdAtFilter = where.createdAt as { gte?: Date } | undefined
      if (createdAtFilter?.gte && row.createdAt < createdAtFilter.gte) continue
      total += row.delta
    }
    return total
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mockDb: any = {
    $executeRaw: vi.fn(async () => 0),
    $queryRaw: vi.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const sql = strings.join(' ')
      if (sql.includes('UPDATE "MarketingStagingJob"')) {
        const leaseUntil = values[0] as Date
        const now = values[1] as Date
        const preferredBatch = values[3] as string
        const limit = values[4] as number
        const queued = state.jobs
          .filter((j) => j.status === 'QUEUED')
          .sort((a, b) => {
            const ap = a.batchId === preferredBatch ? 0 : 1
            const bp = b.batchId === preferredBatch ? 0 : 1
            if (ap !== bp) return ap - bp
            return a.createdAt.getTime() - b.createdAt.getTime()
          })
          .slice(0, limit)
        for (const job of queued) {
          job.status = 'PROCESSING'
          job.attempts += 1
          job.leaseUntil = leaseUntil
          job.startedAt = job.startedAt ?? now
          job.updatedAt = now
        }
        return queued.map((j) => ({
          id: j.id,
          batchId: j.batchId,
          propertyId: j.propertyId,
          sourceAssetId: j.sourceAssetId,
          requestedById: j.requestedById,
          agencyId: j.agencyId,
          style: j.style,
          qualityTier: j.qualityTier,
          creditsCost: j.creditsCost,
          attempts: j.attempts,
        }))
      }
      return []
    }),
    $transaction: async <T>(fn: (tx: typeof mockDb) => Promise<T>) => {
      const snapAssets = state.assets.map((a) => ({ ...a }))
      const snapJobs = state.jobs.map((j) => ({ ...j }))
      const snapLedger = state.ledger.map((l) => ({ ...l }))
      const snapNotifs = state.notifications.map((n) => ({ ...n }))
      const snapEvents = state.events.map((e) => ({ ...e }))
      try {
        return await fn(mockDb)
      } catch (err) {
        state.assets = snapAssets
        state.jobs = snapJobs
        state.ledger = snapLedger
        state.notifications = snapNotifs
        state.events = snapEvents
        throw err
      }
    },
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
      findFirst: vi.fn(async ({ where }: { where: { AND?: Array<{ id?: string }>; id?: string } }) => {
        const id = where.id ?? where.AND?.[0]?.id ?? 'prop-1'
        return {
          id,
          line1: '10 Scotts Road',
          unit: '#08-01',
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
      findMany: vi.fn(async ({ where }: { where: { id?: { in: string[] }; propertyId: string } }) => {
        return state.assets.filter(
          (a) => a.propertyId === where.propertyId && (!where.id?.in || where.id.in.includes(a.id)),
        )
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          createdAt: new Date(),
          sourceAssetId: null,
          stagingStyle: null,
          qualityTier: 'STANDARD',
          creditsCost: 1,
          sizeBytes: 100,
          width: 80,
          height: 60,
          uploadedById: 'agent-1',
          posterPath: null,
          ...data,
        } as (typeof state.assets)[number]
        state.assets.push(row)
        return row
      }),
    },
    marketingStagingJob: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const now = new Date()
        const row = {
          id: `job_${state.jobs.length + 1}`,
          attempts: 0,
          resultAssetId: null,
          errorMessage: null,
          leaseUntil: null,
          startedAt: null,
          completedAt: null,
          createdAt: new Date(now.getTime() + state.jobs.length),
          updatedAt: now,
          agencyId: null,
          qualityTier: 'STANDARD',
          creditsCost: 1,
          status: 'QUEUED',
          ...data,
        } as (typeof state.jobs)[number]
        state.jobs.push(row)
        return row
      }),
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return state.jobs.filter((job) => {
          if (where.propertyId && job.propertyId !== where.propertyId) return false
          if (where.batchId && job.batchId !== where.batchId) return false
          if (where.style && job.style !== where.style) return false
          if (where.qualityTier && job.qualityTier !== where.qualityTier) return false
          const srcFilter = where.sourceAssetId as { in?: string[] } | undefined
          if (srcFilter?.in && !srcFilter.in.includes(job.sourceAssetId)) return false
          const statusFilter = where.status as string | { in?: string[] } | undefined
          if (typeof statusFilter === 'string' && job.status !== statusFilter) return false
          if (statusFilter && typeof statusFilter === 'object' && statusFilter.in && !statusFilter.in.includes(job.status)) {
            return false
          }
          const leaseFilter = where.leaseUntil as { lt?: Date } | undefined
          if (leaseFilter?.lt && (!job.leaseUntil || job.leaseUntil >= leaseFilter.lt)) return false
          return true
        })
      }),
      count: vi.fn(async ({ where }: { where: { status?: string } }) => {
        return state.jobs.filter((j) => !where.status || j.status === where.status).length
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = state.jobs.find((j) => j.id === where.id)!
        Object.assign(row, data, { updatedAt: new Date() })
        return row
      }),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: {
            id?: string
            status?: string
            attempts?: number
            leaseUntil?: { lt?: Date }
          }
          data: Record<string, unknown>
        }) => {
          let count = 0
          for (const row of state.jobs) {
            if (where.id && row.id !== where.id) continue
            if (where.status && row.status !== where.status) continue
            if (where.attempts !== undefined && row.attempts !== where.attempts) continue
            if (
              where.leaseUntil?.lt &&
              (!row.leaseUntil || row.leaseUntil >= where.leaseUntil.lt)
            ) {
              continue
            }
            Object.assign(row, data, { updatedAt: new Date() })
            count += 1
          }
          return { count }
        },
      ),
    },
    stagingCreditLedger: {
      aggregate: vi.fn(async ({ where }: { where: Record<string, unknown> }) => ({
        _sum: { delta: sumDelta(where) },
      })),
      count: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return state.ledger.filter((row) => {
          if (where.stakeholderId && row.stakeholderId !== where.stakeholderId) return false
          const statusFilter = where.status as { in?: string[] } | undefined
          if (statusFilter?.in && !statusFilter.in.includes(row.status)) return false
          const deltaFilter = where.delta as { lt?: number } | undefined
          if (deltaFilter?.lt !== undefined && !(row.delta < deltaFilter.lt)) return false
          const createdFilter = where.createdAt as { gte?: Date } | undefined
          if (createdFilter?.gte && row.createdAt < createdFilter.gte) return false
          return true
        }).length
      }),
      findMany: vi.fn(async ({ where }: { where: { stagingJobId?: string; status?: string } }) => {
        return state.ledger.filter(
          (row) =>
            (!where.stagingJobId || row.stagingJobId === where.stagingJobId) &&
            (!where.status || row.status === where.status),
        )
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: `led_${state.ledger.length + 1}`,
          assetId: null,
          agencyId: null,
          stagingJobId: null,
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
      updateMany: vi.fn(async ({ where, data }: { where: { id?: { in: string[] }; stagingJobId?: string; status?: string }; data: Record<string, unknown> }) => {
        let count = 0
        for (const row of state.ledger) {
          if (where.id?.in && !where.id.in.includes(row.id)) continue
          if (where.stagingJobId && row.stagingJobId !== where.stagingJobId) continue
          if (where.status && row.status !== where.status) continue
          Object.assign(row, data)
          count += 1
        }
        return { count }
      }),
    },
    notification: {
      createMany: vi.fn(async ({ data }: { data: Array<Record<string, unknown>> }) => {
        for (const item of data) {
          if (!state.notifications.some((n) => n.dedupeKey === item.dedupeKey)) {
            state.notifications.push(item)
          }
        }
        return { count: data.length }
      }),
    },
  }
  return { db: mockDb }
})

import {
  enqueueMarketingStagingBatch,
  processStagingJobs,
} from '@/lib/marketing-staging-jobs'
import { stagingUsageForActor } from '@/lib/marketing-media'

async function sampleJpeg() {
  const buf = await sharp({
    create: { width: 80, height: 60, channels: 3, background: { r: 160, g: 150, b: 140 } },
  })
    .jpeg({ quality: 85 })
    .toBuffer()
  return new Uint8Array(buf)
}

function seedOriginals(count: number) {
  for (let i = 1; i <= count; i++) {
    state.assets.push({
      id: `orig-${i}`,
      propertyId: 'prop-1',
      uploadedById: 'agent-1',
      roomLabel: i === 1 ? 'Living room' : `Bedroom ${i}`,
      variant: 'ORIGINAL',
      stagingStyle: null,
      qualityTier: 'STANDARD',
      creditsCost: 0,
      sourceAssetId: null,
      storagePath: `marketing/prop-1/orig-${i}.jpg`,
      posterPath: `marketing/prop-1/orig-${i}.poster.webp`,
      mimeType: 'image/jpeg',
      sizeBytes: 1000,
      width: 80,
      height: 60,
      sortOrder: i - 1,
      createdAt: new Date(),
    })
  }
}

describe('marketing batch staging queue and worker', () => {
  beforeEach(() => {
    state.plan = 'PRO'
    state.needsMoreSeats = false
    state.scheduleNotifCalls = 0
    state.assets = []
    state.jobs = []
    state.ledger = []
    state.notifications = []
    state.events = []
    state.uploadedPaths = []
    state.removedPaths = []
    seedOriginals(4)
  })

  it('enqueues a deduplicated batch, burns allowance before topup, skips duplicates, and blocks shortfall', async () => {
    state.ledger.push(
      {
        id: 'prev_allowance',
        stakeholderId: 'agent-1',
        agencyId: null,
        assetId: 'old-1',
        stagingJobId: null,
        delta: -(PRO_MONTHLY_STAGINGS - 1),
        bucket: 'ALLOWANCE',
        status: 'COMMITTED',
        reason: 'STAGE_COMMIT',
        qualityTier: 'STANDARD',
        createdAt: new Date(Date.now() - 2 * 3600_000),
      },
      {
        id: 'top_5',
        stakeholderId: 'agent-1',
        agencyId: null,
        assetId: null,
        stagingJobId: null,
        delta: 5,
        bucket: 'TOPUP',
        status: 'COMMITTED',
        reason: 'TOPUP_GRANT',
        qualityTier: null,
        createdAt: new Date(Date.now() - 2 * 3600_000),
      },
    )

    // Add a derived asset pointing to orig-1; batch should dedupe [orig-1, derived-1, orig-2, orig-3].
    state.assets.push({
      ...state.assets[0],
      id: 'derived-1',
      variant: 'ENHANCED',
      sourceAssetId: 'orig-1',
    })

    const queued = await enqueueMarketingStagingBatch(
      'prop-1',
      'agent-1',
      {
        assetIds: ['orig-1', 'derived-1', 'orig-2', 'orig-3'],
        style: 'MODERN_CONDO',
        quality: 'STANDARD',
      },
      { allowWithoutApiKey: true },
    )

    expect(queued.jobs).toHaveLength(3)
    expect(queued.jobs.map((j) => j.sourceAssetId)).toEqual(['orig-1', 'orig-2', 'orig-3'])
    expect(queued.skippedDuplicateCount).toBe(0)
    expect(queued.stagingUsage).toMatchObject({
      used: PRO_MONTHLY_STAGINGS,
      topupRemaining: 3,
      remaining: 3,
    })

    // Re-submitting the same active style/quality returns existing active jobs with 0 extra debits.
    const dup = await enqueueMarketingStagingBatch(
      'prop-1',
      'agent-1',
      {
        assetIds: ['orig-1', 'orig-2'],
        style: 'MODERN_CONDO',
        quality: 'STANDARD',
      },
      { allowWithoutApiKey: true },
    )
    expect(dup.skippedDuplicateCount).toBe(2)
    expect(await stagingUsageForActor('agent-1', null)).toMatchObject({ remaining: 3 })

    // Asking for 2 HD (2K) photos = 4 credits when only 3 remain rejects cleanly.
    await expect(
      enqueueMarketingStagingBatch(
        'prop-1',
        'agent-1',
        {
          assetIds: ['orig-1', 'orig-4'],
          style: 'JAPANDI',
          quality: 'STUDIO_HD',
        },
        { allowWithoutApiKey: true },
      ),
    ).rejects.toMatchObject({
      name: 'MarketingMediaError',
      code: 'staging_limit_reached',
      message: expect.stringContaining('Select up to 1 photo'),
    } satisfies Partial<MarketingMediaError>)
  })

  it('enforces hourly rate limit when queuing batch jobs', async () => {
    await expect(
      enqueueMarketingStagingBatch(
        'prop-1',
        'agent-1',
        {
          assetIds: ['orig-1', 'orig-2', 'orig-3'],
          style: 'MINIMALIST',
          quality: 'STANDARD',
        },
        { allowWithoutApiKey: true, hourlyLimit: 2 },
      ),
    ).rejects.toMatchObject({
      code: 'staging_rate_limited',
      message: expect.stringContaining('up to 2 more photos'),
    })
  })

  it('processes batch concurrently, refunds failed jobs, commits passing jobs, and sends one completion notification', async () => {
    const stagedJpg = await sampleJpeg()
    const queued = await enqueueMarketingStagingBatch(
      'prop-1',
      'agent-1',
      {
        assetIds: ['orig-1', 'orig-2', 'orig-3'],
        style: 'LUXURY_GCB',
        quality: 'STANDARD',
      },
      { allowWithoutApiKey: true },
    )

    const summary = await processStagingJobs({
      batchId: queued.batchId,
      concurrency: 3,
      transport: async () => ({ bytes: stagedJpg, mimeType: 'image/jpeg' }),
      verifier: async ({ stagedBytes }) => {
        expect(stagedBytes.byteLength).toBeGreaterThan(0)
        return { windowsPreserved: true, openingsPreserved: true, violation: null }
      },
    })

    expect(summary).toMatchObject({ processed: 3, completed: 3, failed: 0, remaining: 0 })
    expect(state.notifications).toHaveLength(1)
    expect(state.notifications[0]).toMatchObject({
      kind: 'STAGING_COMPLETE',
      title: 'All 3 staged photos ready',
      href: '/properties/prop-1/marketing?tab=photos',
      dedupeKey: `staging-batch:${queued.batchId}`,
    })
    expect(state.scheduleNotifCalls).toBe(1)
  })

  it('refunds only failed jobs in a mixed batch and rescues expired leases cleanly', async () => {
    const stagedJpg = await sampleJpeg()
    const queued = await enqueueMarketingStagingBatch(
      'prop-1',
      'agent-1',
      {
        assetIds: ['orig-1', 'orig-2'],
        style: 'LUXURY_GCB',
        quality: 'STANDARD',
      },
      { allowWithoutApiKey: true },
    )

    const summary = await processStagingJobs({
      batchId: queued.batchId,
      concurrency: 2,
      transport: async ({ roomLabel }) => {
        if (roomLabel === 'Bedroom 2') {
          throw new MarketingMediaError(
            'staging_failed',
            'Window check failed for Bedroom 2. Your credit was refunded.',
          )
        }
        return { bytes: stagedJpg, mimeType: 'image/jpeg' }
      },
    })

    expect(summary).toMatchObject({ processed: 2, completed: 1, failed: 1, remaining: 0 })
    const job1 = state.jobs.find((j) => j.sourceAssetId === 'orig-1')!
    const job2 = state.jobs.find((j) => j.sourceAssetId === 'orig-2')!
    expect(job1.status).toBe('COMPLETED')
    expect(job1.resultAssetId).toBeTruthy()
    expect(job2.status).toBe('FAILED')
    expect(job2.errorMessage).toContain('Bedroom 2')

    const ledger1 = state.ledger.find((l) => l.stagingJobId === job1.id)!
    const ledger2 = state.ledger.find((l) => l.stagingJobId === job2.id)!
    expect(ledger1.status).toBe('COMMITTED')
    expect(ledger2.status).toBe('REFUNDED')
    expect(await stagingUsageForActor('agent-1', null)).toMatchObject({
      used: 1,
      remaining: PRO_MONTHLY_STAGINGS - 1,
    })

    expect(state.notifications).toHaveLength(1)
    expect(state.notifications[0]).toMatchObject({
      title: '1 of 2 staged photos ready',
      body: '#08-01, 10 Scotts Road, Singapore 228211: 1 staged, 1 skipped (credits refunded).',
    })

    // Expired lease test: attempt 1 resets to QUEUED, attempt 2 times out + refunds.
    const rescueBatch = await enqueueMarketingStagingBatch(
      'prop-1',
      'agent-1',
      {
        assetIds: ['orig-3', 'orig-4'],
        style: 'MINIMALIST',
        quality: 'STANDARD',
      },
      { allowWithoutApiKey: true },
    )
    const retryable = state.jobs.find((j) => j.id === rescueBatch.jobs[0].id)!
    const exhausted = state.jobs.find((j) => j.id === rescueBatch.jobs[1].id)!
    retryable.status = 'PROCESSING'
    retryable.attempts = 1
    retryable.leaseUntil = new Date(Date.now() - 10_000)
    exhausted.status = 'PROCESSING'
    exhausted.attempts = 2
    exhausted.leaseUntil = new Date(Date.now() - 10_000)

    const rescuedSummary = await processStagingJobs({
      batchId: rescueBatch.batchId,
      transport: async () => ({ bytes: stagedJpg, mimeType: 'image/jpeg' }),
    })

    expect(rescuedSummary).toMatchObject({ rescued: 1, timedOut: 1, completed: 1, failed: 0 })
    expect(retryable.status).toBe('COMPLETED')
    expect(exhausted.status).toBe('FAILED')
    expect(exhausted.errorMessage).toContain('timed out')
    expect(state.ledger.find((l) => l.stagingJobId === exhausted.id)?.status).toBe('REFUNDED')
  })

  it('aborts commit and fail paths cleanly if another worker reclaimed the lease', async () => {
    const stagedJpg = await sampleJpeg()

    // Commit race: worker 1 uploads bytes, but worker 2 already bumped attempts/reclaimed lease.
    const commitRace = await enqueueMarketingStagingBatch(
      'prop-1',
      'agent-1',
      { assetIds: ['orig-1'], style: 'MODERN_CONDO', quality: 'STANDARD' },
      { allowWithoutApiKey: true },
    )
    const jobA = state.jobs.find((j) => j.id === commitRace.jobs[0].id)!

    const commitSummary = await processStagingJobs({
      batchId: commitRace.batchId,
      transport: async () => {
        jobA.attempts = 2
        return { bytes: stagedJpg, mimeType: 'image/jpeg' }
      },
    })

    expect(commitSummary).toMatchObject({ processed: 1, completed: 0, failed: 1 })
    expect(state.assets.filter((a) => a.variant === 'STAGED')).toHaveLength(0)
    expect(state.removedPaths.length).toBeGreaterThanOrEqual(2)
    expect(jobA.status).toBe('PROCESSING')
    expect(jobA.attempts).toBe(2)
    expect(state.ledger.find((l) => l.stagingJobId === jobA.id)?.status).toBe('RESERVED')
    expect(state.scheduleNotifCalls).toBe(0)

    // Failure race: transport errors after lease was reclaimed by attempt 2.
    state.jobs = []
    state.ledger = []
    state.removedPaths = []
    const failRace = await enqueueMarketingStagingBatch(
      'prop-1',
      'agent-1',
      { assetIds: ['orig-2'], style: 'JAPANDI', quality: 'STANDARD' },
      { allowWithoutApiKey: true },
    )
    const jobB = state.jobs.find((j) => j.id === failRace.jobs[0].id)!

    const failSummary = await processStagingJobs({
      batchId: failRace.batchId,
      transport: async () => {
        jobB.attempts = 2
        throw new MarketingMediaError('staging_failed', 'Transport error')
      },
    })

    expect(failSummary).toMatchObject({ processed: 1, completed: 0, failed: 1 })
    expect(jobB.status).toBe('PROCESSING')
    expect(jobB.attempts).toBe(2)
    expect(state.ledger.find((l) => l.stagingJobId === jobB.id)?.status).toBe('RESERVED')
    expect(state.scheduleNotifCalls).toBe(0)
  })

  it('queues mixed-style items in one batch, deduplicates per (rootId, style), and notifies once on completion', async () => {
    const stagedJpg = await sampleJpeg()

    const first = await enqueueMarketingStagingBatch(
      'prop-1',
      'agent-1',
      {
        items: [
          { assetId: 'orig-1', style: 'MODERN_CONDO' },
          { assetId: 'orig-2', style: 'DAY_TO_DUSK' },
        ],
        quality: 'STANDARD',
      },
      { allowWithoutApiKey: true },
    )

    expect(first.jobs).toHaveLength(2)
    expect(first.jobs.map((j) => [j.sourceAssetId, j.style])).toEqual([
      ['orig-1', 'MODERN_CONDO'],
      ['orig-2', 'DAY_TO_DUSK'],
    ])

    // Same root + same style deduplicates cleanly, whereas same root + different style is queued.
    const second = await enqueueMarketingStagingBatch(
      'prop-1',
      'agent-1',
      {
        items: [
          { assetId: 'orig-1', style: 'MODERN_CONDO' },
          { assetId: 'orig-1', style: 'DECLUTTER_ONLY' },
        ],
        quality: 'STANDARD',
      },
      { allowWithoutApiKey: true },
    )
    expect(second.skippedDuplicateCount).toBe(1)
    expect(second.jobs.map((j) => [j.sourceAssetId, j.style, j.status])).toEqual([
      ['orig-1', 'DECLUTTER_ONLY', 'QUEUED'],
      ['orig-1', 'MODERN_CONDO', 'QUEUED'],
    ])

    const seenStyles: string[] = []
    const summary = await processStagingJobs({
      batchId: first.batchId,
      concurrency: 3,
      transport: async ({ style }) => {
        seenStyles.push(style)
        return { bytes: stagedJpg, mimeType: 'image/jpeg' }
      },
    })

    expect(summary).toMatchObject({ processed: 3, completed: 3, failed: 0, remaining: 0 })
    expect(seenStyles.sort()).toEqual(['DAY_TO_DUSK', 'DECLUTTER_ONLY', 'MODERN_CONDO'])
    expect(state.assets.filter((a) => a.variant === 'STAGED').map((a) => a.stagingStyle).sort()).toEqual([
      'DAY_TO_DUSK',
      'DECLUTTER_ONLY',
      'MODERN_CONDO',
    ])
    expect(state.notifications).toHaveLength(2)
  })
})
