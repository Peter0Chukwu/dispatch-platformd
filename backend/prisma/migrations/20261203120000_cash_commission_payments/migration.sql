-- RIDER CASH COMMISSION PAYMENTS
--
-- Until card payments are live, a rider clears what he owes the company by
-- transferring to the company account and sending a photograph of the receipt.
-- This table is that claim: it is NOT the settlement. A human confirms against
-- the bank statement, and only then does `rider_cash_commissions` change.
--
-- Safe to re-run: every object is created only if absent.

DO $$ BEGIN
  CREATE TYPE "CashPaymentStatus" AS ENUM ('PENDING', 'CONFIRMED', 'REJECTED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "cash_commission_payments" (
  "id"                    UUID NOT NULL DEFAULT gen_random_uuid(),
  "riderId"               UUID NOT NULL,
  "amountKobo"            BIGINT NOT NULL,
  "reference"             TEXT NOT NULL,
  "paidAt"                TIMESTAMP(3) NOT NULL,
  "receiptKey"            TEXT,
  "receiptMimeType"       TEXT,
  "note"                  TEXT,
  "status"                "CashPaymentStatus" NOT NULL DEFAULT 'PENDING',
  "reviewedById"          UUID,
  "reviewedAt"            TIMESTAMP(3),
  "rejectionReason"       TEXT,
  "reviewNote"            TEXT,
  "settledCommissionIds"  TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "appliedKobo"           BIGINT NOT NULL DEFAULT 0,
  "createdAt"             TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"             TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "cash_commission_payments_pkey" PRIMARY KEY ("id")
);

DO $$ BEGIN
  ALTER TABLE "cash_commission_payments"
    ADD CONSTRAINT "cash_commission_payments_riderId_fkey"
    FOREIGN KEY ("riderId") REFERENCES "riders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "cash_commission_payments"
    ADD CONSTRAINT "cash_commission_payments_reviewedById_fkey"
    FOREIGN KEY ("reviewedById") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "cash_commission_payments_status_createdAt_idx"
  ON "cash_commission_payments"("status", "createdAt");

CREATE INDEX IF NOT EXISTS "cash_commission_payments_riderId_status_idx"
  ON "cash_commission_payments"("riderId", "status");
