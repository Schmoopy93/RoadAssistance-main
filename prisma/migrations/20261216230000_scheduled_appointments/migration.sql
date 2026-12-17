ALTER TABLE "roadside_requests"
ADD COLUMN "scheduledAt" TIMESTAMPTZ(3);

CREATE INDEX "roadside_requests_providerId_scheduledAt_idx"
ON "roadside_requests"("providerId", "scheduledAt");

CREATE TABLE "provider_availability_windows" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "providerId" UUID NOT NULL,
    "dayOfWeek" SMALLINT NOT NULL,
    "startMinutes" INTEGER NOT NULL,
    "endMinutes" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "provider_availability_windows_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "provider_availability_windows_providerId_dayOfWeek_startMinutes_endMinutes_key"
ON "provider_availability_windows"("providerId", "dayOfWeek", "startMinutes", "endMinutes");

CREATE INDEX "provider_availability_windows_providerId_dayOfWeek_idx"
ON "provider_availability_windows"("providerId", "dayOfWeek");

ALTER TABLE "provider_availability_windows"
ADD CONSTRAINT "provider_availability_windows_providerId_fkey"
FOREIGN KEY ("providerId") REFERENCES "provider_profiles"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
