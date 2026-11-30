-- Phase 5 Enhancements: Savings Yield, Goal Defaults & Account Link, Installment/Goal Linking
ALTER TABLE "Account" ADD COLUMN "annualYieldPercent" REAL;
ALTER TABLE "Goal" ADD COLUMN "defaultContributionCents" INTEGER NOT NULL DEFAULT 10000;
ALTER TABLE "Goal" ADD COLUMN "linkedAccountId" TEXT;
ALTER TABLE "Goal" ADD COLUMN "annualYieldPercent" REAL;
ALTER TABLE "Transaction" ADD COLUMN "goalId" TEXT;

CREATE INDEX IF NOT EXISTS "Goal_linkedAccountId_idx" ON "Goal"("linkedAccountId");
CREATE INDEX IF NOT EXISTS "Transaction_goalId_idx" ON "Transaction"("goalId");
CREATE INDEX IF NOT EXISTS "Transaction_installmentGroupId_idx" ON "Transaction"("installmentGroupId");
