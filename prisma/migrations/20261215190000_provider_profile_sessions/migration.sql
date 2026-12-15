ALTER TABLE "provider_profiles"
ADD COLUMN "bio" TEXT,
ADD COLUMN "serviceArea" VARCHAR(120),
ADD COLUMN "passwordHash" VARCHAR(255);

CREATE TABLE "provider_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "providerId" UUID NOT NULL,
    "tokenHash" VARCHAR(64) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "provider_sessions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "provider_sessions_tokenHash_key"
ON "provider_sessions"("tokenHash");

CREATE INDEX "provider_sessions_providerId_expiresAt_idx"
ON "provider_sessions"("providerId", "expiresAt");

ALTER TABLE "provider_sessions"
ADD CONSTRAINT "provider_sessions_providerId_fkey"
FOREIGN KEY ("providerId") REFERENCES "provider_profiles"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
