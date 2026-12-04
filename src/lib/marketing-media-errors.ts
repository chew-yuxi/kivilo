export type MarketingMediaErrorCode =
  | 'invalid_marketing_media'
  | 'marketing_media_missing'
  | 'marketing_photo_limit'
  | 'storage_quota_exceeded'
  | 'staging_unavailable'
  | 'staging_rate_limited'
  | 'staging_limit_reached'
  | 'staging_failed'
  | 'invalid_state'

export class MarketingMediaError extends Error {
  constructor(
    public readonly code: MarketingMediaErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'MarketingMediaError'
  }
}
