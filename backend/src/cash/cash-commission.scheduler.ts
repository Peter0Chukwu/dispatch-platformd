import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { CashCommissionService } from './cash-commission.service';
import { PushService } from '../push/push.service';

/**
 * THE CASH-COMMISSION SWEEP
 *
 * Runs the same way as `EarningsScheduler` — once at boot, then every minute, and
 * lazily whenever a rider opens the money screens — so the pause always reflects
 * the truth even if a timer misses a tick.
 *
 * The rider is notified when the pause fires, because an unexplained inability to
 * go online is the worst possible way to learn you owe the company money.
 *
 * `CASH_COMMISSION_SCHEDULER=off` stops the automatic part (useful in tests and
 * for a manual-only rollout). The rider can still see and clear his debt either
 * way; only the pausing is switched off.
 */
@Injectable()
export class CashCommissionScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(CashCommissionScheduler.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly cash: CashCommissionService,
    private readonly push: PushService,
  ) {}

  onApplicationBootstrap(): void {
    if (process.env.CASH_COMMISSION_SCHEDULER === 'off') {
      this.logger.warn('Cash-commission sweep disabled (CASH_COMMISSION_SCHEDULER=off)');
      return;
    }
    void this.tick();
    this.timer = setInterval(() => void this.tick(), 60_000);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(): Promise<{ paused: number; released: number }> {
    try {
      const result = await this.cash.enforceGrace();
      if (result.paused > 0) {
        this.logger.warn(`${result.paused} rider(s) paused for unpaid cash commission`);
        void this.warnPausedRiders();
      }
      return result;
    } catch (error) {
      this.logger.warn(`Cash-commission sweep failed: ${(error as Error).message}`);
      return { paused: 0, released: 0 };
    }
  }

  /** Best effort: a missing push subscription must not stop the sweep. */
  private async warnPausedRiders(): Promise<void> {
    try {
      // Only riders paused in this pass are worth messaging; asking the database
      // for the whole list is cheap and keeps the scheduler stateless.
      const paused = await this.cash.listBlockedRiderIds();
      await Promise.all(
        paused.map((riderId) =>
          this.push
            .sendToRider(riderId, {
              title: 'Your account is paused',
              body: 'You are holding company cash commission from a cash delivery. Open Cash owed to clear it and go back online.',
              data: { url: '/rider/cash' },
              tag: 'cash-commission',
            })
            .catch(() => undefined),
        ),
      );
    } catch {
      // Nothing to do: the screen and the go-online refusal both explain it.
    }
  }
}
