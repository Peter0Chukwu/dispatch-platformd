-- Who owes us money, for which job, and when it is late.

CREATE TYPE "CashCommissionStatus" AS ENUM ('OUTSTANDING', 'SETTLED');
CREATE TYPE "CashSettlementMethod" AS ENUM ('EARNINGS_OFFSET', 'BANK_TRANSFER', 'CASH', 'ADJUSTMENT');

-- Set by the sweep when a rider has been in debt past the grace period. While
-- set, he cannot go online or take work, and clearing the debt clears it.
ALTER TABLE "riders" ADD COLUMN "cashBlockedAt" TIMESTAMP(3);

CREATE TABLE "rider_cash_commissions" (
    "id" UUID NOT NULL,
    "riderId" UUID NOT NULL,
    "deliveryId" UUID NOT NULL,
    "amountKobo" BIGINT NOT NULL,
    "status" "CashCommissionStatus" NOT NULL DEFAULT 'OUTSTANDING',
    "dueAt" TIMESTAMP(3) NOT NULL,
    "settledAt" TIMESTAMP(3),
    "method" "CashSettlementMethod",
    "reference" TEXT,
    "settledById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rider_cash_commissions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "rider_cash_commissions_deliveryId_key" ON "rider_cash_commissions"("deliveryId");
CREATE INDEX "rider_cash_commissions_riderId_status_dueAt_idx" ON "rider_cash_commissions"("riderId", "status", "dueAt");
CREATE INDEX "rider_cash_commissions_status_dueAt_idx" ON "rider_cash_commissions"("status", "dueAt");

ALTER TABLE "rider_cash_commissions" ADD CONSTRAINT "rider_cash_commissions_riderId_fkey"
    FOREIGN KEY ("riderId") REFERENCES "riders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "rider_cash_commissions" ADD CONSTRAINT "rider_cash_commissions_deliveryId_fkey"
    FOREIGN KEY ("deliveryId") REFERENCES "deliveries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "rider_cash_commissions" ADD CONSTRAINT "rider_cash_commissions_settledById_fkey"
    FOREIGN KEY ("settledById") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
