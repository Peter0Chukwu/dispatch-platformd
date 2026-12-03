import { Injectable } from '@nestjs/common';
import { parseRadiusSchedule } from '../common/radius';
import { emailLinkOrigin } from '../common/cors';
import { ConfigService } from '@nestjs/config';
import type { Env } from './env.config';

export type MapsProviderKey = 'stub' | 'google' | 'geoapify' | 'mapbox';

/**
 * Typed accessors over validated environment config.
 * No `process.env` reads anywhere else in the codebase.
 */
@Injectable()
export class AppConfig {
  constructor(private readonly config: ConfigService<Env, true>) {}

  get nodeEnv() { return this.config.get('NODE_ENV', { infer: true }); }
  get isProduction() { return this.nodeEnv === 'production'; }
  get isDevelopment() { return this.nodeEnv === 'development'; }
  get port() { return this.config.get('PORT', { infer: true }); }
  get apiPrefix() { return this.config.get('API_PREFIX', { infer: true }); }
  get appName() { return this.config.get('APP_NAME', { infer: true }); }
  get timezone() { return this.config.get('APP_TIMEZONE', { infer: true }); }
  get corsOrigins(): string[] {
    return this.config.get('CORS_ORIGINS', { infer: true }).split(',').map((o) => o.trim()).filter(Boolean);
  }
  get databaseUrl() { return this.config.get('DATABASE_URL', { infer: true }); }
  get redisUrl() { return this.config.get('REDIS_URL', { infer: true }); }
  get paymentsMode() { return this.config.get('PAYMENTS_MODE', { infer: true }); }
  /**
   * How the two people on a job talk to each other. IN_APP needs no provider at all;
   * CONSOLE means calling is off. Worth reporting publicly because "off" is invisible:
   * the Call button simply greys out and nothing says why.
   */
  get voiceMode() { return this.config.get('VOICE_MODE', { infer: true }); }
  get paystackSecretKey(): string { return this.config.get('PAYSTACK_SECRET_KEY', { infer: true }); }
  get paystackPublicKey(): string { return this.config.get('PAYSTACK_PUBLIC_KEY', { infer: true }); }
  get flutterwaveSecretKey(): string { return this.config.get('FLUTTERWAVE_SECRET_KEY', { infer: true }); }
  get flutterwavePublicKey(): string { return this.config.get('FLUTTERWAVE_PUBLIC_KEY', { infer: true }); }
  get flutterwaveWebhookHash(): string { return this.config.get('FLUTTERWAVE_WEBHOOK_HASH', { infer: true }); }
  /**
   * The public site: where a payment gateway returns the customer, and where the
   * links inside emails point. One address, even if the variable holds a list.
   */
  /** The public site, as used to build the links inside emails. */
  get frontendUrl(): string {
    return emailLinkOrigin(
      this.config.get('FRONTEND_URL', { infer: true }),
      this.config.get('CORS_ORIGINS', { infer: true }),
    ).origin;
  }

  /** True when that address is also allowed to make browser requests. */
  get frontendUrlAllowed(): boolean {
    return emailLinkOrigin(
      this.config.get('FRONTEND_URL', { infer: true }),
      this.config.get('CORS_ORIGINS', { infer: true }),
    ).allowed;
  }

  get mapsProvider() { return this.config.get('MAPS_PROVIDER', { infer: true }); }
  /** Lower-cased provider for comparisons: 'stub' | 'google' | 'geoapify' | 'mapbox'. */
  get mapsProviderKey(): MapsProviderKey {
    return this.config.get('MAPS_PROVIDER', { infer: true }).toLowerCase() as MapsProviderKey;
  }
  get geoapifyApiKey(): string | undefined {
    const key = this.config.get('GEOAPIFY_API_KEY', { infer: true })?.trim();
    return key ? key : undefined;
  }
  /** 'lon,lat' that suggestions are ranked around — the depot city. */
  get mapsSearchBias(): string | undefined {
    const bias = this.config.get('MAPS_SEARCH_BIAS', { infer: true })?.trim();
    return bias ? bias : undefined;
  }
  /** Number of proxy hops to trust when reading X-Forwarded-For. */
  get trustProxy(): number { return this.config.get('TRUST_PROXY', { infer: true }); }
  get storageDriver() { return this.config.get('STORAGE_DRIVER', { infer: true }); }
  /**
   * Where uploads really go.
   *
   * Only the LOCAL driver exists. The enum also accepts S3 and CLOUDINARY, and
   * selecting one of those used to change nothing at all — the bytes were still
   * written to this container's disk, which on a hosted platform is thrown away on
   * the next deploy. The value now reports the truth rather than the intention.
   */
  get s3Endpoint() { return this.config.get('S3_ENDPOINT', { infer: true }); }
  get s3Region() { return this.config.get('S3_REGION', { infer: true }); }
  get s3Bucket() { return this.config.get('S3_BUCKET', { infer: true }); }
  get s3AccessKeyId() { return this.config.get('S3_ACCESS_KEY_ID', { infer: true }); }
  get s3SecretAccessKey() { return this.config.get('S3_SECRET_ACCESS_KEY', { infer: true }); }
  get s3ForcePathStyle() { return this.config.get('S3_FORCE_PATH_STYLE', { infer: true }); }

  /** Every value the S3 driver needs, and a sentence naming the one that is missing. */
  get s3Missing(): string | null {
    if (!this.s3Endpoint) return 'S3_ENDPOINT';
    if (!this.s3Bucket) return 'S3_BUCKET';
    if (!this.s3AccessKeyId) return 'S3_ACCESS_KEY_ID';
    if (!this.s3SecretAccessKey) return 'S3_SECRET_ACCESS_KEY';
    return null;
  }

  get storageDelivery(): string {
    if (this.storageDriver === 'LOCAL') return 'LOCAL';
    if (this.storageDriver === 'S3') return this.s3Missing ? 'S3_NO_KEYS' : 'S3';
    return `${this.storageDriver}_NOT_IMPLEMENTED`;
  }
  get storageLocalDir() { return this.config.get('STORAGE_LOCAL_DIR', { infer: true }); }
  get googleMapsApiKey(): string | undefined {
    const key = this.config.get('GOOGLE_MAPS_API_KEY', { infer: true });
    return key && key.trim().length > 0 ? key.trim() : undefined;
  }
  get smsMode() { return this.config.get('SMS_MODE', { infer: true }); }
  get emailMode() { return this.config.get('EMAIL_MODE', { infer: true }); }
  get termiiApiKey(): string | undefined {
    const key = this.config.get('TERMII_API_KEY', { infer: true })?.trim();
    return key ? key : undefined;
  }
  get vapidPublicKey(): string | undefined {
    const key = this.config.get('VAPID_PUBLIC_KEY', { infer: true })?.trim();
    return key ? key : undefined;
  }
  get vapidPrivateKey(): string | undefined {
    const key = this.config.get('VAPID_PRIVATE_KEY', { infer: true })?.trim();
    return key ? key : undefined;
  }
  get vapidSubject(): string { return this.config.get('VAPID_SUBJECT', { infer: true }); }

  /** What the health block says: a half-configured push sender delivers nothing. */
  get pushDelivery(): string {
    if (!this.vapidPublicKey || !this.vapidPrivateKey) return 'OFF';
    return 'WEB_PUSH';
  }

  get resendApiKey(): string | undefined {
    const key = this.config.get('RESEND_API_KEY', { infer: true })?.trim();
    return key ? key : undefined;
  }
  /**
   * What the health block should say: the mode alone is misleading. `SMS_MODE=TERMII`
   * with no key set delivers nothing, and that combination is exactly the one that
   * looks configured and is not.
   */
  get smsDelivery(): string {
    return this.smsMode === 'TERMII' ? (this.termiiApiKey ? 'TERMII' : 'TERMII_NO_KEY') : 'CONSOLE';
  }
  get emailDelivery(): string {
    return this.emailMode === 'RESEND' ? (this.resendApiKey ? 'RESEND' : 'RESEND_NO_KEY') : 'CONSOLE';
  }
  get commissionPercent() { return this.config.get('DEFAULT_COMMISSION_PCT', { infer: true }); }
  /** Days before an unpaid cash commission pauses the rider (0 = never). */
  /** Days is derived: everything downstream now runs on hours. */
  get cashCommissionGraceDays(): number {
    return Math.max(0, Math.round(this.cashCommissionGraceHours / 24));
  }

  /**
   * The settlement window in hours. A deployment that still sets
   * CASH_COMMISSION_GRACE_DAYS keeps its behaviour (days × 24).
   */
  get cashCommissionGraceHours(): number {
    const legacyDays = this.config.get('CASH_COMMISSION_GRACE_DAYS', { infer: true });
    if (typeof legacyDays === 'number') return legacyDays * 24;
    return this.config.get('CASH_COMMISSION_GRACE_HOURS', { infer: true });
  }

  get companyBankDetails(): { bankName: string; accountName: string; accountNumber: string } {
    return {
      bankName: this.config.get('COMPANY_BANK_NAME', { infer: true }),
      accountName: this.config.get('COMPANY_BANK_ACCOUNT_NAME', { infer: true }),
      accountNumber: this.config.get('COMPANY_BANK_ACCOUNT_NUMBER', { infer: true }),
    };
  }
  get offerTimeoutSeconds() { return this.config.get('DISPATCH_OFFER_TIMEOUT_SECONDS', { infer: true }); }
  get maxActivePerRider() { return this.config.get('DISPATCH_MAX_ACTIVE_PER_RIDER', { infer: true }); }
  get offerBatchSize() { return this.config.get('DISPATCH_OFFER_BATCH_SIZE', { infer: true }); }
  get dispatchTickMs() { return this.config.get('DISPATCH_TICK_MS', { infer: true }); }
  /** Parsed once per call; cheap, and keeps one source of truth for the schedule. */
  get dispatchRadiusKm(): number[] {
    return parseRadiusSchedule(this.config.get('DISPATCH_RADIUS_KM', { infer: true }));
  }
  get dispatchMaxRounds() { return this.config.get('DISPATCH_MAX_ROUNDS', { infer: true }); }
  /** How often the rider app should report its position (Phase 8). Advisory: the API serves it. */
  get trackingPingIntervalSeconds() { return this.config.get('TRACKING_PING_INTERVAL_SECONDS', { infer: true }); }
  /** Positions older than this are swept out of `rider_locations`. */
  get locationRetentionDays() { return this.config.get('LOCATION_RETENTION_DAYS', { infer: true }); }
  /** Secret behind signed report download tokens (derived, never used raw). */
  get trackingLinkSecret(): string { return this.config.get('TRACKING_LINK_SECRET', { infer: true }); }
  /** Hours a share link stays alive before it must be re-issued. */
  get shareLinkTtlHours() { return Number(process.env.TRACKING_SHARE_LINK_TTL_HOURS ?? 72); }
}
