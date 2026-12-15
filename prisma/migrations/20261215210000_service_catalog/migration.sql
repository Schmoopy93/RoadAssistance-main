CREATE TYPE "CatalogItemStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'PENDING');

CREATE TABLE "service_verticals" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(40) NOT NULL,
    "label" VARCHAR(100) NOT NULL,
    "hint" VARCHAR(240),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" "CatalogItemStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_verticals_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "service_verticals_code_key" ON "service_verticals"("code");
CREATE INDEX "service_verticals_status_sortOrder_idx" ON "service_verticals"("status", "sortOrder");

CREATE TABLE "service_job_types" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "verticalId" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "label" VARCHAR(100) NOT NULL,
    "hint" VARCHAR(240),
    "legacyValue" VARCHAR(40),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" "CatalogItemStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_job_types_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "service_job_types_code_key" ON "service_job_types"("code");
CREATE INDEX "service_job_types_verticalId_status_sortOrder_idx"
ON "service_job_types"("verticalId", "status", "sortOrder");

ALTER TABLE "service_job_types"
ADD CONSTRAINT "service_job_types_verticalId_fkey"
FOREIGN KEY ("verticalId") REFERENCES "service_verticals"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "provider_verticals" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "providerId" UUID NOT NULL,
    "verticalId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "provider_verticals_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "provider_verticals_providerId_verticalId_key"
ON "provider_verticals"("providerId", "verticalId");
CREATE INDEX "provider_verticals_verticalId_idx" ON "provider_verticals"("verticalId");

ALTER TABLE "provider_verticals"
ADD CONSTRAINT "provider_verticals_providerId_fkey"
FOREIGN KEY ("providerId") REFERENCES "provider_profiles"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "provider_verticals"
ADD CONSTRAINT "provider_verticals_verticalId_fkey"
FOREIGN KEY ("verticalId") REFERENCES "service_verticals"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "provider_skills" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "providerId" UUID NOT NULL,
    "jobTypeId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "provider_skills_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "provider_skills_providerId_jobTypeId_key"
ON "provider_skills"("providerId", "jobTypeId");
CREATE INDEX "provider_skills_jobTypeId_idx" ON "provider_skills"("jobTypeId");

ALTER TABLE "provider_skills"
ADD CONSTRAINT "provider_skills_providerId_fkey"
FOREIGN KEY ("providerId") REFERENCES "provider_profiles"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "provider_skills"
ADD CONSTRAINT "provider_skills_jobTypeId_fkey"
FOREIGN KEY ("jobTypeId") REFERENCES "service_job_types"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "provider_services"
ADD COLUMN "jobTypeId" UUID;

CREATE INDEX "provider_services_jobTypeId_active_idx"
ON "provider_services"("jobTypeId", "active");

ALTER TABLE "provider_services"
ADD CONSTRAINT "provider_services_jobTypeId_fkey"
FOREIGN KEY ("jobTypeId") REFERENCES "service_job_types"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill provider_skills / provider_verticals from legacy skills[] after catalog seed
-- (prisma/seed.ts syncCatalogToPrisma + syncProviderCatalogLinks).
