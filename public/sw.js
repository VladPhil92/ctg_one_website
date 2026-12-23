/*
 * CTG One service worker — deliberately minimal.
 *
 * Its ONLY job is to show a friendly offline page when a page navigation fails
 * because there is no network. It never stores API responses, sessions,
 * dashboard pages, wallet or any other financial/personal data: every request
 * goes straight to the network, and only the static offline page and brand
 * icons are cached.
 */
const CACHE = 'ctgone-offline-v2';
const OFFLINE_URL = '/offline.html';
const PRECACHE = [OFFLINE_URL, '/icons/icon-192.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Static brand assets used by the offline page itself.
  if (PRECACHE.includes(url.pathname) && request.mode !== 'navigate') {
    event.respondWith(caches.match(request).then((cached) => cached || fetch(request)));
    return;
  }

  if (request.mode !== 'navigate') return;
  event.respondWith(
    fetch(request).catch(() => caches.match(OFFLINE_URL).then((cached) => cached || Response.error())),
  );
});
