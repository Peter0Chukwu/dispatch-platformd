import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * PUSH NOTIFICATIONS
 *
 * The failure that matters is not a missed notification — it is a table full of dead
 * endpoints. A phone that uninstalled the app answers 410 for ever, and every later
 * send waits on it. These tests hold the two rules: dead devices are removed, and a
 * server with no keys says so instead of pretending to push.
 */

const sendNotification = vi.hoisted(() => vi.fn());

vi.mock('web-push', () => ({
  default: {
    setVapidDetails: vi.fn(),
    sendNotification,
  },
}));

import { PushService } from '../src/push/push.service';

const configWith = (values: Record<string, unknown> = {}) =>
  ({
    vapidPublicKey: values.publicKey ?? 'BPublicKeyForTestsOnly',
    vapidPrivateKey: values.privateKey ?? 'BPrivateKeyForTestsOnly',
    vapidSubject: 'mailto:test@example.com',
  }) as never;

const prismaWith = (rows: Array<Record<string, unknown>>) => {
  const state = { rows: [...rows] };
  return {
    state,
    prisma: {
      pushSubscription: {
        findMany: vi.fn(async () => state.rows),
        update: vi.fn(async () => ({})),
        delete: vi.fn(async ({ where }: { where: { id: string } }) => {
          state.rows = state.rows.filter((row) => row.id !== where.id);
          return {};
        }),
      },
    } as never,
  };
};

describe('web push', () => {
  beforeEach(() => {
    sendNotification.mockReset();
    sendNotification.mockResolvedValue({ statusCode: 201 });
  });

  it('sends one encrypted notification per device', async () => {
    const { prisma } = prismaWith([
      { id: 'sub-1', endpoint: 'https://push/one', p256dh: 'k1', auth: 'a1', failureCount: 0 },
      { id: 'sub-2', endpoint: 'https://push/two', p256dh: 'k2', auth: 'a2', failureCount: 0 },
    ]);
    const push = new PushService(prisma, configWith());

    const result = await push.sendToUser('user-1', { title: 'New job', body: 'TWL-0001 · ₦1,500' });

    expect(result).toEqual({ sent: 2, pruned: 0, failed: 0 });
    expect(sendNotification).toHaveBeenCalledTimes(2);
    const [subscription, payload] = sendNotification.mock.calls[0]!;
    expect(subscription).toMatchObject({ endpoint: 'https://push/one', keys: { p256dh: 'k1', auth: 'a1' } });
    expect(JSON.parse(payload as string)).toMatchObject({ title: 'New job' });
  });

  it('deletes a device the push service has forgotten instead of retrying it for ever', async () => {
    const { prisma, state } = prismaWith([
      { id: 'sub-dead', endpoint: 'https://push/gone', p256dh: 'k', auth: 'a', failureCount: 0 },
    ]);
    sendNotification.mockRejectedValue(Object.assign(new Error('Gone'), { statusCode: 410 }));
    const push = new PushService(prisma, configWith());

    const result = await push.sendToUser('user-1', { title: 'New job', body: 'x' });

    expect(result).toEqual({ sent: 0, pruned: 1, failed: 0 });
    expect(state.rows).toHaveLength(0);
  });

  it('drops a device after ten consecutive failures', async () => {
    const { prisma, state } = prismaWith([
      { id: 'sub-broken', endpoint: 'https://push/broken', p256dh: 'k', auth: 'a', failureCount: 9 },
    ]);
    sendNotification.mockRejectedValue(Object.assign(new Error('Server error'), { statusCode: 500 }));
    const push = new PushService(prisma, configWith());

    const result = await push.sendToUser('user-1', { title: 'New job', body: 'x' });

    expect(result).toEqual({ sent: 0, pruned: 0, failed: 1 });
    expect(state.rows).toHaveLength(0);
  });

  it('is honestly off when no keys are set, and does no work at all', async () => {
    const { prisma } = prismaWith([
      { id: 'sub-1', endpoint: 'https://push/one', p256dh: 'k', auth: 'a', failureCount: 0 },
    ]);
    const push = new PushService(prisma, configWith({ publicKey: '', privateKey: '' }));

    expect(push.enabled).toBe(false);
    expect(push.publicKey).toBeNull();
    expect(await push.sendToUser('user-1', { title: 'x', body: 'y' })).toEqual({ sent: 0, pruned: 0, failed: 0 });
    expect(sendNotification).not.toHaveBeenCalled();
  });
});

describe('push subscription schema', () => {
  it('accepts a real browser subscription and rejects a broken one', async () => {
    const { pushSubscriptionSchema } = await import('@dispatch/shared');

    const good = pushSubscriptionSchema.safeParse({
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
      p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
      auth: 'tBHItJI5svbpez7KI4CCXg',
    });
    expect(good.success).toBe(true);

    // A subscription without its encryption key cannot receive anything.
    expect(pushSubscriptionSchema.safeParse({ endpoint: 'https://push/x', p256dh: 'short', auth: 'tBHItJI5' }).success).toBe(false);
  });
});
