-- Members think and pay in their own currency; the books stay in KES.
--   * User.preferredCurrency: the member's lens and card presentment currency.
--   * ExchangeRate: KES per one unit of another currency, kept by the treasurer.
--   * Contribution / LedgerEntry: what was paid (original*) and what the books
--     record (base, in KES) plus the rate that connected them.
--   * Payment.baseRateSnapshot: the rate when a foreign-currency card attempt started.

ALTER TABLE "User" ADD COLUMN "preferredCurrency" TEXT NOT NULL DEFAULT 'KES';

CREATE TABLE "ExchangeRate" (
  "currency" TEXT NOT NULL,
  "kesPerUnit" DECIMAL(18,6) NOT NULL,
  "updatedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ExchangeRate_pkey" PRIMARY KEY ("currency")
);

ALTER TABLE "ExchangeRate" ADD CONSTRAINT "ExchangeRate_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Contribution"
  ADD COLUMN "baseAmountMinor" INTEGER,
  ADD COLUMN "baseCurrency" TEXT NOT NULL DEFAULT 'KES',
  ADD COLUMN "fxRate" DECIMAL(18,6),
  ADD COLUMN "fxRateSource" TEXT;

ALTER TABLE "LedgerEntry"
  ADD COLUMN "originalAmountMinor" INTEGER,
  ADD COLUMN "originalCurrency" TEXT,
  ADD COLUMN "fxRate" DECIMAL(18,6),
  ADD COLUMN "fxRateSource" TEXT;

ALTER TABLE "Payment" ADD COLUMN "baseRateSnapshot" DECIMAL(18,6);

-- Existing rows are all KES: the base equals the amount and the rate is 1.
UPDATE "Contribution"
SET "baseAmountMinor" = "amountMinor",
    "baseCurrency" = 'KES',
    "fxRate" = 1,
    "fxRateSource" = 'same_currency'
WHERE "baseAmountMinor" IS NULL;

UPDATE "LedgerEntry"
SET "originalAmountMinor" = "amountMinor",
    "originalCurrency" = "currency",
    "fxRate" = 1,
    "fxRateSource" = 'same_currency'
WHERE "originalAmountMinor" IS NULL;
