-- The family accounts in Kenyan shillings: the currency M-Pesa moves and the
-- currency members and the treasurer think in. Seeded projects are restated in
-- clean KES budgets; any other rows still in GBP are converted at KES 150/GBP.

ALTER TABLE "Project" ALTER COLUMN "currency" SET DEFAULT 'KES';
ALTER TABLE "Contribution" ALTER COLUMN "currency" SET DEFAULT 'KES';
ALTER TABLE "LedgerEntry" ALTER COLUMN "currency" SET DEFAULT 'KES';

-- Seeded projects: explicit KES targets and budgets.
UPDATE "Project" SET "targetMinor" = 150000000, "budgetMinor" = 210000000, "currency" = 'KES' WHERE "id" = 'prj-community' AND "currency" = 'GBP';
UPDATE "Project" SET "targetMinor" = 60000000, "budgetMinor" = 78000000, "currency" = 'KES' WHERE "id" = 'prj-water' AND "currency" = 'GBP';
UPDATE "Project" SET "targetMinor" = 90000000, "budgetMinor" = 108000000, "currency" = 'KES' WHERE "id" = 'prj-education' AND "currency" = 'GBP';
UPDATE "Project" SET "targetMinor" = 180000000, "budgetMinor" = 240000000, "currency" = 'KES' WHERE "id" = 'prj-health' AND "currency" = 'GBP';
UPDATE "Project" SET "targetMinor" = 120000000, "budgetMinor" = 120000000, "currency" = 'KES' WHERE "id" = 'prj-masjid' AND "currency" = 'GBP';

UPDATE "ProjectBudgetItem" SET "amountMinor" = 22500000 WHERE "id" = 'pbi-community-1';
UPDATE "ProjectBudgetItem" SET "amountMinor" = 72000000 WHERE "id" = 'pbi-community-2';
UPDATE "ProjectBudgetItem" SET "amountMinor" = 57000000 WHERE "id" = 'pbi-community-3';
UPDATE "ProjectBudgetItem" SET "amountMinor" = 36000000 WHERE "id" = 'pbi-community-4';
UPDATE "ProjectBudgetItem" SET "amountMinor" = 22500000 WHERE "id" = 'pbi-community-5';
UPDATE "ProjectBudgetItem" SET "amountMinor" = 31500000 WHERE "id" = 'pbi-water-1';
UPDATE "ProjectBudgetItem" SET "amountMinor" = 25500000 WHERE "id" = 'pbi-water-2';
UPDATE "ProjectBudgetItem" SET "amountMinor" = 21000000 WHERE "id" = 'pbi-water-3';
UPDATE "ProjectBudgetItem" SET "amountMinor" = 78000000 WHERE "id" = 'pbi-education-1';
UPDATE "ProjectBudgetItem" SET "amountMinor" = 30000000 WHERE "id" = 'pbi-education-2';
UPDATE "ProjectBudgetItem" SET "amountMinor" = 135000000 WHERE "id" = 'pbi-health-1';
UPDATE "ProjectBudgetItem" SET "amountMinor" = 105000000 WHERE "id" = 'pbi-health-2';
UPDATE "ProjectBudgetItem" SET "amountMinor" = 69000000 WHERE "id" = 'pbi-masjid-1';
UPDATE "ProjectBudgetItem" SET "amountMinor" = 51000000 WHERE "id" = 'pbi-masjid-2';

-- Anything else still in GBP (local data, test fixtures) converts at 150.
UPDATE "ProjectBudgetItem" SET "amountMinor" = "amountMinor" * 150 WHERE "projectId" IN (SELECT "id" FROM "Project" WHERE "currency" = 'GBP');
UPDATE "Project" SET "targetMinor" = "targetMinor" * 150, "budgetMinor" = "budgetMinor" * 150, "currency" = 'KES' WHERE "currency" = 'GBP';
UPDATE "Contribution" SET "amountMinor" = "amountMinor" * 150, "currency" = 'KES' WHERE "currency" = 'GBP';
UPDATE "LedgerEntry" SET "amountMinor" = "amountMinor" * 150, "currency" = 'KES' WHERE "currency" = 'GBP';
