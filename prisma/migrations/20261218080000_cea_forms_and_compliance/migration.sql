SET lock_timeout = '3s';

-- Additive enums for CEA compliance packs (Forms 3/4/7/8, Annex A Checklist, PMLPFTF 2025 CDD/UCPDD)
CREATE TYPE "CddPartyRelation" AS ENUM ('CLIENT', 'UNREPRESENTED_COUNTERPARTY');
CREATE TYPE "CddActingCapacity" AS ENUM ('SELF', 'ON_BEHALF_OF_INDIVIDUAL', 'ON_BEHALF_OF_ENTITY');
CREATE TYPE "CeaAgencyFormCode" AS ENUM ('FORM_3', 'FORM_4', 'FORM_7', 'FORM_8');
CREATE TYPE "CeaDocumentStatus" AS ENUM ('DRAFT', 'AWAITING_SIGNATURE', 'COMPLETED', 'VOIDED');

-- Additive columns on Tenancy, CddCase, CddParticulars, CddRiskAssessment
ALTER TABLE "Tenancy"
  ADD COLUMN "isRenewal" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "CddCase"
  ADD COLUMN "partyRelation" "CddPartyRelation" NOT NULL DEFAULT 'CLIENT',
  ADD COLUMN "renewedFromCaseId" TEXT;

ALTER TABLE "CddParticulars"
  ADD COLUMN "occupation" TEXT,
  ADD COLUMN "actingCapacity" "CddActingCapacity" NOT NULL DEFAULT 'SELF',
  ADD COLUMN "onBehalfOfDetails" JSONB,
  ADD COLUMN "entityDetails" JSONB,
  ADD COLUMN "clientSignatureDataUrl" TEXT;

ALTER TABLE "CddRiskAssessment"
  ADD COLUMN "redFlags" JSONB,
  ADD COLUMN "enhancedDetails" JSONB,
  ADD COLUMN "ongoingReview" JSONB,
  ADD COLUMN "resSignatureDataUrl" TEXT;

-- 24-hour deduplication cache for Dilisense PEP queries
CREATE TABLE "DilisenseCache" (
  "queryHash" TEXT NOT NULL,
  "normalizedName" TEXT NOT NULL,
  "dobIso" TEXT,
  "entries" JSONB NOT NULL,
  "checksum" TEXT NOT NULL,
  "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DilisenseCache_pkey" PRIMARY KEY ("queryHash")
);

CREATE INDEX "DilisenseCache_expiresAt_idx" ON "DilisenseCache"("expiresAt");

-- Pack 1: CEA Prescribed Estate Agency Agreements (Forms 3, 4, 7, 8)
CREATE TABLE "CeaAgencyAgreement" (
  "id" TEXT NOT NULL,
  "tenancyId" TEXT,
  "propertyId" TEXT NOT NULL,
  "agentId" TEXT NOT NULL,
  "agencyId" TEXT,
  "formCode" "CeaAgencyFormCode" NOT NULL,
  "status" "CeaDocumentStatus" NOT NULL DEFAULT 'DRAFT',
  "isRenewalAgreement" BOOLEAN NOT NULL DEFAULT false,
  "renewalOrdinal" TEXT,
  "agreementDate" DATE NOT NULL,
  "commencementDate" DATE,
  "expiryDate" DATE,
  "payload" JSONB NOT NULL,
  "salespersonSignature" JSONB,
  "clientSignatures" JSONB,
  "signingRound" INTEGER NOT NULL DEFAULT 1,
  "contentHash" TEXT,
  "pdfPath" TEXT,
  "sentAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CeaAgencyAgreement_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CeaAgencyAgreement_tenancyId_fkey" FOREIGN KEY ("tenancyId")
    REFERENCES "Tenancy"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "CeaAgencyAgreement_propertyId_fkey" FOREIGN KEY ("propertyId")
    REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "CeaAgencyAgreement_agentId_fkey" FOREIGN KEY ("agentId")
    REFERENCES "Stakeholder"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "CeaAgencyAgreement_agencyId_fkey" FOREIGN KEY ("agencyId")
    REFERENCES "Agency"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "CeaAgencyAgreement_tenancyId_idx" ON "CeaAgencyAgreement"("tenancyId");
CREATE INDEX "CeaAgencyAgreement_propertyId_idx" ON "CeaAgencyAgreement"("propertyId");
CREATE INDEX "CeaAgencyAgreement_agentId_idx" ON "CeaAgencyAgreement"("agentId");
CREATE INDEX "CeaAgencyAgreement_agencyId_idx" ON "CeaAgencyAgreement"("agencyId");

-- Pack 2: CEA Annex A Checklist for Lease of Residential Properties
CREATE TABLE "CeaRentalChecklist" (
  "id" TEXT NOT NULL,
  "tenancyId" TEXT NOT NULL,
  "propertyId" TEXT NOT NULL,
  "agentId" TEXT NOT NULL,
  "agencyId" TEXT,
  "status" "CeaDocumentStatus" NOT NULL DEFAULT 'DRAFT',
  "hasScSpr" BOOLEAN NOT NULL DEFAULT false,
  "hasForeigner" BOOLEAN NOT NULL DEFAULT false,
  "checks" JSONB NOT NULL,
  "occupiers" JSONB NOT NULL,
  "evidenceFiles" JSONB NOT NULL,
  "landlordResSignature" JSONB,
  "tenantResSignature" JSONB,
  "landlordAcknowledgement" JSONB,
  "tenantAcknowledgement" JSONB,
  "signingRound" INTEGER NOT NULL DEFAULT 1,
  "contentHash" TEXT,
  "pdfPath" TEXT,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CeaRentalChecklist_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CeaRentalChecklist_tenancyId_fkey" FOREIGN KEY ("tenancyId")
    REFERENCES "Tenancy"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "CeaRentalChecklist_propertyId_fkey" FOREIGN KEY ("propertyId")
    REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "CeaRentalChecklist_agentId_fkey" FOREIGN KEY ("agentId")
    REFERENCES "Stakeholder"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "CeaRentalChecklist_agencyId_fkey" FOREIGN KEY ("agencyId")
    REFERENCES "Agency"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "CeaRentalChecklist_tenancyId_key" ON "CeaRentalChecklist"("tenancyId");
CREATE INDEX "CeaRentalChecklist_propertyId_idx" ON "CeaRentalChecklist"("propertyId");
CREATE INDEX "CeaRentalChecklist_agentId_idx" ON "CeaRentalChecklist"("agentId");
CREATE INDEX "CeaRentalChecklist_agencyId_idx" ON "CeaRentalChecklist"("agencyId");

-- Enforce Kivilo public-table RLS and deny direct PUBLIC, anon, authenticated access.
ALTER TABLE "DilisenseCache" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CeaAgencyAgreement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CeaRentalChecklist" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "DilisenseCache" FROM PUBLIC;
REVOKE ALL ON TABLE "CeaAgencyAgreement" FROM PUBLIC;
REVOKE ALL ON TABLE "CeaRentalChecklist" FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "DilisenseCache" FROM anon;
    REVOKE ALL ON TABLE "CeaAgencyAgreement" FROM anon;
    REVOKE ALL ON TABLE "CeaRentalChecklist" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "DilisenseCache" FROM authenticated;
    REVOKE ALL ON TABLE "CeaAgencyAgreement" FROM authenticated;
    REVOKE ALL ON TABLE "CeaRentalChecklist" FROM authenticated;
  END IF;
END $$;
