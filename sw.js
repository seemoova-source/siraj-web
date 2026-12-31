/* مكتبة السراج — service worker
   يخلي الموقع يفتح من غير نت بعد أول زيارة، ويخزّن صفحة القراءة (كل الفصول) والصور.
   لو غيّرت أي ملف في الموقع، غيّر رقم VERSION عشان الكاش يتجدد. */
const VERSION = 'v421';  /* v421: الفصل هو اللي عنوانه «الفصل …» — الخاتمة وكلمة المؤلف والقصائد مش فصول */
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
  './icon-maskable-512.png',
  './apple-touch-icon.png',
  './favicon.ico',
  './favicon-32.png',
  /* ملفات البيانات الأساسية: أول زيارة مابتبقاش متحكّمة بالـSW، فكانت بتتحمّل
     من غير ما تتخزن — يعني أوفلاين بعد أول زيارة كان يفشل رغم إن الواجهة متخزنة.
     دي صغيرة (حوالي ٢١٥ كيلو) وبتخلي المكتبة تفتح من غير نت من أول مرة. */
  './data/index.json',
  './data/short/index.json',
  './data/short/meta.json',
  './data/daily.json',
  './data/similar.json',
  './data/readtime.json'
];
const READ_PAGE = './reading/index.html';



/* ---------- install ---------- */
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(SHELL.map((url) =>
      cache.add(new Request(url, { cache: 'reload' })).catch(() => {})
    ));
    /* صور صفحة القراءة (٥٦ صورة) مابتنزلش هنا: كانت بتنزل مع أول زيارة لكل زائر
       حتى اللي عمره ما فتح الصفحة دي. الـSW بيخزنها لما تتحمّل فعلًا (cacheable تحت reading/)،
       فاللي فتح الصفحة مرة بيلاقيها أوفلاين زي الأول. */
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
      /* كاش «نزّل المكتبة كلها» بيفضل زي ما هو عبر تحديثات الموقع */
      const others = all.filter((k) => k.startsWith(OLD_PREFIX) && k !== CACHE && k !== 'siraj-lib-bulk')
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

/* ملاحظة: التقليم بيشتغل عند كل تنشيط للـSW، مش مع كل تحميل.
   أصول الواجهة (SHELL + صفحة القراءة) مابتتمسحش في التقليم.
   قبل كده كان التقليم بيمسح أقدم المدخلات، وأقدمها هي SHELL نفسها —
   يعني زائر خزّن حاجات كتير (بحث شامل + صور) كان ممكن يفقد الأوفلاين. */
function isPinned(req) {
  try {
    const p = new URL(req.url).pathname;
    return SHELL.concat([READ_PAGE]).some((s) => {
      const full = new URL(s, self.location.origin + SCOPE).pathname;
      return p === full || (full.endsWith('/index.html') && p === full.slice(0, -'index.html'.length));
    });
  } catch (e) { return false; }
}

async function trim() {
  try {
    const cache = await caches.open(CACHE);
    const keys = await cache.keys();
    const MAX = 600;
    if (keys.length <= MAX) return;
    let excess = keys.length - MAX;
    for (const req of keys) {
      if (excess <= 0) break;
      if (isPinned(req)) continue;
      await cache.delete(req);
      excess--;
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
  /* الصفحة نفسها (٢٨٣ كيلو) كانت بتستنى النت كل مرة: على نت ضعيف ده ٤–٧ ثواني
     شاشة فاضية قبل أي حاجة. دلوقتي بنسلّم النسخة المتخزنة فورًا وبنحدّثها في
     الخلفية (نفس فكرة ملفات الـshell) — الزائر يشوف المكتبة على طول. */
  const key0 = path.startsWith(SCOPE + 'reading') ? READ_PAGE : req;
  const cached = (await matchAnywhere(req)) || (await cache.match(req.url, { ignoreSearch: true }));
  const network = fetch(req, { cache: 'no-cache' }).then((res) => {
    if (res && res.ok) cache.put(key0, res.clone()).catch(() => {});
    return res;
  }).catch(() => null);
  if (cached) { network; return cached; }
  try {
    const res = await network;
    if (!res) throw new Error('offline');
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
  /* نفس فكرة الصفحة: المتخزّن يتسلّم فورًا والتحديث يمشي في الخلفية.
     الكاش مربوط بنسخة الـSW، فأي نشر جديد بيجيب الملفات الجديدة. */
  const cached = await matchAnywhere(req);
  const network = fetch(req, { cache: 'no-cache' }).then((res) => {
    if (res && res.ok && res.type === 'basic') cache.put(req, res.clone()).catch(() => {});
    return res;
  }).catch(() => null);
  if (cached) { network; return cached; }
  const res = await network;
  return res || new Response('', { status: 504, statusText: 'Offline' });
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
