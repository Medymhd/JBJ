-- Automatic payment channels beside the manual path: Daraja (M-Pesa STK
-- push) and Stripe (hosted Checkout). A contribution keeps its identity; each
-- settlement attempt is a Payment, and every inbound provider callback is a
-- WebhookEvent stored before it is acted on.

CREATE TYPE "PaymentChannel" AS ENUM ('MANUAL', 'DARAJA', 'STRIPE');
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED', 'EXPIRED', 'NEEDS_REVIEW');

ALTER TYPE "PaymentMethod" ADD VALUE 'CARD';

ALTER TABLE "Contribution"
  ADD COLUMN "paymentCode" TEXT,
  ADD COLUMN "channel" "PaymentChannel" NOT NULL DEFAULT 'MANUAL';

ALTER TABLE "LedgerEntry"
  ADD COLUMN "channel" "PaymentChannel" NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN "providerRef" TEXT;

CREATE TABLE "Payment" (
  "id" TEXT NOT NULL,
  "contributionId" TEXT NOT NULL,
  "channel" "PaymentChannel" NOT NULL,
  "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
  "amountMinor" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'KES',
  "providerRef" TEXT,
  "providerTxnId" TEXT,
  "redirectUrl" TEXT,
  "callbackToken" TEXT,
  "payerPhone" TEXT,
  "failureCode" TEXT,
  "failureReason" TEXT,
  "expiresAt" TIMESTAMP(3),
  "succeededAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WebhookEvent" (
  "id" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "paymentId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'RECEIVED',
  "summary" JSONB,
  "error" TEXT,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processedAt" TIMESTAMP(3),
  CONSTRAINT "WebhookEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Contribution_paymentCode_key" ON "Contribution"("paymentCode");
CREATE UNIQUE INDEX "Payment_channel_providerRef_key" ON "Payment"("channel", "providerRef");
CREATE UNIQUE INDEX "Payment_channel_providerTxnId_key" ON "Payment"("channel", "providerTxnId");
CREATE UNIQUE INDEX "Payment_callbackToken_key" ON "Payment"("callbackToken");
CREATE INDEX "Payment_contributionId_createdAt_idx" ON "Payment"("contributionId", "createdAt");
CREATE INDEX "Payment_status_createdAt_idx" ON "Payment"("status", "createdAt");
CREATE UNIQUE INDEX "WebhookEvent_provider_eventId_key" ON "WebhookEvent"("provider", "eventId");
CREATE INDEX "WebhookEvent_status_receivedAt_idx" ON "WebhookEvent"("status", "receivedAt");

ALTER TABLE "Payment" ADD CONSTRAINT "Payment_contributionId_fkey" FOREIGN KEY ("contributionId") REFERENCES "Contribution"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WebhookEvent" ADD CONSTRAINT "WebhookEvent_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
