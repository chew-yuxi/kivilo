-- Additive marketing quality tiers, credit costs, and Blue Sky / Twilight preset.
-- Safe, idempotent, zero downtime. Existing MarketingAsset RLS remains untouched.

ALTER TYPE "MarketingStagingStyle" ADD VALUE IF NOT EXISTS 'DAY_TO_DUSK';

ALTER TABLE "MarketingAsset"
  ADD COLUMN IF NOT EXISTS "qualityTier" TEXT NOT NULL DEFAULT 'STANDARD',
  ADD COLUMN IF NOT EXISTS "creditsCost" INTEGER NOT NULL DEFAULT 1;
