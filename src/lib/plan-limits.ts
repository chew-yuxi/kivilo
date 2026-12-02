// Shared by the app's enforcement and the independently built marketing site.
export const FREE_ACTIVE_PROPERTIES = 5
export const PRO_ACTIVE_PROPERTIES_PER_SEAT = 25
/// Client checks (CEA due diligence) an agent may start on the Free plan, ever. Pro has no limit.
export const FREE_CLIENT_CHECKS = 3
/// Virtual staging credits: 1 free one-time trial credit on Free; 30/month on Pro (SG time).
export const FREE_MONTHLY_STAGINGS = 1
export const PRO_MONTHLY_STAGINGS = 30
export const STAGING_CREDIT_COST = {
  STANDARD: 1,
  STUDIO_HD: 2,
} as const
export type StagingQualityTier = keyof typeof STAGING_CREDIT_COST
