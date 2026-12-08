-- Enforce at most one active staging job per (sourceAssetId, style, qualityTier)
-- across concurrent actors on the same property.
CREATE UNIQUE INDEX "MarketingStagingJob_one_active_per_variant"
  ON "MarketingStagingJob"("sourceAssetId", "style", "qualityTier")
  WHERE "status" IN ('QUEUED', 'PROCESSING');

-- Index core Stakeholder FKs on Tenancy used by authorization and portfolio queries.
CREATE INDEX "Tenancy_agentId_idx" ON "Tenancy"("agentId");
CREATE INDEX "Tenancy_landlordId_idx" ON "Tenancy"("landlordId");
CREATE INDEX "Tenancy_tenantId_idx" ON "Tenancy"("tenantId");

-- Extend single-provider mutual exclusion check on Subscription to include Apple billing.
ALTER TABLE "Subscription" DROP CONSTRAINT "Subscription_payment_provider_check";
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_payment_provider_check"
  CHECK (num_nonnulls("stripeSubscriptionId", "googlePlayPurchaseId", "applePurchaseId") <= 1);
