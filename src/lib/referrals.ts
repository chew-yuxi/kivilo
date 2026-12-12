import { createHash, randomInt } from 'node:crypto'
import { db } from '@/lib/db'
import type { Prisma } from '@/generated/prisma'
import {
  normalizeReferralCode,
  REFERRAL_COOKIE,
  REFERRAL_COOKIE_MAX_AGE_SECONDS,
  REFERRAL_ELIGIBLE_ACCOUNT_AGE_DAYS,
  REFERRAL_MAX_REWARDED_PER_AGENT,
  REFERRAL_REWARD_CREDITS,
  REFERRAL_SHARE_BASE_URL,
  REFERRAL_WELCOME_CREDITS,
  type ReferralSummary,
} from '@/lib/referral-code'

export {
  normalizeReferralCode,
  REFERRAL_COOKIE,
  REFERRAL_COOKIE_MAX_AGE_SECONDS,
  REFERRAL_ELIGIBLE_ACCOUNT_AGE_DAYS,
  REFERRAL_MAX_REWARDED_PER_AGENT,
  REFERRAL_REWARD_CREDITS,
  REFERRAL_WELCOME_CREDITS,
  type ReferralSummary,
}

const REFERRAL_PREFIX = 'KVL'
const REFERRAL_RANDOM_LENGTH = 5
// Excludes 0, O, 1, and I so codes are unmistakable when typed from WhatsApp or print.
export const REFERRAL_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'

const DISPOSABLE_EMAIL_DOMAINS = [
  'mailinator.com',
  'guerrillamail.com',
  '10minutemail.com',
  'tempmail.com',
  'yopmail.com',
  'sharklasers.com',
  'trashmail.com',
  'throwawaymail.com',
] as const

export type ReferralErrorCode =
  | 'referral_invalid_code'
  | 'referral_not_found'
  | 'referral_self'
  | 'referral_already_claimed'
  | 'referral_ineligible'

export class ReferralError extends Error {
  readonly code: ReferralErrorCode
  readonly status: number

  constructor(code: ReferralErrorCode, message: string, status: number) {
    super(message)
    this.name = 'ReferralError'
    this.code = code
    this.status = status
  }
}

export type ClaimReferralOptions = {
  verifiedAt?: Date | null
  reviewerTrack?: string | null
}

export type ClaimReferralResult = {
  referralId: string
  code: string
  creditsGranted: number
  alreadyClaimed: boolean
}

export type RewardReferralResult = {
  rewarded: boolean
  capped?: boolean
  referralId?: string
  referrerId?: string
  credits?: number
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  )
}

export function canonicalEmail(email: string | null | undefined): string | null {
  if (!email) return null
  const normalized = email.trim().toLowerCase()
  const parts = normalized.split('@')
  if (parts.length !== 2) return null
  let [local, domain] = parts
  if (!local || !domain) return null
  const plusIndex = local.indexOf('+')
  if (plusIndex >= 0) {
    local = local.slice(0, plusIndex)
  }
  if (!local) return null
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    local = local.replace(/\./g, '')
    domain = 'gmail.com'
  }
  if (!local) return null
  return `${local}@${domain}`
}

export function canonicalEmailHash(email: string | null | undefined): string | null {
  const canonical = canonicalEmail(email)
  if (!canonical) return null
  return createHash('sha256').update(canonical).digest('hex')
}

export function isDisposableEmail(email: string | null | undefined): boolean {
  if (!email) return false
  const normalized = email.trim().toLowerCase()
  const atIndex = normalized.lastIndexOf('@')
  if (atIndex <= 0) return false
  const domain = normalized.slice(atIndex + 1)
  if (!domain) return false
  return DISPOSABLE_EMAIL_DOMAINS.some(
    (blocked) => domain === blocked || domain.endsWith(`.${blocked}`),
  )
}

export function generateReferralCode(): string {
  let suffix = ''
  for (let i = 0; i < REFERRAL_RANDOM_LENGTH; i++) {
    suffix += REFERRAL_ALPHABET[randomInt(0, REFERRAL_ALPHABET.length)]
  }
  return `${REFERRAL_PREFIX}${suffix}`
}

export function buildReferralShareUrl(code: string): string {
  return `${REFERRAL_SHARE_BASE_URL}?ref=${encodeURIComponent(code)}`
}

export function buildReferralWhatsAppText(code: string): string {
  const shareUrl = buildReferralShareUrl(code)
  return `Join me on Kivilo for property handovers and AI virtual staging. Use my link to get ${REFERRAL_WELCOME_CREDITS} bonus staging credits when you sign up: ${shareUrl}`
}

/// Lazily assigns a unique, unambiguous 8-character referral code on Stakeholder.
/// Uses an atomic conditional update so concurrent readers never overwrite each other.
export async function ensureReferralCode(
  stakeholderId: string,
  generateCode: () => string = generateReferralCode,
): Promise<string> {
  const existing = await db.stakeholder.findUnique({
    where: { id: stakeholderId },
    select: { referralCode: true },
  })
  if (!existing) throw new Error('Stakeholder not found')
  if (existing.referralCode) return existing.referralCode

  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = generateCode()
    try {
      const updated = await db.stakeholder.updateMany({
        where: { id: stakeholderId, referralCode: null },
        data: { referralCode: candidate },
      })
      if (updated.count === 1) return candidate

      const current = await db.stakeholder.findUnique({
        where: { id: stakeholderId },
        select: { referralCode: true },
      })
      if (current?.referralCode) return current.referralCode
      throw new Error('Stakeholder not found')
    } catch (error) {
      if (isUniqueViolation(error)) continue
      throw error
    }
  }

  throw new Error('Could not assign a referral code. Please try again.')
}

type EligibilityStakeholder = {
  id: string
  email: string | null
  authUserId: string | null
  createdAt: Date
  acquisition?: { verifiedAt: Date } | null
  deletionRequests?: { id: string }[]
}

async function checkRefereeEligibility(
  client: Prisma.TransactionClient,
  referee: EligibilityStakeholder,
  now: Date,
  options?: ClaimReferralOptions,
): Promise<{ eligible: true } | { eligible: false; message: string }> {
  if (referee.authUserId === null || (referee.deletionRequests?.length ?? 0) > 0) {
    return {
      eligible: false,
      message: 'This account is not eligible for referral credits.',
    }
  }

  if (isDisposableEmail(referee.email)) {
    return {
      eligible: false,
      message: 'Disposable email addresses are not eligible for referral credits.',
    }
  }

  const emailHash = canonicalEmailHash(referee.email)
  if (emailHash) {
    const existingByEmail = await client.agentReferral.findFirst({
      where: { refereeCanonicalEmailHash: emailHash },
      select: { id: true },
    })
    if (existingByEmail) {
      return {
        eligible: false,
        message: 'A referral code has already been used for this email address.',
      }
    }
  }

  let reviewerTrack = options?.reviewerTrack ?? null
  let authConfirmedAt: Date | null = null
  if (reviewerTrack === null || (!referee.acquisition?.verifiedAt && !options?.verifiedAt)) {
    const authUser = await client.authUser.findUnique({
      where: { id: referee.authUserId },
      select: { reviewerTrack: true, emailConfirmedAt: true },
    })
    reviewerTrack = reviewerTrack ?? authUser?.reviewerTrack ?? null
    authConfirmedAt = authUser?.emailConfirmedAt ?? null
  }

  if (reviewerTrack) {
    return {
      eligible: false,
      message: 'This account is not eligible for referral credits.',
    }
  }

  const cohortDate =
    referee.acquisition?.verifiedAt ??
    options?.verifiedAt ??
    authConfirmedAt ??
    referee.createdAt
  const maxAgeMs = REFERRAL_ELIGIBLE_ACCOUNT_AGE_DAYS * 24 * 60 * 60 * 1000
  if (now.getTime() - cohortDate.getTime() > maxAgeMs) {
    return {
      eligible: false,
      message: `Referral codes are only available for new accounts within ${REFERRAL_ELIGIBLE_ACCOUNT_AGE_DAYS} days of joining.`,
    }
  }

  const [completedInspections, stagingJobs, stagingDebits] = await Promise.all([
    client.inspection.count({
      where: {
        status: { in: ['AWAITING_SIGNATURE', 'COMPLETED'] },
        OR: [
          { conductedById: referee.id },
          { reportAgentId: referee.id },
          { tenancy: { agentId: referee.id } },
        ],
      },
    }),
    client.marketingStagingJob.count({
      where: {
        requestedById: referee.id,
        status: { in: ['QUEUED', 'PROCESSING', 'COMPLETED'] },
      },
    }),
    client.stagingCreditLedger.count({
      where: {
        stakeholderId: referee.id,
        delta: { lt: 0 },
        status: { in: ['RESERVED', 'COMMITTED'] },
      },
    }),
  ])

  if (completedInspections > 0 || stagingJobs > 0 || stagingDebits > 0) {
    return {
      eligible: false,
      message: 'Referral codes can only be claimed before your first inspection or virtual staging.',
    }
  }

  return { eligible: true }
}

/// Inserts a referral credit row using `ON CONFLICT DO NOTHING` (`skipDuplicates: true`)
/// so a concurrent duplicate never raises P2002 and aborts the enclosing Postgres transaction.
async function ensureReferralLedgerCredit(
  tx: Prisma.TransactionClient,
  input: { stakeholderId: string; delta: number; reason: string },
): Promise<boolean> {
  const created = await tx.stagingCreditLedger.createMany({
    data: [
      {
        stakeholderId: input.stakeholderId,
        delta: input.delta,
        bucket: 'TOPUP',
        status: 'COMMITTED',
        reason: input.reason,
      },
    ],
    skipDuplicates: true,
  })
  return created.count > 0
}

export async function getReferralSummary(
  stakeholderId: string,
  now = new Date(),
): Promise<ReferralSummary> {
  const code = await ensureReferralCode(stakeholderId)
  const [sent, received, stakeholder, rewardLedgerCount] = await Promise.all([
    db.agentReferral.findMany({
      where: { referrerId: stakeholderId },
      select: { status: true, referrerCredits: true },
    }),
    db.agentReferral.findUnique({
      where: { refereeId: stakeholderId },
      select: { referralCode: true },
    }),
    db.stakeholder.findUnique({
      where: { id: stakeholderId },
      select: {
        id: true,
        email: true,
        authUserId: true,
        createdAt: true,
        acquisition: { select: { verifiedAt: true } },
        deletionRequests: {
          where: { status: { in: ['PROCESSING', 'COMPLETED'] } },
          select: { id: true },
          take: 1,
        },
      },
    }),
    db.stagingCreditLedger.count({
      where: {
        stakeholderId,
        reason: { startsWith: 'REFERRAL_REWARD:' },
      },
    }),
  ])

  let rewardedFromRows = 0
  let pendingCount = 0
  let earnedFromRows = 0
  for (const row of sent) {
    if (row.status === 'REWARDED') {
      rewardedFromRows += 1
      earnedFromRows += row.referrerCredits
    } else if (row.status === 'PENDING') {
      pendingCount += 1
    }
  }
  const rewardedCount = Math.max(rewardedFromRows, rewardLedgerCount)
  const totalEarnedCredits =
    earnedFromRows + Math.max(0, rewardedCount - rewardedFromRows) * REFERRAL_REWARD_CREDITS

  let canClaim = false
  if (!received && stakeholder) {
    const check = await checkRefereeEligibility(db, stakeholder, now)
    canClaim = check.eligible
  }

  return {
    code,
    shareUrl: buildReferralShareUrl(code),
    whatsappText: buildReferralWhatsAppText(code),
    welcomeCredits: REFERRAL_WELCOME_CREDITS,
    rewardCredits: REFERRAL_REWARD_CREDITS,
    rewardedCount,
    pendingCount,
    totalEarnedCredits,
    maxRewarded: REFERRAL_MAX_REWARDED_PER_AGENT,
    claimedCode: received?.referralCode ?? null,
    canClaim,
  }
}

export async function claimReferralCode(
  refereeId: string,
  rawCode: string,
  now = new Date(),
  options?: ClaimReferralOptions,
): Promise<ClaimReferralResult> {
  const code = normalizeReferralCode(rawCode)
  if (!code) {
    throw new ReferralError('referral_invalid_code', 'Enter a valid referral code.', 400)
  }

  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`referral-claim:${refereeId}`}))`

    // Check referee state, existing claim, and eligibility BEFORE querying the
    // referrer by code so ineligible or already-claimed accounts cannot probe codes.
    const [referee, existing] = await Promise.all([
      tx.stakeholder.findUnique({
        where: { id: refereeId },
        select: {
          id: true,
          email: true,
          authUserId: true,
          createdAt: true,
          acquisition: { select: { verifiedAt: true } },
          deletionRequests: {
            where: { status: { in: ['PROCESSING', 'COMPLETED'] } },
            select: { id: true },
            take: 1,
          },
        },
      }),
      tx.agentReferral.findUnique({
        where: { refereeId },
        select: { id: true, referralCode: true, refereeCredits: true },
      }),
    ])
    if (!referee) throw new Error('Stakeholder not found')

    if (existing) {
      if (existing.referralCode === code) {
        if (referee.authUserId === null || referee.deletionRequests.length > 0) {
          throw new ReferralError(
            'referral_ineligible',
            'This account is not eligible for referral credits.',
            409,
          )
        }
        await ensureReferralLedgerCredit(tx, {
          stakeholderId: refereeId,
          delta: existing.refereeCredits,
          reason: `REFERRAL_WELCOME:${existing.id}`,
        })
        return {
          referralId: existing.id,
          code: existing.referralCode,
          creditsGranted: existing.refereeCredits,
          alreadyClaimed: true,
        }
      }
      throw new ReferralError(
        'referral_already_claimed',
        'A referral code has already been applied to your account.',
        409,
      )
    }

    const refereeCanonical = canonicalEmail(referee.email)
    const refereeEmailHash = canonicalEmailHash(referee.email)
    if (refereeEmailHash) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`referral-email:${refereeEmailHash}`}))`
    }

    const eligibility = await checkRefereeEligibility(tx, referee, now, options)
    if (!eligibility.eligible) {
      throw new ReferralError('referral_ineligible', eligibility.message, 409)
    }

    const referrer = await tx.stakeholder.findUnique({
      where: { referralCode: code },
      select: {
        id: true,
        email: true,
        authUserId: true,
        referralCode: true,
        deletionRequests: {
          where: { status: { in: ['PROCESSING', 'COMPLETED'] } },
          select: { id: true },
          take: 1,
        },
      },
    })
    if (!referrer || referrer.authUserId === null || referrer.deletionRequests.length > 0) {
      throw new ReferralError(
        'referral_not_found',
        'That referral code was not found. Check the code and try again.',
        404,
      )
    }

    const referrerAuthUser = await tx.authUser.findUnique({
      where: { id: referrer.authUserId },
      select: { reviewerTrack: true },
    })
    if (referrerAuthUser?.reviewerTrack) {
      throw new ReferralError(
        'referral_not_found',
        'That referral code was not found. Check the code and try again.',
        404,
      )
    }

    const referrerCanonical = canonicalEmail(referrer.email)
    if (
      referrer.id === referee.id ||
      (refereeCanonical !== null && refereeCanonical === referrerCanonical)
    ) {
      throw new ReferralError('referral_self', 'You cannot use your own referral code.', 400)
    }

    let referral
    try {
      referral = await tx.agentReferral.create({
        data: {
          referrerId: referrer.id,
          refereeId,
          refereeCanonicalEmailHash: refereeEmailHash,
          referralCode: code,
          status: 'PENDING',
          refereeCredits: REFERRAL_WELCOME_CREDITS,
          referrerCredits: REFERRAL_REWARD_CREDITS,
        },
      })
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ReferralError(
          'referral_already_claimed',
          'A referral code has already been used for this email address.',
          409,
        )
      }
      throw error
    }

    await ensureReferralLedgerCredit(tx, {
      stakeholderId: refereeId,
      delta: REFERRAL_WELCOME_CREDITS,
      reason: `REFERRAL_WELCOME:${referral.id}`,
    })

    return {
      referralId: referral.id,
      code,
      creditsGranted: REFERRAL_WELCOME_CREDITS,
      alreadyClaimed: false,
    }
  })
}

/// Grants the referrer +5 credits when their referred agent finishes their first
/// qualifying countersigned inspection or virtual staging. Safe best-effort helper:
/// never throws out of inspection or staging completion paths.
export async function rewardReferralIfEligible(
  refereeId: string,
  reason: 'STAGING' | 'INSPECTION',
  now = new Date(),
): Promise<RewardReferralResult> {
  try {
    const pending = await db.agentReferral.findFirst({
      where: { refereeId, status: 'PENDING' },
      select: { id: true, referrerId: true, refereeId: true, referrerCredits: true },
    })
    if (!pending) return { rewarded: false }

    return await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`referral-reward:${pending.referrerId}`}))`

      const [referee, referrer] = await Promise.all([
        tx.stakeholder.findUnique({
          where: { id: pending.refereeId },
          select: {
            id: true,
            authUserId: true,
            deletionRequests: {
              where: { status: { in: ['PROCESSING', 'COMPLETED'] } },
              select: { id: true },
              take: 1,
            },
          },
        }),
        tx.stakeholder.findUnique({
          where: { id: pending.referrerId },
          select: {
            id: true,
            authUserId: true,
            deletionRequests: {
              where: { status: { in: ['PROCESSING', 'COMPLETED'] } },
              select: { id: true },
              take: 1,
            },
          },
        }),
      ])
      if (
        !referee ||
        !referrer ||
        referee.authUserId === null ||
        referrer.authUserId === null ||
        referee.deletionRequests.length > 0 ||
        referrer.deletionRequests.length > 0
      ) {
        return { rewarded: false }
      }

      const [rewardedReferralsCount, rewardLedgerCount] = await Promise.all([
        tx.agentReferral.count({
          where: { referrerId: pending.referrerId, status: 'REWARDED' },
        }),
        tx.stagingCreditLedger.count({
          where: {
            stakeholderId: pending.referrerId,
            reason: { startsWith: 'REFERRAL_REWARD:' },
          },
        }),
      ])
      if (Math.max(rewardedReferralsCount, rewardLedgerCount) >= REFERRAL_MAX_REWARDED_PER_AGENT) {
        await tx.agentReferral.updateMany({
          where: { id: pending.id, status: 'PENDING' },
          data: {
            status: 'CAPPED',
            qualifiedReason: reason,
            qualifiedAt: now,
          },
        })
        return { rewarded: false, capped: true }
      }

      const updated = await tx.agentReferral.updateMany({
        where: { id: pending.id, status: 'PENDING' },
        data: {
          status: 'REWARDED',
          qualifiedReason: reason,
          qualifiedAt: now,
        },
      })
      if (updated.count !== 1) return { rewarded: false }

      await ensureReferralLedgerCredit(tx, {
        stakeholderId: pending.referrerId,
        delta: pending.referrerCredits,
        reason: `REFERRAL_REWARD:${pending.id}`,
      })

      return {
        rewarded: true,
        referralId: pending.id,
        referrerId: pending.referrerId,
        credits: pending.referrerCredits,
      }
    })
  } catch (error) {
    console.error('Referral reward check failed:', error)
    return { rewarded: false }
  }
}
