/**
 * Service Worker — 観光スポットナビ PWA版
 * 静的リソースのキャッシュ + ネットワーク優先戦略
 */

const CACHE_NAME = 'tourist-navi-pwa-v1';
const STATIC_ASSETS = [
  './',
  './index.html',
  './index.css',
  './app.js',
  './modules/gps.js',
  './modules/spots.js',
  './modules/wiki.js',
  './modules/speech.js',
  './modules/storage.js',
  './manifest.json',
];

// インストール時に静的リソースをキャッシュ
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS);
    })
  );
  self.skipWaiting();
});

// アクティベーション時に古いキャッシュを削除
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      );
    })
  );
  self.clients.claim();
});

// フェッチ戦略: ネットワーク優先 → キャッシュフォールバック
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // API・地図タイルリクエストはネットワークのみ
  if (
    url.hostname.includes('overpass-api.de') ||
    url.hostname.includes('overpass.kumi.systems') ||
    url.hostname.includes('mail.ru') ||
    url.hostname.includes('wikipedia.org') ||
    url.hostname.includes('basemaps.cartocdn.com') ||
    url.hostname.includes('tile.openstreetmap.org') ||
    url.hostname.includes('cyberjapandata.gsi.go.jp')
  ) {
    event.respondWith(fetch(event.request));
    return;
  }

  // 静的リソース: ネットワーク優先 → キャッシュフォールバック
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.status === 200) {
          const responseClone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseClone);
          });
        }
        return response;
      })
      .catch(() => {
        return caches.match(event.request);
      })
  );
});
