/**
 * ASKING THE PHONE TO WAKE UP FOR A JOB OFFER
 *
 * Three separate things have to happen, and they fail independently:
 *   1. the browser has to support service workers and push
 *   2. the person has to grant notification permission (a user gesture, verifiable)
 *   3. the server has to be configured with VAPID keys — the public one is fetched
 *
 * Each failure has its own sentence on screen, because "enable notifications" is
 * useless advice when the real cause is an iPhone that has not added the app to its
 * home screen, or a server with no keys.
 */

type PushKeyState = { enabled: boolean; publicKey: string | null; reason: string | null };

/** What this browser/device can do, independent of the server. */
export function pushSupport(): { supported: boolean; reason: string | null } {
  if (typeof window === 'undefined') return { supported: false, reason: 'Not a browser.' };
  if (!('serviceWorker' in navigator)) {
    return { supported: false, reason: 'This browser cannot show notifications. Update it, or use Chrome.' };
  }
  if (!('PushManager' in window) || !('Notification' in window)) {
    // The common case: an iPhone in a Safari tab. Installing to the home screen
    // switches web push on for iOS 16.4 and later.
    return {
      supported: false,
      reason: 'This browser does not support notifications. On an iPhone, add this site to your home screen first, then open it from there.',
    };
  }
  return { supported: true, reason: null };
}

/**
 * VAPID keys travel as base64url; `subscribe` wants raw bytes.
 *
 * The buffer is allocated explicitly so the result is an `ArrayBuffer`-backed view —
 * the DOM types reject a view over a possibly-shared buffer (a real mismatch between
 * TypeScript's `Uint8Array` and the `BufferSource` the API accepts).
 */
function base64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const normalised = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(normalised);
  const buffer = new ArrayBuffer(raw.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/** Registers the worker and returns it. Safe to call repeatedly. */
async function worker(): Promise<ServiceWorkerRegistration> {
  return navigator.serviceWorker.register('/sw.js', { scope: '/' });
}

export type EnableResult =
  | { ok: true; devices: number }
  | { ok: false; reason: string };

/**
 * Ask for permission, subscribe, and tell the API.
 *
 * Must be called from a click handler: browsers refuse a permission prompt that was
 * not triggered by a gesture, and that refusal is silent.
 */
export async function enablePush(input: {
  publicKey: string;
  post: (body: { endpoint: string; p256dh: string; auth: string }) => Promise<{ devices: number }>;
}): Promise<EnableResult> {
  const support = pushSupport();
  if (!support.supported) return { ok: false, reason: support.reason! };

  const permission = await Notification.requestPermission();
  if (permission === 'denied') {
    return {
      ok: false,
      reason: 'Notifications are blocked for this site. Allow them in the browser settings for this site, then try again.',
    };
  }
  if (permission !== 'granted') {
    return { ok: false, reason: 'Notifications were not allowed, so you will only hear about jobs while the app is open.' };
  }

  const registration = await worker();
  const existing = await registration.pushManager.getSubscription();
  const subscription =
    existing ??
    (await registration.pushManager.subscribe({
      // Every push must be encrypted: the payload passes through the browser vendor.
      userVisibleOnly: true,
      applicationServerKey: base64ToUint8Array(input.publicKey),
    }));

  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    return { ok: false, reason: 'The browser returned an incomplete subscription. Try again, or use another browser.' };
  }

  const result = await input.post({
    endpoint: json.endpoint,
    p256dh: json.keys.p256dh,
    auth: json.keys.auth,
  });
  return { ok: true, devices: result.devices };
}

/** Turn it off for this device, and tell the API to stop sending. */
export async function disablePush(del: (body: { endpoint: string }) => Promise<unknown>): Promise<boolean> {
  if (!('serviceWorker' in navigator)) return false;
  const registration = await navigator.serviceWorker.getRegistration('/');
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return false;
  const { endpoint } = subscription;
  await subscription.unsubscribe();
  await del({ endpoint });
  return true;
}

export async function currentSubscription(): Promise<PushSubscriptionJSON | null> {
  if (!('serviceWorker' in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration('/');
  const subscription = await registration?.pushManager.getSubscription();
  return subscription ? subscription.toJSON() : null;
}

export type { PushKeyState };
