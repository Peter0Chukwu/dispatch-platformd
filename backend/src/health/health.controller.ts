import { Controller, Get, HttpCode, HttpStatus } from '@nestjs/common';
import { PrismaService } from '../infra/prisma/prisma.service';
import { RedisService } from '../infra/redis/redis.service';
import { AppConfig } from '../config/app.config';
import { Public } from '../auth/decorators/public.decorator';

type CheckResult = { ok: boolean; latencyMs: number };

/**
 * GET /api/v1/health
 *
 * The single source of truth for "is the platform actually up". It touches the
 * database and Redis on every call, so it cannot report healthy while a
 * dependency is down. Used by the deployment platform, monitoring and CI.
 */
@Public()
@Controller('health')
export class HealthController {
  private readonly startedAt = Date.now();

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly config: AppConfig,
  ) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  async health() {
    const [database, cache]: [CheckResult, CheckResult] = await Promise.all([
      this.prisma.ping(),
      this.redis.ping(),
    ]);

    const healthy = database.ok && cache.ok;

    return {
      status: healthy ? 'ok' : 'degraded',
      service: this.config.appName,
      version: process.env.npm_package_version ?? '0.1.0',
      environment: this.config.nodeEnv,
      integrations: {
        payments: this.config.paymentsMode,
        maps: this.config.mapsProvider,
        // The public site the API builds links from — the value that was wrong
        // twice, and the first thing to check when a link misbehaves.
        site: this.config.frontendUrl,
        // The delivery truth, not just the mode: TERMII_NO_KEY sends nothing.
        sms: this.config.smsDelivery,
        // IN_APP is a working feature that costs nothing; CONSOLE switches calling
        // off. Reported as OFF rather than CONSOLE, because that is what it means.
        voice: this.config.voiceMode === 'CONSOLE' ? 'OFF' : this.config.voiceMode,
        /**
         * Where uploaded documents live. `LOCAL` on a hosted container means they are
         * lost on redeploy unless STORAGE_LOCAL_DIR is a mounted volume — the one
         * piece of this platform whose durability is an infrastructure decision.
         */
        storage: this.config.storageDelivery,
        /**
         * Web push. `OFF` is honest and the rider portal says so out loud — an offer
         * still arrives by socket while the app is open, and returns to the pool if it
         * is missed, so this is a comfort feature rather than a dependency.
         */
        push: this.config.pushDelivery,
        email: this.config.emailDelivery,
      },
      checks: { database, redis: cache },
      uptimeSeconds: Math.floor((Date.now() - this.startedAt) / 1000),
      timestamp: new Date().toISOString(),
    };
  }

  /** Liveness probe: cheap, no dependencies. Used by container orchestrators. */
  @Get('live')
  live() {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }
}
