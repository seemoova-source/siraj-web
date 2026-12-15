/* مكتبة السراج — نسخة تليجرام (Mini App)
   بيخزّن الصفحة والبيانات والأغلفة والفصول اللي القارئ فتحها، عشان تفتح من غير نت.
   لو غيّرت أي ملف، غيّر رقم النسخة في CACHE. */
const CACHE = 'siraj-tg-v2';
const CORE = ['./', './index.html', './telegram-web-app.js', './data/index.json', './manifest.webmanifest'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(CORE.map(function (u) {
      return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
    }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function key(url) { var u = new URL(url); return new Request(u.origin + u.pathname); }

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(function (r) {
      if (r && r.ok) {
        var copy = r.clone();
        caches.open(CACHE).then(function (c) { c.put(key(req.url), copy); }).catch(function () {});
      }
      return r;
    }).catch(function () {
      return caches.match(key(req.url), { ignoreSearch: true }).then(function (hit) {
        return hit || caches.match('./index.html');
      });
    }));
    return;
  }

  e.respondWith(caches.match(req).then(function (hit) {
    if (hit) return hit;
    return fetch(req).then(function (r) {
      if (r && r.ok && r.type === 'basic') {
        var copy = r.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
      }
      return r;
    });
  }));
});
