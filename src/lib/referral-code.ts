export const REFERRAL_WELCOME_CREDITS = 3
export const REFERRAL_REWARD_CREDITS = 5
export const REFERRAL_MAX_REWARDED_PER_AGENT = 20
export const REFERRAL_ELIGIBLE_ACCOUNT_AGE_DAYS = 14

export const REFERRAL_COOKIE = 'kivilo_referral_v1'
export const REFERRAL_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60

export const REFERRAL_SHARE_BASE_URL = 'https://my.kivilo.app/login'

export type ReferralSummary = {
  code: string
  shareUrl: string
  whatsappText: string
  welcomeCredits: number
  rewardCredits: number
  rewardedCount: number
  pendingCount: number
  totalEarnedCredits: number
  maxRewarded: number
  claimedCode: string | null
  canClaim: boolean
}

const VALID_REFERRAL_CODE_RE = /^[A-Z0-9]{6,16}$/

export function normalizeReferralCode(raw: string | null | undefined): string | null {
  if (!raw) return null
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, '')
  if (!VALID_REFERRAL_CODE_RE.test(cleaned)) return null
  return cleaned
}
