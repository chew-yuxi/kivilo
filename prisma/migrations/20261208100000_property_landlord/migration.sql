-- Assignable property landlord before a tenancy exists, synced from newest tenancy.

ALTER TABLE "Property" ADD COLUMN "landlordId" TEXT;

CREATE INDEX "Property_landlordId_idx" ON "Property"("landlordId");

ALTER TABLE "Property"
  ADD CONSTRAINT "Property_landlordId_fkey"
  FOREIGN KEY ("landlordId") REFERENCES "Stakeholder"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

UPDATE "Property" p
SET "landlordId" = t."landlordId"
FROM (
  SELECT DISTINCT ON ("propertyId") "propertyId", "landlordId"
  FROM "Tenancy"
  ORDER BY "propertyId", "startDate" DESC, "createdAt" DESC
) t
WHERE p."id" = t."propertyId" AND p."landlordId" IS NULL;
