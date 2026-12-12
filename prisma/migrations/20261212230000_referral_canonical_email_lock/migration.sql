SET lock_timeout = '3s';

ALTER TABLE "AgentReferral" ADD COLUMN "refereeCanonicalEmailHash" TEXT;

CREATE UNIQUE INDEX "AgentReferral_refereeCanonicalEmailHash_key" ON "AgentReferral"("refereeCanonicalEmailHash");
