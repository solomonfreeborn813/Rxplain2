/* Rxplain service worker. Bump VERSION on every release to refresh caches. */
const VERSION = 'v1';
const SHELL = 'rxplain-shell-' + VERSION;
const PAGES = 'rxplain-pages-' + VERSION;
const API = 'rxplain-api-' + VERSION;
const ASSETS = 'rxplain-assets-' + VERSION;
const KEEP = [SHELL, PAGES, API, ASSETS];

const PRECACHE = [
  './', 'index.html', 'offline.html', 'pwa.js', 'site.webmanifest',
  'icon-192.png', 'icon-512.png', 'icon-maskable-512.png',
  'apple-touch-icon.png', 'favicon-32x32.png', 'favicon-16x16.png'
];
const API_HOSTS = ['api.fda.gov', 'rxnav.nlm.nih.gov'];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];
const MAX_API_ENTRIES = 60;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    // Cache each file on its own so one missing icon cannot abort the install.
    await Promise.all(PRECACHE.map(async (url) => {
      try { await cache.add(new Request(url, { cache: 'reload' })); } catch (e) { /* optional file */ }
    }));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith('rxplain-') && !KEEP.includes(n)).map((n) => caches.delete(n)));
    if (self.registration.navigationPreload) { try { await self.registration.navigationPreload.enable(); } catch (e) {} }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

async function networkFirst(request, cacheName, timeoutMs) {
  const cache = await caches.open(cacheName);
  try {
    const ctrl = new AbortController();
    const timer = timeoutMs ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    const response = await fetch(request, { signal: ctrl.signal });
    if (timer) clearTimeout(timer);
    if (response && response.ok) {
      cache.put(request, response.clone()).then(() => cacheName === API && trim(API, MAX_API_ENTRIES));
    }
    return response;
  } catch (err) {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw err;
  }
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const refresh = fetch(request).then((response) => {
    if (response && (response.ok || response.type === 'opaque')) cache.put(request, response.clone());
    return response;
  }).catch(() => null);
  return cached || (await refresh) || Response.error();
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return; // AI summary POSTs always go straight to the network
  const url = new URL(request.url);

  // Page navigations: network first, then cached page, then offline page.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const preload = await event.preloadResponse;
        if (preload) return preload;
        const response = await fetch(request);
        const cache = await caches.open(PAGES);
        if (response.ok) cache.put(request, response.clone());
        return response;
      } catch (err) {
        const shell = await caches.open(SHELL);
        return (await (await caches.open(PAGES)).match(request))
          || (await shell.match('index.html'))
          || (await shell.match('./'))
          || (await shell.match('offline.html'))
          || Response.error();
      }
    })());
    return;
  }

  // Drug label and spelling APIs: network first so data stays current; cached copy when offline.
  if (API_HOSTS.includes(url.hostname)) {
    event.respondWith(networkFirst(request, API, 8000));
    return;
  }

  // Web fonts: cache forever-ish, refresh in the background.
  if (FONT_HOSTS.includes(url.hostname)) {
    event.respondWith(staleWhileRevalidate(request, ASSETS));
    return;
  }

  // Same-origin static files: serve fast from cache, refresh in the background.
  if (url.origin === self.location.origin) {
    event.respondWith(staleWhileRevalidate(request, SHELL));
  }
});

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = { body: event.data && event.data.text() }; }
  event.waitUntil(self.registration.showNotification(data.title || 'Rxplain', {
    body: data.body || '', icon: 'icon-192.png', badge: 'favicon-32x32.png', data: { url: data.url || './' }
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || './';
  event.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) { if ('focus' in c) { await c.focus(); return; } }
    await self.clients.openWindow(target);
  })());
});
