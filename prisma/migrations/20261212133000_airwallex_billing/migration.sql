-- Add Airwallex web billing fields on Subscription and extend provider mutual-exclusion check.
ALTER TABLE "Subscription"
  ADD COLUMN "airwallexCustomerId" TEXT,
  ADD COLUMN "airwallexSubscriptionId" TEXT,
  ADD COLUMN "billingInterval" TEXT;

CREATE UNIQUE INDEX "Subscription_airwallexSubscriptionId_key"
  ON "Subscription"("airwallexSubscriptionId");

ALTER TABLE "Subscription" DROP CONSTRAINT IF EXISTS "Subscription_payment_provider_check";
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_payment_provider_check"
  CHECK (num_nonnulls("stripeSubscriptionId", "googlePlayPurchaseId", "applePurchaseId", "airwallexSubscriptionId") <= 1);

-- Server-created Airwallex Hosted Billing Checkout orders (Pro subscriptions + Credit Packs).
CREATE TABLE "AirwallexOrder" (
  "id" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "workspaceKey" TEXT NOT NULL,
  "stakeholderId" TEXT NOT NULL,
  "agencyId" TEXT,
  "teamId" TEXT,
  "seats" INTEGER NOT NULL DEFAULT 1,
  "credits" INTEGER NOT NULL DEFAULT 0,
  "amountMinor" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'SGD',
  "checkoutId" TEXT,
  "checkoutUrl" TEXT,
  "subscriptionId" TEXT,
  "invoiceId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "fulfilledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AirwallexOrder_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AirwallexOrder_stakeholderId_fkey" FOREIGN KEY ("stakeholderId")
    REFERENCES "Stakeholder"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "AirwallexOrder_checkoutId_key" ON "AirwallexOrder"("checkoutId");
CREATE UNIQUE INDEX "AirwallexOrder_invoiceId_key" ON "AirwallexOrder"("invoiceId");
CREATE INDEX "AirwallexOrder_stakeholderId_createdAt_idx" ON "AirwallexOrder"("stakeholderId", "createdAt");
CREATE INDEX "AirwallexOrder_workspaceKey_status_idx" ON "AirwallexOrder"("workspaceKey", "status");
CREATE INDEX "AirwallexOrder_subscriptionId_idx" ON "AirwallexOrder"("subscriptionId");

-- Airwallex Billing product/price cache.
CREATE TABLE "AirwallexCatalogCache" (
  "key" TEXT NOT NULL,
  "providerId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AirwallexCatalogCache_pkey" PRIMARY KEY ("key")
);

-- Idempotent Airwallex webhook event log.
CREATE TABLE "AirwallexWebhookEvent" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "objectId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'RECEIVED',
  "error" TEXT,
  "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AirwallexWebhookEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AirwallexWebhookEvent_name_processedAt_idx" ON "AirwallexWebhookEvent"("name", "processedAt");

-- Enforce Kivilo public-table RLS and deny direct anon/authenticated access.
ALTER TABLE "AirwallexOrder" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AirwallexCatalogCache" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AirwallexWebhookEvent" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "AirwallexOrder" FROM PUBLIC;
REVOKE ALL ON TABLE "AirwallexCatalogCache" FROM PUBLIC;
REVOKE ALL ON TABLE "AirwallexWebhookEvent" FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "AirwallexOrder", "AirwallexCatalogCache", "AirwallexWebhookEvent" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "AirwallexOrder", "AirwallexCatalogCache", "AirwallexWebhookEvent" FROM authenticated;
  END IF;
END $$;
