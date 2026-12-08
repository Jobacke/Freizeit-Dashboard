const KC_CACHE_NAME = 'kurvenchronik-v1.8.2';
const KC_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/kurven.css',
  './js/kurven-charts.js',
  './js/kurven-3d.js',
  './js/kurven-coach.js',
  './js/kurven-import.js',
  './js/kurven-app.js',
  './data/kurven-dataset.json',
  './models/versys-1000-se.glb?v=5',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  'https://cdn.jsdelivr.net/npm/three@0.147.0/build/three.min.js',
  'https://cdn.jsdelivr.net/npm/three@0.147.0/examples/js/loaders/GLTFLoader.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(KC_CACHE_NAME).then((cache) => cache.addAll(KC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('kurvenchronik-') && k !== KC_CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const isThreeCdn = url.hostname === 'cdn.jsdelivr.net';
  if (url.origin !== self.location.origin && !isThreeCdn) return;

  if (url.pathname.includes('/__download_gpx__/')) {
    event.respondWith(
      caches.open('kurvenchronik-gpx-dl').then((cache) => cache.match(event.request)).then((resp) =>
        resp || new Response('GPX nicht gefunden', { status: 404 })
      )
    );
    return;
  }

  // Cache-First for immutable heavy assets (.glb 3D model & pinned Three.js CDN) -> instant iPhone load!
  const isImmutableHeavy = url.pathname.endsWith('.glb') || isThreeCdn;
  if (isImmutableHeavy) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request.url, {
          cache: 'default',
          credentials: isThreeCdn ? 'omit' : 'same-origin'
        }).then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(KC_CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        });
      })
    );
    return;
  }

  const isDataset = url.pathname.endsWith('kurven-dataset.json');
  event.respondWith(
    fetch(event.request.url, {
      cache: isDataset ? 'default' : 'no-cache',
      credentials: 'same-origin'
    })
      .then((response) => {
        if (response && response.status === 200) {
          const copy = response.clone();
          caches.open(KC_CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() =>
        caches.match(event.request, { ignoreSearch: true }).then((r) => {
          if (r) return r;
          if (event.request.mode === 'navigate') return caches.match('./index.html');
          return new Response('', { status: 503 });
        })
      )
  );
});
