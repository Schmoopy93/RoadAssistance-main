ALTER TABLE "provider_profiles"
ADD COLUMN "name" VARCHAR(80),
ADD COLUMN "latitude" DECIMAL(9,6),
ADD COLUMN "longitude" DECIMAL(9,6);

UPDATE "provider_profiles"
SET
  "name" = 'Pomoćni provider ' || substring("id"::text FROM 1 FOR 8),
  "latitude" = 44.8176,
  "longitude" = 20.4633
WHERE "name" IS NULL OR "latitude" IS NULL OR "longitude" IS NULL;

ALTER TABLE "provider_profiles"
ALTER COLUMN "name" SET NOT NULL,
ALTER COLUMN "latitude" SET NOT NULL,
ALTER COLUMN "longitude" SET NOT NULL;

ALTER TABLE "provider_profiles"
ADD CONSTRAINT "provider_profiles_latitude_check"
CHECK ("latitude" >= -90 AND "latitude" <= 90),
ADD CONSTRAINT "provider_profiles_longitude_check"
CHECK ("longitude" >= -180 AND "longitude" <= 180);

ALTER TABLE "roadside_requests"
ADD COLUMN "matchingExpiresAt" TIMESTAMPTZ(3);
