// Retired root service worker.
// The weather app used to register /sw.js with scope "/". Each app now has its
// own service worker inside its folder (/weather/sw.js, /news/sw.js). Browsers
// that still have the old worker fetch this file on their next update check;
// it clears the old caches, unregisters itself and reloads open pages.
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith('weather-app-')).map((name) => caches.delete(name)));
    await self.registration.unregister();
    const clients = await self.clients.matchAll({ type: 'window' });
    clients.forEach((client) => client.navigate(client.url));
  })());
});
