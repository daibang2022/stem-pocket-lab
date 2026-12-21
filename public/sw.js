/* STEM Pocket Lab service worker (hand-written, no build-time tooling).
 *
 * - Navigation (index.html): network-first → a new deploy is live immediately; offline falls back to cache.
 * - Hashed build assets (/assets/*): cache-first (content-addressed, never change).
 * - ONNX runtime glue (/ort/*.mjs, VERSION.txt): cache-first, keyed by the ORT version in the script URL.
 * - Icons / manifest / misc: stale-while-revalidate.
 * - ONNX models (/models/*) and runtime WASM binaries (/ort/*.wasm): intentionally NOT handled here.
 *   The app fetches those itself with byte progress and stores them in the Cache API
 *   ("Lưu model & runtime để dùng offline"). Piping tens of megabytes through a fetch
 *   handler is slower and fails in some embedded browsers.
 * - This worker only ever deletes caches it owns (prefix "spl-sw-"), never the app's own stores.
 */
const VERSION_PARAM = new URL(self.location.href).searchParams.get('v') || '0';
const SHELL_CACHE = 'spl-sw-shell-v1';
const ORT_CACHE = `spl-sw-ort-${VERSION_PARAM}`;
const OWN_PREFIX = 'spl-sw-';
// Stores from earlier builds; the app now owns "spl-models-v1" / "spl-runtime-v1".
const LEGACY_CACHE = /^spl-(shell|ort-wasm)-/;
const SCOPE_PATH = new URL(self.registration.scope).pathname;

self.addEventListener('install', (event) => {
  event.waitUntil(precacheShell());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(removeStaleCaches().then(() => self.clients.claim()));
});

// A new version waits until the page confirms ("Làm mới" banner) before taking over.
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE_PATH)) return;
  const path = url.pathname.slice(SCOPE_PATH.length - 1);
  if (path.startsWith('/models/')) return;
  if (path.startsWith('/ort/') && path.endsWith('.wasm')) return;
  if (request.mode === 'navigate') return event.respondWith(guarded(networkFirstDocument)(request, SHELL_CACHE));
  if (path.startsWith('/assets/')) return event.respondWith(guarded(cacheFirst)(request, SHELL_CACHE));
  if (path.startsWith('/ort/')) return event.respondWith(guarded(cacheFirst)(request, ORT_CACHE));
  return event.respondWith(guarded(staleWhileRevalidate)(request, SHELL_CACHE));
});

async function precacheShell() {
  const cache = await caches.open(SHELL_CACHE);
  const urls = ['./', './index.html', './manifest.webmanifest', './favicon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png'];
  await Promise.all(urls.map((url) => cache.add(new Request(url, { cache: 'reload' })).catch(() => undefined)));
}

async function removeStaleCaches() {
  const keys = await caches.keys();
  const stale = keys.filter((key) => (key.startsWith(OWN_PREFIX) && key !== SHELL_CACHE && key !== ORT_CACHE) || LEGACY_CACHE.test(key));
  await Promise.all(stale.map((key) => caches.delete(key)));
}

// A caching problem must never turn into a failed request — fall back to the network.
function guarded(strategy) {
  return async (request, cacheName) => {
    try {
      return await strategy(request, cacheName);
    } catch {
      return fetch(request);
    }
  };
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone()).catch(() => undefined);
  return response;
}

async function networkFirstDocument(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put('./index.html', response.clone()).catch(() => undefined);
    return response;
  } catch {
    return (await cache.match('./index.html')) || Response.error();
  }
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone()).catch(() => undefined);
      return response;
    })
    .catch(() => undefined);
  return hit || (await network) || Response.error();
}
