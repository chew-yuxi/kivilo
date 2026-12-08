// Shared by the app's enforcement and the independently built marketing site.
export const FREE_ACTIVE_PROPERTIES = 5
export const PRO_PRICE_SGD_PER_SEAT = 49
/// Pro includes unlimited active properties. This positive integer fallback keeps
/// older installed mobile builds whose JSON parser casts `limit` as an int from crashing.
export const PRO_LEGACY_PROPERTY_LIMIT_PER_SEAT = 9999
export const PRO_ACTIVE_PROPERTIES_PER_SEAT = PRO_LEGACY_PROPERTY_LIMIT_PER_SEAT
/// Client checks (CEA due diligence) an agent may start on the Free plan, ever. Pro has no limit.
export const FREE_CLIENT_CHECKS = 3
/// Virtual staging credits: 1 free one-time trial credit on Free; 100/month on Pro (SG time).
export const FREE_MONTHLY_STAGINGS = 1
export const PRO_MONTHLY_STAGINGS = 100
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
