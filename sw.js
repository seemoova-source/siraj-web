/* مكتبة السراج — service worker
   يخلي الموقع يفتح من غير نت بعد أول زيارة، ويخزّن صفحة القراءة (كل الفصول) والصور.
   لو غيّرت أي ملف في الموقع، غيّر رقم VERSION عشان الكاش يتجدد. */
const VERSION = 'v276';  /* v276: الخط والسكريبت المحلي بيتخدموا من الكاش أوفلاين + كاش النسخة القديمة بقى بيتقارن بالأرقام */
const CACHE = 'siraj-lib-' + VERSION;
const OLD_PREFIX = 'siraj-lib-';

const SCOPE = new URL(self.registration.scope).pathname; // /siraj-web/
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './telegram-web-app.js',
  './fonts/cairo-arabic.woff2',
  './reading/index.html',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png'
];
const READ_PAGE = './reading/index.html';

const READING_IMGS = [
  './reading/img/01.webp',
  './reading/img/02.webp',
  './reading/img/03.webp',
  './reading/img/04.webp',
  './reading/img/05.webp',
  './reading/img/06.webp',
  './reading/img/07.webp',
  './reading/img/08.webp',
  './reading/img/09.webp',
  './reading/img/10.webp',
  './reading/img/11.webp',
  './reading/img/12.webp',
  './reading/img/13.webp',
  './reading/img/14.png',
  './reading/img/15.png',
  './reading/img/16.png',
  './reading/img/17.png',
  './reading/img/18.png',
  './reading/img/19.png',
  './reading/img/20.png',
  './reading/img/21.png',
  './reading/img/22.png',
  './reading/img/23.png',
  './reading/img/24.webp',
  './reading/img/25.webp',
  './reading/img/26.webp',
  './reading/img/27.webp',
  './reading/img/28.webp',
  './reading/img/29.webp',
  './reading/img/30.webp',
  './reading/img/31.webp',
  './reading/img/32.webp',
  './reading/img/33.webp',
  './reading/img/34.webp',
  './reading/img/35.webp',
  './reading/img/36.webp',
  './reading/img/37.webp',
  './reading/img/38.webp',
  './reading/img/39.webp',
  './reading/img/40.webp',
  './reading/img/41.webp',
  './reading/img/42.webp',
  './reading/img/43.webp',
  './reading/img/44.webp',
  './reading/img/45.webp',
  './reading/img/46.webp',
  './reading/img/47.webp',
  './reading/img/48.webp',
  './reading/img/49.webp',
  './reading/img/50.webp',
  './reading/img/51.webp',
  './reading/img/52.webp',
  './reading/img/53.webp',
  './reading/img/54.webp',
  './reading/img/55.webp',
  './reading/img/56.webp'
];


/* ---------- install ---------- */
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(SHELL.map((url) =>
      cache.add(new Request(url, { cache: 'reload' })).catch(() => {})
    ));
    await Promise.all(READING_IMGS.map((url) =>
      cache.add(new Request(url, { cache: 'reload' })).catch(() => {})
    ));
    await self.skipWaiting();
  })());
});

/* ---------- activate ---------- */
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    await self.clients.claim();
    /* بنسيب كاش النسخة اللي قبلنا كخطة بديلة لو النت بطيء أو لسه بيحمّل،
       ونمسح الأقدم منه بس. */
    try {
      const all = await caches.keys();
      /* الترتيب بالأرقام مش بالحروف: v83 حروفها أكبر من v275، فكان بيحتفظ بأقدم كاش
         ويمسح اللي قبله فعلاً — فنخلي «الاحتياطي» هو أعلى رقم نسخة */
      const verNo = (k) => { const m = /-v(\d+)$/.exec(k); return m ? parseInt(m[1], 10) : -1; };
      const others = all.filter((k) => k.startsWith(OLD_PREFIX) && k !== CACHE)
                        .sort((a, b) => verNo(a) - verNo(b));
      const keep = others[others.length - 1];
      await Promise.all(others.filter((k) => k !== keep).map((k) => caches.delete(k)));
    } catch (e) {}
    await trim();
  })());
});

/* ---------- messages ---------- */
self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'prefetch' && data.url) {
    event.waitUntil((async () => {
      try {
        const cache = await caches.open(CACHE);
        const hit = await cache.match(data.url, { ignoreSearch: true });
        if (hit) return;
        const res = await fetch(data.url, { cache: 'no-cache' });
        if (res && res.ok && res.type === 'basic') await cache.put(data.url, res.clone());
      } catch (e) {}
    })());
  }
  if (data.type === 'warm-reading') {
    event.waitUntil(warmReading());
  }
  if (data.type === 'version') {
    const port = event.ports && event.ports[0];
    if (port) port.postMessage({ version: VERSION, cache: CACHE });
  }
});

/* ---------- helpers ---------- */
function under(path, sub) {
  return path.startsWith(SCOPE + sub);
}

function cacheable(url) {
  const p = url.pathname;
  if (!p.startsWith(SCOPE)) return false;
  if (under(p, 'reading/')) return true;
  if (under(p, 'fonts/')) return true;   /* خط الواجهة لازم يشتغل أوفلاين زي الصور */
  if (under(p, 'museum/')) return true;
  if (under(p, 'data/')) return true;
  if (under(p, 'covers/')) return true;
  if (p === SCOPE || p === SCOPE + 'index.html') return true;
  return /\/(manifest\.json|telegram-web-app\.js|sw\.js|icon-[a-z0-9-]*\.png)$/.test(p);
}

async function warmReading() {
  try {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(READ_PAGE, { ignoreSearch: true });
    if (hit) return;
    const res = await fetch(READ_PAGE, { cache: 'reload' });
    if (res && res.ok && res.type === 'basic') await cache.put(READ_PAGE, res.clone());
  } catch (e) { /* offline or aborted: try again on a later visit */ }
}

async function trim() {
  try {
    const cache = await caches.open(CACHE);
    const keys = await cache.keys();
    const MAX = 600;
    if (keys.length > MAX) {
      for (const req of keys.slice(0, keys.length - MAX)) await cache.delete(req);
    }

  } catch (e) {}
}

/* بندوّر في الكاش الجديد الأول، ولو مفيش بنشوف كاش نسخة قديمة (بعد تحديث أو على نت بطيء) */
async function matchAnywhere(req) {
  try {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    const all = await caches.keys();
    for (const k of all) {
      if (k.startsWith(OLD_PREFIX) && k !== CACHE) {
        const c2 = await caches.open(k);
        const h2 = await c2.match(req, { ignoreSearch: true });
        if (h2) return h2;
      }
    }
  } catch (e) {}
  return null;
}

async function networkFirstNav(req) {
  const cache = await caches.open(CACHE);
  const path = new URL(req.url).pathname;
  try {
    /* cache:'no-cache' = راجع السيرفر كل مرة (Last-Modified/ETag) بدل ما تاخد نسخة
       من كاش المتصفح عايشة ١٠ دقايق — عشان الزائر الراجع يشوف آخر نسخة */
    const res = await fetch(req, { cache: 'no-cache' });
    if (res && res.ok) {
      const key = path.startsWith(SCOPE + 'reading') ? READ_PAGE : req;
      cache.put(key, res.clone()).catch(() => {});
    }
    return res;
  } catch (e) {
    const hit = (await matchAnywhere(req)) ||
                (await cache.match(req.url, { ignoreSearch: true }));
    if (hit) return hit;
    if (path.startsWith(SCOPE + 'reading')) {
      const reading = await cache.match(READ_PAGE, { ignoreSearch: true });
      if (reading) return reading;
    }
    const shell = (await cache.match('./index.html')) || (await cache.match('./'));
    if (shell) return shell;
    return new Response(
      '<!doctype html><meta charset="utf-8"><title>مكتبة السراج</title>' +
      '<body style="background:#0d0904;color:#e7c97a;font-family:system-ui;direction:rtl;padding:28px">' +
      '<h1>مكتبة السراج</h1><p>الصفحة مش متخزنة على جهازك لسه. افتحها مرة واحدة والنت شغال وهتشتغل بعدها من غيره.</p></body>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }
}

/* ملفات data/ صغيرة وبتتغير مع كل تحسين: نت-أول عشان الأرقام ماتبقاش قديمة */
async function networkFirstData(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req, { cache: 'no-cache' });
    if (res && res.ok && res.type === 'basic') cache.put(req, res.clone()).catch(() => {});
    return res;
  } catch (e) {
    const hit = await matchAnywhere(req);
    return hit || new Response('', { status: 504, statusText: 'Offline' });
  }
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(CACHE);
  const hit = await matchAnywhere(req);
  const network = fetch(req).then((res) => {
    if (res && res.ok && res.type === 'basic') {
      cache.put(req, res.clone()).catch(() => {});
      trim();
    }
    return res;
  }).catch(() => null);
  if (hit) { network; return hit; }
  const res = await network;
  return res || new Response('', { status: 504, statusText: 'Offline' });
}

/* ---------- fetch ---------- */
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // الصوت والخطوط الخارجية تفضل على الشبكة

  if (req.mode === 'navigate') {
    event.respondWith(networkFirstNav(req));
    return;
  }
  if (under(url.pathname, 'data/')) {
    event.respondWith(networkFirstData(req));
    return;
  }
  if (cacheable(url)) {
    event.respondWith(staleWhileRevalidate(req));
  }
});
