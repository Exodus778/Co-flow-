/**
 * CoFlow service worker, the room when the network is not there.
 *
 * The app is a single bundle and a stylesheet plus four fonts, which makes an
 * offline shell unusually cheap. The strategy follows the app's own promises:
 *
 *   build.json      network only. It is the truth about which build is current,
 *                   and a cached answer would defeat the staleness guard.
 *   navigations     network first, falling back to the cached document.
 *   app.js          network first, falling back to the last good copy, so a
 *                   deploy still lands on the next load.
 *   css, fonts,     cache first. They change rarely and never matter enough to
 *   icons, images   wait for a round trip.
 *
 * The cache name carries the build stamp, so an install never mixes two builds
 * and activation drops everything belonging to the previous one.
 */

const BUILD = new URL(self.location.href).searchParams.get('b') || 'dev';
const CACHE = `coflow-${BUILD}`;
const MAX_AGE_FALLBACK = '/';

const STATIC = /\.(?:css|woff2|png|svg|webmanifest)$/;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(['/assets/app.css', '/manifest.webmanifest']))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

/** Network first, cache as the parachute. */
async function networkFirst(request, cacheKey) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok) cache.put(cacheKey ?? request, response.clone());
    return response;
  } catch (error) {
    const cached = await cache.match(cacheKey ?? request);
    if (cached) return cached;
    throw error;
  }
}

/** Cache first, network to fill it. */
async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok) cache.put(request, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/build.json') return; // always the live answer

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, MAX_AGE_FALLBACK));
    return;
  }

  if (url.pathname.startsWith('/assets/') && url.pathname.endsWith('.js')) {
    event.respondWith(networkFirst(request));
    return;
  }

  if (STATIC.test(url.pathname) || url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(request).catch(() => caches.match(request)));
  }
});
