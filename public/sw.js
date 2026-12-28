const SHELL_CACHE_NAME = 'motohorizon-shell-v3';
const MODEL_CACHE_NAME = 'motohorizon-models-v3';
const KEEP_CACHES = new Set([SHELL_CACHE_NAME, MODEL_CACHE_NAME]);

function isStaticImmutableAsset(url) {
  if (url.origin !== self.location.origin) return false;
  return (
    url.pathname.startsWith('/node_modules/.vite/deps/') ||
    url.pathname.startsWith('/src/assets/') ||
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/pwa-') ||
    url.pathname === '/icon.svg' ||
    url.pathname === '/apple-touch-icon.png' ||
    url.pathname === '/manifest.webmanifest'
  );
}

function isModelRequest(url) {
  return (
    url.origin === self.location.origin &&
    url.pathname.startsWith('/models/') &&
    url.pathname.endsWith('.glb')
  );
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !KEEP_CACHES.has(k)).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Cache-first for GLB models and immutable/versioned dependencies & assets to eliminate repeat proxy traffic.
  if (isModelRequest(url) || isStaticImmutableAsset(url)) {
    const cacheName = isModelRequest(url) ? MODEL_CACHE_NAME : SHELL_CACHE_NAME;
    event.respondWith(
      caches.open(cacheName).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) {
          return cached;
        }
        const response = await fetch(request);
        if (response && response.ok && response.status === 200) {
          cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      }),
    );
    return;
  }

  // Network-first for HTML/modules, falling back to last known good 200 OK shell copy if rate-limited (429) or offline.
  event.respondWith(
    caches.open(SHELL_CACHE_NAME).then(async (cache) => {
      try {
        const response = await fetch(request);
        if (response && response.ok && response.status === 200) {
          cache.put(request, response.clone()).catch(() => {});
          return response;
        }
        const cached = await cache.match(request);
        return cached || response;
      } catch {
        const cached = await cache.match(request);
        return cached || Response.error();
      }
    }),
  );
});
