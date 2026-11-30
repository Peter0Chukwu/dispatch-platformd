-- A rider settling his own cash-commission debt out of his earnings is a
-- platform-recorded adjustment: there is no staff member to attribute it to.
ALTER TABLE "rider_adjustments" ALTER COLUMN "recordedById" DROP NOT NULL;
