import { afterEach, describe, expect, it, vi } from 'vitest'

const {
  stakeholderFindUniqueMock,
  stakeholderUpdateManyMock,
  authUserFindUniqueMock,
  agentReferralFindManyMock,
  agentReferralFindUniqueMock,
  agentReferralFindFirstMock,
  agentReferralCountMock,
  agentReferralCreateMock,
  agentReferralUpdateManyMock,
  inspectionCountMock,
  stagingJobCountMock,
  ledgerCountMock,
  ledgerCreateManyMock,
  txExecuteRawMock,
  txClient,
  transactionMock,
} = vi.hoisted(() => {
  const stakeholderFindUniqueMock = vi.fn()
  const stakeholderUpdateManyMock = vi.fn()
  const authUserFindUniqueMock = vi.fn()
  const agentReferralFindManyMock = vi.fn()
  const agentReferralFindUniqueMock = vi.fn()
  const agentReferralFindFirstMock = vi.fn()
  const agentReferralCountMock = vi.fn()
  const agentReferralCreateMock = vi.fn()
  const agentReferralUpdateManyMock = vi.fn()
  const inspectionCountMock = vi.fn()
  const stagingJobCountMock = vi.fn()
  const ledgerCountMock = vi.fn()
  const ledgerCreateManyMock = vi.fn()
  const txExecuteRawMock = vi.fn()

  const txClient = {
    $executeRaw: (...args: unknown[]) => txExecuteRawMock(...args),
    stakeholder: {
      findUnique: (...args: unknown[]) => stakeholderFindUniqueMock(...args),
      updateMany: (...args: unknown[]) => stakeholderUpdateManyMock(...args),
    },
    authUser: {
      findUnique: (...args: unknown[]) => authUserFindUniqueMock(...args),
    },
    agentReferral: {
      findMany: (...args: unknown[]) => agentReferralFindManyMock(...args),
      findUnique: (...args: unknown[]) => agentReferralFindUniqueMock(...args),
      findFirst: (...args: unknown[]) => agentReferralFindFirstMock(...args),
      count: (...args: unknown[]) => agentReferralCountMock(...args),
      create: (...args: unknown[]) => agentReferralCreateMock(...args),
      updateMany: (...args: unknown[]) => agentReferralUpdateManyMock(...args),
    },
    inspection: {
      count: (...args: unknown[]) => inspectionCountMock(...args),
    },
    marketingStagingJob: {
      count: (...args: unknown[]) => stagingJobCountMock(...args),
    },
    stagingCreditLedger: {
      count: (...args: unknown[]) => ledgerCountMock(...args),
      createMany: (...args: unknown[]) => ledgerCreateManyMock(...args),
    },
  }

  const transactionMock = vi.fn(async (fn: (tx: typeof txClient) => Promise<unknown>) => fn(txClient))

  return {
    stakeholderFindUniqueMock,
    stakeholderUpdateManyMock,
    authUserFindUniqueMock,
    agentReferralFindManyMock,
    agentReferralFindUniqueMock,
    agentReferralFindFirstMock,
    agentReferralCountMock,
    agentReferralCreateMock,
    agentReferralUpdateManyMock,
    inspectionCountMock,
    stagingJobCountMock,
    ledgerCountMock,
    ledgerCreateManyMock,
    txExecuteRawMock,
    txClient,
    transactionMock,
  }
})

vi.mock('@/lib/db', () => ({
  db: {
    stakeholder: txClient.stakeholder,
    authUser: txClient.authUser,
    agentReferral: txClient.agentReferral,
    inspection: txClient.inspection,
    marketingStagingJob: txClient.marketingStagingJob,
    stagingCreditLedger: txClient.stagingCreditLedger,
    $transaction: (fn: (tx: typeof txClient) => Promise<unknown>) => transactionMock(fn),
  },
}))

import {
  canonicalEmail,
  canonicalEmailHash,
  claimReferralCode,
  ensureReferralCode,
  generateReferralCode,
  getReferralSummary,
  isDisposableEmail,
  normalizeReferralCode,
  REFERRAL_MAX_REWARDED_PER_AGENT,
  REFERRAL_REWARD_CREDITS,
  REFERRAL_WELCOME_CREDITS,
  ReferralError,
  rewardReferralIfEligible,
} from '@/lib/referrals'

const NOW = new Date('2026-12-12T12:00:00.000Z')
const RECENT_DATE = new Date('2026-12-10T12:00:00.000Z')
const OLD_DATE = new Date('2026-11-01T12:00:00.000Z')

function activeReferee(overrides: Record<string, unknown> = {}) {
  return {
    id: 'referee-1',
    email: 'new.agent@agency.sg',
    authUserId: 'auth-referee-1',
    createdAt: RECENT_DATE,
    acquisition: { verifiedAt: RECENT_DATE },
    deletionRequests: [],
    ...overrides,
  }
}

function activeReferrer(overrides: Record<string, unknown> = {}) {
  return {
    id: 'referrer-1',
    email: 'senior.agent@agency.sg',
    authUserId: 'auth-referrer-1',
    referralCode: 'KVL7X9M2',
    deletionRequests: [],
    ...overrides,
  }
}

describe('referrals', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  describe('canonicalEmail and disposable domain checks', () => {
    it('strips plus-aliases and gmail/googlemail dots consistently', () => {
      expect(canonicalEmail('Alex.Lim+test@gmail.com')).toBe('alexlim@gmail.com')
      expect(canonicalEmail('a.l.e.x.l.i.m+ref2@googlemail.com')).toBe('alexlim@gmail.com')
      expect(canonicalEmail('agent+tag@propnex.com.sg')).toBe('agent@propnex.com.sg')
      expect(canonicalEmail('a.b@propnex.com.sg')).toBe('a.b@propnex.com.sg')
      expect(canonicalEmail(null)).toBeNull()
      expect(canonicalEmail('not-an-email')).toBeNull()
    })

    it('detects disposable email domains and subdomains', () => {
      expect(isDisposableEmail('farm@mailinator.com')).toBe(true)
      expect(isDisposableEmail('farm@sub.yopmail.com')).toBe(true)
      expect(isDisposableEmail('farm@10minutemail.com')).toBe(true)
      expect(isDisposableEmail('farm@sharklasers.com')).toBe(true)
      expect(isDisposableEmail('agent@gmail.com')).toBe(false)
      expect(isDisposableEmail('agent@propnex.com.sg')).toBe(false)
    })
  })

  describe('code generation and normalization', () => {
    it('generates 8-character KVL codes using unambiguous characters only', () => {
      for (let i = 0; i < 40; i++) {
        const code = generateReferralCode()
        expect(code).toMatch(/^KVL[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{5}$/)
        expect(code).not.toMatch(/[0O1I]/)
      }
    })

    it('normalizes valid codes and rejects malformed inputs', () => {
      expect(normalizeReferralCode('  kvl 7x9m2 ')).toBe('KVL7X9M2')
      expect(normalizeReferralCode('kvl23456')).toBe('KVL23456')
      expect(normalizeReferralCode('')).toBeNull()
      expect(normalizeReferralCode('ab')).toBeNull()
      expect(normalizeReferralCode('KVL-7X9M2!')).toBeNull()
      expect(normalizeReferralCode(null)).toBeNull()
    })

    it('lazily assigns a referral code and retries on P2002 unique collision', async () => {
      stakeholderFindUniqueMock.mockResolvedValueOnce({ referralCode: null })
      const collision = Object.assign(new Error('Unique constraint failed'), { code: 'P2002' })
      stakeholderUpdateManyMock
        .mockRejectedValueOnce(collision)
        .mockResolvedValueOnce({ count: 1 })

      const candidates = ['KVL22222', 'KVL33333']
      let index = 0
      const code = await ensureReferralCode('agent-1', () => candidates[index++]!)

      expect(code).toBe('KVL33333')
      expect(stakeholderUpdateManyMock).toHaveBeenCalledTimes(2)
      expect(stakeholderUpdateManyMock).toHaveBeenLastCalledWith({
        where: { id: 'agent-1', referralCode: null },
        data: { referralCode: 'KVL33333' },
      })
    })

    it('returns the winning code if a concurrent caller assigned it first', async () => {
      stakeholderFindUniqueMock
        .mockResolvedValueOnce({ referralCode: null })
        .mockResolvedValueOnce({ referralCode: 'KVL99999' })
      stakeholderUpdateManyMock.mockResolvedValueOnce({ count: 0 })

      const code = await ensureReferralCode('agent-1', () => 'KVL22222')
      expect(code).toBe('KVL99999')
    })
  })

  describe('getReferralSummary', () => {
    it('computes stats, share copy, and eligibility accurately', async () => {
      stakeholderFindUniqueMock
        .mockResolvedValueOnce({ referralCode: 'KVL7X9M2' })
        .mockResolvedValueOnce(activeReferee({ id: 'agent-1' }))
      agentReferralFindManyMock.mockResolvedValueOnce([
        { status: 'REWARDED', referrerCredits: 5 },
        { status: 'REWARDED', referrerCredits: 5 },
        { status: 'PENDING', referrerCredits: 5 },
      ])
      agentReferralFindUniqueMock.mockResolvedValueOnce(null)
      agentReferralFindFirstMock.mockResolvedValueOnce(null)
      ledgerCountMock
        .mockResolvedValueOnce(2) // rewardLedgerCount
        .mockResolvedValueOnce(0) // stagingDebits inside checkRefereeEligibility
      authUserFindUniqueMock.mockResolvedValueOnce({ reviewerTrack: null, emailConfirmedAt: RECENT_DATE })
      inspectionCountMock.mockResolvedValueOnce(0)
      stagingJobCountMock.mockResolvedValueOnce(0)

      const summary = await getReferralSummary('agent-1', NOW)

      expect(summary).toEqual({
        code: 'KVL7X9M2',
        shareUrl: 'https://my.kivilo.app/login?ref=KVL7X9M2',
        whatsappText:
          'Join me on Kivilo for property handovers and AI virtual staging. Use my link to get 3 bonus staging credits when you sign up: https://my.kivilo.app/login?ref=KVL7X9M2',
        welcomeCredits: REFERRAL_WELCOME_CREDITS,
        rewardCredits: REFERRAL_REWARD_CREDITS,
        rewardedCount: 2,
        pendingCount: 1,
        totalEarnedCredits: 10,
        maxRewarded: REFERRAL_MAX_REWARDED_PER_AGENT,
        claimedCode: null,
        canClaim: true,
      })
      expect(summary.whatsappText).not.toMatch(/[\u2014\u2013\u00B7]|--/)
    })

    it('keeps totalEarnedCredits consistent with rewardedCount when a referred account was deleted', async () => {
      stakeholderFindUniqueMock
        .mockResolvedValueOnce({ referralCode: 'KVL7X9M2' })
        .mockResolvedValueOnce(activeReferee({ id: 'agent-1' }))
      agentReferralFindManyMock.mockResolvedValueOnce([{ status: 'REWARDED', referrerCredits: 5 }])
      agentReferralFindUniqueMock.mockResolvedValueOnce(null)
      agentReferralFindFirstMock.mockResolvedValueOnce(null)
      ledgerCountMock
        .mockResolvedValueOnce(3) // 2 deleted referee rows still exist in ledger
        .mockResolvedValueOnce(0)
      authUserFindUniqueMock.mockResolvedValueOnce({ reviewerTrack: null, emailConfirmedAt: RECENT_DATE })
      inspectionCountMock.mockResolvedValueOnce(0)
      stagingJobCountMock.mockResolvedValueOnce(0)

      const summary = await getReferralSummary('agent-1', NOW)
      expect(summary.rewardedCount).toBe(3)
      expect(summary.totalEarnedCredits).toBe(15)
    })
  })

  describe('claimReferralCode', () => {
    it('rejects malformed code with referral_invalid_code (400)', async () => {
      await expect(claimReferralCode('referee-1', '!!!', NOW)).rejects.toMatchObject({
        name: 'ReferralError',
        code: 'referral_invalid_code',
        status: 400,
      })
      expect(transactionMock).not.toHaveBeenCalled()
    })

    it('credits referee +3 TOPUP credits via createMany(skipDuplicates) on a valid new-account claim', async () => {
      stakeholderFindUniqueMock
        .mockResolvedValueOnce(activeReferee())
        .mockResolvedValueOnce(activeReferrer())
      agentReferralFindUniqueMock.mockResolvedValueOnce(null)
      agentReferralFindFirstMock.mockResolvedValueOnce(null)
      authUserFindUniqueMock
        .mockResolvedValueOnce({ reviewerTrack: null, emailConfirmedAt: RECENT_DATE })
        .mockResolvedValueOnce({ reviewerTrack: null })
      inspectionCountMock.mockResolvedValueOnce(0)
      stagingJobCountMock.mockResolvedValueOnce(0)
      ledgerCountMock.mockResolvedValueOnce(0)
      agentReferralCreateMock.mockResolvedValueOnce({ id: 'ref-row-1' })
      ledgerCreateManyMock.mockResolvedValueOnce({ count: 1 })

      const result = await claimReferralCode('referee-1', ' kvl7x9m2 ', NOW)

      expect(result).toEqual({
        referralId: 'ref-row-1',
        code: 'KVL7X9M2',
        creditsGranted: 3,
        alreadyClaimed: false,
      })
      expect(txExecuteRawMock).toHaveBeenCalled()
      expect(agentReferralCreateMock).toHaveBeenCalledWith({
        data: {
          referrerId: 'referrer-1',
          refereeId: 'referee-1',
          refereeCanonicalEmailHash: canonicalEmailHash('new.agent@agency.sg'),
          referralCode: 'KVL7X9M2',
          status: 'PENDING',
          refereeCredits: 3,
          referrerCredits: 5,
        },
      })
      expect(ledgerCreateManyMock).toHaveBeenCalledWith({
        data: [
          {
            stakeholderId: 'referee-1',
            delta: 3,
            bucket: 'TOPUP',
            status: 'COMMITTED',
            reason: 'REFERRAL_WELCOME:ref-row-1',
          },
        ],
        skipDuplicates: true,
      })
    })

    it('rejects self-referral by same ID or same canonical Gmail alias with referral_self (400)', async () => {
      stakeholderFindUniqueMock
        .mockResolvedValueOnce(activeReferee({ id: 'agent-1', email: 'alex.lim+farm@googlemail.com' }))
        .mockResolvedValueOnce(activeReferrer({ id: 'agent-2', email: 'alexlim@gmail.com' }))
      agentReferralFindUniqueMock.mockResolvedValueOnce(null)
      agentReferralFindFirstMock.mockResolvedValueOnce(null)
      authUserFindUniqueMock
        .mockResolvedValueOnce({ reviewerTrack: null, emailConfirmedAt: RECENT_DATE })
        .mockResolvedValueOnce({ reviewerTrack: null })
      inspectionCountMock.mockResolvedValueOnce(0)
      stagingJobCountMock.mockResolvedValueOnce(0)
      ledgerCountMock.mockResolvedValueOnce(0)

      await expect(claimReferralCode('agent-1', 'KVL7X9M2', NOW)).rejects.toMatchObject({
        name: 'ReferralError',
        code: 'referral_self',
        status: 400,
      })
      expect(agentReferralCreateMock).not.toHaveBeenCalled()
      expect(ledgerCreateManyMock).not.toHaveBeenCalled()
    })

    it('blocks a Gmail +alias referee if the same canonical inbox already claimed a referral', async () => {
      stakeholderFindUniqueMock.mockResolvedValueOnce(
        activeReferee({ id: 'alias-agent-2', email: 'a.lex+second@gmail.com' }),
      )
      agentReferralFindUniqueMock.mockResolvedValueOnce(null)
      agentReferralFindFirstMock.mockResolvedValueOnce({ id: 'existing-ref-1' })

      await expect(claimReferralCode('alias-agent-2', 'KVL7X9M2', NOW)).rejects.toMatchObject({
        name: 'ReferralError',
        code: 'referral_ineligible',
        status: 409,
      })
      expect(stakeholderFindUniqueMock).toHaveBeenCalledTimes(1)
      expect(agentReferralCreateMock).not.toHaveBeenCalled()
    })

    it('blocks reviewerTrack referrers with referral_not_found (404)', async () => {
      stakeholderFindUniqueMock
        .mockResolvedValueOnce(activeReferee())
        .mockResolvedValueOnce(activeReferrer())
      agentReferralFindUniqueMock.mockResolvedValueOnce(null)
      agentReferralFindFirstMock.mockResolvedValueOnce(null)
      authUserFindUniqueMock
        .mockResolvedValueOnce({ reviewerTrack: null, emailConfirmedAt: RECENT_DATE })
        .mockResolvedValueOnce({ reviewerTrack: 'apple' })
      inspectionCountMock.mockResolvedValueOnce(0)
      stagingJobCountMock.mockResolvedValueOnce(0)
      ledgerCountMock.mockResolvedValueOnce(0)

      await expect(claimReferralCode('referee-1', 'KVL7X9M2', NOW)).rejects.toMatchObject({
        name: 'ReferralError',
        code: 'referral_not_found',
        status: 404,
      })
      expect(agentReferralCreateMock).not.toHaveBeenCalled()
    })

    it('rejects disposable email addresses before querying referrer', async () => {
      stakeholderFindUniqueMock.mockResolvedValueOnce(
        activeReferee({ email: 'throwaway@mailinator.com' }),
      )
      agentReferralFindUniqueMock.mockResolvedValueOnce(null)

      await expect(claimReferralCode('referee-1', 'KVL7X9M2', NOW)).rejects.toMatchObject({
        code: 'referral_ineligible',
        status: 409,
      })
      // Referrer lookup must not happen for ineligible accounts (no code oracle).
      expect(stakeholderFindUniqueMock).toHaveBeenCalledTimes(1)
    })

    it('is idempotent when re-claiming the same code using skipDuplicates', async () => {
      stakeholderFindUniqueMock.mockResolvedValueOnce(activeReferee())
      agentReferralFindUniqueMock.mockResolvedValueOnce({
        id: 'ref-row-1',
        referralCode: 'KVL7X9M2',
        refereeCredits: 3,
      })
      ledgerCreateManyMock.mockResolvedValueOnce({ count: 0 })

      const result = await claimReferralCode('referee-1', 'KVL7X9M2', NOW)

      expect(result).toEqual({
        referralId: 'ref-row-1',
        code: 'KVL7X9M2',
        creditsGranted: 3,
        alreadyClaimed: true,
      })
      expect(agentReferralCreateMock).not.toHaveBeenCalled()
      expect(stakeholderFindUniqueMock).toHaveBeenCalledTimes(1)
    })

    it('refuses claiming a different code BEFORE querying referrer (no oracle)', async () => {
      stakeholderFindUniqueMock.mockResolvedValueOnce(activeReferee())
      agentReferralFindUniqueMock.mockResolvedValueOnce({
        id: 'ref-row-1',
        referralCode: 'KVL7X9M2',
        refereeCredits: 3,
      })

      await expect(claimReferralCode('referee-1', 'KVL88888', NOW)).rejects.toMatchObject({
        code: 'referral_already_claimed',
        status: 409,
      })
      expect(stakeholderFindUniqueMock).toHaveBeenCalledTimes(1)
      expect(agentReferralCreateMock).not.toHaveBeenCalled()
    })

    it('uses AccountAcquisition.verifiedAt for 14-day cohort check and rejects before querying referrer', async () => {
      // Stakeholder.createdAt is recent, but AccountAcquisition.verifiedAt is old -> ineligible!
      stakeholderFindUniqueMock.mockResolvedValueOnce(
        activeReferee({
          id: 'old-agent',
          createdAt: RECENT_DATE,
          acquisition: { verifiedAt: OLD_DATE },
        }),
      )
      agentReferralFindUniqueMock.mockResolvedValueOnce(null)
      agentReferralFindFirstMock.mockResolvedValueOnce(null)
      authUserFindUniqueMock.mockResolvedValueOnce({ reviewerTrack: null, emailConfirmedAt: OLD_DATE })

      await expect(claimReferralCode('old-agent', 'KVL7X9M2', NOW)).rejects.toMatchObject({
        code: 'referral_ineligible',
        status: 409,
      })
      expect(stakeholderFindUniqueMock).toHaveBeenCalledTimes(1)
    })

    it('rejects store reviewerTrack accounts', async () => {
      stakeholderFindUniqueMock.mockResolvedValueOnce(activeReferee())
      agentReferralFindUniqueMock.mockResolvedValueOnce(null)
      agentReferralFindFirstMock.mockResolvedValueOnce(null)
      authUserFindUniqueMock.mockResolvedValueOnce({ reviewerTrack: 'apple', emailConfirmedAt: RECENT_DATE })

      await expect(claimReferralCode('referee-1', 'KVL7X9M2', NOW)).rejects.toMatchObject({
        code: 'referral_ineligible',
        status: 409,
      })
      expect(stakeholderFindUniqueMock).toHaveBeenCalledTimes(1)
    })

    it('rejects accounts with prior single-photo staging ledger debits', async () => {
      stakeholderFindUniqueMock.mockResolvedValueOnce(activeReferee())
      agentReferralFindUniqueMock.mockResolvedValueOnce(null)
      agentReferralFindFirstMock.mockResolvedValueOnce(null)
      authUserFindUniqueMock.mockResolvedValueOnce({ reviewerTrack: null, emailConfirmedAt: RECENT_DATE })
      inspectionCountMock.mockResolvedValueOnce(0)
      stagingJobCountMock.mockResolvedValueOnce(0)
      ledgerCountMock.mockResolvedValueOnce(1) // single-photo staging debit!

      await expect(claimReferralCode('referee-1', 'KVL7X9M2', NOW)).rejects.toMatchObject({
        code: 'referral_ineligible',
        status: 409,
      })
      expect(stakeholderFindUniqueMock).toHaveBeenCalledTimes(1)
    })

    it('rejects accounts with existing completed inspections or batch staging jobs', async () => {
      stakeholderFindUniqueMock.mockResolvedValueOnce(activeReferee({ id: 'active-agent' }))
      agentReferralFindUniqueMock.mockResolvedValueOnce(null)
      agentReferralFindFirstMock.mockResolvedValueOnce(null)
      authUserFindUniqueMock.mockResolvedValueOnce({ reviewerTrack: null, emailConfirmedAt: RECENT_DATE })
      inspectionCountMock.mockResolvedValueOnce(1)
      stagingJobCountMock.mockResolvedValueOnce(0)
      ledgerCountMock.mockResolvedValueOnce(0)

      await expect(claimReferralCode('active-agent', 'KVL7X9M2', NOW)).rejects.toBeInstanceOf(
        ReferralError,
      )

      stakeholderFindUniqueMock.mockResolvedValueOnce(activeReferee({ id: 'staging-agent' }))
      agentReferralFindUniqueMock.mockResolvedValueOnce(null)
      agentReferralFindFirstMock.mockResolvedValueOnce(null)
      authUserFindUniqueMock.mockResolvedValueOnce({ reviewerTrack: null, emailConfirmedAt: RECENT_DATE })
      inspectionCountMock.mockResolvedValueOnce(0)
      stagingJobCountMock.mockResolvedValueOnce(1)
      ledgerCountMock.mockResolvedValueOnce(0)

      await expect(claimReferralCode('staging-agent', 'KVL7X9M2', NOW)).rejects.toMatchObject({
        code: 'referral_ineligible',
        status: 409,
      })
    })

    it('rejects deleted or deleting referee and referrer accounts', async () => {
      // Referee scheduled for deletion
      stakeholderFindUniqueMock.mockResolvedValueOnce(
        activeReferee({ deletionRequests: [{ id: 'del-1' }] }),
      )
      agentReferralFindUniqueMock.mockResolvedValueOnce(null)

      await expect(claimReferralCode('referee-1', 'KVL7X9M2', NOW)).rejects.toMatchObject({
        code: 'referral_ineligible',
        status: 409,
      })

      // Referrer deleted (authUserId === null) -> 404 referral_not_found
      stakeholderFindUniqueMock
        .mockResolvedValueOnce(activeReferee())
        .mockResolvedValueOnce(activeReferrer({ authUserId: null }))
      agentReferralFindUniqueMock.mockResolvedValueOnce(null)
      agentReferralFindFirstMock.mockResolvedValueOnce(null)
      authUserFindUniqueMock.mockResolvedValueOnce({ reviewerTrack: null, emailConfirmedAt: RECENT_DATE })
      inspectionCountMock.mockResolvedValueOnce(0)
      stagingJobCountMock.mockResolvedValueOnce(0)
      ledgerCountMock.mockResolvedValueOnce(0)

      await expect(claimReferralCode('referee-1', 'KVL7X9M2', NOW)).rejects.toMatchObject({
        code: 'referral_not_found',
        status: 404,
      })
    })
  })

  describe('rewardReferralIfEligible', () => {
    it('fast no-ops without starting a transaction when there is no pending referral', async () => {
      agentReferralFindFirstMock.mockResolvedValueOnce(null)

      const result = await rewardReferralIfEligible('referee-1', 'INSPECTION', NOW)

      expect(result).toEqual({ rewarded: false })
      expect(transactionMock).not.toHaveBeenCalled()
      expect(ledgerCreateManyMock).not.toHaveBeenCalled()
    })

    it('atomically transitions PENDING to REWARDED and credits referrer +5 TOPUP via createMany(skipDuplicates)', async () => {
      agentReferralFindFirstMock.mockResolvedValueOnce({
        id: 'ref-row-1',
        referrerId: 'referrer-1',
        refereeId: 'referee-1',
        referrerCredits: 5,
      })
      stakeholderFindUniqueMock
        .mockResolvedValueOnce({ id: 'referee-1', authUserId: 'auth-referee-1', deletionRequests: [] })
        .mockResolvedValueOnce({ id: 'referrer-1', authUserId: 'auth-referrer-1', deletionRequests: [] })
      agentReferralCountMock.mockResolvedValueOnce(3)
      ledgerCountMock.mockResolvedValueOnce(3)
      agentReferralUpdateManyMock.mockResolvedValueOnce({ count: 1 })
      ledgerCreateManyMock.mockResolvedValueOnce({ count: 1 })

      const result = await rewardReferralIfEligible('referee-1', 'STAGING', NOW)

      expect(result).toEqual({
        rewarded: true,
        referralId: 'ref-row-1',
        referrerId: 'referrer-1',
        credits: 5,
      })
      expect(agentReferralUpdateManyMock).toHaveBeenCalledWith({
        where: { id: 'ref-row-1', status: 'PENDING' },
        data: {
          status: 'REWARDED',
          qualifiedReason: 'STAGING',
          qualifiedAt: NOW,
        },
      })
      expect(ledgerCreateManyMock).toHaveBeenCalledWith({
        data: [
          {
            stakeholderId: 'referrer-1',
            delta: 5,
            bucket: 'TOPUP',
            status: 'COMMITTED',
            reason: 'REFERRAL_REWARD:ref-row-1',
          },
        ],
        skipDuplicates: true,
      })
    })

    it('refuses to reward if either stakeholder is deleted or undergoing deletion', async () => {
      agentReferralFindFirstMock.mockResolvedValueOnce({
        id: 'ref-row-1',
        referrerId: 'referrer-1',
        refereeId: 'referee-1',
        referrerCredits: 5,
      })
      stakeholderFindUniqueMock
        .mockResolvedValueOnce({ id: 'referee-1', authUserId: 'auth-referee-1', deletionRequests: [] })
        .mockResolvedValueOnce({ id: 'referrer-1', authUserId: 'auth-referrer-1', deletionRequests: [{ id: 'del-2' }] })

      const result = await rewardReferralIfEligible('referee-1', 'INSPECTION', NOW)

      expect(result).toEqual({ rewarded: false })
      expect(agentReferralUpdateManyMock).not.toHaveBeenCalled()
      expect(ledgerCreateManyMock).not.toHaveBeenCalled()
    })

    it('never credits the referrer if the atomic PENDING -> REWARDED update loses a race', async () => {
      agentReferralFindFirstMock.mockResolvedValueOnce({
        id: 'ref-row-1',
        referrerId: 'referrer-1',
        refereeId: 'referee-1',
        referrerCredits: 5,
      })
      stakeholderFindUniqueMock
        .mockResolvedValueOnce({ id: 'referee-1', authUserId: 'auth-referee-1', deletionRequests: [] })
        .mockResolvedValueOnce({ id: 'referrer-1', authUserId: 'auth-referrer-1', deletionRequests: [] })
      agentReferralCountMock.mockResolvedValueOnce(0)
      ledgerCountMock.mockResolvedValueOnce(0)
      agentReferralUpdateManyMock.mockResolvedValueOnce({ count: 0 })

      const result = await rewardReferralIfEligible('referee-1', 'INSPECTION', NOW)

      expect(result).toEqual({ rewarded: false })
      expect(ledgerCreateManyMock).not.toHaveBeenCalled()
    })

    it('enforces maxRewarded via Math.max(referrals, ledger) and transitions PENDING to CAPPED', async () => {
      agentReferralFindFirstMock.mockResolvedValueOnce({
        id: 'ref-row-21',
        referrerId: 'referrer-1',
        refereeId: 'referee-21',
        referrerCredits: 5,
      })
      stakeholderFindUniqueMock
        .mockResolvedValueOnce({ id: 'referee-21', authUserId: 'auth-referee-21', deletionRequests: [] })
        .mockResolvedValueOnce({ id: 'referrer-1', authUserId: 'auth-referrer-1', deletionRequests: [] })
      // Even if a prior referee row was deleted (count=19), ledger still has 20 REFERRAL_REWARD rows!
      agentReferralCountMock.mockResolvedValueOnce(REFERRAL_MAX_REWARDED_PER_AGENT - 1)
      ledgerCountMock.mockResolvedValueOnce(REFERRAL_MAX_REWARDED_PER_AGENT)
      agentReferralUpdateManyMock.mockResolvedValueOnce({ count: 1 })

      const result = await rewardReferralIfEligible('referee-21', 'INSPECTION', NOW)

      expect(result).toEqual({ rewarded: false, capped: true })
      expect(agentReferralUpdateManyMock).toHaveBeenCalledWith({
        where: { id: 'ref-row-21', status: 'PENDING' },
        data: {
          status: 'CAPPED',
          qualifiedReason: 'INSPECTION',
          qualifiedAt: NOW,
        },
      })
      expect(ledgerCreateManyMock).not.toHaveBeenCalled()
    })

    it('swallows unexpected errors safely so completion workflows never break', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      agentReferralFindFirstMock.mockRejectedValueOnce(new Error('DB timeout'))

      const result = await rewardReferralIfEligible('referee-1', 'STAGING', NOW)

      expect(result).toEqual({ rewarded: false })
      expect(errorSpy).toHaveBeenCalled()
      errorSpy.mockRestore()
    })
  })
})
