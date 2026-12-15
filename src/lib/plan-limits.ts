// Shared by the app's enforcement and the independently built marketing site.
export const FREE_ACTIVE_PROPERTIES = 2
export const PRO_PRICE_SGD_PER_SEAT = 49
/// Annual Pro billing: S$39/seat/month billed yearly (S$468/seat/year, saving S$120/year).
export const PRO_ANNUAL_PRICE_SGD_PER_SEAT = 468
export const PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD = 39
/// Malaysia Pro parity pricing (no discount; AI staging COGS/margins are USD): RM 149.90/mo or RM 1,438.80/yr.
export const PRO_PRICE_MYR_PER_SEAT = 149.9
export const PRO_ANNUAL_MONTHLY_EQUIVALENT_MYR = 119.9
export const PRO_ANNUAL_PRICE_MYR_PER_SEAT = 1438.8
/// Pro includes unlimited active properties. This positive integer fallback keeps
/// older installed mobile builds whose JSON parser casts `limit` as an int from crashing.
export const PRO_LEGACY_PROPERTY_LIMIT_PER_SEAT = 9999
export const PRO_ACTIVE_PROPERTIES_PER_SEAT = PRO_LEGACY_PROPERTY_LIMIT_PER_SEAT
/// Client checks (CEA due diligence) an agent may start on the Free plan, ever. Pro has no limit.
export const FREE_CLIENT_CHECKS = 3
/// Virtual staging credits: 3 free one-time trial credits per agent on Free; 100/month on Pro (SG time).
export const FREE_MONTHLY_STAGINGS = 3
export const PRO_MONTHLY_STAGINGS = 100
/// Pay-as-you-go staging credit packs (web checkout, never expire).
/// Priced to monetize occasional users while keeping Pro (100 credits/mo + unlimited properties at S$49/mo) a clear no-brainer.
export const STAGING_CREDIT_PACKS = {
  CREDITS_10: {
    id: 'CREDITS_10',
    credits: 10,
    priceSgd: 24,
    pricePerCreditSgd: 2.4,
    priceMyr: 74.9,
    pricePerCreditMyr: 7.49,
    name: 'Starter Pack',
    description: '10 virtual staging credits, never expire',
  },
  CREDITS_25: {
    id: 'CREDITS_25',
    credits: 25,
    priceSgd: 49,
    pricePerCreditSgd: 1.96,
    priceMyr: 149.9,
    pricePerCreditMyr: 6,
    name: 'Unit Pack',
    description: '25 virtual staging credits, never expire',
  },
} as const
export type StagingCreditPackId = keyof typeof STAGING_CREDIT_PACKS

export type BillingCurrency = 'SGD' | 'MYR'

export function billingCurrencyForCountry(country: string | null | undefined): BillingCurrency {
  return country === 'MY' ? 'MYR' : 'SGD'
}

export function formatBillingAmount(amount: number, currency: BillingCurrency): string {
  const clean = Math.round(amount * 100) / 100
  if (currency === 'MYR') {
    return `RM ${clean.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`
  }
  return `S$${
    Number.isInteger(clean)
      ? clean.toLocaleString('en-US')
      : clean.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  }`
}
/// Verified listing copy drafts: 3/day on Free (SG time), unlimited on Pro.
export const FREE_DAILY_LISTING_COPIES = 3
export const STAGING_CREDIT_COST = {
  STANDARD: 1,
  STUDIO_HD: 2,
} as const
export type StagingQualityTier = keyof typeof STAGING_CREDIT_COST

/// Per-file and per-workspace media caps enforced at upload preparation and registration.
export const CAPTURE_PHOTO_MAX_BYTES = 15 * 1024 * 1024
export const CAPTURE_VIDEO_MAX_BYTES = 100 * 1024 * 1024
export const CAPTURE_VIDEO_MAX_DURATION_SEC = 60
export const CAPTURE_MAX_VIDEOS_PER_ROOM = 2
export const FREE_MARKETING_ORIGINALS_PER_PROPERTY = 30
export const PRO_MARKETING_ORIGINALS_PER_PROPERTY = 50
export const FREE_STORAGE_BYTES = 1 * 1024 * 1024 * 1024
export const PRO_STORAGE_BYTES_PER_SEAT = 50 * 1024 * 1024 * 1024
