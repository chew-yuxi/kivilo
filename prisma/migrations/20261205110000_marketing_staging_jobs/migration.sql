-- Durable background batch virtual staging queue and ledger linkage

ALTER TYPE "NotificationKind" ADD VALUE IF NOT EXISTS 'STAGING_COMPLETE';

CREATE TABLE "MarketingStagingJob" (
  "id" TEXT NOT NULL,
  "batchId" TEXT NOT NULL,
  "propertyId" TEXT NOT NULL,
  "sourceAssetId" TEXT NOT NULL,
  "requestedById" TEXT NOT NULL,
  "agencyId" TEXT,
  "style" "MarketingStagingStyle" NOT NULL,
  "qualityTier" TEXT NOT NULL DEFAULT 'STANDARD',
  "creditsCost" INTEGER NOT NULL DEFAULT 1,
  "status" TEXT NOT NULL DEFAULT 'QUEUED',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "resultAssetId" TEXT,
  "errorMessage" TEXT,
  "leaseUntil" TIMESTAMP(3),
  "startedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "MarketingStagingJob_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MarketingStagingJob_resultAssetId_key" ON "MarketingStagingJob"("resultAssetId");
CREATE INDEX "MarketingStagingJob_propertyId_createdAt_idx" ON "MarketingStagingJob"("propertyId", "createdAt");
CREATE INDEX "MarketingStagingJob_batchId_status_idx" ON "MarketingStagingJob"("batchId", "status");
CREATE INDEX "MarketingStagingJob_status_leaseUntil_createdAt_idx" ON "MarketingStagingJob"("status", "leaseUntil", "createdAt");
CREATE INDEX "MarketingStagingJob_sourceAssetId_status_idx" ON "MarketingStagingJob"("sourceAssetId", "status");

ALTER TABLE "MarketingStagingJob"
  ADD CONSTRAINT "MarketingStagingJob_propertyId_fkey"
  FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "MarketingStagingJob_sourceAssetId_fkey"
  FOREIGN KEY ("sourceAssetId") REFERENCES "MarketingAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "MarketingStagingJob_resultAssetId_fkey"
  FOREIGN KEY ("resultAssetId") REFERENCES "MarketingAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "MarketingStagingJob_requestedById_fkey"
  FOREIGN KEY ("requestedById") REFERENCES "Stakeholder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "StagingCreditLedger" ADD COLUMN IF NOT EXISTS "stagingJobId" TEXT;
CREATE INDEX IF NOT EXISTS "StagingCreditLedger_stagingJobId_idx" ON "StagingCreditLedger"("stagingJobId");

ALTER TABLE "StagingCreditLedger"
  ADD CONSTRAINT "StagingCreditLedger_stagingJobId_fkey"
  FOREIGN KEY ("stagingJobId") REFERENCES "MarketingStagingJob"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "MarketingStagingJob" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "MarketingStagingJob" FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "MarketingStagingJob" FROM anon, authenticated;
  END IF;
END $$;
