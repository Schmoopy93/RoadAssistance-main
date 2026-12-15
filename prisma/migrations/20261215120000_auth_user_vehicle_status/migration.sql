-- Align account statuses with cash-abuse protection rules.
CREATE TYPE "UserStatus_new" AS ENUM (
  'ACTIVE',
  'FLAGGED',
  'BANNED_CASH'
);

ALTER TABLE "users"
ALTER COLUMN "status" DROP DEFAULT;

ALTER TABLE "users"
ALTER COLUMN "status" TYPE "UserStatus_new"
USING (
  CASE "status"::text
    WHEN 'SUSPENDED' THEN 'FLAGGED'
    WHEN 'DEACTIVATED' THEN 'BANNED_CASH'
    ELSE "status"::text
  END
)::"UserStatus_new";

DROP TYPE "UserStatus";
ALTER TYPE "UserStatus_new" RENAME TO "UserStatus";

ALTER TABLE "users"
ALTER COLUMN "status" SET DEFAULT 'ACTIVE';

-- Saved vehicle profile so drivers do not re-enter car details each request.
CREATE TABLE "vehicle_profiles" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "make" VARCHAR(80) NOT NULL,
    "model" VARCHAR(80) NOT NULL,
    "fuelType" VARCHAR(40) NOT NULL,
    "licensePlateOptional" VARCHAR(32),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "vehicle_profiles_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "vehicle_profiles_userId_key" ON "vehicle_profiles"("userId");

ALTER TABLE "vehicle_profiles"
ADD CONSTRAINT "vehicle_profiles_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
