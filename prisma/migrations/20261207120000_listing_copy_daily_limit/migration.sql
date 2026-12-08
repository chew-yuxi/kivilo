-- Daily verified listing copy usage on Stakeholder (Free: 3/day SG time, Pro: unlimited)
ALTER TABLE "Stakeholder" ADD COLUMN IF NOT EXISTS "listingCopyDay" TEXT;
ALTER TABLE "Stakeholder" ADD COLUMN IF NOT EXISTS "listingCopyDayCount" INTEGER NOT NULL DEFAULT 0;
