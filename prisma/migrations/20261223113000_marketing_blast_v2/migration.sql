-- Phase 0, Phase 1, and Phase 2 Marketing Blast schema extensions.
-- All new tables enable RLS and revoke direct public API privileges from anon, authenticated, and PUBLIC.

ALTER TABLE "PropertyListing"
  ADD COLUMN IF NOT EXISTS "agencyLicence" TEXT,
  ADD COLUMN IF NOT EXISTS "agencyPhone" TEXT,
  ADD COLUMN IF NOT EXISTS "agencyAddress" TEXT,
  ADD COLUMN IF NOT EXISTS "floorLevel" TEXT,
  ADD COLUMN IF NOT EXISTS "hideUnitNumber" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "authorityConfirmedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "authorityFormCode" TEXT,
  ADD COLUMN IF NOT EXISTS "portalPhotoAssetIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "allowStagedOnPortals" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "closedReason" TEXT,
  ADD COLUMN IF NOT EXISTS "closedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "lastPublishedRevisionAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "preferredBlastChannels" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE TABLE IF NOT EXISTS "ListingPlacement" (
  "id" TEXT NOT NULL,
  "listingId" TEXT NOT NULL,
  "channelKey" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PREPARED',
  "externalUrl" TEXT,
  "externalId" TEXT,
  "blastedAt" TIMESTAMP(3),
  "lastRefreshedAt" TIMESTAMP(3),
  "removedAt" TIMESTAMP(3),
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ListingPlacement_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ListingPlacement_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "PropertyListing"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "ListingPlacement_listingId_channelKey_key" ON "ListingPlacement"("listingId", "channelKey");
CREATE INDEX IF NOT EXISTS "ListingPlacement_listingId_status_idx" ON "ListingPlacement"("listingId", "status");

ALTER TABLE "ListingPlacement" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "ListingPlacement" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "ListingPlacement" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "ListingPlacement" FROM authenticated;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "AgentSocialChannel" (
  "id" TEXT NOT NULL,
  "stakeholderId" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "displayName" TEXT NOT NULL,
  "externalTargetId" TEXT NOT NULL,
  "encryptedToken" TEXT NOT NULL,
  "tokenExpiresAt" TIMESTAMP(3),
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AgentSocialChannel_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AgentSocialChannel_stakeholderId_fkey" FOREIGN KEY ("stakeholderId") REFERENCES "Stakeholder"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "AgentSocialChannel_stakeholderId_provider_externalTargetId_key"
  ON "AgentSocialChannel"("stakeholderId", "provider", "externalTargetId");
CREATE INDEX IF NOT EXISTS "AgentSocialChannel_stakeholderId_provider_idx"
  ON "AgentSocialChannel"("stakeholderId", "provider");

ALTER TABLE "AgentSocialChannel" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "AgentSocialChannel" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "AgentSocialChannel" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "AgentSocialChannel" FROM authenticated;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "CobrokeGrant" (
  "id" TEXT NOT NULL,
  "listingId" TEXT NOT NULL,
  "token" TEXT NOT NULL,
  "cobrokeAgentId" TEXT,
  "cobrokeName" TEXT NOT NULL,
  "cobrokeCea" TEXT NOT NULL,
  "cobrokePhone" TEXT NOT NULL,
  "cobrokeAgencyName" TEXT NOT NULL,
  "cobrokeAgencyLicence" TEXT NOT NULL,
  "cobrokeAgencyPhone" TEXT,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "approvedById" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CobrokeGrant_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CobrokeGrant_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "PropertyListing"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CobrokeGrant_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "Stakeholder"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CobrokeGrant_cobrokeAgentId_fkey" FOREIGN KEY ("cobrokeAgentId") REFERENCES "Stakeholder"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "CobrokeGrant_token_key" ON "CobrokeGrant"("token");
CREATE INDEX IF NOT EXISTS "CobrokeGrant_listingId_status_idx" ON "CobrokeGrant"("listingId", "status");

ALTER TABLE "CobrokeGrant" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "CobrokeGrant" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "CobrokeGrant" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "CobrokeGrant" FROM authenticated;
  END IF;
END $$;
