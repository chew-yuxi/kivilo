-- AlterEnum
ALTER TYPE "SupportingDocumentKind" ADD VALUE 'PRIOR_CONDITION_REPORT';

-- CreateEnum
CREATE TYPE "FloorPlanSource" AS ENUM ('UPLOAD', 'LIDAR');

-- CreateTable
CREATE TABLE "PropertyFloorPlan" (
    "id" TEXT NOT NULL,
    "clientId" TEXT,
    "propertyId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "storagePath" TEXT NOT NULL,
    "posterPath" TEXT,
    "mimeType" TEXT NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "source" "FloorPlanSource" NOT NULL DEFAULT 'UPLOAD',
    "areaSqm" DOUBLE PRECISION,
    "uploadedById" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PropertyFloorPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FloorPlanPin" (
    "id" TEXT NOT NULL,
    "floorPlanId" TEXT NOT NULL,
    "x" DOUBLE PRECISION NOT NULL,
    "y" DOUBLE PRECISION NOT NULL,
    "label" TEXT NOT NULL,
    "roomKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FloorPlanPin_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PropertyFloorPlan_clientId_key" ON "PropertyFloorPlan"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "PropertyFloorPlan_storagePath_key" ON "PropertyFloorPlan"("storagePath");

-- CreateIndex
CREATE UNIQUE INDEX "PropertyFloorPlan_posterPath_key" ON "PropertyFloorPlan"("posterPath");

-- CreateIndex
CREATE INDEX "PropertyFloorPlan_propertyId_sortOrder_createdAt_idx" ON "PropertyFloorPlan"("propertyId", "sortOrder", "createdAt");

-- CreateIndex
CREATE INDEX "PropertyFloorPlan_uploadedById_idx" ON "PropertyFloorPlan"("uploadedById");

-- CreateIndex
CREATE INDEX "FloorPlanPin_floorPlanId_idx" ON "FloorPlanPin"("floorPlanId");

-- One durable slot per tenancy for every non-SUPPORTING typed document kind
-- (TENANCY_AGREEMENT, PRIOR_CONDITION_REPORT). Referencing only the existing
-- 'SUPPORTING' value keeps this safe in the same transaction as ALTER TYPE.
CREATE UNIQUE INDEX "SupportingDocumentRequest_one_typed_slot_per_tenancy"
ON "SupportingDocumentRequest"("tenancyId", "kind") WHERE "kind" <> 'SUPPORTING';

-- AddForeignKey
ALTER TABLE "PropertyFloorPlan" ADD CONSTRAINT "PropertyFloorPlan_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PropertyFloorPlan" ADD CONSTRAINT "PropertyFloorPlan_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "Stakeholder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FloorPlanPin" ADD CONSTRAINT "FloorPlanPin_floorPlanId_fkey" FOREIGN KEY ("floorPlanId") REFERENCES "PropertyFloorPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Every app table is server-only (see 20261026101000_app_tables_server_only):
-- Supabase's Data API must never expose property floor plans or pins directly.
ALTER TABLE public."PropertyFloorPlan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."FloorPlanPin" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON public."PropertyFloorPlan", public."FloorPlanPin"
  FROM anon, authenticated, PUBLIC;
