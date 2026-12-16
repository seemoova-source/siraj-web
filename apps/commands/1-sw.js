/* مكتبة حمدي خالد للبرومبتات — service worker
   يخزّن صفحة مكتبة الصور وصفحة الأوامر وكل بياناتها، عشان الاتنين يفتحوا من غير نت.
   لو غيّرت أي ملف، غيّر رقم النسخة في CACHE. */
const CACHE = 'hamdy-library-v23';
const ASSETS = [
  './', './index.html', './text.html',
  './covers.js', './novels7.js', './fonts.js', './novels.json',
  './2-manifest.webmanifest', './manifest-text.webmanifest',
  './3-icon-192-new.png', './4-icon-maskable-512.png',
  './icon-192.png', './icon-512.png', './icon-maskable-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(ASSETS.map(function (u) {
        return cache.add(new Request(u, { cache: 'reload' })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function pageKey(url) {
  var u = new URL(url);
  return new Request(u.origin + u.pathname);
}

self.addEventListener('fetch', function (event) {
  const req = event.request;
  if (req.method !== 'GET') return;
  // مساحة الأصول بس — الصور المولّدة والسيرفرات التانية ما تتخزنش هنا
  if (req.url.indexOf('http') === 0 && new URL(req.url).origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    var path = new URL(req.url).pathname;
    var isText = /text\.html$/.test(path) || /\/text\/?$/.test(path);
    var fallback = isText ? './text.html' : './index.html';
    event.respondWith(
      fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(pageKey(req.url), copy); }).catch(function () {});
        }
        return res;
      }).catch(function () {
        return caches.match(pageKey(req.url), { ignoreSearch: true }).then(function (hit) {
          return hit || caches.match(fallback);
        }).then(function (hit) {
          return hit || caches.match('./index.html');
        });
      })
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.ok && res.type === 'basic') {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
        }
        return res;
      });
    })
  );
});
