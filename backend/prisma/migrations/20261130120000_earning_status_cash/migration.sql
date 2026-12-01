-- Cash-on-delivery earnings are marked with their own status. A rider who was
-- paid in cash at the door has already been "paid": the money is in his hand,
-- not in our payout queue, so it must not be withdrawable.
--
-- This lives in its own migration because PostgreSQL will not let a newly added
-- enum value be used in the same transaction that adds it.
ALTER TYPE "EarningStatus" ADD VALUE IF NOT EXISTS 'PAID_IN_CASH';

-- Settling a rider's cash debt is its own kind of money event.
ALTER TYPE "JournalEventType" ADD VALUE IF NOT EXISTS 'CASH_SETTLEMENT';
