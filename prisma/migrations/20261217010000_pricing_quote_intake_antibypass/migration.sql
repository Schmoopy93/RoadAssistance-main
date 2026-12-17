-- CreateEnum
CREATE TYPE "krecem"."ServicePricingModel" AS ENUM ('FIXED', 'FROM', 'RANGE');

-- CreateEnum
CREATE TYPE "krecem"."QuoteProposalStatus" AS ENUM ('NONE', 'PENDING', 'ACCEPTED', 'DECLINED');

-- AlterTable users
ALTER TABLE "krecem"."users" ADD COLUMN IF NOT EXISTS "bypassStrikeCount" INTEGER NOT NULL DEFAULT 0;

-- AlterTable provider_services
ALTER TABLE "krecem"."provider_services" ADD COLUMN IF NOT EXISTS "priceToRsd" DECIMAL(12,2);
ALTER TABLE "krecem"."provider_services" ADD COLUMN IF NOT EXISTS "pricingModel" "krecem"."ServicePricingModel" NOT NULL DEFAULT 'FIXED';
ALTER TABLE "krecem"."provider_services" ADD COLUMN IF NOT EXISTS "includesNote" VARCHAR(500);
ALTER TABLE "krecem"."provider_services" ADD COLUMN IF NOT EXISTS "excludesNote" VARCHAR(500);

-- AlterTable roadside_requests
ALTER TABLE "krecem"."roadside_requests" ADD COLUMN IF NOT EXISTS "proposedQuoteAmount" DECIMAL(12,2);
ALTER TABLE "krecem"."roadside_requests" ADD COLUMN IF NOT EXISTS "proposedQuoteReason" VARCHAR(500);
ALTER TABLE "krecem"."roadside_requests" ADD COLUMN IF NOT EXISTS "proposedQuoteStatus" "krecem"."QuoteProposalStatus" NOT NULL DEFAULT 'NONE';
ALTER TABLE "krecem"."roadside_requests" ADD COLUMN IF NOT EXISTS "intakePhotos" JSONB;
ALTER TABLE "krecem"."roadside_requests" ADD COLUMN IF NOT EXISTS "intakeAnswers" JSONB;
ALTER TABLE "krecem"."roadside_requests" ADD COLUMN IF NOT EXISTS "contactRevealedAt" TIMESTAMPTZ(3);
