/**
 * Service Worker for Birdy PWA
 *
 * Handles:
 * - Caching: network-first for pages, cache-first for hashed build assets, never /api/
 * - Web Push display (backend/services/push.js) and the home-screen badge
 * - Notification taps: mark read, open the page
 *
 * The build (vite.config.js, stampServiceWorker) replaces the two placeholders below, so every
 * build that changes the bundle produces a byte-different worker. The browser then installs it,
 * and activate deletes the previous build's cache.
 */

const BUILD_ID = '__BUILD_ID__';
const PRECACHE_ASSETS = [/* __PRECACHE_ASSETS__ */];

const CACHE_NAME = `birdy-${BUILD_ID}`;
const SHELL_URL = '/index.html';

// Install: cache the shell and this build's assets, then take over without waiting
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll([SHELL_URL, ...PRECACHE_ASSETS]))
      .catch((error) => console.warn('[Service Worker] Precache failed:', error))
      .then(() => self.skipWaiting())
  );
});

// Activate: delete every cache that isn't this build's, then control open pages
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(
        names.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // API calls and audio streams go straight to the network, uncached. A failure surfaces as a
  // real network error so the app can show it, never as a fake 200.
  if (url.pathname.startsWith('/api/')) return;

  // Page loads: network first so a new build shows up at once; cached shell when offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(SHELL_URL, copy));
          }
          return response;
        })
        .catch(() => caches.match(SHELL_URL).then((cached) => cached || Response.error()))
    );
    return;
  }

  // Hashed build assets never change under the same name: cache first
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      }))
    );
  }
  // Everything else (manifest, icons, the worker itself): default browser handling
});

// Message event - receive messages from the app
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Web Push (backend/services/push.js): { id, title, body, url, tag, unread }
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'Birdy', body: event.data ? event.data.text() : '' };
  }
  const shown = self.registration.showNotification(data.title || 'Birdy', {
    body: data.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: data.tag || undefined,
    data: { id: data.id || null, url: data.url || '/' },
  });
  // The home-screen icon's badge follows the unread count (Badging API, where supported)
  const badge = typeof data.unread === 'number' && self.navigator.setAppBadge
    ? (data.unread > 0 ? self.navigator.setAppBadge(data.unread) : self.navigator.clearAppBadge()).catch(() => {})
    : Promise.resolve();
  event.waitUntil(Promise.all([shown, badge]));
});

// Tapping a notification: mark it read, then open its page in Birdy (an open window if there is one)
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { id, url = '/' } = event.notification.data || {};
  const target = new URL(url, self.location.origin).href;

  const markRead = id
    ? fetch('/api/notifications/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [id] }),
      }).catch(() => {})
    : Promise.resolve();

  const open = self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const client = list.find((c) => new URL(c.url).origin === self.location.origin);
    if (client) {
      client.postMessage({ type: 'NAVIGATE', url });
      return client.focus();
    }
    return self.clients.openWindow ? self.clients.openWindow(target) : null;
  });

  event.waitUntil(Promise.all([markRead, open]));
});
