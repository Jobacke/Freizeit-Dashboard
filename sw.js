const CACHE_NAME = 'freizeit-dashboard-v1.8.46';
const ASSETS = [
  './',
  './index.html',
  './version.json',
  './css/style.css',
  './css/chrono.css',
  './js/app.js',
  './js/chronograph.js',
  './js/stadionuhr.js',
  './manifest.webmanifest',
  './apple-touch-icon.png',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/freizeit-board.svg',
  './icons/aufgaben-board.svg',
  './icons/welt-board.svg',
  './icons/entdecker.svg',
  './icons/mopped.png',
  './icons/analytics.png',
  './icons/rennrad-chronik.png',
  './icons/apexroute.png',
  './icons/kurvenchronik.svg',
  './icons/personal-tv.png',
  './icons/smarthome.png',
  './icons/sonntags-kiosk.svg',
  './icons/custom-app.svg',
  './kurvenchronik/index.html',
  './kurvenchronik/manifest.webmanifest',
  './kurvenchronik/css/kurven.css',
  './kurvenchronik/js/kurven-charts.js',
  './kurvenchronik/js/kurven-3d.js',
  './kurvenchronik/js/kurven-coach.js',
  './kurvenchronik/js/kurven-import.js',
  './kurvenchronik/js/kurven-app.js',
  './kurvenchronik/data/kurven-dataset.json',
  './entdecker/index.html',
  './entdecker/manifest.json',
  './smarthome/index.html',
  './smarthome/manifest.json',
  './kiosk/index.html',
  './kiosk/manifest.webmanifest',
  './rennrad-chronik/index.html',
  './rennrad-chronik/manifest.json',
  './routing/index.html',
  './routing/manifest.webmanifest'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('freizeit-dashboard-') && k !== CACHE_NAME).map((k) => caches.delete(k)))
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
  if (url.origin !== self.location.origin) return;

  if (url.pathname.includes('/__download_gpx__/')) {
    event.respondWith(
      caches.open('kurvenchronik-gpx-dl').then((cache) => cache.match(event.request)).then((resp) =>
        resp || new Response('GPX nicht gefunden', { status: 404 })
      )
    );
    return;
  }

  const isDataset = url.pathname.endsWith('kurven-dataset.json');
  event.respondWith(
    fetch(event.request.url, { cache: isDataset ? 'default' : 'no-cache', credentials: 'same-origin' })
      .then((response) => {
        if (response && response.status === 200) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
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
