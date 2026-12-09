// MeeStory U - sw.js (v13): the website's offline copy (a service worker). Only the website over http(s) uses it -
// the desktop app and a site opened from a file never do (host.js registers it).
// Network first: when online every file is asked for as usual (the browser's own cache makes that a quick 304), and the
// answer is kept here. When offline, the kept copy is used - after one visit the whole site works without internet.
// One cache per version: a new version (a new version.js) makes a new cache and the old one is removed.
/* eslint-env serviceworker */
'use strict';
self.window = self;
try { importScripts('version.js'); } catch (e) { /* the cache name then has no version */ }
const TAG = (self.MSU_VERSION && self.MSU_VERSION.VERSION_TAG) || 'v';
const CACHE = 'meestoryu-' + TAG;
const FIRST = ['./', 'index.html', 'version.js', 'favicon.png'];

self.addEventListener('install', function (ev) {
  ev.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FIRST); }).catch(function () { /* online again later */ }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (ev) {
  ev.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('meestoryu-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (ev) {
  const req = ev.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // first-run downloads from other sites are never kept here
  if (url.pathname.endsWith('/sw.js')) return;
  if (url.pathname.indexOf('/packs/') >= 0) return; // v16: language packs are kept by the app itself (this browser's storage)
  ev.respondWith(fetch(req).then(function (res) {
    if (res && res.status === 200 && res.type === 'basic') {
      const copy = res.clone();
      caches.open(CACHE).then(function (c) { return c.put(req, copy); }).catch(function () { /* disk full: still fine online */ });
    }
    return res;
  }).catch(function () {
    return caches.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      if (req.mode === 'navigate') return caches.match('index.html');
      return new Response('offline and not kept yet: ' + url.pathname, { status: 504, headers: { 'Content-Type': 'text/plain' } });
    });
  }));
});
