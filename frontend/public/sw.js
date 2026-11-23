/* eslint-disable no-undef */
/**
 * SERVICE WORKER — push notifications only.
 *
 * Deliberately not an offline cache. A dispatch app whose screens can be served stale
 * would show a rider an offer that has already been taken; the socket and the API are
 * the truth. This worker exists for one job: show a notification when the page is not
 * open, and open the right screen when it is tapped.
 */

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Traders Welfare Logistics',
    body: 'You have an update.',
    data: {},
  };

  if (event.data) {
    try {
      payload = { ...payload, ...event.data.json() };
    } catch {
      payload.body = event.data.text();
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/favicon-192.png',
      badge: '/favicon-48.png',
      // Collapses a re-sent offer for the same job instead of stacking two cards.
      tag: payload.tag || undefined,
      // An offer has a 45-second clock: silence it rather than buzz late.
      renotify: Boolean(payload.tag),
      requireInteraction: Boolean(payload.tag),
      data: payload.data || {},
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/app';

  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      // Reuse a tab that is already open rather than opening a second one — a rider
      // tapping an offer must arrive at the app they already have signed in.
      for (const client of clients) {
        if ('focus' in client) {
          await client.focus();
          if ('navigate' in client) {
            try {
              await client.navigate(url);
            } catch {
              /* cross-origin or already there */
            }
          }
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
