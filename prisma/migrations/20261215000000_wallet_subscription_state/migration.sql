-- Replace the prototype status names with the domain lifecycle.
CREATE TYPE "RequestStatus_new" AS ENUM (
  'CREATED',
  'MATCHING',
  'ASSIGNED',
  'EN_ROUTE',
  'ON_SITE',
  'COMPLETED',
  'CANCELLED'
);

ALTER TABLE "roadside_requests"
ALTER COLUMN "status" DROP DEFAULT;

ALTER TABLE "roadside_requests"
ALTER COLUMN "status" TYPE "RequestStatus_new"
USING (
  CASE "status"::text
    WHEN 'DRAFT' THEN 'CREATED'
    WHEN 'BROADCAST' THEN 'MATCHING'
    WHEN 'MATCHED' THEN 'ASSIGNED'
    WHEN 'ACCEPTED' THEN 'ASSIGNED'
    WHEN 'IN_PROGRESS' THEN 'EN_ROUTE'
    ELSE "status"::text
  END
)::"RequestStatus_new";

DROP TYPE "RequestStatus";
ALTER TYPE "RequestStatus_new" RENAME TO "RequestStatus";

ALTER TABLE "roadside_requests"
ALTER COLUMN "status" SET DEFAULT 'CREATED';

-- New enums
CREATE TYPE "LedgerEntryType" AS ENUM (
  'TOPUP',
  'WELCOME_BONUS',
  'RESERVE',
  'CAPTURE',
  'REFUND',
  'PENALTY'
);

CREATE TYPE "SubscriptionPlanCode" AS ENUM (
  'FREE_CREDITS',
  'PRO_MONTHLY',
  'ZONE_PARTNER'
);

-- ProviderWallet: one per provider, holds available + reserved credits
CREATE TABLE "provider_wallets" (
  "id"               UUID        NOT NULL DEFAULT gen_random_uuid(),
  "providerId"       UUID        NOT NULL,
  "availableCredits" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "reservedCredits"  DECIMAL(12,2) NOT NULL DEFAULT 0,
  "updatedAt"        TIMESTAMPTZ(3) NOT NULL DEFAULT now(),

  CONSTRAINT "provider_wallets_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "provider_wallets_providerId_fkey"
    FOREIGN KEY ("providerId") REFERENCES "provider_profiles"("id") ON DELETE RESTRICT,
  CONSTRAINT "provider_wallets_availableCredits_check" CHECK ("availableCredits" >= 0),
  CONSTRAINT "provider_wallets_reservedCredits_check"  CHECK ("reservedCredits"  >= 0)
);

CREATE UNIQUE INDEX "provider_wallets_providerId_key" ON "provider_wallets"("providerId");

-- WalletLedger: immutable append-only log of every credit movement
CREATE TABLE "wallet_ledger" (
  "id"             UUID           NOT NULL DEFAULT gen_random_uuid(),
  "walletId"       UUID           NOT NULL,
  "entryType"      "LedgerEntryType" NOT NULL,
  "amountRsd"      DECIMAL(12,2)  NOT NULL,
  "balanceAfterAvailable" DECIMAL(12,2) NOT NULL,
  "balanceAfterReserved"  DECIMAL(12,2) NOT NULL,
  "requestId"      UUID,
  "idempotencyKey" VARCHAR(255)   NOT NULL,
  "note"           VARCHAR(500),
  "createdAt"      TIMESTAMPTZ(3) NOT NULL DEFAULT now(),

  CONSTRAINT "wallet_ledger_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "wallet_ledger_balances_check" CHECK (
    "balanceAfterAvailable" >= 0 AND "balanceAfterReserved" >= 0
  ),
  CONSTRAINT "wallet_ledger_walletId_fkey"
  FOREIGN KEY ("walletId") REFERENCES "provider_wallets"("id") ON DELETE RESTRICT,
  CONSTRAINT "wallet_ledger_requestId_fkey"
  FOREIGN KEY ("requestId") REFERENCES "roadside_requests"("id") ON DELETE RESTRICT
);

CREATE UNIQUE INDEX "wallet_ledger_idempotencyKey_key" ON "wallet_ledger"("idempotencyKey");
CREATE INDEX "wallet_ledger_walletId_createdAt_idx" ON "wallet_ledger"("walletId", "createdAt");
CREATE INDEX "wallet_ledger_requestId_entryType_idx"
  ON "wallet_ledger"("requestId", "entryType");

CREATE OR REPLACE FUNCTION prevent_wallet_ledger_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'wallet_ledger entries are immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER wallet_ledger_immutable
BEFORE UPDATE OR DELETE ON "wallet_ledger"
FOR EACH ROW EXECUTE FUNCTION prevent_wallet_ledger_mutation();

-- ProviderSubscription: active plan per provider
CREATE TABLE "provider_subscriptions" (
  "id"         UUID                  NOT NULL DEFAULT gen_random_uuid(),
  "providerId" UUID                  NOT NULL,
  "plan"       "SubscriptionPlanCode" NOT NULL DEFAULT 'FREE_CREDITS',
  "activeFrom" TIMESTAMPTZ(3)        NOT NULL,
  "activeTo"   TIMESTAMPTZ(3),
  "zoneCode"   VARCHAR(100),
  "createdAt"  TIMESTAMPTZ(3)        NOT NULL DEFAULT now(),
  "updatedAt"  TIMESTAMPTZ(3)        NOT NULL DEFAULT now(),

  CONSTRAINT "provider_subscriptions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "provider_subscriptions_providerId_fkey"
    FOREIGN KEY ("providerId") REFERENCES "provider_profiles"("id") ON DELETE RESTRICT
);

CREATE UNIQUE INDEX "provider_subscriptions_providerId_key" ON "provider_subscriptions"("providerId");
CREATE INDEX "provider_subscriptions_plan_activeTo_idx" ON "provider_subscriptions"("plan", "activeTo");
