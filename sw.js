/* Mint Dungeon — offline cache (v2.1.0).
   The game needs no server; this only lets an installed or bookmarked copy
   open without a connection. Network first, cache as fallback, so a new
   deploy is picked up on the next online visit. Same-origin GET only:
   GA4 and AdSense requests are never cached or touched. */
'use strict';
var CACHE = 'mint-dungeon-v2.1.0';
var SHELL = [
  './',
  'index.html',
  'guide.html',
  'style.css?v=2.1.0',
  'assets/brand.css?v=2.1.0',
  'i18n.js?v=2.1.0',
  'assets/i18n.js?v=2.1.0',
  'core.js?v=2.1.0',
  'portal.js?v=2.1.0',
  'sfx.js?v=2.1.0',
  'game.js?v=2.1.0',
  'assets/icon.svg?v=2.1.0',
  'assets/icon-192.png?v=2.1.0',
  'manifest.webmanifest'
];

self.addEventListener('install', function (ev) {
  ev.waitUntil(
    caches.open(CACHE)
      .then(function (c) { return c.addAll(SHELL); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (ev) {
  ev.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k.indexOf('mint-dungeon-') === 0 && k !== CACHE) return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (ev) {
  var req = ev.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  ev.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok && res.type === 'basic') {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
      }
      return res;
    }).catch(function () {
      return caches.match(req, { ignoreSearch: req.mode === 'navigate' }).then(function (hit) {
        return hit || (req.mode === 'navigate' ? caches.match('index.html') : undefined) || Response.error();
      });
    })
  );
});
