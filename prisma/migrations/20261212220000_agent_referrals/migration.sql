SET lock_timeout = '3s';

-- Add personal referralCode on Stakeholder and create AgentReferral table.
ALTER TABLE "Stakeholder"
  ADD COLUMN "referralCode" TEXT;

CREATE UNIQUE INDEX "Stakeholder_referralCode_key"
  ON "Stakeholder"("referralCode");

CREATE TABLE "AgentReferral" (
  "id" TEXT NOT NULL,
  "referrerId" TEXT NOT NULL,
  "refereeId" TEXT NOT NULL,
  "referralCode" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "refereeCredits" INTEGER NOT NULL DEFAULT 3,
  "referrerCredits" INTEGER NOT NULL DEFAULT 5,
  "qualifiedReason" TEXT,
  "qualifiedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AgentReferral_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AgentReferral_no_self_referral_check" CHECK ("referrerId" <> "refereeId"),
  CONSTRAINT "AgentReferral_status_check" CHECK ("status" IN ('PENDING', 'REWARDED', 'CAPPED')),
  CONSTRAINT "AgentReferral_positive_credits_check" CHECK ("refereeCredits" > 0 AND "referrerCredits" > 0),
  CONSTRAINT "AgentReferral_referrerId_fkey" FOREIGN KEY ("referrerId")
    REFERENCES "Stakeholder"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AgentReferral_refereeId_fkey" FOREIGN KEY ("refereeId")
    REFERENCES "Stakeholder"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "AgentReferral_refereeId_key"
  ON "AgentReferral"("refereeId");

CREATE INDEX "AgentReferral_referrerId_status_idx"
  ON "AgentReferral"("referrerId", "status");

CREATE INDEX "AgentReferral_referralCode_idx"
  ON "AgentReferral"("referralCode");

-- Enforce Kivilo public-table RLS and deny direct PUBLIC, anon, authenticated access.
ALTER TABLE "AgentReferral" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "AgentReferral" FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "AgentReferral" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "AgentReferral" FROM authenticated;
  END IF;
END $$;
