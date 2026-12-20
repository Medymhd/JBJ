-- CreateEnum
CREATE TYPE "MarketPriceKind" AS ENUM ('METAL', 'FX');

-- CreateEnum
CREATE TYPE "RoleMotionType" AS ENUM ('APPOINT_COMMITTEE', 'DEMOTE_COMMITTEE');

-- CreateEnum
CREATE TYPE "RoleMotionStatus" AS ENUM ('OPEN', 'APPLIED', 'REJECTED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "MotionVoteChoice" AS ENUM ('APPROVE', 'REJECT');

-- CreateEnum
CREATE TYPE "RoleChangeRequestStatus" AS ENUM ('PENDING', 'APPLIED', 'DECLINED', 'CANCELLED');

-- CreateTable
CREATE TABLE "MarketPriceSnapshot" (
    "id" TEXT NOT NULL,
    "asset" TEXT NOT NULL,
    "kind" "MarketPriceKind" NOT NULL,
    "value" DECIMAL(18,6) NOT NULL,
    "provider" TEXT NOT NULL,
    "sourceDate" TIMESTAMP(3) NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketPriceSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketPriceOverride" (
    "asset" TEXT NOT NULL,
    "kind" "MarketPriceKind" NOT NULL,
    "value" DECIMAL(18,6) NOT NULL,
    "note" TEXT,
    "setById" TEXT,
    "setAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketPriceOverride_pkey" PRIMARY KEY ("asset")
);

-- CreateTable
CREATE TABLE "RoleMotion" (
    "id" TEXT NOT NULL,
    "type" "RoleMotionType" NOT NULL,
    "targetId" TEXT NOT NULL,
    "openedById" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "RoleMotionStatus" NOT NULL DEFAULT 'OPEN',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RoleMotion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoleMotionVote" (
    "motionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "choice" "MotionVoteChoice" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RoleMotionVote_pkey" PRIMARY KEY ("motionId","userId")
);

-- CreateTable
CREATE TABLE "RoleChangeRequest" (
    "id" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "fromRole" "Role" NOT NULL,
    "toRole" "Role" NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "RoleChangeRequestStatus" NOT NULL DEFAULT 'PENDING',
    "confirmedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RoleChangeRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MarketPriceSnapshot_asset_fetchedAt_idx" ON "MarketPriceSnapshot"("asset", "fetchedAt");

-- CreateIndex
CREATE INDEX "MarketPriceSnapshot_kind_fetchedAt_idx" ON "MarketPriceSnapshot"("kind", "fetchedAt");

-- CreateIndex
CREATE INDEX "RoleMotion_status_expiresAt_idx" ON "RoleMotion"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "RoleMotion_targetId_createdAt_idx" ON "RoleMotion"("targetId", "createdAt");

-- CreateIndex
CREATE INDEX "RoleMotionVote_userId_idx" ON "RoleMotionVote"("userId");

-- CreateIndex
CREATE INDEX "RoleChangeRequest_status_createdAt_idx" ON "RoleChangeRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "RoleChangeRequest_targetId_idx" ON "RoleChangeRequest"("targetId");

-- AddForeignKey
ALTER TABLE "MarketPriceOverride" ADD CONSTRAINT "MarketPriceOverride_setById_fkey" FOREIGN KEY ("setById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoleMotion" ADD CONSTRAINT "RoleMotion_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoleMotion" ADD CONSTRAINT "RoleMotion_openedById_fkey" FOREIGN KEY ("openedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoleMotionVote" ADD CONSTRAINT "RoleMotionVote_motionId_fkey" FOREIGN KEY ("motionId") REFERENCES "RoleMotion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoleMotionVote" ADD CONSTRAINT "RoleMotionVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoleChangeRequest" ADD CONSTRAINT "RoleChangeRequest_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoleChangeRequest" ADD CONSTRAINT "RoleChangeRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoleChangeRequest" ADD CONSTRAINT "RoleChangeRequest_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Retire the three currencies the community does not use (Qatari riyal,
-- Pakistani rupee, Nigerian naira). They are no longer in CURRENCY_CHOICES;
-- remove any legacy rates and reset members who had picked one back to KES.
DELETE FROM "ExchangeRate" WHERE "currency" IN ('QAR', 'PKR', 'NGN');
UPDATE "User" SET "preferredCurrency" = 'KES' WHERE "preferredCurrency" IN ('QAR', 'PKR', 'NGN');
