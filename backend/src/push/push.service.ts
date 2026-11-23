import { Injectable, Logger } from '@nestjs/common';
import webpush from 'web-push';
import { PrismaService } from '../infra/prisma/prisma.service';
import { AppConfig } from '../config/app.config';

/**
 * PUSH NOTIFICATIONS
 *
 * The socket only reaches a rider whose app is open. A rider on a bike with the phone
 * in a pocket is exactly the rider the platform most needs to reach, so an offer that
 * exists only in a websocket is an offer that arrives when the rider next looks.
 *
 * This is the no-account, no-third-party version: the browser's own push service,
 * VAPID keys generated here, payloads encrypted per subscription (p256dh + auth).
 * Nothing about a rider's device reaches Google or Apple beyond an opaque endpoint.
 *
 * What it does not do: iOS. Safari supports web push only for a site added to the
 * home screen (16.4+), so the rider portal keeps working the old way there — socket
 * while open, and the offer still returns to the pool if it is missed.
 */

export interface PushPayload {
  title: string;
  body: string;
  /** Anything the service worker needs to open the right screen. */
  data?: Record<string, unknown>;
  /** Collapses repeated notifications for one job instead of stacking them. */
  tag?: string;
}

@Injectable()
export class PushService {
  private readonly logger = new Logger('Push');
  private readonly configured: boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
  ) {
    this.configured = Boolean(config.vapidPublicKey && config.vapidPrivateKey);
    if (this.configured) {
      webpush.setVapidDetails(config.vapidSubject, config.vapidPublicKey!, config.vapidPrivateKey!);
      this.logger.log('Web push configured');
    } else {
      this.logger.log('Web push is off (VAPID keys not set) — riders are reached by socket only');
    }
  }

  get enabled(): boolean {
    return this.configured;
  }

  /** Handed to the browser so it can create a subscription. Public by design. */
  get publicKey(): string | null {
    return this.configured ? (this.config.vapidPublicKey ?? null) : null;
  }

  /**
   * Save (or refresh) a subscription.
   *
   * Endpoints are unique per browser install, so re-subscribing upserts: a phone that
   * clears its storage and subscribes again must not end up with two rows that fire
   * the same notification twice.
   */
  async subscribe(
    userId: string,
    input: { endpoint: string; p256dh: string; auth: string },
    userAgent?: string,
  ) {
    const row = await this.prisma.pushSubscription.upsert({
      where: { endpoint: input.endpoint },
      create: {
        userId,
        endpoint: input.endpoint,
        p256dh: input.p256dh,
        auth: input.auth,
        userAgent: userAgent?.slice(0, 200) ?? null,
      },
      update: {
        // A shared phone can change hands: the newest owner receives the alarms.
        userId,
        p256dh: input.p256dh,
        auth: input.auth,
        failureCount: 0,
        userAgent: userAgent?.slice(0, 200) ?? null,
      },
      select: { id: true, createdAt: true },
    });
    this.logger.log(`Push subscription saved for ${userId} (${row.id.slice(0, 8)})`);
    return { subscribed: true as const, id: row.id };
  }

  async unsubscribe(userId: string, endpoint: string) {
    const result = await this.prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
    return { removed: result.count };
  }

  /** How many devices this person has allowed — the settings screen shows it. */
  async countFor(userId: string): Promise<number> {
    return this.prisma.pushSubscription.count({ where: { userId } });
  }

  async sendToRider(riderId: string, payload: PushPayload) {
    const rider = await this.prisma.rider.findUnique({
      where: { id: riderId },
      select: { userId: true },
    });
    if (!rider) return { sent: 0, pruned: 0, failed: 0 };
    return this.sendToUser(rider.userId, payload);
  }

  /**
   * Send to every device a person has registered.
   *
   * Fire-and-forget by design: a push failure must never cost a delivery its offer,
   * and the caller has a socket and an SMS as well. The only thing this method must
   * get right is not leaving dead rows behind — a 404 or 410 means the push service
   * has forgotten the device (app deleted, permission revoked), and retrying it for
   * ever would slow every later send.
   */
  async sendToUser(userId: string, payload: PushPayload): Promise<{ sent: number; pruned: number; failed: number }> {
    if (!this.configured) return { sent: 0, pruned: 0, failed: 0 };

    const subscriptions = await this.prisma.pushSubscription.findMany({ where: { userId } });
    let sent = 0;
    let pruned = 0;
    let failed = 0;

    await Promise.all(
      subscriptions.map(async (subscription) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: subscription.endpoint,
              keys: { p256dh: subscription.p256dh, auth: subscription.auth },
            },
            JSON.stringify(payload),
            { TTL: 60 },
          );
          sent += 1;
          await this.prisma.pushSubscription.update({
            where: { id: subscription.id },
            data: { lastUsedAt: new Date(), failureCount: 0 },
          });
        } catch (error) {
          const status = (error as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) {
            pruned += 1;
            await this.prisma.pushSubscription.delete({ where: { id: subscription.id } }).catch(() => undefined);
            return;
          }
          failed += 1;
          const failures = subscription.failureCount + 1;
          await this.prisma.pushSubscription
            .update({ where: { id: subscription.id }, data: { failureCount: failures } })
            .catch(() => undefined);
          // Ten consecutive failures on a device that never works is a phone that is
          // gone. Removing it keeps the next send honest rather than slow.
          if (failures >= 10) {
            await this.prisma.pushSubscription.delete({ where: { id: subscription.id } }).catch(() => undefined);
            this.logger.warn(`Removed push subscription after ${failures} consecutive failures`);
          }
          this.logger.warn(`Push to ${userId} failed: ${(error as Error).message}`);
        }
      }),
    );

    return { sent, pruned, failed };
  }
}
