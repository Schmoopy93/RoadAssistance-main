-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('CUSTOMER', 'PROVIDER', 'OPERATOR', 'ADMIN');

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'DEACTIVATED');

-- CreateEnum
CREATE TYPE "ProviderType" AS ENUM ('ROADSIDE_HELPER', 'PROFESSIONAL');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "RequestStatus" AS ENUM ('DRAFT', 'BROADCAST', 'MATCHED', 'ACCEPTED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "OfferStatus" AS ENUM ('SENT', 'ACCEPTED', 'DECLINED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "ReservationStatus" AS ENUM ('PENDING', 'AUTHORIZED', 'CAPTURED', 'CANCELLED', 'REFUNDED', 'FAILED');

-- CreateEnum
CREATE TYPE "AuthIdentityStatus" AS ENUM ('PENDING', 'VERIFIED', 'DISABLED');

-- CreateEnum
CREATE TYPE "DocumentReviewStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "phone" VARCHAR(32),
    "email" VARCHAR(320),
    "role" "UserRole" NOT NULL DEFAULT 'CUSTOMER',
    "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_identities" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "issuer" VARCHAR(100) NOT NULL,
    "subject" VARCHAR(255) NOT NULL,
    "status" "AuthIdentityStatus" NOT NULL DEFAULT 'PENDING',
    "verifiedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "auth_identities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provider_profiles" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "type" "ProviderType" NOT NULL,
    "skills" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "serviceRadiusKm" DECIMAL(6,2) NOT NULL,
    "verificationStatus" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
    "ratingAverage" DECIMAL(3,2) NOT NULL DEFAULT 0,
    "available" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "provider_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roadside_requests" (
    "id" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "providerId" UUID,
    "category" VARCHAR(80) NOT NULL,
    "description" TEXT,
    "latitude" DECIMAL(9,6) NOT NULL,
    "longitude" DECIMAL(9,6) NOT NULL,
    "status" "RequestStatus" NOT NULL DEFAULT 'DRAFT',
    "quoteAmount" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'RSD',
    "etaMinutes" INTEGER NOT NULL,
    "completionPinHash" VARCHAR(255),
    "completionPinExpiresAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "roadside_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quotes" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'RSD',
    "etaMinutes" INTEGER NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provider_offers" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "providerId" UUID NOT NULL,
    "status" "OfferStatus" NOT NULL DEFAULT 'SENT',
    "sentAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "respondedAt" TIMESTAMPTZ(3),

    CONSTRAINT "provider_offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assignments" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "providerId" UUID NOT NULL,
    "acceptedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ(3),

    CONSTRAINT "assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "location_updates" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "providerId" UUID NOT NULL,
    "latitude" DECIMAL(9,6) NOT NULL,
    "longitude" DECIMAL(9,6) NOT NULL,
    "heading" DECIMAL(6,2),
    "speed" DECIMAL(7,3),
    "recordedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "location_updates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_reservations" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "providerId" UUID,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'RSD',
    "providerReference" VARCHAR(255),
    "status" "ReservationStatus" NOT NULL DEFAULT 'PENDING',
    "authorizedAt" TIMESTAMPTZ(3),
    "capturedAt" TIMESTAMPTZ(3),
    "cancelledAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payment_reservations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_events" (
    "id" UUID NOT NULL,
    "reservationId" UUID NOT NULL,
    "provider" VARCHAR(100) NOT NULL,
    "providerEventId" VARCHAR(255) NOT NULL,
    "eventType" VARCHAR(100) NOT NULL,
    "idempotencyKey" VARCHAR(255) NOT NULL,
    "metadata" JSONB,
    "processedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ratings" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "fromUserId" UUID NOT NULL,
    "toUserId" UUID NOT NULL,
    "score" INTEGER NOT NULL,
    "comment" VARCHAR(2000),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ratings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provider_documents" (
    "id" UUID NOT NULL,
    "providerId" UUID NOT NULL,
    "documentType" VARCHAR(100) NOT NULL,
    "storageKey" VARCHAR(512) NOT NULL,
    "reviewStatus" "DocumentReviewStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMPTZ(3),
    "reviewedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "provider_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_events" (
    "id" UUID NOT NULL,
    "actorId" UUID,
    "action" VARCHAR(120) NOT NULL,
    "subjectType" VARCHAR(100) NOT NULL,
    "subjectId" UUID NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_key" ON "users"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "auth_identities_userId_idx" ON "auth_identities"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "auth_identities_issuer_subject_key" ON "auth_identities"("issuer", "subject");

-- CreateIndex
CREATE UNIQUE INDEX "provider_profiles_userId_key" ON "provider_profiles"("userId");

-- CreateIndex
CREATE INDEX "provider_profiles_verificationStatus_available_idx" ON "provider_profiles"("verificationStatus", "available");

-- CreateIndex
CREATE INDEX "roadside_requests_customerId_createdAt_idx" ON "roadside_requests"("customerId", "createdAt");

-- CreateIndex
CREATE INDEX "roadside_requests_providerId_status_idx" ON "roadside_requests"("providerId", "status");

-- CreateIndex
CREATE INDEX "roadside_requests_status_createdAt_idx" ON "roadside_requests"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "quotes_requestId_key" ON "quotes"("requestId");

-- CreateIndex
CREATE INDEX "provider_offers_providerId_status_expiresAt_idx" ON "provider_offers"("providerId", "status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "provider_offers_requestId_providerId_key" ON "provider_offers"("requestId", "providerId");

-- CreateIndex
CREATE UNIQUE INDEX "assignments_requestId_key" ON "assignments"("requestId");

-- CreateIndex
CREATE INDEX "assignments_providerId_acceptedAt_idx" ON "assignments"("providerId", "acceptedAt");

-- CreateIndex
CREATE INDEX "location_updates_requestId_recordedAt_idx" ON "location_updates"("requestId", "recordedAt");

-- CreateIndex
CREATE INDEX "location_updates_providerId_recordedAt_idx" ON "location_updates"("providerId", "recordedAt");

-- CreateIndex
CREATE UNIQUE INDEX "payment_reservations_requestId_key" ON "payment_reservations"("requestId");

-- CreateIndex
CREATE UNIQUE INDEX "payment_reservations_providerReference_key" ON "payment_reservations"("providerReference");

-- CreateIndex
CREATE INDEX "payment_reservations_status_createdAt_idx" ON "payment_reservations"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "payment_events_idempotencyKey_key" ON "payment_events"("idempotencyKey");

-- CreateIndex
CREATE INDEX "payment_events_reservationId_createdAt_idx" ON "payment_events"("reservationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "payment_events_provider_providerEventId_key" ON "payment_events"("provider", "providerEventId");

-- CreateIndex
CREATE INDEX "ratings_toUserId_createdAt_idx" ON "ratings"("toUserId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ratings_requestId_fromUserId_key" ON "ratings"("requestId", "fromUserId");

-- CreateIndex
CREATE UNIQUE INDEX "provider_documents_storageKey_key" ON "provider_documents"("storageKey");

-- CreateIndex
CREATE INDEX "provider_documents_providerId_reviewStatus_idx" ON "provider_documents"("providerId", "reviewStatus");

-- CreateIndex
CREATE INDEX "audit_events_actorId_createdAt_idx" ON "audit_events"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "audit_events_subjectType_subjectId_createdAt_idx" ON "audit_events"("subjectType", "subjectId", "createdAt");

-- AddForeignKey
ALTER TABLE "auth_identities" ADD CONSTRAINT "auth_identities_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_profiles" ADD CONSTRAINT "provider_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roadside_requests" ADD CONSTRAINT "roadside_requests_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roadside_requests" ADD CONSTRAINT "roadside_requests_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "provider_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "roadside_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_offers" ADD CONSTRAINT "provider_offers_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "roadside_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_offers" ADD CONSTRAINT "provider_offers_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "provider_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "roadside_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "provider_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_updates" ADD CONSTRAINT "location_updates_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "roadside_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_updates" ADD CONSTRAINT "location_updates_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "provider_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_reservations" ADD CONSTRAINT "payment_reservations_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "roadside_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_reservations" ADD CONSTRAINT "payment_reservations_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "provider_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_events" ADD CONSTRAINT "payment_events_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "payment_reservations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "roadside_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_fromUserId_fkey" FOREIGN KEY ("fromUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_toUserId_fkey" FOREIGN KEY ("toUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_documents" ADD CONSTRAINT "provider_documents_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "provider_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "provider_profiles"
    ADD CONSTRAINT "provider_profiles_service_radius_check" CHECK ("serviceRadiusKm" > 0),
    ADD CONSTRAINT "provider_profiles_rating_average_check" CHECK ("ratingAverage" >= 0 AND "ratingAverage" <= 5);

ALTER TABLE "roadside_requests"
    ADD CONSTRAINT "roadside_requests_latitude_check" CHECK ("latitude" >= -90 AND "latitude" <= 90),
    ADD CONSTRAINT "roadside_requests_longitude_check" CHECK ("longitude" >= -180 AND "longitude" <= 180),
    ADD CONSTRAINT "roadside_requests_quote_amount_check" CHECK ("quoteAmount" > 0),
    ADD CONSTRAINT "roadside_requests_eta_check" CHECK ("etaMinutes" > 0),
    ADD CONSTRAINT "roadside_requests_completion_pin_expiry_check"
        CHECK (("completionPinHash" IS NULL) = ("completionPinExpiresAt" IS NULL));

ALTER TABLE "quotes"
    ADD CONSTRAINT "quotes_amount_check" CHECK ("amount" > 0),
    ADD CONSTRAINT "quotes_eta_check" CHECK ("etaMinutes" > 0);

ALTER TABLE "location_updates"
    ADD CONSTRAINT "location_updates_latitude_check" CHECK ("latitude" >= -90 AND "latitude" <= 90),
    ADD CONSTRAINT "location_updates_longitude_check" CHECK ("longitude" >= -180 AND "longitude" <= 180),
    ADD CONSTRAINT "location_updates_heading_check" CHECK ("heading" IS NULL OR ("heading" >= 0 AND "heading" < 360)),
    ADD CONSTRAINT "location_updates_speed_check" CHECK ("speed" IS NULL OR "speed" >= 0);

ALTER TABLE "payment_reservations"
    ADD CONSTRAINT "payment_reservations_amount_check" CHECK ("amount" > 0);

ALTER TABLE "ratings"
    ADD CONSTRAINT "ratings_score_check" CHECK ("score" >= 1 AND "score" <= 5),
    ADD CONSTRAINT "ratings_distinct_users_check" CHECK ("fromUserId" <> "toUserId");

CREATE FUNCTION prevent_audit_event_mutation() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'audit_events is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_events_append_only
BEFORE UPDATE OR DELETE ON "audit_events"
FOR EACH ROW EXECUTE FUNCTION prevent_audit_event_mutation();

