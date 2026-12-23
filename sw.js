/* Samvatsara V5.3 — Offline-First Service Worker */
const CACHE_NAME = 'samvatsara-v5.3-static-1';
const RUNTIME_CACHE = 'samvatsara-v5.3-runtime-1';

const APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './src/main.js',
  './src/lib/constants.js',
  './src/lib/cities.js',
  './src/lib/timezone.js',
  './src/lib/location.js',
  './src/lib/panchanga.js',
  './src/lib/clock.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon.png',
];

const EXTERNAL_CACHEABLE_HOSTS = new Set([
  'cdn.jsdelivr.net',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
]);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(APP_SHELL);
      // Opportunistically cache local vendored Astronomy Engine if present.
      try {
        const res = await fetch('./vendor/astronomy.browser.min.js');
        if (res.ok) await cache.put('./vendor/astronomy.browser.min.js', res);
      } catch {
        // Optional when CDN fallback is used.
      }
    }),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== RUNTIME_CACHE)
          .map((k) => caches.delete(k)),
      ),
    ),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never cache live reverse-geocoding lookups.
  if (url.hostname === 'nominatim.openstreetmap.org') {
    return;
  }

  // Same-origin app shell: cache-first with background refresh for instant offline startup.
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request, { ignoreSearch: request.mode === 'navigate' }).then((cached) => {
        const networkFetch = fetch(request)
          .then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return res;
          })
          .catch(() => cached || caches.match('./index.html'));
        return cached || networkFetch;
      }),
    );
    return;
  }

  // External Astronomy Engine CDN & Google Fonts: cache-first so they work offline after first load.
  if (EXTERNAL_CACHEABLE_HOSTS.has(url.hostname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request)
          .then((res) => {
            if (res && (res.ok || res.type === 'opaque')) {
              const copy = res.clone();
              caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy));
            }
            return res;
          })
          .catch(() => cached);
      }),
    );
  }
});
