ALTER TABLE "Inspection"
  ADD COLUMN "asIsFromInspectionId" TEXT,
  ADD COLUMN "isAsIs" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "Inspection_asIsFromInspectionId_idx" ON "Inspection"("asIsFromInspectionId");

ALTER TABLE "Inspection"
  ADD CONSTRAINT "Inspection_asIsFromInspectionId_fkey"
  FOREIGN KEY ("asIsFromInspectionId") REFERENCES "Inspection"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
