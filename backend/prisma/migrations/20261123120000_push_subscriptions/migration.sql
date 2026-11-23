-- Push subscriptions: one row per browser or phone that agreed to be notified.
--
-- Why this exists. An offer of work reached a rider by socket (app in the foreground)
-- and, once SMS is live, by text. Neither reaches a rider who has put the phone in a
-- pocket with the screen off — and a dispatch platform whose riders cannot be reached
-- is a platform that moves parcels late. This table is what the browser's push service
-- addresses.
--
-- `endpoint` is unique because the browser issues one per install: re-subscribing the
-- same phone updates the keys instead of creating a second target that fires twice.
-- `p256dh` and `auth` encrypt the payload; they are credentials and are never returned
-- by any endpoint.

-- CreateTable
CREATE TABLE "push_subscriptions" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "userAgent" TEXT,
    "failureCount" INTEGER NOT NULL DEFAULT 0,
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "push_subscriptions_endpoint_key" ON "push_subscriptions"("endpoint");

-- CreateIndex
CREATE INDEX "push_subscriptions_userId_idx" ON "push_subscriptions"("userId");

-- AddForeignKey
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
