import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Request } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AppConfig } from './config/app.config';
import { registerIndexPage } from './common/api-index-page';
import { decideCorsOrigin } from './common/cors';
import { MessagingService } from './messaging/messaging.service';
import { StorageService } from './storage/storage.service';
import { describeRadiusSchedule } from './common/radius';
import { describeDemoAccounts } from './common/demo-accounts';
import { PrismaService } from './infra/prisma/prisma.service';
import { pageRedirectTarget } from './common/page-fallback';

async function bootstrap(): Promise<void> {
  // `rawBody` is what makes payment webhook signature verification possible: the
  // HMAC is computed over the exact bytes the provider sent, so the body must be
  // kept before JSON parsing reorders or re-spaces it.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: false, rawBody: true });
  const config = app.get(AppConfig);
  const logger = new Logger('Bootstrap');

  // ── Security headers. CSP is disabled here because the API serves JSON only;
  //    the SPA gets its own CSP from the reverse proxy / hosting layer.
  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } }));

  // ── Real client IPs behind the proxy. nginx (and optionally Caddy/Cloudflare)
  //    append the caller to X-Forwarded-For; without this Express reports the
  //    proxy's own address, which silently merges every user into a single
  //    rate-limit bucket and fills the audit log with one IP. The hop count is
  //    configuration (TRUST_PROXY) because it depends on the deployment shape.
  app.set('trust proxy', config.trustProxy);

  // ── CORS: explicit allowlist, plus the deployment's own origin.
  //    A refused origin must never become a 500 — see common/cors.ts for why
  //    that matters. The browser still blocks the call; the server just refuses
  //    quietly, logs the origin once, and keeps working for everyone else.
  const refusedOrigins = new Set<string>();
  app.enableCors((request: Request, callback: (error: Error | null, options: CorsOptions) => void) => {
    const decision = decideCorsOrigin(
      request.headers.origin,
      request.headers.host,
      request.headers['x-forwarded-host'],
      config.corsOrigins,
    );

    if (!decision.allowed) {
      const origin = String(request.headers.origin);
      if (!refusedOrigins.has(origin)) {
        refusedOrigins.add(origin);
        logger.warn(
          `Blocked a browser request from ${origin}. If that is your own site, add it to CORS_ORIGINS.`,
        );
      }
    }

    callback(null, {
      // `true` reflects the caller's origin, which is only reached once allowed.
      origin: decision.allowed,
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Request-Id'],
      exposedHeaders: ['X-Request-Id'],
    });
  });

  // ── Body size. Riders upload proof-of-delivery photos as base64 inside JSON, so
  //    the express default (100 kB) would reject a real phone photo with a 413 the
  //    app cannot explain. 8 MB covers a 5 MB image after base64 expansion (×4/3)
  //    plus JSON overhead, and every upload route is authenticated and rate limited.
  //    `useBodyParser` keeps the raw-body capture that webhook signatures depend on.
  app.useBodyParser('json', { limit: '8mb' });
  app.useBodyParser('urlencoded', { limit: '1mb', extended: true });

  app.setGlobalPrefix(config.apiPrefix);

  // NOTE: no global class-validator ValidationPipe here on purpose.
  // All request bodies/queries are validated by Zod schemas shared with the
  // frontend (see common/decorators/zod.decorators.ts). Zod strips unknown keys
  // by default, which gives us the same whitelist behaviour.

  // A browser asking this service for a page has landed on the wrong host: the
  // domain is attached to the API rather than to nginx. Answer with the page they
  // wanted instead of a JSON 404. See common/page-fallback.ts.
  const express = app.getHttpAdapter().getInstance();
  express.use((req, res, next) => {
    const target = pageRedirectTarget({
      method: req.method,
      accept: req.headers.accept,
      path: req.originalUrl,
      host: req.headers.host,
      siteOrigin: config.frontendUrl,
    });
    if (!target) return next();
    logger.warn(`${req.originalUrl} is a page, not an API route — sending the browser to ${config.frontendUrl}`);
    return res.redirect(302, target);
  });

  app.enableShutdownHooks();

  // ── The API root gets a real page: the API is JSON-only, and opening the host
  //    in a browser used to return a bare 404 that reads like a broken deployment.
  registerIndexPage(app, {
    appName: config.appName,
    apiPrefix: config.apiPrefix,
    nodeEnv: config.nodeEnv,
    apiPort: config.port,
  });

  await app.listen(config.port, '0.0.0.0');
  logger.log(`${config.appName} API listening on http://0.0.0.0:${config.port}/${config.apiPrefix}`);
  logger.log(`Environment: ${config.nodeEnv} · Payments: ${config.paymentsMode}`);
  // One line that answers "are customers actually receiving codes?" without
  // anyone having to read four environment variables.
  logger.log(app.get(MessagingService).describe());
  logger.log(
    config.pushDelivery === 'OFF'
      ? 'Push: off (VAPID keys not set) — riders hear about work while the app is open'
      : 'Push: web push configured — offers reach a rider with the screen off',
  );
  // Where every verification and reset link will point. Stated at boot because the
  // alternative is finding out from a customer who cannot open their email.
  logger.log(`Email links will point at: ${config.frontendUrl}`);
  if (!config.frontendUrlAllowed) {
    logger.warn(
      `${config.frontendUrl} is not in CORS_ORIGINS — links will open, but the browser may refuse to sign in from that address.`,
    );
  }
  // A file the rider uploaded must survive the next deploy. On a hosted platform it
  // does not unless the directory is a mounted volume or a bucket — so say which one
  // is in play, and say it loudly when it is the wrong one.
  const storage = app.get(StorageService);
  logger.log(`Uploads: ${storage.describe()}`);
  // The search widens round by round; printing it means an operator can see why a
  // booking near the edge of the branch was offered late, without reading code.
  logger.log(
    `Dispatch: every ${config.dispatchTickMs} ms · radius ${describeRadiusSchedule(config.dispatchRadiusKm)} · ` +
      `${config.offerTimeoutSeconds}s per round, ${config.dispatchMaxRounds} rounds`,
  );
  if (!storage.usesS3 && config.nodeEnv === 'production') {
    logger.warn(
      'Uploads are on local disk in PRODUCTION: every rider licence, ID and report file ' +
        'will be deleted by the next deploy unless that directory is a mounted volume.',
    );
  }
  /**
   * Demo logins are the cheapest way into an admin console, and the last thing anyone
   * remembers to remove. Checked at every boot, harmless when there is nothing to say.
   */
  try {
    const prisma = app.get(PrismaService);
    const demoAccounts = await prisma.user.findMany({
      where: { deletedAt: null, status: 'ACTIVE', email: { endsWith: '@dispatch.test' } },
      select: { email: true, type: true },
    });
    const warning = describeDemoAccounts(demoAccounts, config.nodeEnv);
    if (warning) logger.warn(warning);
  } catch (error) {
    // A failed audit must never stop the API from starting.
    logger.debug(`Demo-account audit skipped: ${(error as Error).message}`);
  }

  if (config.paymentsMode === 'DEVELOPMENT') {
    logger.warn('PAYMENTS ARE SIMULATED (PAYMENTS_MODE=DEVELOPMENT). No real money can move.');
  }
}

void bootstrap();
