CREATE TABLE "provider_services" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "providerId" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" TEXT,
    "priceRsd" DECIMAL(12,2) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "provider_services_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "provider_services_priceRsd_check" CHECK ("priceRsd" > 0)
);

CREATE INDEX "provider_services_providerId_active_idx"
ON "provider_services"("providerId", "active");

ALTER TABLE "provider_services"
ADD CONSTRAINT "provider_services_providerId_fkey"
FOREIGN KEY ("providerId") REFERENCES "provider_profiles"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
