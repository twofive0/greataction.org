const CACHE_NAME = 'weather-app-v2';
const urlsToCache = [
  '/weather.html',
  '/manifest.json',
  '/weather-icon.svg',
  '/weather-icon-192.png',
  '/weather-icon-512.png',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(urlsToCache))
  );
});

self.addEventListener('fetch', (event) => {
  event.respondWith(
    caches.match(event.request)
      .then((response) => {
        if (response) {
          return response;
        }
        return fetch(event.request);
      })
  );
});

// Remove caches from earlier versions so the updated page is served.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) => Promise.all(
      names
        .filter((name) => name.startsWith('weather-app-') && name !== CACHE_NAME)
        .map((name) => caches.delete(name))
    ))
  );
});
