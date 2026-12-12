SET lock_timeout = '3s';

-- Database-level idempotency for referral welcome and reward credit grants.
-- Uses left("reason", 9) = 'REFERRAL_' instead of LIKE 'REFERRAL_%' so the underscore
-- is matched literally rather than as a SQL wildcard, and isolated from Stakeholder DDL.
CREATE UNIQUE INDEX "StagingCreditLedger_referral_reason_key"
  ON "StagingCreditLedger"("reason")
  WHERE left("reason", 9) = 'REFERRAL_';
