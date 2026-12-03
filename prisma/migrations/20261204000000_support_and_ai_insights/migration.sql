-- Support chat (AI + human handoff) and Admin frontier AI product reviews

ALTER TYPE "NotificationKind" ADD VALUE IF NOT EXISTS 'SUPPORT_REPLY';

CREATE TYPE "SupportCaseStatus" AS ENUM ('OPEN', 'PENDING', 'RESOLVED', 'CLOSED');
CREATE TYPE "SupportMessageAuthor" AS ENUM ('CUSTOMER', 'ASSISTANT', 'STAFF', 'INTERNAL_NOTE');

CREATE TABLE "SupportCase" (
  "id" TEXT NOT NULL,
  "stakeholderId" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "status" "SupportCaseStatus" NOT NULL DEFAULT 'OPEN',
  "assistantHandedOffAt" TIMESTAMP(3),
  "handoffReason" TEXT,
  "urgent" BOOLEAN NOT NULL DEFAULT false,
  "source" TEXT NOT NULL DEFAULT 'mobile',
  "locale" TEXT,
  "lastCustomerAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastReplyAt" TIMESTAMP(3),
  "resolvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "SupportCase_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SupportCase_stakeholderId_updatedAt_idx" ON "SupportCase"("stakeholderId", "updatedAt");
CREATE INDEX "SupportCase_status_updatedAt_idx" ON "SupportCase"("status", "updatedAt");

ALTER TABLE "SupportCase"
  ADD CONSTRAINT "SupportCase_stakeholderId_fkey" FOREIGN KEY ("stakeholderId") REFERENCES "Stakeholder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "SupportMessage" (
  "id" TEXT NOT NULL,
  "caseId" TEXT NOT NULL,
  "author" "SupportMessageAuthor" NOT NULL,
  "authorId" TEXT,
  "body" TEXT NOT NULL,
  "model" TEXT,
  "clientId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "SupportMessage_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SupportMessage_clientId_key" ON "SupportMessage"("clientId");
CREATE INDEX "SupportMessage_caseId_createdAt_idx" ON "SupportMessage"("caseId", "createdAt");

ALTER TABLE "SupportMessage"
  ADD CONSTRAINT "SupportMessage_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "SupportCase"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "SupportMessage_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "Stakeholder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "AdminAiDigest" (
  "id" TEXT NOT NULL,
  "periodDays" INTEGER NOT NULL DEFAULT 7,
  "model" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "highlights" JSONB NOT NULL,
  "metrics" JSONB NOT NULL,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AdminAiDigest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AdminAiDigest_createdAt_idx" ON "AdminAiDigest"("createdAt");

-- Enforce RLS and revoke direct Supabase client access on all new public tables.
ALTER TABLE "SupportCase" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SupportMessage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AdminAiDigest" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "SupportCase", "SupportMessage", "AdminAiDigest" FROM anon, authenticated, PUBLIC;
