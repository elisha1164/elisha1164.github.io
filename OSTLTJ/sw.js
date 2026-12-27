/* v2.0.1 - 升版快取（ostltj-shell-v2 / ostltj-data-v2）以同步 3 欄翻譯 CSV 與 data-loader.js 更新 */

const CACHE_PREFIX = 'ostltj-';
const CACHE_NAME = 'ostltj-shell-v2';
const DATA_CACHE_NAME = 'ostltj-data-v2';
const NETWORK_FIRST_TIMEOUT_MS = 1200;

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './og-image.png',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png',
  './icon-512-maskable.png',
  './css/styles.css',
  './css/components.css',
  './css/modals.css',
  './js/app.js',
  './js/modals.js',
  './js/notes-backup.js',
  './js/storage.js',
  './js/date-utils.js',
  './js/csv.js',
  './js/data-loader.js',
  './js/scripture.js',
  './js/tts.js',
  './js/tour.js',
  './js/ui.js',
  './js/sw-register.js',
  './bible_metadata.csv',
  './bible_reading_plan_videos.csv'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const shellCache = await caches.open(CACHE_NAME);
      await shellCache.addAll(CORE_ASSETS);
      try {
        const dataCache = await caches.open(DATA_CACHE_NAME);
        await dataCache.addAll([
          './bible_reading_plan_translated.csv',
          '../cuv2010.json'
        ]);
      } catch {
        // 離線重試或大檔暫時失敗時不阻斷主殼安裝
      }
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME && k !== DATA_CACHE_NAME)
          .map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

async function networkFirstIn(bucketName, request) {
  const cache = await caches.open(bucketName);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached && self.navigator && self.navigator.onLine === false) {
    return cached;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NETWORK_FIRST_TIMEOUT_MS);
  try {
    const fresh = await fetch(request, { signal: controller.signal });
    if (fresh && fresh.ok) {
      cache.put(request, fresh.clone());
      return fresh;
    }
    if (cached) return cached;
    return fresh;
  } catch {
    if (cached) return cached;
    return Response.error();
  } finally {
    clearTimeout(timer);
  }
}

async function cacheFirstIn(bucketName, request) {
  const cache = await caches.open(bucketName);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) return cached;
  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok) {
      cache.put(request, fresh.clone());
    }
    return fresh;
  } catch {
    return Response.error();
  }
}

async function appShellCacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const scopeUrl = new URL(self.registration.scope);
  const reqUrl = new URL(request.url);
  const inScope = reqUrl.pathname.startsWith(scopeUrl.pathname);

  const cached =
    (await cache.match(request, { ignoreSearch: true })) ||
    (request.mode === 'navigate' && inScope ? await cache.match('./index.html') : null);
  if (cached) return cached;

  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok && request.mode !== 'navigate' && inScope) {
      cache.put(request, fresh.clone());
    }
    return fresh;
  } catch {
    if (request.mode === 'navigate' && inScope) {
      const shell = await cache.match('./index.html');
      if (shell) return shell;
    }
    return Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (
    url.pathname.endsWith('/bible_metadata.csv') ||
    url.pathname.endsWith('/bible_reading_plan_videos.csv')
  ) {
    event.respondWith(networkFirstIn(CACHE_NAME, request));
    return;
  }

  if (url.pathname.endsWith('/bible_reading_plan_translated.csv')) {
    event.respondWith(networkFirstIn(DATA_CACHE_NAME, request));
    return;
  }

  if (url.pathname.endsWith('.json')) {
    event.respondWith(cacheFirstIn(DATA_CACHE_NAME, request));
    return;
  }

  event.respondWith(appShellCacheFirst(request));
});
