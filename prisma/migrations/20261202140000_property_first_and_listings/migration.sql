-- Pre-lease properties + Trackable Property Listings & Analytics

ALTER TYPE "NotificationKind" ADD VALUE IF NOT EXISTS 'LISTING_ENQUIRY';

ALTER TABLE "Property"
  ADD COLUMN "createdById" TEXT,
  ADD COLUMN "agencyId" TEXT,
  ADD COLUMN "bedrooms" INTEGER,
  ADD COLUMN "bathrooms" INTEGER,
  ADD COLUMN "areaSqft" INTEGER;

CREATE INDEX "Property_createdById_idx" ON "Property"("createdById");
CREATE INDEX "Property_agencyId_idx" ON "Property"("agencyId");

ALTER TABLE "Property"
  ADD CONSTRAINT "Property_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Stakeholder"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "Property_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "PropertyListing" (
  "id" TEXT NOT NULL,
  "propertyId" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "published" BOOLEAN NOT NULL DEFAULT false,
  "listingType" TEXT NOT NULL DEFAULT 'RENT',
  "title" TEXT NOT NULL,
  "askingPrice" INTEGER,
  "bedrooms" INTEGER,
  "bathrooms" INTEGER,
  "areaSqft" INTEGER,
  "furnishing" TEXT,
  "availableFrom" DATE,
  "description" TEXT,
  "whatsappNumber" TEXT,
  "agentName" TEXT,
  "agentCea" TEXT,
  "agencyName" TEXT,
  "featuredAssetIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "createdById" TEXT,
  "publishedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "PropertyListing_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PropertyListing_propertyId_key" ON "PropertyListing"("propertyId");
CREATE UNIQUE INDEX "PropertyListing_slug_key" ON "PropertyListing"("slug");
CREATE INDEX "PropertyListing_published_updatedAt_idx" ON "PropertyListing"("published", "updatedAt");

ALTER TABLE "PropertyListing"
  ADD CONSTRAINT "PropertyListing_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "PropertyListing_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Stakeholder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "ListingEvent" (
  "id" TEXT NOT NULL,
  "listingId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "source" TEXT NOT NULL DEFAULT 'direct',
  "visitorHash" TEXT,
  "referrerHost" TEXT,
  "meta" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ListingEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ListingEvent_listingId_createdAt_idx" ON "ListingEvent"("listingId", "createdAt");
CREATE INDEX "ListingEvent_listingId_source_kind_idx" ON "ListingEvent"("listingId", "source", "kind");

ALTER TABLE "ListingEvent"
  ADD CONSTRAINT "ListingEvent_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "PropertyListing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ListingEnquiry" (
  "id" TEXT NOT NULL,
  "listingId" TEXT NOT NULL,
  "source" TEXT NOT NULL DEFAULT 'direct',
  "name" TEXT NOT NULL,
  "contact" TEXT NOT NULL,
  "message" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ListingEnquiry_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ListingEnquiry_listingId_createdAt_idx" ON "ListingEnquiry"("listingId", "createdAt");

ALTER TABLE "ListingEnquiry"
  ADD CONSTRAINT "ListingEnquiry_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "PropertyListing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Enforce RLS and revoke direct Supabase client access on all new public tables.
ALTER TABLE "PropertyListing" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ListingEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ListingEnquiry" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "PropertyListing", "ListingEvent", "ListingEnquiry" FROM anon, authenticated, PUBLIC;
