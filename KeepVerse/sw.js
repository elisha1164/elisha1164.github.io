/* v1.5.8 - KeepVerse 離線 PWA Service Worker（activate 清理快取加上 keepverse- 前綴過濾防誤刪同網域他專案快取，升版主快取至 keepverse-v33） */

const CACHE_PREFIX = 'keepverse-';
const CACHE_NAME = 'keepverse-v33';
const BIBLE_CACHE_NAME = 'keepverse-bibles-v3';
const NETWORK_FIRST_TIMEOUT_MS = 1200;
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './og-image.png',
  './translations.json',
  './css/style.css',
  './js/app.js',
  './js/bible.js',
  './js/decks.js',
  './js/diff.js',
  './js/storage.js',
  './js/zhuyin.js',
  './js/zhuyin-data.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './decks/index.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(CORE_ASSETS);
      try {
        const res = await fetch('./decks/index.json');
        if (res.ok) {
          const deckFiles = await res.json();
          if (Array.isArray(deckFiles)) {
            await cache.addAll(deckFiles.map((f) => `./decks/${f}`));
          }
        }
      } catch {
        // Ignore if index fetch fails during offline install retry
      }
      try {
        const trRes = await fetch('./translations.json');
        if (trRes.ok) {
          const translations = await trRes.json();
          const defaultPath = Array.isArray(translations) ? translations[0]?.path : '';
          if (typeof defaultPath === 'string' && defaultPath) {
            const bibleCache = await caches.open(BIBLE_CACHE_NAME);
            await bibleCache.add(defaultPath);
          }
        }
      } catch {
        // Ignore if default translation prefetch fails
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
          .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME && k !== BIBLE_CACHE_NAME)
          .map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), NETWORK_FIRST_TIMEOUT_MS);
    try {
      const fresh = await fetch(request, { signal: controller.signal });
      if (fresh && fresh.ok) {
        cache.put(request, fresh.clone());
        return fresh;
      }
      return cached;
    } catch {
      return cached;
    } finally {
      clearTimeout(timer);
    }
  }
  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok) {
      cache.put(request, fresh.clone());
    }
    return fresh;
  } catch {
    throw new Error('Network and cache miss');
  }
}

async function cacheFirstIn(cacheName, request) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const fresh = await fetch(request);
  if (fresh && fresh.ok) {
    cache.put(request, fresh.clone());
  }
  return fresh;
}

function cacheFirst(request) {
  return cacheFirstIn(CACHE_NAME, request);
}

function bibleCacheFirst(request) {
  return cacheFirstIn(BIBLE_CACHE_NAME, request);
}

async function appShellCacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached =
    (await cache.match(request)) ||
    (request.mode === 'navigate' ? await cache.match('./index.html') : null);
  if (cached) return cached;
  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok && request.mode !== 'navigate') {
      cache.put(request, fresh.clone());
    }
    return fresh;
  } catch {
    if (request.mode === 'navigate') {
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

  if (url.pathname.includes('/decks/') || url.pathname.endsWith('/translations.json')) {
    event.respondWith(networkFirst(request));
    return;
  }

  if (url.pathname.endsWith('.json')) {
    event.respondWith(bibleCacheFirst(request));
    return;
  }

  if (
    url.pathname.includes('/icons/') ||
    url.pathname.endsWith('/og-image.png')
  ) {
    event.respondWith(cacheFirst(request));
    return;
  }

  event.respondWith(appShellCacheFirst(request));
});
