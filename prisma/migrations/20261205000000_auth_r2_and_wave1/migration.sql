-- Self-hosted Auth tables, MarketingAsset size tracking, and immutable StagingCreditLedger

ALTER TABLE "MarketingAsset" ADD COLUMN IF NOT EXISTS "sizeBytes" INTEGER;

CREATE TABLE "AuthUser" (
  "id" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "emailConfirmedAt" TIMESTAMP(3),
  "passwordHash" TEXT,
  "reviewerTrack" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "AuthUser_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AuthUser_email_key" ON "AuthUser"("email");

CREATE TABLE "AuthOtpCode" (
  "id" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "codeHash" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AuthOtpCode_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AuthOtpCode_email_createdAt_idx" ON "AuthOtpCode"("email", "createdAt");

CREATE TABLE "AuthSession" (
  "id" TEXT NOT NULL,
  "authUserId" TEXT NOT NULL,
  "refreshTokenHash" TEXT NOT NULL,
  "entryPoint" TEXT NOT NULL DEFAULT 'WEB',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AuthSession_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AuthSession_refreshTokenHash_key" ON "AuthSession"("refreshTokenHash");
CREATE INDEX "AuthSession_authUserId_revokedAt_idx" ON "AuthSession"("authUserId", "revokedAt");

ALTER TABLE "AuthSession"
  ADD CONSTRAINT "AuthSession_authUserId_fkey"
  FOREIGN KEY ("authUserId") REFERENCES "AuthUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "StagingCreditLedger" (
  "id" TEXT NOT NULL,
  "stakeholderId" TEXT NOT NULL,
  "agencyId" TEXT,
  "assetId" TEXT,
  "delta" INTEGER NOT NULL,
  "bucket" TEXT NOT NULL DEFAULT 'ALLOWANCE',
  "status" TEXT NOT NULL DEFAULT 'COMMITTED',
  "reason" TEXT NOT NULL,
  "qualityTier" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "StagingCreditLedger_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StagingCreditLedger_assetId_key" ON "StagingCreditLedger"("assetId");
CREATE INDEX "StagingCreditLedger_stakeholderId_bucket_status_createdAt_idx"
  ON "StagingCreditLedger"("stakeholderId", "bucket", "status", "createdAt");

ALTER TABLE "StagingCreditLedger"
  ADD CONSTRAINT "StagingCreditLedger_stakeholderId_fkey"
  FOREIGN KEY ("stakeholderId") REFERENCES "Stakeholder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "StagingCreditLedger" (
  "id",
  "stakeholderId",
  "agencyId",
  "assetId",
  "delta",
  "bucket",
  "status",
  "reason",
  "qualityTier",
  "createdAt"
)
SELECT
  'backfill_' || m."id",
  m."uploadedById",
  NULL,
  m."id",
  -GREATEST(COALESCE(m."creditsCost", 1), 1),
  'ALLOWANCE',
  'COMMITTED',
  'BACKFILL',
  m."qualityTier",
  m."createdAt"
FROM "MarketingAsset" m
WHERE m."variant" = 'STAGED'
  AND m."uploadedById" IS NOT NULL
ON CONFLICT ("assetId") DO NOTHING;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    ALTER TABLE "AuthUser" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "AuthOtpCode" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "AuthSession" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "StagingCreditLedger" ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON TABLE "AuthUser", "AuthOtpCode", "AuthSession", "StagingCreditLedger" FROM anon, authenticated;
  END IF;
END $$;

REVOKE ALL ON TABLE "AuthUser", "AuthOtpCode", "AuthSession", "StagingCreditLedger" FROM PUBLIC;
