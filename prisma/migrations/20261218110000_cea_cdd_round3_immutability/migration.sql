ALTER TABLE "CeaRentalChecklist" ADD COLUMN "frozenSnapshot" JSONB;
ALTER TABLE "CddCase" ADD COLUMN "submissionSeq" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "CddCase" ADD COLUMN "pdfPath" TEXT;
ALTER TABLE "CddBeneficialOwner" ADD COLUMN "ordinal" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "CddBeneficialOwner" ADD COLUMN "address" TEXT;
ALTER TABLE "CddBeneficialOwner" ADD COLUMN "occupation" TEXT;
ALTER TABLE "CddBeneficialOwner" ADD COLUMN "submissionSeq" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "CddRiskAssessment" ADD COLUMN "assessmentRevision" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "CddRiskAssessment" ADD COLUMN "declaringResSnapshot" JSONB;
