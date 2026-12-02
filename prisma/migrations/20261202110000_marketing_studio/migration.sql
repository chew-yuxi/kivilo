-- CreateEnum
CREATE TYPE "MarketingAssetVariant" AS ENUM ('ORIGINAL', 'ENHANCED', 'STAGED');

-- CreateEnum
CREATE TYPE "MarketingStagingStyle" AS ENUM ('MODERN_CONDO', 'JAPANDI', 'LUXURY_GCB', 'MINIMALIST', 'DECLUTTER_ONLY');

-- CreateTable
CREATE TABLE "MarketingAsset" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "uploadedById" TEXT,
    "roomLabel" TEXT NOT NULL,
    "variant" "MarketingAssetVariant" NOT NULL DEFAULT 'ORIGINAL',
    "stagingStyle" "MarketingStagingStyle",
    "sourceAssetId" TEXT,
    "storagePath" TEXT NOT NULL,
    "posterPath" TEXT,
    "mimeType" TEXT NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketingAsset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MarketingAsset_storagePath_key" ON "MarketingAsset"("storagePath");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingAsset_posterPath_key" ON "MarketingAsset"("posterPath");

-- CreateIndex
CREATE INDEX "MarketingAsset_propertyId_sortOrder_createdAt_idx" ON "MarketingAsset"("propertyId", "sortOrder", "createdAt");

-- CreateIndex
CREATE INDEX "MarketingAsset_sourceAssetId_idx" ON "MarketingAsset"("sourceAssetId");

-- CreateIndex
CREATE INDEX "MarketingAsset_uploadedById_createdAt_idx" ON "MarketingAsset"("uploadedById", "createdAt");

-- AddForeignKey
ALTER TABLE "MarketingAsset" ADD CONSTRAINT "MarketingAsset_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingAsset" ADD CONSTRAINT "MarketingAsset_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "Stakeholder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingAsset" ADD CONSTRAINT "MarketingAsset_sourceAssetId_fkey" FOREIGN KEY ("sourceAssetId") REFERENCES "MarketingAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Every app table is server-only (see 20261026101000_app_tables_server_only):
-- marketing photography must stay behind Kivilo's authorization layer.
ALTER TABLE public."MarketingAsset" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON public."MarketingAsset" FROM anon, authenticated, PUBLIC;
