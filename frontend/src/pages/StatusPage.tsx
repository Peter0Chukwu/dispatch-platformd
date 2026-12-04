import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark';

/**
 * PUBLIC STATUS PAGE — /status
 *
 * Why this exists: when a rider cannot accept an order or a customer cannot book,
 * both of them assume the worst about the business. A page that says, in plain
 * language, "sending and tracking is working, live map is delayed" turns a support
 * call into a five-second glance.
 *
 * It reads the SAME `/api/v1/health` endpoint the platform itself trusts, so it
 * cannot be a decorative green tick that disagrees with reality: the endpoint
 * touches Postgres and Redis on every call.
 *
 * Two rules this page obeys:
 *  1. It never names a secret, a host, a key or an internal mode string. "Geoapify"
 *     and "Paystack" are vendor names a customer can already see on the marketing
 *     site; `GEOAPIFY`/`PAYMENTS_MODE` are internals and stay out.
 *  2. It never claims more than it knows. If the browser cannot reach the API at
 *     all, it says so — it does not keep showing the last good answer as if it
 *     were current. A status page that lies during an outage is worse than none.
 */

/** Same origin, no build-time variable: this page is served by the same host. */
const HEALTH_URL = '/api/v1/health';

type HealthResponse = {
  status?: 'ok' | 'degraded';
  version?: string;
  environment?: string;
  integrations?: {
    payments?: string;
    maps?: string;
    sms?: string;
    email?: string;
    voice?: string;
    storage?: string;
    push?: string;
  };
  checks?: {
    database?: { ok?: boolean; latencyMs?: number };
    redis?: { ok?: boolean; latencyMs?: number };
  };
  uptimeSeconds?: number;
  timestamp?: string;
};

type ServiceState = 'up' | 'degraded' | 'down' | 'off';

type Row = {
  name: string;
  detail: string;
  state: ServiceState;
  /** Shown to the right of the name — a sliver of evidence, not a guess. */
  note?: string;
};

const STATE_STYLE: Record<ServiceState, { dot: string; label: string; text: string }> = {
  up: { dot: 'bg-accent-400', label: 'Working', text: 'text-accent-300' },
  degraded: { dot: 'bg-warning-400', label: 'Slower than usual', text: 'text-warning-300' },
  down: { dot: 'bg-danger-400', label: 'Not working', text: 'text-danger-300' },
  off: { dot: 'bg-brand-500', label: 'Not switched on', text: 'text-brand-300' },
};

function humanAge(seconds: number): string {
  if (seconds < 90) return `${Math.max(1, Math.round(seconds))} seconds`;
  if (seconds < 5400) return `${Math.round(seconds / 60)} minutes`;
  if (seconds < 172800) return `${Math.round(seconds / 3600)} hours`;
  return `${Math.round(seconds / 86400)} days`;
}

/**
 * Turn the API's internal mode strings into sentences.
 *
 * The mapping is deliberately conservative: anything we do not recognise reports
 * "not switched on" rather than "working", because an unrecognised value means
 * somebody changed the config and nobody has verified the result.
 */
function buildRows(health: HealthResponse): Row[] {
  const i = health.integrations ?? {};
  const db = health.checks?.database;
  const redis = health.checks?.redis;

  const maps = i.maps === 'GEOAPIFY' || i.maps === 'GOOGLE';
  const storageDurable = i.storage === 'S3';

  return [
    {
      name: 'Sending and tracking parcels',
      detail: 'Booking a delivery, seeing where it is, and the rider updates behind it.',
      state: db?.ok ? 'up' : 'down',
      note: db?.ok && typeof db.latencyMs === 'number' ? `${db.latencyMs} ms` : undefined,
    },
    {
      name: 'Live rider positions',
      detail: 'The moving dot on the map, and offers reaching a rider the moment they arrive.',
      state: redis?.ok ? 'up' : 'degraded',
      note: redis?.ok && typeof redis.latencyMs === 'number' ? `${redis.latencyMs} ms` : undefined,
    },
    {
      name: 'Address search and maps',
      detail: 'Finding a pickup or drop-off by typing a place rather than dragging a pin.',
      state: maps ? 'up' : 'degraded',
      note: maps ? undefined : 'Falling back to the map you pan by hand',
    },
    {
      name: 'Text messages',
      detail: 'Sign-in codes and delivery alerts sent to a phone.',
      state: i.sms === 'TERMII' ? 'up' : 'off',
      note: i.sms === 'TERMII' ? undefined : 'Codes arrive by email instead',
    },
    {
      name: 'Email',
      detail: 'Receipts, delivery notifications and account messages.',
      state: i.email === 'RESEND' ? 'up' : 'off',
    },
    {
      name: 'Photo and document uploads',
      detail: 'Parcel photos at pickup, signatures at delivery, rider licences.',
      state: storageDurable ? 'up' : 'degraded',
      note: storageDurable ? undefined : 'Uploads are kept on the server and may not survive a restart',
    },
    {
      name: 'Phone alerts (push)',
      detail: 'The notification that reaches you when the app is closed.',
      state: i.push === 'WEB_PUSH' ? 'up' : 'off',
      note: i.push === 'WEB_PUSH' ? undefined : 'The app still updates while it is open',
    },
    {
      name: 'Card payments',
      detail: 'Paying online with a card instead of on delivery.',
      state: i.payments === 'LIVE' ? 'up' : 'off',
      note: i.payments === 'LIVE' ? undefined : 'Pay on delivery is available',
    },
  ];
}

/** What the big card says, and in what colour. */
function verdict(rows: Row[], reachable: boolean) {
  if (!reachable) {
    return {
      tone: 'danger' as const,
      title: 'We cannot reach our servers right now',
      body: 'Your browser is not getting an answer from the platform. If you were in the middle of a booking, wait a moment and try again — nothing is lost.',
    };
  }
  const broken = rows.filter((r) => r.state === 'down');
  const slow = rows.filter((r) => r.state === 'degraded');
  if (broken.length > 0) {
    return {
      tone: 'danger' as const,
      title: 'Some of the platform is down',
      body: `Working on it. Affected: ${broken.map((r) => r.name.toLowerCase()).join(', ')}.`,
    };
  }
  if (slow.length > 0) {
    return {
      tone: 'warning' as const,
      title: 'Running, but not at full strength',
      body: `You can still book and track. Reduced: ${slow.map((r) => r.name.toLowerCase()).join(', ')}.`,
    };
  }
  return {
    tone: 'ok' as const,
    title: 'Everything is working',
    body: 'Booking, tracking, rider positions and notifications are all responding normally.',
  };
}

const TONE_STYLE = {
  ok: { card: 'border-accent-700/50 bg-accent-900/20', title: 'text-accent-200', dot: 'bg-accent-400' },
  // Only shades that exist in the palette: warning and danger stop at 700, so a
  // `warning-900` class would silently generate nothing and the card would come
  // out unstyled instead of amber.
  warning: { card: 'border-warning-700/60 bg-warning-700/10', title: 'text-warning-200', dot: 'bg-warning-400' },
  danger: { card: 'border-danger-700/60 bg-danger-700/10', title: 'text-danger-200', dot: 'bg-danger-400' },
} as const;

export default function StatusPage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [reachable, setReachable] = useState(true);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    try {
      const res = await fetch(HEALTH_URL, { headers: { Accept: 'application/json' }, cache: 'no-store' });
      // A 5xx or a proxy error page is not an answer we can read; treat the body
      // as unusable rather than inventing a state from it.
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as HealthResponse;
      setHealth(body);
      setReachable(true);
    } catch {
      setReachable(false);
    } finally {
      setCheckedAt(new Date());
    }
  }, []);

  useEffect(() => {
    void load();
    const tick = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(tick);
  }, [load]);

  // A second timer only so "checked 12 seconds ago" moves without re-fetching.
  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 5_000);
    return () => window.clearInterval(tick);
  }, []);

  useEffect(() => {
    document.title = 'System status · Traders Welfare Logistics';
  }, []);

  const rows = useMemo(() => (health ? buildRows(health) : []), [health]);
  const v = verdict(rows, reachable);
  const tone = TONE_STYLE[v.tone];

  const ageSeconds = checkedAt ? Math.max(0, (now - checkedAt.getTime()) / 1000) : null;

  return (
    <div className="min-h-screen bg-brand-950 text-white">
      <header className="border-b border-brand-900/80">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-5 py-4">
          <Link to="/" className="flex items-center gap-3">
            <BrandMark size="sm" />
            <span className="text-sm font-semibold text-white">Traders Welfare Logistics</span>
          </Link>
          <Link to="/" className="text-xs text-brand-300 transition-colors hover:text-white">
            Back to the site
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-5 py-10 sm:py-14">
        <p className="text-xs font-semibold uppercase tracking-wider text-brand-400">System status</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Is the platform working right now?
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-brand-300">
          This page asks the live system every minute — it is not a summary somebody typed. If a part of the
          platform is not answering, you will see it here within about a minute.
        </p>

        {/* verdict */}
        <section
          aria-live="polite"
          role="status"
          className={`mt-7 rounded-2xl border p-5 sm:p-6 ${tone.card}`}
        >
          <div className="flex items-start gap-3">
            <span className={`mt-1.5 h-2.5 w-2.5 flex-none rounded-full ${tone.dot}`} aria-hidden="true" />
            <div>
              <h2 className={`text-lg font-semibold ${tone.title}`}>
                {checkedAt === null ? 'Checking…' : v.title}
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-brand-200">
                {checkedAt === null ? 'Asking the platform for its current state.' : v.body}
              </p>
            </div>
          </div>
        </section>

        {/* per-service detail */}
        <section className="mt-8 overflow-hidden rounded-2xl border border-brand-900/80 bg-brand-900/20">
          <table className="w-full text-left">
            <caption className="sr-only">Current state of each part of the platform</caption>
            <thead>
              <tr className="border-b border-brand-900/80 text-[11px] uppercase tracking-wider text-brand-400">
                <th scope="col" className="px-4 py-3 font-semibold sm:px-5">Part of the platform</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold sm:px-5">State</th>
              </tr>
            </thead>
            <tbody>
              {checkedAt === null &&
                Array.from({ length: 4 }).map((_, n) => (
                  <tr key={`skeleton-${n}`} className="border-b border-brand-900/60 last:border-0">
                    <td className="px-4 py-4 sm:px-5">
                      <div className="h-3 w-40 animate-pulse rounded bg-brand-800" />
                      <div className="mt-2 h-2.5 w-56 animate-pulse rounded bg-brand-800/70" />
                    </td>
                    <td className="px-4 py-4 text-right sm:px-5">
                      <div className="ml-auto h-3 w-16 animate-pulse rounded bg-brand-800" />
                    </td>
                  </tr>
                ))}

              {rows.map((row) => {
                const style = STATE_STYLE[row.state];
                return (
                  <tr key={row.name} className="border-b border-brand-900/60 last:border-0">
                    <td className="px-4 py-4 align-top sm:px-5">
                      <p className="text-sm font-medium text-white">{row.name}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-brand-400">{row.detail}</p>
                      {row.note && <p className="mt-1 text-xs text-brand-300">{row.note}</p>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 text-right align-top sm:px-5">
                      <span className="inline-flex items-center gap-2">
                        <span className={`h-2 w-2 rounded-full ${style.dot}`} aria-hidden="true" />
                        <span className={`text-xs font-semibold ${style.text}`}>{style.label}</span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        {/* provenance */}
        <div className="mt-5 flex flex-col gap-1 text-xs text-brand-400">
          <p>
            {checkedAt
              ? `Last checked ${ageSeconds !== null && ageSeconds < 60 ? `${Math.max(1, Math.round(ageSeconds))} seconds` : `${Math.round((ageSeconds ?? 0) / 60)} minutes`} ago · checks again every minute.`
              : 'Checking the platform…'}
          </p>
          {health?.uptimeSeconds !== undefined && (
            <p>
              The server has been running for {humanAge(health.uptimeSeconds)} without a restart.
              {health.version ? ` Version ${health.version}.` : ''}
            </p>
          )}
          <p className="mt-2">
            Something wrong that this page does not show? Tell whoever sent you here — reports of a broken
            screen are how problems get found.
          </p>
        </div>

        <nav className="mt-8 flex flex-wrap gap-x-5 gap-y-2 border-t border-brand-900/80 pt-6 text-xs text-brand-300">
          <Link to="/" className="transition-colors hover:text-white">Home</Link>
          <Link to="/login?portal=customer" className="transition-colors hover:text-white">Customer sign in</Link>
          <Link to="/login?portal=rider" className="transition-colors hover:text-white">Rider sign in</Link>
          <button
            type="button"
            onClick={() => void load()}
            className="transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-400"
          >
            Check again now
          </button>
        </nav>
      </main>
    </div>
  );
}
