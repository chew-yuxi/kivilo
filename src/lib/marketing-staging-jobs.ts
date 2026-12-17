import { randomUUID } from 'node:crypto'
import { after } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { propertyLabel } from '@/lib/format'
import {
  PRO_MONTHLY_STAGINGS,
  STAGING_CREDIT_COST,
} from '@/lib/plan-limits'
import { recordEvent } from '@/lib/property-history'
import { rewardReferralIfEligible } from '@/lib/referrals'
import { scheduleNotificationDelivery } from '@/lib/notification-outbox'
import { downloadCapture, removeCaptures, uploadBytes } from '@/lib/storage'
import { MarketingMediaError } from '@/lib/marketing-media-errors'
import { alertStagingFailed } from '@/lib/live-alerts'
import {
  expectedMarketingPath,
  lockMarketingProperty,
  MARKETING_QUALITY_TIERS,
  MARKETING_STAGING_STYLES,
  marketingPosterPath,
  marketingPropertyScope,
  runStagedImagePipeline,
  STAGING_HOURLY_LIMIT,
  stagingUsageForActor,
  type StagingArchitectureVerifier,
  type StagingJobView,
  type StagingTransport,
  type StagingUsageView,
} from '@/lib/marketing-media'
import type { MarketingStagingStyle } from '@/generated/prisma'

export const MAX_STAGING_BATCH_SIZE = 30
export const STAGING_JOB_MAX_ATTEMPTS = 2
export const STAGING_JOB_LEASE_MS = 140_000
export const STAGING_WORKER_CONCURRENCY = 4
export const STAGING_WORKER_BUDGET_MS = 55_000

const stageBatchItemSchema = z.object({
  assetId: z.string().trim().min(1).max(64),
  style: z.enum(MARKETING_STAGING_STYLES),
})

export const marketingStageBatchSchema = z.union([
  z.object({
    items: z
      .array(stageBatchItemSchema)
      .min(1, 'Select at least one photo to stage.')
      .max(
        MAX_STAGING_BATCH_SIZE,
        `Select up to ${MAX_STAGING_BATCH_SIZE} photos per batch.`,
      ),
    quality: z.enum(MARKETING_QUALITY_TIERS).default('STANDARD'),
  }),
  z.object({
    assetIds: z
      .array(z.string().trim().min(1).max(64))
      .min(1, 'Select at least one photo to stage.')
      .max(
        MAX_STAGING_BATCH_SIZE,
        `Select up to ${MAX_STAGING_BATCH_SIZE} photos per batch.`,
      ),
    style: z.enum(MARKETING_STAGING_STYLES),
    quality: z.enum(MARKETING_QUALITY_TIERS).default('STANDARD'),
  }),
])

export type MarketingStagingBatchResult = {
  batchId: string
  jobs: StagingJobView[]
  stagingUsage: StagingUsageView
  skippedDuplicateCount: number
}

type JobRowForView = {
  id: string
  batchId: string
  sourceAssetId: string
  style: MarketingStagingStyle
  qualityTier: string
  creditsCost: number
  status: string
  resultAssetId: string | null
  errorMessage: string | null
  createdAt: Date
  completedAt: Date | null
}

type ClaimedStagingJob = {
  id: string
  batchId: string
  propertyId: string
  sourceAssetId: string
  requestedById: string
  agencyId: string | null
  style: MarketingStagingStyle
  qualityTier: string
  creditsCost: number
  attempts: number
}

function serializeStagingJob(job: JobRowForView): StagingJobView {
  return {
    id: job.id,
    batchId: job.batchId,
    sourceAssetId: job.sourceAssetId,
    style: job.style,
    qualityTier: job.qualityTier,
    creditsCost: job.creditsCost,
    status: job.status,
    resultAssetId: job.resultAssetId,
    errorMessage: job.errorMessage,
    createdAt: job.createdAt.toISOString(),
    completedAt: job.completedAt ? job.completedAt.toISOString() : null,
  }
}

function appOrigin(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL?.trim() || process.env.KIVILO_APP_URL?.trim()
  if (raw) return raw.replace(/\/+$/, '')
  return 'https://my.kivilo.app'
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  )
}

export async function enqueueMarketingStagingBatch(
  propertyId: string,
  actorId: string,
  raw: unknown,
  options: {
    hourlyLimit?: number
    monthlyLimit?: number
    allowWithoutApiKey?: boolean
  } = {},
): Promise<MarketingStagingBatchResult> {
  const parsed = marketingStageBatchSchema.parse(raw)
  const rawItems =
    'items' in parsed
      ? parsed.items
      : parsed.assetIds.map((assetId) => ({ assetId, style: parsed.style }))
  const seenInputKeys = new Set<string>()
  const requestedItems: Array<{ assetId: string; style: MarketingStagingStyle }> = []
  for (const item of rawItems) {
    const key = `${item.assetId}:${item.style}`
    if (!seenInputKeys.has(key)) {
      seenInputKeys.add(key)
      requestedItems.push(item)
    }
  }
  const uniqueInputIds = [...new Set(requestedItems.map((item) => item.assetId))]
  const creditCost = STAGING_CREDIT_COST[parsed.quality]

  if (!options.allowWithoutApiKey && !process.env.GEMINI_API_KEY?.trim()) {
    throw new MarketingMediaError(
      'staging_unavailable',
      'Virtual staging is not enabled on this server yet.',
    )
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await db.$transaction(
        async (tx) => {
      if (
        await tx.accountDeletionRequest.findFirst({
          where: {
            stakeholderId: actorId,
            status: { in: ['PROCESSING', 'COMPLETED'] },
          },
          select: { id: true },
        })
      ) {
        throw new Error('Property not found')
      }

      const lockedProperty = await lockMarketingProperty(tx, propertyId, actorId)
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`staging-quota:${actorId}`}))`

      const matchingAssets = await tx.marketingAsset.findMany({
        where: { id: { in: uniqueInputIds }, propertyId },
        select: { id: true, sourceAssetId: true },
      })
      const assetById = new Map(matchingAssets.map((row) => [row.id, row]))
      for (const requestedId of uniqueInputIds) {
        if (!assetById.has(requestedId)) {
          throw new Error('Marketing photo not found')
        }
      }

      const parentIds = [
        ...new Set(
          matchingAssets
            .map((row) => row.sourceAssetId)
            .filter((id): id is string => Boolean(id)),
        ),
      ]
      const parentRows = parentIds.length
        ? await tx.marketingAsset.findMany({
            where: { id: { in: parentIds }, propertyId },
            select: { id: true },
          })
        : []
      const validParentIds = new Set(parentRows.map((row) => row.id))
      for (const parentId of parentIds) {
        if (!validParentIds.has(parentId)) {
          throw new Error('Marketing photo not found')
        }
      }

      const rootItems: Array<{ rootId: string; style: MarketingStagingStyle }> = []
      const seenRootKeys = new Set<string>()
      for (const item of requestedItems) {
        const asset = assetById.get(item.assetId)!
        const rootId = asset.sourceAssetId ?? asset.id
        const rootKey = `${rootId}:${item.style}`
        if (!seenRootKeys.has(rootKey)) {
          seenRootKeys.add(rootKey)
          rootItems.push({ rootId, style: item.style })
        }
      }
      const rootAssetIds = [...new Set(rootItems.map((item) => item.rootId))]

      const existingActiveJobs = await tx.marketingStagingJob.findMany({
        where: {
          propertyId,
          sourceAssetId: { in: rootAssetIds },
          qualityTier: parsed.quality,
          status: { in: ['QUEUED', 'PROCESSING'] },
        },
        orderBy: { createdAt: 'desc' },
      })
      const activeKey = (sourceAssetId: string, style: MarketingStagingStyle) =>
        `${sourceAssetId}:${style}`
      const activeByKey = new Map<string, (typeof existingActiveJobs)[number]>()
      for (const job of existingActiveJobs) {
        const key = activeKey(job.sourceAssetId, job.style)
        if (!activeByKey.has(key)) {
          activeByKey.set(key, job)
        }
      }

      const toCreateItems = rootItems.filter(
        (item) => !activeByKey.has(activeKey(item.rootId, item.style)),
      )
      const existingActive = rootItems
        .map((item) => activeByKey.get(activeKey(item.rootId, item.style)))
        .filter((job): job is NonNullable<typeof job> => Boolean(job))
      if (toCreateItems.length === 0 && existingActive.length > 0) {
        const currentUsage = await stagingUsageForActor(
          actorId,
          lockedProperty.effectiveAgencyId,
          tx,
        )
        return {
          batchId: existingActive[0].batchId,
          jobs: existingActive.map(serializeStagingJob),
          stagingUsage: currentUsage,
          skippedDuplicateCount: existingActive.length,
        }
      }

      const usage = await stagingUsageForActor(
        actorId,
        lockedProperty.effectiveAgencyId,
        tx,
      )
      if (!usage.unlimited && usage.needsMoreSeats) {
        throw new MarketingMediaError(
          'staging_limit_reached',
          'Add seats for all active team members to keep using Pro staging credits.',
        )
      }

      const effectiveMonthlyLimit = options.monthlyLimit ?? usage.limit
      const allowanceLeft = Math.max(0, effectiveMonthlyLimit - usage.used)
      const totalLeft = allowanceLeft + usage.topupRemaining
      const neededCredits = toCreateItems.length * creditCost

      if (!usage.unlimited && totalLeft < neededCredits) {
        const maxPhotos = Math.floor(totalLeft / creditCost)
        throw new MarketingMediaError(
          'staging_limit_reached',
          usage.plan === 'PRO'
            ? maxPhotos > 0
              ? `This batch needs ${neededCredits} credits, and you have ${totalLeft} left. Select up to ${maxPhotos} ${maxPhotos === 1 ? 'photo' : 'photos'} or switch quality.`
              : `This batch needs ${neededCredits} credits, and you have ${totalLeft} left. Add a credit pack or wait for next month.`
            : maxPhotos > 0
              ? `This batch needs ${neededCredits} credits, and you have ${totalLeft} free ${totalLeft === 1 ? 'credit' : 'credits'} left. Select up to ${maxPhotos} ${maxPhotos === 1 ? 'photo' : 'photos'}, buy a credit pack, or upgrade to Pro for ${PRO_MONTHLY_STAGINGS} credits a month.`
              : `You have used your ${effectiveMonthlyLimit} free staging credits. Upgrade to Pro for ${PRO_MONTHLY_STAGINGS} credits a month or buy a credit pack.`,
        )
      }

      const hourlyLimit =
        options.hourlyLimit ?? (usage.unlimited ? 100 : STAGING_HOURLY_LIMIT)
      const recentDebits = await tx.stagingCreditLedger.count({
        where: {
          stakeholderId: actorId,
          // Attempts, not charges: a refunded failure still cost a render, so retrying
          // a photo that keeps failing cannot run unbounded.
          delta: { lt: 0 },
          createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) },
        },
      })
      if (recentDebits + toCreateItems.length > hourlyLimit) {
        const remainingHourly = Math.max(0, hourlyLimit - recentDebits)
        throw new MarketingMediaError(
          'staging_rate_limited',
          remainingHourly > 0
            ? `You can queue up to ${remainingHourly} more ${remainingHourly === 1 ? 'photo' : 'photos'} this hour.`
            : 'You have reached the hourly virtual staging limit. Try again later.',
        )
      }

      const batchId = randomUUID().replaceAll('-', '')
      let remainingAllowance = allowanceLeft
      const createdJobs: JobRowForView[] = []

      for (const item of toCreateItems) {
        const job = await tx.marketingStagingJob.create({
          data: {
            batchId,
            propertyId,
            sourceAssetId: item.rootId,
            requestedById: actorId,
            agencyId: lockedProperty.effectiveAgencyId,
            style: item.style,
            qualityTier: parsed.quality,
            creditsCost: creditCost,
            status: 'QUEUED',
          },
        })
        createdJobs.push(job)

        const allowanceToBurn = usage.unlimited
          ? creditCost
          : Math.min(creditCost, remainingAllowance)
        const topupToBurn = usage.unlimited ? 0 : creditCost - allowanceToBurn
        if (!usage.unlimited) {
          remainingAllowance = Math.max(0, remainingAllowance - allowanceToBurn)
        }

        if (allowanceToBurn > 0) {
          await tx.stagingCreditLedger.create({
            data: {
              stakeholderId: actorId,
              agencyId: lockedProperty.effectiveAgencyId,
              stagingJobId: job.id,
              delta: -allowanceToBurn,
              bucket: 'ALLOWANCE',
              status: 'RESERVED',
              reason: 'STAGE_RESERVE',
              qualityTier: parsed.quality,
            },
          })
        }
        if (topupToBurn > 0) {
          await tx.stagingCreditLedger.create({
            data: {
              stakeholderId: actorId,
              agencyId: lockedProperty.effectiveAgencyId,
              stagingJobId: job.id,
              delta: -topupToBurn,
              bucket: 'TOPUP',
              status: 'RESERVED',
              reason: 'STAGE_RESERVE',
              qualityTier: parsed.quality,
            },
          })
        }
      }

      const updatedUsage = await stagingUsageForActor(
        actorId,
        lockedProperty.effectiveAgencyId,
        tx,
      )

      return {
        batchId,
        jobs: [...createdJobs, ...existingActive].map(serializeStagingJob),
        stagingUsage: updatedUsage,
        skippedDuplicateCount: existingActive.length,
      }
        },
        { timeout: 30_000 },
      )
    } catch (error) {
      if (isUniqueViolation(error) && attempt < 2) continue
      throw error
    }
  }
  throw new Error('Could not queue staging batch.')
}

export async function notifyIfBatchComplete(batchId: string): Promise<boolean> {
  const { shouldDeliver } = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`staging-batch:${batchId}`}))`
    const jobs = await tx.marketingStagingJob.findMany({
      where: { batchId },
      select: {
        status: true,
        propertyId: true,
        requestedById: true,
      },
    })
    if (
      jobs.length === 0 ||
      jobs.some((job) => job.status === 'QUEUED' || job.status === 'PROCESSING')
    ) {
      return { shouldDeliver: false }
    }

    const { propertyId, requestedById } = jobs[0]
    const [property, deletion] = await Promise.all([
      tx.property.findFirst({
        where: { id: propertyId, ...marketingPropertyScope(requestedById) },
        select: { id: true, line1: true, unit: true, postalCode: true, country: true },
      }),
      tx.accountDeletionRequest.findFirst({
        where: {
          stakeholderId: requestedById,
          status: { in: ['PROCESSING', 'COMPLETED'] },
        },
        select: { id: true },
      }),
    ])
    if (!property || deletion) {
      return { shouldDeliver: false }
    }

    const completed = jobs.filter((job) => job.status === 'COMPLETED').length
    const failed = jobs.length - completed
    const address = propertyLabel(property)
    const photoWord = jobs.length === 1 ? 'photo' : 'photos'

    let title: string
    let body: string
    if (failed === 0) {
      title =
        jobs.length === 1
          ? 'Staged photo ready'
          : `All ${completed} staged photos ready`
      body = `${address}: your ${jobs.length} ${photoWord} finished staging.`
    } else if (completed > 0) {
      title = `${completed} of ${jobs.length} staged photos ready`
      body = `${address}: ${completed} staged, ${failed} skipped (credits refunded).`
    } else {
      title = 'Virtual staging could not finish'
      body = `${address}: ${failed} ${photoWord} skipped (credits refunded).`
    }

    await tx.notification.createMany({
      data: [
        {
          recipientId: requestedById,
          kind: 'STAGING_COMPLETE',
          title,
          body,
          href: `/properties/${propertyId}/marketing?tab=photos`,
          dedupeKey: `staging-batch:${batchId}`,
          emailSentAt: new Date(),
        },
      ],
      skipDuplicates: true,
    })
    return { shouldDeliver: true }
  })

  if (shouldDeliver) {
    scheduleNotificationDelivery(10)
  }
  return shouldDeliver
}

class StaleStagingLeaseError extends Error {}

async function failClaimedJob(
  job: { id: string; batchId: string; requestedById: string; propertyId: string },
  errorMessage: string,
  expectedAttempt?: number,
  alertReason = errorMessage,
): Promise<boolean> {
  const jobId = job.id
  const updatedCount = await db.$transaction(async (tx) => {
    const updated = await tx.marketingStagingJob.updateMany({
      where: {
        id: jobId,
        status: 'PROCESSING',
        ...(expectedAttempt != null
          ? { attempts: expectedAttempt }
          : { leaseUntil: { lt: new Date() } }),
      },
      data: {
        status: 'FAILED',
        errorMessage: errorMessage.slice(0, 300),
        leaseUntil: null,
        completedAt: new Date(),
      },
    })
    if (updated.count === 0) return 0

    await tx.stagingCreditLedger.updateMany({
      where: { stagingJobId: jobId, status: 'RESERVED' },
      data: { status: 'REFUNDED', reason: 'STAGE_FAILED' },
    })
    return updated.count
  })
  if (updatedCount === 0) return false
  await alertStagingFailed({ actorId: job.requestedById, propertyId: job.propertyId, reason: alertReason })
  await notifyIfBatchComplete(job.batchId).catch((err) => {
    console.error('Batch notification check failed:', err)
  })
  return true
}

async function executeClaimedStagingJob(
  job: ClaimedStagingJob,
  options: {
    transport?: StagingTransport
    verifier?: StagingArchitectureVerifier
  },
): Promise<'COMPLETED' | 'FAILED'> {
  const uploadedPaths: string[] = []
  try {
    const sourceAsset = await db.marketingAsset.findFirst({
      where: { id: job.sourceAssetId, propertyId: job.propertyId },
      select: { id: true, storagePath: true, roomLabel: true, sortOrder: true },
    })
    if (!sourceAsset) {
      throw new MarketingMediaError(
        'marketing_media_missing',
        'Original photo was removed before staging finished. Your credit was refunded.',
      )
    }

    const rawSourceBytes = await downloadCapture(sourceAsset.storagePath)
    const rendered = await runStagedImagePipeline({
      sourceBytes: rawSourceBytes,
      roomLabel: sourceAsset.roomLabel,
      style: job.style,
      quality: job.qualityTier === 'STUDIO_HD' ? 'STUDIO_HD' : 'STANDARD',
      transport: options.transport,
      verifier: options.verifier,
    })

    const newId = randomUUID().replaceAll('-', '')
    const storagePath = expectedMarketingPath(job.propertyId, newId, 'image/jpeg')
    const posterPath = marketingPosterPath(job.propertyId, newId)

    await uploadBytes(storagePath, rendered.bytes, 'image/jpeg')
    uploadedPaths.push(storagePath)
    await uploadBytes(posterPath, rendered.posterBytes, 'image/webp')
    uploadedPaths.push(posterPath)

    await db.$transaction(
      async (tx) => {
        await lockMarketingProperty(tx, job.propertyId, job.requestedById)
        const stillThere = await tx.marketingAsset.findFirst({
          where: { id: sourceAsset.id, propertyId: job.propertyId },
          select: { id: true, roomLabel: true, sortOrder: true },
        })
        if (!stillThere) {
          throw new MarketingMediaError(
            'marketing_media_missing',
            'Original photo was removed before staging finished. Your credit was refunded.',
          )
        }

        await tx.marketingAsset.create({
          data: {
            id: newId,
            propertyId: job.propertyId,
            uploadedById: job.requestedById,
            roomLabel: stillThere.roomLabel,
            variant: 'STAGED',
            stagingStyle: job.style,
            qualityTier: job.qualityTier,
            creditsCost: job.creditsCost,
            sourceAssetId: stillThere.id,
            storagePath,
            posterPath,
            mimeType: 'image/jpeg',
            sizeBytes: rendered.bytes.length + rendered.posterBytes.length,
            width: rendered.width,
            height: rendered.height,
            sortOrder: stillThere.sortOrder,
          },
        })

        const updated = await tx.marketingStagingJob.updateMany({
          where: { id: job.id, status: 'PROCESSING', attempts: job.attempts },
          data: {
            status: 'COMPLETED',
            resultAssetId: newId,
            errorMessage: null,
            leaseUntil: null,
            completedAt: new Date(),
          },
        })
        if (updated.count === 0) {
          throw new StaleStagingLeaseError('Staging job lease lost before commit')
        }

        const reservedRows = await tx.stagingCreditLedger.findMany({
          where: { stagingJobId: job.id, status: 'RESERVED' },
          orderBy: { createdAt: 'asc' },
          select: { id: true },
        })
        if (reservedRows[0]) {
          await tx.stagingCreditLedger.update({
            where: { id: reservedRows[0].id },
            data: { status: 'COMMITTED', assetId: newId, reason: 'STAGE_COMMIT' },
          })
        }
        if (reservedRows.length > 1) {
          await tx.stagingCreditLedger.updateMany({
            where: { id: { in: reservedRows.slice(1).map((r) => r.id) } },
            data: { status: 'COMMITTED', reason: 'STAGE_COMMIT' },
          })
        }

        await recordEvent(tx, {
          propertyId: job.propertyId,
          tenancyId: null,
          inspectionId: null,
          actorId: job.requestedById,
          kind: 'MARKETING_PHOTO_STAGED',
          summary: `virtually staged marketing photo (${stillThere.roomLabel}, ${job.qualityTier === 'STUDIO_HD' ? 'HD (2K)' : 'Standard'})`,
        })
      },
      { timeout: 30_000 },
    )

    await notifyIfBatchComplete(job.batchId).catch((err) => {
      console.error('Batch notification check failed:', err)
    })
    await rewardReferralIfEligible(job.requestedById, 'STAGING')
    return 'COMPLETED'
  } catch (error) {
    if (uploadedPaths.length > 0) {
      await removeCaptures(uploadedPaths).catch(() => {})
    }
    if (error instanceof StaleStagingLeaseError) {
      return 'FAILED'
    }
    const message =
      error instanceof MarketingMediaError
        ? error.message
        : 'Virtual staging could not finish this photo. Your credit was refunded.'
    await failClaimedJob(
      job,
      message,
      job.attempts,
      error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    )
    return 'FAILED'
  }
}

export async function processStagingJobs(
  options: {
    batchId?: string
    timeBudgetMs?: number
    concurrency?: number
    chainOnRemaining?: boolean
    transport?: StagingTransport
    verifier?: StagingArchitectureVerifier
  } = {},
): Promise<{
  rescued: number
  timedOut: number
  processed: number
  completed: number
  failed: number
  remaining: number
}> {
  const startedAt = Date.now()
  const budgetMs = options.timeBudgetMs ?? STAGING_WORKER_BUDGET_MS
  const concurrency = Math.max(1, options.concurrency ?? STAGING_WORKER_CONCURRENCY)

  let rescued = 0
  let timedOut = 0
  const now = new Date()
  const expired = await db.marketingStagingJob.findMany({
    where: {
      status: 'PROCESSING',
      leaseUntil: { lt: now },
    },
    select: { id: true, batchId: true, attempts: true, requestedById: true, propertyId: true },
    orderBy: { createdAt: 'asc' },
    take: 50,
  })
  for (const job of expired) {
    try {
      if (job.attempts >= STAGING_JOB_MAX_ATTEMPTS) {
        const didTimeout = await failClaimedJob(
          job,
          'Virtual staging timed out. Your credit was refunded.',
        )
        if (didTimeout) timedOut += 1
      } else {
        const updated = await db.marketingStagingJob.updateMany({
          where: { id: job.id, status: 'PROCESSING', leaseUntil: { lt: now } },
          data: { status: 'QUEUED', leaseUntil: null },
        })
        if (updated.count > 0) rescued += 1
      }
    } catch (error) {
      console.error('Failed to recover expired staging job:', job.id, error)
    }
  }

  let processed = 0
  let completed = 0
  let failed = 0

  while (Date.now() - startedAt < budgetMs) {
    const claimNow = new Date()
    const leaseUntil = new Date(claimNow.getTime() + STAGING_JOB_LEASE_MS)
    const claimed = await db.$queryRaw<ClaimedStagingJob[]>`
      UPDATE "MarketingStagingJob"
      SET
        "status" = 'PROCESSING',
        "attempts" = "attempts" + 1,
        "leaseUntil" = ${leaseUntil},
        "startedAt" = COALESCE("startedAt", ${claimNow}),
        "updatedAt" = ${claimNow}
      WHERE "id" IN (
        SELECT "id"
        FROM "MarketingStagingJob"
        WHERE "status" = 'QUEUED'
        ORDER BY
          CASE WHEN "batchId" = ${options.batchId ?? ''} THEN 0 ELSE 1 END,
          "createdAt" ASC
        LIMIT ${concurrency}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING
        "id",
        "batchId",
        "propertyId",
        "sourceAssetId",
        "requestedById",
        "agencyId",
        "style",
        "qualityTier",
        "creditsCost",
        "attempts"
    `
    if (claimed.length === 0) break

    const results = await Promise.allSettled(
      claimed.map((job) =>
        executeClaimedStagingJob(job, {
          transport: options.transport,
          verifier: options.verifier,
        }),
      ),
    )
    processed += claimed.length
    for (const outcome of results) {
      if (outcome.status === 'fulfilled' && outcome.value === 'COMPLETED') {
        completed += 1
      } else {
        failed += 1
      }
    }
  }

  const remaining = await db.marketingStagingJob.count({
    where: { status: 'QUEUED' },
  })
  if (options.chainOnRemaining && remaining > 0) {
    const secret = process.env.CRON_SECRET?.trim()
    if (secret) {
      const url = new URL('/api/internal/staging-jobs', appOrigin())
      if (options.batchId) {
        url.searchParams.set('batchId', options.batchId)
      }
      await fetch(url, {
        method: 'POST',
        headers: { authorization: `Bearer ${secret}` },
        signal: AbortSignal.timeout(5_000),
      }).catch(() => {})
    }
  }

  return { rescued, timedOut, processed, completed, failed, remaining }
}

/// Schedules immediate best-effort background batch processing after the HTTP
/// response finishes. Safely no-ops outside a Next.js request scope (Vitest/CLI).
export function scheduleStagingJobDrain(batchId?: string) {
  try {
    after(async () => {
      try {
        await processStagingJobs({
          ...(batchId ? { batchId } : {}),
          chainOnRemaining: true,
        })
      } catch (error) {
        console.error('Background staging job drain failed:', error)
      }
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (!/outside a request scope/i.test(message)) throw error
  }
}
