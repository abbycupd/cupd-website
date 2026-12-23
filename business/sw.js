/* Cupd. Business service worker.
   Caches the app SHELL only (pages, styles, scripts, icons) so the scanner
   and dashboard open quickly and can say clearly when they're offline.
   It never caches backend responses or customer data: requests to other
   origins (Supabase) and to /__dev/ pass straight through untouched, and
   nothing is queued for later. No offline stamps, ever. */
var VERSION = 'cupd-business-shell-v1';
var SHELL = [
  '/business/offline/',
  '/business/scan/',
  '/business/assets/scan/scanner.css',
  '/business/assets/scan/scanner.js',
  '/business/assets/scan/scan-worker.js',
  '/business/assets/vendor/jsQR.js',
  '/business/assets/config.js',
  '/business/assets/service/fixtures-seed.js',
  '/business/assets/service/fixtures.js',
  '/business/assets/service/supabase-adapter.js',
  '/business/assets/service/service.js',
  '/business/assets/pwa.js',
  '/business/assets/app/app.css',
  '/business/assets/icons/icon-192.png',
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  var url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;        // backend calls: never touched
  if (url.pathname.indexOf('/business/') !== 0 || url.pathname.indexOf('/__dev/') === 0) return;
  // Network first, so updates show at once; the cached shell is only a fallback.
  e.respondWith(fetch(req).then(function (res) {
    if (res.ok && SHELL.indexOf(url.pathname) !== -1) {
      var copy = res.clone();
      caches.open(VERSION).then(function (c) { c.put(url.pathname, copy); });
    }
    return res;
  }).catch(function () {
    return caches.match(url.pathname).then(function (hit) {
      if (hit) return hit;
      if (req.mode === 'navigate') return caches.match('/business/offline/');
      return new Response('', { status: 503, statusText: 'offline' });
    });
  }));
});
