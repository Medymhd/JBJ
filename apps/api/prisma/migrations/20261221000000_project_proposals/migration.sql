-- CreateEnum
CREATE TYPE "ProposalStatus" AS ENUM ('SUBMITTED', 'COMMITTEE_APPROVED', 'BUDGET_DECLINED', 'TREASURER_APPROVED', 'PUBLISHED', 'REJECTED', 'WITHDRAWN', 'HELD');

-- CreateEnum
CREATE TYPE "ProposalVoteChoice" AS ENUM ('APPROVE', 'REJECT');

-- CreateEnum
CREATE TYPE "ProposalHoldResolution" AS ENUM ('RELEASED', 'OVERRIDDEN');

-- CreateTable
CREATE TABLE "ProjectProposal" (
    "id" TEXT NOT NULL,
    "proposerId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "targetMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'KES',
    "status" "ProposalStatus" NOT NULL DEFAULT 'SUBMITTED',
    "committeeDecidedAt" TIMESTAMP(3),
    "budgetDecidedAt" TIMESTAMP(3),
    "budgetDecidedById" TEXT,
    "budgetNote" TEXT,
    "heldFromStatus" "ProposalStatus",
    "heldAt" TIMESTAMP(3),
    "heldById" TEXT,
    "holdReason" TEXT,
    "holdResolvedAt" TIMESTAMP(3),
    "holdResolution" "ProposalHoldResolution",
    "withdrawnAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "publishedProjectId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectProposal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectProposalBudgetItem" (
    "id" TEXT NOT NULL,
    "proposalId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ProjectProposalBudgetItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectProposalVote" (
    "proposalId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "choice" "ProposalVoteChoice" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectProposalVote_pkey" PRIMARY KEY ("proposalId","userId")
);

-- CreateTable
CREATE TABLE "ProjectProposalOverrideVote" (
    "proposalId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectProposalOverrideVote_pkey" PRIMARY KEY ("proposalId","userId")
);

-- CreateIndex
CREATE INDEX "ProjectProposal_status_createdAt_idx" ON "ProjectProposal"("status", "createdAt");

-- CreateIndex
CREATE INDEX "ProjectProposal_proposerId_idx" ON "ProjectProposal"("proposerId");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectProposal_publishedProjectId_key" ON "ProjectProposal"("publishedProjectId");

-- CreateIndex
CREATE INDEX "ProjectProposalBudgetItem_proposalId_sortOrder_idx" ON "ProjectProposalBudgetItem"("proposalId", "sortOrder");

-- CreateIndex
CREATE INDEX "ProjectProposalVote_userId_idx" ON "ProjectProposalVote"("userId");

-- CreateIndex
CREATE INDEX "ProjectProposalOverrideVote_userId_idx" ON "ProjectProposalOverrideVote"("userId");

-- AddForeignKey
ALTER TABLE "ProjectProposal" ADD CONSTRAINT "ProjectProposal_proposerId_fkey" FOREIGN KEY ("proposerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectProposal" ADD CONSTRAINT "ProjectProposal_budgetDecidedById_fkey" FOREIGN KEY ("budgetDecidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectProposal" ADD CONSTRAINT "ProjectProposal_heldById_fkey" FOREIGN KEY ("heldById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectProposal" ADD CONSTRAINT "ProjectProposal_publishedProjectId_fkey" FOREIGN KEY ("publishedProjectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectProposalBudgetItem" ADD CONSTRAINT "ProjectProposalBudgetItem_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES "ProjectProposal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectProposalVote" ADD CONSTRAINT "ProjectProposalVote_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES "ProjectProposal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectProposalVote" ADD CONSTRAINT "ProjectProposalVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectProposalOverrideVote" ADD CONSTRAINT "ProjectProposalOverrideVote_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES "ProjectProposal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectProposalOverrideVote" ADD CONSTRAINT "ProjectProposalOverrideVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
