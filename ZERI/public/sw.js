/* Zëri Qytetarëve — service worker.
 *
 * Deliberately small and conservative for a civic platform:
 *  - never touches /api/, Firebase, Google or any cross-origin request (reports,
 *    Track ID lookups, auth and payments must always hit the network);
 *  - navigations are network-first, with a static offline page as the fallback;
 *  - hashed /assets/ bundles are immutable cache-first and purged on each deploy
 *    because VERSION is stamped with the build SHA by vite.config.ts;
 *  - unhashed root icons/images/fonts use stale-while-revalidate so updates propagate.
 */
const VERSION = 'zeri-v4';
const SHELL = `${VERSION}-shell`;
const STATIC = `${VERSION}-static`;
const OFFLINE_URL = '/offline.html';
const OFFLINE_JS_URL = '/offline.js';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL).then((cache) => cache.addAll([OFFLINE_URL, OFFLINE_JS_URL, '/icon-192.png'])).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/sw.js' || url.pathname === '/version.json') return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(async () => {
        const cached = await caches.match(OFFLINE_URL);
        return (
          cached ||
          new Response('Jeni jashtë linje. Kontrolloni lidhjen me internetin dhe provoni përsëri.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          })
        );
      })
    );
    return;
  }

  if (url.pathname === OFFLINE_JS_URL) {
    event.respondWith(
      caches.match(req).then((cached) => cached || fetch(req))
    );
    return;
  }

  const isHashedAsset = url.pathname.startsWith('/assets/');
  const isRootStatic = /\.(?:png|jpg|jpeg|svg|webp|woff2?|ico)$/i.test(url.pathname);
  if (!isHashedAsset && !isRootStatic) return;

  if (isHashedAsset) {
    event.respondWith(
      caches.open(STATIC).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok && res.type === 'basic') cache.put(req, res.clone());
        return res;
      })
    );
    return;
  }

  // Unhashed root assets (/favicon.png, /cover.jpg, /logo-mark.png, /icon-*.png):
  // stale-while-revalidate so returning users see updated branding without hard-clearing cache.
  event.respondWith(
    caches.open(STATIC).then(async (cache) => {
      const hit = await cache.match(req);
      const networkFetch = fetch(req)
        .then((res) => {
          if (res.ok && res.type === 'basic') cache.put(req, res.clone());
          return res;
        })
        .catch(() => null);
      if (hit) {
        event.waitUntil(networkFetch);
        return hit;
      }
      const fresh = await networkFetch;
      return fresh || new Response('', { status: 504 });
    })
  );
});
