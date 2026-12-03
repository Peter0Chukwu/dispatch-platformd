import { z } from 'zod';

/**
 * ENVIRONMENT VALIDATION — runs once at boot.
 *
 * If a variable is missing or malformed the API refuses to start, with a message
 * that names the exact variable. This is deliberate: a server that boots with a
 * missing payment secret and fails later, mid-transaction, is far more dangerous
 * than a server that refuses to boot.
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  API_PREFIX: z.string().default('api/v1'),
  APP_NAME: z.string().default('Traders Welfare Logistics'),
  APP_TIMEZONE: z.string().default('Africa/Lagos'),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  TEST_DATABASE_URL: z.string().optional(),
  REDIS_URL: z.string().min(1, 'REDIS_URL is required'),

  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  JWT_ACCESS_TTL: z.coerce.number().int().positive().default(900),
  JWT_REFRESH_TTL: z.coerce.number().int().positive().default(2592000),
  TRACKING_LINK_SECRET: z.string().min(32, 'TRACKING_LINK_SECRET must be at least 32 characters'),

  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  FRONTEND_URL: z.string().default('http://localhost:5173'),

  PAYMENTS_MODE: z.enum(['DEVELOPMENT', 'SANDBOX', 'LIVE']).default('DEVELOPMENT'),
  PAYSTACK_SECRET_KEY: z.string().optional().default(''),
  PAYSTACK_PUBLIC_KEY: z.string().optional().default(''),
  PAYSTACK_WEBHOOK_SECRET: z.string().optional().default(''),
  FLUTTERWAVE_SECRET_KEY: z.string().optional().default(''),
  FLUTTERWAVE_PUBLIC_KEY: z.string().optional().default(''),
  FLUTTERWAVE_WEBHOOK_HASH: z.string().optional().default(''),

  MAPS_PROVIDER: z.enum(['STUB', 'GOOGLE', 'GEOAPIFY', 'MAPBOX']).default('STUB'),
  GOOGLE_MAPS_API_KEY: z.string().optional().default(''),
  /** Geoapify: tiles, address suggestions, geocoding and routing from one key. */
  GEOAPIFY_API_KEY: z.string().optional().default(''),
  /** 'lon,lat' the provider should rank results around. Defaults to Benin City. */
  MAPS_SEARCH_BIAS: z.string().optional().default('5.6222,6.3329'),

  SMS_MODE: z.enum(['CONSOLE', 'TERMII']).default('CONSOLE'),
  /**
   * How the two people on a job talk to each other.
   *
   * IN_APP  — a call inside the app (WebRTC, peer to peer). No phone number is
   *           involved on either side, so nothing can leak. This is the default
   *           because it needs no provider, no KYC and no credit.
   * TERMII  — the provider rents a proxy number and bridges the two phones. Needs
   *           a number-masking account with Termii: KYC, a number pool and
   *           per-minute billing, activated by their support team.
   * CONSOLE — off: the Call button explains that messaging is the way to talk.
   */
  VOICE_MODE: z.enum(['IN_APP', 'CONSOLE', 'TERMII']).default('IN_APP'),
  /**
   * Web push, for the rider who has put the phone in a pocket.
   *
   * Generated once with `npx web-push generate-vapid-keys`. The public key is handed
   * to the browser (it has to be), the private key never leaves the server, and the
   * subject is the contact the push services may use about this sender.
   */
  VAPID_PUBLIC_KEY: z.string().optional().default(''),
  VAPID_PRIVATE_KEY: z.string().optional().default(''),
  VAPID_SUBJECT: z.string().default('mailto:support@traderswelfarelogistics.online'),
  TERMII_API_KEY: z.string().optional().default(''),
  TERMII_SENDER_ID: z.string().default('TWL'),
  /**
   * Termii route. `dnd` is the transactional route Termii permits for OTPs and
   * notices and it reaches numbers with do-not-disturb active — but it has to be
   * switched on for your account by Termii support. `generic` is the promotional
   * route: cheaper, but Termii's own documentation says not to use it for OTP, and
   * it is not delivered to DND numbers or to MTN between 20:00 and 08:00.
   */
  TERMII_CHANNEL: z.enum(['dnd', 'generic', 'whatsapp']).default('dnd'),

  EMAIL_MODE: z.enum(['CONSOLE', 'RESEND']).default('CONSOLE'),
  RESEND_API_KEY: z.string().optional().default(''),
  EMAIL_FROM: z.string().default('no-reply@example.com'),

  /**
   * How many reverse proxies sit in front of the API. Express needs this to read
   * `X-Forwarded-For` and report the real client IP; without it every request
   * appears to come from the proxy, which turns per-IP rate limiting into one
   * shared bucket and writes the proxy's address into the audit log.
   *   0 = exposed directly (development)
   *   1 = one proxy hop   (nginx in the compose network)
   *   2 = two hops        (Caddy/Cloudflare -> nginx -> API)
   */
  TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(1),

  /**
   * Where uploaded files live.
   *
   * LOCAL  — this container's disk. Correct on a laptop; on a hosted platform it
   *          is wiped by the next deploy, taking every rider's licence with it.
   * S3     — any S3-compatible bucket, including Supabase Storage. The only
   *          durable option that also works with more than one replica.
   * CLOUDINARY — accepted by the enum, not implemented; a wrong value now says so
   *          out loud instead of silently writing to disk.
   */
  STORAGE_DRIVER: z.enum(['LOCAL', 'S3', 'CLOUDINARY']).default('LOCAL'),
  STORAGE_LOCAL_DIR: z.string().default('./storage'),
  /** e.g. https://<project-ref>.supabase.co/storage/v1/s3 */
  S3_ENDPOINT: z.string().optional().default(''),
  /** Supabase and most S3-compatible services ignore this; AWS needs the real one. */
  S3_REGION: z.string().default('auto'),
  S3_BUCKET: z.string().optional().default(''),
  S3_ACCESS_KEY_ID: z.string().optional().default(''),
  S3_SECRET_ACCESS_KEY: z.string().optional().default(''),
  /** Path-style URLs are what Supabase and MinIO expect; AWS prefers virtual-hosted. */
  S3_FORCE_PATH_STYLE: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),

  /**
   * The company's cut of a delivery charge. 5% by agreement, as amended — and it is
   * nothing to do with the payment gateway's fee, which is booked separately to
   * `5100_GATEWAY_FEES` at the moment the provider confirms a payment.
   */
  DEFAULT_COMMISSION_PCT: z.coerce.number().min(0).max(100).default(5),
  /**
   * Days a rider may hold the company's cash commission before his account is
   * paused automatically. 0 disables the automatic pause entirely.
   */
  /**
   * How long a rider may hold the company's commission before the automatic pause.
   * Hours, not days: a cash job is same-day money, and 24 hours is long enough for
   * a rider to get to a bank and short enough that the debt does not go stale.
   *
   * 0 disables the automatic pause entirely, which is a legitimate opening-week
   * choice while riders are still learning the rule.
   */
  CASH_COMMISSION_GRACE_HOURS: z.coerce.number().int().min(0).max(8760).default(24),
  /**
   * @deprecated Kept so an existing deployment that set days does not silently
   * change behaviour on upgrade. When it is present it wins, converted to hours.
   */
  CASH_COMMISSION_GRACE_DAYS: z.coerce.number().int().min(0).max(365).optional(),

  /* ── The account riders transfer cash commission into ──────────────────────
   * Shown on the rider's cash-owed screen. Empty strings hide the block rather
   * than printing an account number that does not exist.
   */
  COMPANY_BANK_NAME: z.string().trim().max(80).default(''),
  COMPANY_BANK_ACCOUNT_NAME: z.string().trim().max(120).default(''),
  COMPANY_BANK_ACCOUNT_NUMBER: z.string().trim().max(20).default(''),
  DISPATCH_OFFER_TIMEOUT_SECONDS: z.coerce.number().int().positive().default(45),
  DISPATCH_MAX_ACTIVE_PER_RIDER: z.coerce.number().int().positive().default(2),
  /** How many riders receive the same offer at once. First to accept wins. */
  DISPATCH_OFFER_BATCH_SIZE: z.coerce.number().int().positive().max(20).default(3),
  /** How often the dispatcher looks for work that needs a rider. */
  DISPATCH_TICK_MS: z.coerce.number().int().positive().default(5000),
  /** After this many rounds with nobody available, dispatch stops and raises an alert. */
  DISPATCH_MAX_ROUNDS: z.coerce.number().int().positive().max(20).default(4),
  /**
   * How far each dispatch round looks, nearest ring first. `branch` (or 0) means
   * "everyone in this branch". Default: 10, 20, 35, whole branch.
   */
  DISPATCH_RADIUS_KM: z.string().default('10,20,35,branch'),
  TRACKING_PING_INTERVAL_SECONDS: z.coerce.number().int().positive().default(15),
  LOCATION_RETENTION_DAYS: z.coerce.number().int().positive().default(30),
});

export type Env = z.infer<typeof envSchema>;

/** Used by ConfigModule.forRoot({ validate }). Throws on invalid config. */
export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const lines = result.error.issues.map((issue) => `  • ${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}\n\nCheck backend/.env against .env.example.`);
  }
  return result.data;
}
