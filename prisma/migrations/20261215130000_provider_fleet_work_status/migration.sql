CREATE TYPE "ProviderWorkStatus" AS ENUM (
  'OFFLINE',
  'ONLINE_AVAILABLE',
  'EN_ROUTE',
  'ON_SITE'
);

ALTER TABLE "provider_profiles"
ADD COLUMN "workStatus" "ProviderWorkStatus" NOT NULL DEFAULT 'OFFLINE';

UPDATE "provider_profiles"
SET "workStatus" = CASE
  WHEN "available" = true AND "verificationStatus" = 'VERIFIED' THEN 'ONLINE_AVAILABLE'::"ProviderWorkStatus"
  ELSE 'OFFLINE'::"ProviderWorkStatus"
END;

CREATE INDEX "provider_profiles_verificationStatus_workStatus_idx"
ON "provider_profiles"("verificationStatus", "workStatus");
