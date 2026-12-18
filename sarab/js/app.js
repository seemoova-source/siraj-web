/* ============================================================
   سَراب — تطبيق هولوجرام لمكتبة روايات حمدي خالد
   كل المنطق هنا. لا يعتمد على شبكة ولا على أي مكتبة خارجية.
   ============================================================ */
(function () {
  'use strict';

  var BOOKS = (window.NOVELS || []).slice();
  var DESKTOP = !!(window.sarrabDesktop && window.sarrabDesktop.isDesktop);
  var NATIVE = window.SarrabNative || null;
  var MINI = /(\?|&)mini=1/.test(location.search);
  var CAPTURE = /(\?|&)capture=1/.test(location.search);

  /* ---------------- storage ---------------- */
  var KEY = 'sarrab.store.v1';
  var DEFAULTS = {
    settings: { fs: 24, top: true, mini: false, orb: true, glow: true, calm: false, spin: true, rdMode: 'pages',
                dhikrVoice: true, ayah: true, adhkar: true, adhan: true,
                adhanVoice: 'audio/adhan.ogg', adhanVolume: 1,
                adhanPrayers: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true },
                voiceCfg: { name: '', rate: 1, pitch: 1 },
                hallTheme: 't002',
                prayerCfg: { city: 'giza', lat: 30.0131, lon: 31.2089, manual: false,
                             offsets: { fajr: 0, sunrise: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 },
                             dst: 'auto', clock24: false, seconds: false } },
    favorites: [],
    bookmarks: [],
    last: null,
    seen: false
  };
  var store;
  try { store = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { store = null; }
  if (!store || typeof store !== 'object') store = JSON.parse(JSON.stringify(DEFAULTS));
  store.settings = Object.assign({}, DEFAULTS.settings, store.settings || {});
  if (!Array.isArray(store.favorites)) store.favorites = [];
  if (!Array.isArray(store.bookmarks)) store.bookmarks = [];

  var saveTimer = null;
  function persist() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {}
      try { pushAdhkarPlan(); } catch (e) {}
    }, 120);
  }

  /* ---------------- helpers ---------------- */
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function arNum(n) { try { return Number(n).toLocaleString('ar-EG'); } catch (e) { return '' + n; } }

  var toastBox = $('toasts');
  function toast(msg) {
    if (!toastBox) return;
    while (toastBox.firstChild) toastBox.removeChild(toastBox.firstChild);
    var t = el('div', 'toast', esc(msg));
    toastBox.appendChild(t);
    setTimeout(function () {
      t.style.transition = 'opacity .3s, transform .3s';
      t.style.opacity = '0';
      t.style.transform = 'translateY(6px)';
      setTimeout(function () { t.remove(); }, 320);
    }, 2200);
    notify(msg);
  }

  /* ---------------- island ---------------- */
  var island = $('island');
  var islNow = $('islNow'), islClock = $('islClock'), islAudio = $('islAudio'),
      islNote = $('islNote'), islPrayers = $('islPrayers'), islDhikr = $('islDhikr'), islDhikrMini = $('islDhikrMini');

  function notify(msg) {
    if (islNote) islNote.textContent = msg;
    var sb = $('sbRight');
    if (sb) sb.textContent = msg;
  }

  function islandOpen(on) {
    if (!island) return;
    island.dataset.open = on ? '1' : '0';
    var root = document.documentElement;
    if (on) { root.style.setProperty('--island-h', '178px'); root.style.setProperty('--island-extra', '134px'); }
    else { root.style.setProperty('--island-h', '38px'); root.style.setProperty('--island-extra', '0px'); }
    // measure the real height after the transition so nothing is ever covered
    clearTimeout(island._mt);
    island._mt = setTimeout(function () {
      var h = island.getBoundingClientRect().height || (on ? 178 : 38);
      root.style.setProperty('--island-h', Math.round(h) + 'px');
      root.style.setProperty('--island-extra', Math.max(0, Math.round(h) - 44) + 'px');
    }, 440);
  }
  if (island) {
    var islBar = $('islBar');
    islBar.addEventListener('click', function (e) {
      e.stopPropagation();
      islandOpen(island.dataset.open !== '1');
    });
    island.addEventListener('mouseenter', function () { islandOpen(true); });
    island.addEventListener('mouseleave', function () { islandOpen(false); });
  }

  /* ---- clock ---- */
  function clockText(date) {
    var cfg = prayerCfg();
    var opt = { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: !cfg.clock24 };
    if (cfg.seconds) opt.second = '2-digit';
    try { return date.toLocaleTimeString('ar-EG', opt); }
    catch (e) { return pad2(date.getHours()) + ':' + pad2(date.getMinutes()); }
  }

  function tickClock() {
    try {
      var s = clockText(new Date());
      if (islClock) islClock.textContent = s;
    } catch (e) {}
  }

  /* ---- prayer times (offline astronomy) ---- */
  var PRAYER_NAMES = ['الفجر', 'الشروق', 'الظهر', 'العصر', 'المغرب', 'العشاء'];
  var prayerCache = { key: '', list: [] };

  function deg(x) { return x * Math.PI / 180; }
  function rad(x) { return x * 180 / Math.PI; }
  function fixAngle(a) { a = a - 360 * Math.floor(a / 360); return a < 0 ? a + 360 : a; }
  function fixHour(a) { a = a - 24 * Math.floor(a / 24); return a < 0 ? a + 24 : a; }

  function sunPos(jd) {
    var D = jd - 2451545.0;
    var g = fixAngle(357.529 + 0.98560028 * D);
    var q = fixAngle(280.459 + 0.98564736 * D);
    var L = fixAngle(q + 1.915 * Math.sin(deg(g)) + 0.020 * Math.sin(deg(2 * g)));
    var e = 23.439 - 0.00000036 * D;
    var RA = fixHour(rad(Math.atan2(Math.cos(deg(e)) * Math.sin(deg(L)), Math.cos(deg(L)))) / 15);
    var eqt = q / 15 - RA;
    var decl = rad(Math.asin(Math.sin(deg(e)) * Math.sin(deg(L))));
    return { decl: decl, eqt: eqt };
  }

  function julian(y, m, d) {
    if (m <= 2) { y -= 1; m += 12; }
    var A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4);
    return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
  }

  function tzOffsetHours(date, tz) {
    try {
      var dtf = new Intl.DateTimeFormat('en-US', {
        timeZone: tz, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit'
      });
      var p = {};
      dtf.formatToParts(date).forEach(function (x) { if (x.type !== 'literal') p[x.type] = x.value; });
      var asUTC = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
      return (asUTC - date.getTime()) / 3600000;
    } catch (e) { return 2; }
  }

  var PRAYER_KEYS = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
  var CITIES = [
    { k: 'cairo', n: 'القاهرة', lat: 30.0444, lon: 31.2357 },
    { k: 'giza', n: 'الجيزة', lat: 30.0131, lon: 31.2089 },
    { k: 'alex', n: 'الإسكندرية', lat: 31.2001, lon: 29.9187 },
    { k: 'ashmoun', n: 'أشمون · المنوفية', lat: 30.2967, lon: 30.9613 },
    { k: 'shebin', n: 'شبين الكوم', lat: 30.5543, lon: 31.0090 },
    { k: 'tanta', n: 'طنطا', lat: 30.7885, lon: 31.0019 },
    { k: 'mansoura', n: 'المنصورة', lat: 31.0409, lon: 31.3785 },
    { k: 'zagazig', n: 'الزقازيق', lat: 30.5877, lon: 31.5020 },
    { k: 'banha', n: 'بنها', lat: 30.4667, lon: 31.1833 },
    { k: 'damietta', n: 'دمياط', lat: 31.4165, lon: 31.8133 },
    { k: 'kafrelsheikh', n: 'كفر الشيخ', lat: 31.1117, lon: 30.9397 },
    { k: 'damanhour', n: 'دمنهور', lat: 31.0341, lon: 30.4682 },
    { k: 'portsaid', n: 'بورسعيد', lat: 31.2653, lon: 32.3019 },
    { k: 'ismailia', n: 'الإسماعيلية', lat: 30.5965, lon: 32.2715 },
    { k: 'suez', n: 'السويس', lat: 29.9668, lon: 32.5498 },
    { k: 'fayoum', n: 'الفيوم', lat: 29.3084, lon: 30.8428 },
    { k: 'benisuef', n: 'بني سويف', lat: 29.0661, lon: 31.0994 },
    { k: 'minya', n: 'المنيا', lat: 28.1099, lon: 30.7503 },
    { k: 'assiut', n: 'أسيوط', lat: 27.1809, lon: 31.1837 },
    { k: 'sohag', n: 'سوهاج', lat: 26.5591, lon: 31.6957 },
    { k: 'qena', n: 'قنا', lat: 26.1551, lon: 32.7160 },
    { k: 'luxor', n: 'الأقصر', lat: 25.6872, lon: 32.6396 },
    { k: 'aswan', n: 'أسوان', lat: 24.0889, lon: 32.8998 },
    { k: 'hurghada', n: 'الغردقة', lat: 27.2579, lon: 33.8116 },
    { k: 'sharm', n: 'شرم الشيخ', lat: 27.9158, lon: 34.3300 },
    { k: 'matrouh', n: 'مرسى مطروح', lat: 31.3543, lon: 27.2373 },
    { k: 'kharga', n: 'الخارجة', lat: 25.4514, lon: 30.5464 },
    { k: 'manual', n: 'إحداثيات يدوية', lat: 30.0444, lon: 31.2357 }
  ];

  function prayerCfg() {
    var d = store.settings.prayerCfg;
    if (!d || typeof d !== 'object') d = store.settings.prayerCfg = {};
    if (!d.offsets || typeof d.offsets !== 'object') d.offsets = {};
    PRAYER_KEYS.forEach(function (k) { if (typeof d.offsets[k] !== 'number') d.offsets[k] = 0; });
    if (typeof d.city !== 'string') d.city = 'giza';
    if (typeof d.lat !== 'number') d.lat = 30.0131;
    if (typeof d.lon !== 'number') d.lon = 31.2089;
    if (typeof d.dst !== 'string') d.dst = 'auto';
    if (typeof d.clock24 !== 'boolean') d.clock24 = false;
    if (typeof d.seconds !== 'boolean') d.seconds = false;
    return d;
  }

  /* التوقيت الصيفي: تلقائي من توقيت مصر، أو تجاوز يدوي */
  function dstAdjust(date, cfg) {
    if ((cfg.dst || 'auto') === 'auto') return 0;
    try {
      var y = date.getFullYear();
      var jan = tzOffsetHours(new Date(y, 0, 15), 'Africa/Cairo');
      var jul = tzOffsetHours(new Date(y, 6, 15), 'Africa/Cairo');
      var std = Math.min(jan, jul);
      var want = cfg.dst === 'on' ? std + 1 : std;
      return want - tzOffsetHours(date, 'Africa/Cairo');
    } catch (e) { return 0; }
  }

  function qiblaBearing(lat, lon) {
    var kLat = 21.4225, kLon = 39.8262;
    var dLon = deg(kLon - lon);
    var y = Math.sin(dLon);
    var x = Math.cos(deg(lat)) * Math.tan(deg(kLat)) - Math.sin(deg(lat)) * Math.cos(dLon);
    return fixAngle(rad(Math.atan2(y, x)));
  }

  function computePrayers(date) {
    var cfg = prayerCfg();
    var tz = 'Africa/Cairo', lat = cfg.lat, lon = cfg.lon;
    var c = cairoNow(date);
    var y = c.y, m = c.m, d = c.d;
    var jd = julian(y, m, d) - lon / (15 * 24);
    var tzOff = tzOffsetHours(date, tz) + dstAdjust(date, cfg);

    function midDay(t) { return fixHour(12 - sunPos(jd + t).eqt); }
    function angleTime(angle, t, ccw) {
      var decl = sunPos(jd + t).decl;
      var noon = midDay(t);
      var c = (-Math.sin(deg(angle)) - Math.sin(deg(decl)) * Math.sin(deg(lat))) /
              (Math.cos(deg(decl)) * Math.cos(deg(lat)));
      if (c > 1 || c < -1) return NaN;
      var v = rad(Math.acos(c)) / 15;
      return noon + (ccw ? -v : v);
    }
    function asrTime(factor, t) {
      var decl = sunPos(jd + t).decl;
      var angle = -rad(Math.atan(1 / (factor + Math.tan(Math.abs(deg(lat) - deg(decl))))));
      return angleTime(angle, t, false);
    }

    var t = { fajr: 5 / 24, sunrise: 6 / 24, dhuhr: 12 / 24, asr: 13 / 24, maghrib: 18 / 24, isha: 18 / 24 };
    for (var i = 0; i < 3; i++) {
      t = {
        fajr: angleTime(19.5, t.fajr, true),
        sunrise: angleTime(0.833, t.sunrise, true),
        dhuhr: midDay(t.dhuhr),
        asr: asrTime(1, t.asr),
        maghrib: angleTime(0.833, t.maghrib, false),
        isha: angleTime(17.5, t.isha, false)
      };
    }
    var shift = tzOff - lon / 15;
    return ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'].map(function (k, idx) {
      var off = Number(cfg.offsets[PRAYER_KEYS[idx]]) || 0;
      var h = fixHour(t[k] + shift + off / 60);
      var hh = Math.floor(h), mm = Math.round((h - hh) * 60);
      if (mm === 60) { mm = 0; hh = (hh + 1) % 24; }
      if (mm < 0) { mm += 60; hh = (hh + 23) % 24; }
      return { name: PRAYER_NAMES[idx], key: PRAYER_KEYS[idx], h: hh, m: mm, label: pad2(hh) + ':' + pad2(mm) };
    });
  }

  function renderPrayers() {
    if (!islPrayers) return;
    var now = new Date();
    var cn = cairoNow(now);
    var key = cn.y + '-' + cn.m + '-' + cn.d;
    if (prayerCache.key !== key) {
      try { prayerCache.list = computePrayers(now); prayerCache.key = key; } catch (e) { prayerCache.list = []; }
    }
    var list = prayerCache.list;
    if (!list.length) { islPrayers.innerHTML = '<span>—</span>'; return; }
    var cur = cn.h * 60 + cn.min;
    var nextIdx = 0;
    for (var i = 0; i < list.length; i++) { if (list[i].h * 60 + list[i].m > cur) { nextIdx = i; break; } else { nextIdx = -1; } }
    islPrayers.innerHTML = list.map(function (p, i) {
      return '<span class="' + (i === nextIdx ? 'now' : '') + '">' + p.name + ' <b>' + p.label + '</b></span>';
    }).join('');
    if (typeof updateIslandBar === 'function') updateIslandBar();
  }


  /* ---- one layer: the capsule shows the running novel, audio, prayer and date ---- */
  var islDate = $('islDate'), islPray = $('islPray'), islEq = $('islEq');

  function hijriToday(short) {
    try {
      var opt = short ? { day: 'numeric', month: 'long' }
                      : { day: 'numeric', month: 'long', year: 'numeric' };
      return new Intl.DateTimeFormat('ar-EG-u-ca-islamic-umalqura', opt).format(new Date());
    } catch (e) { return ''; }
  }
  function gregToday() {
    try {
      return new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long' }).format(new Date());
    } catch (e) { return ''; }
  }
  function nextPrayer() {
    var list = prayerCache.list || [];
    if (!list.length) return '';
    var cn = cairoNow(new Date()), cur = cn.h * 60 + cn.min;
    for (var i = 0; i < list.length; i++) {
      if (list[i].h * 60 + list[i].m > cur) return list[i].name + ' ' + list[i].label;
    }
    return list[0].name + ' ' + list[0].label;
  }
  function audioLive() {
    try {
      if (window.speechSynthesis && window.speechSynthesis.speaking) return true;
      var a = $('aud');
      if (a && !a.hidden) { var b = $('audPlay'); if (b && b.textContent !== '▶') return true; }
      var qb = $('qfPlay');
      if (qb && (qb.classList.contains('on') || qb.dataset.on === '1')) return true;
    } catch (e) {}
    return false;
  }
  function updateIslandBar() {
    if (islNow) {
      var bi = (state && state.book != null) ? state.book : (store.last ? store.last.book : -1);
      var ci = (state && state.book != null) ? state.chapter : (store.last ? (store.last.chapter || 0) : 0);
      var b = BOOKS[bi], ch = b ? b.chapters[ci] : null;
      islNow.textContent = b ? (b.title + (ch ? ' · ' + ch.t : '')) : 'مكتبة سَراب';
    }
    if (islDhikrMini && !islDhikrMini.textContent) {
      try { islDhikrMini.textContent = (typeof DHIKR !== 'undefined' && DHIKR.length) ? DHIKR[0] : 'سبحان الله وبحمده'; } catch (e) {}
    }
    if (islDate) {
      var phone = window.__sarrabPhone ? window.__sarrabPhone() : (window.innerWidth <= 820);
      var h = hijriToday(phone), g = phone ? '' : gregToday();
      islDate.innerHTML = (h ? '<span class="d-h">' + esc(h) + '</span>' : '') +
                          (h && g ? '<span class="d-sep"></span>' : '') +
                          (g ? '<span class="d-g">' + esc(g) + '</span>' : '');
    }
    if (islPray) islPray.textContent = nextPrayer() || '—';
    if (islEq) islEq.classList.toggle('live', audioLive());
  }

  /* ---- dhikr ---- */
  var DHIKR = [
    'سبحان الله وبحمده، سبحان الله العظيم',
    'لا إله إلا الله وحده لا شريك له',
    'اللهم صلّ على محمد وعلى آله وصحبه',
    'أستغفر الله العظيم وأتوب إليه',
    'لا حول ولا قوة إلا بالله',
    'حسبي الله ونعم الوكيل',
    'اللهم إني أسألك علمًا نافعًا ورزقًا طيبًا'
  ];
  var dhikrIdx = 0;
  function tickDhikr() {
    if (!islDhikr) return;
    if (store.settings.dhikrVoice !== false) return;   /* الصوت هو اللي بيغيّر الذكر كل 5 دقايق */
    islDhikr.textContent = DHIKR[dhikrIdx % DHIKR.length];
    if (islDhikrMini) islDhikrMini.textContent = DHIKR[dhikrIdx % DHIKR.length];
    dhikrIdx++;
  }

  /* ---------------- قسم الأذكار (١٠٠ ذكر بصوت الراوي) ---------------- */
  var AZ_ITEMS = (window.ADHKAR_MANIFEST && window.ADHKAR_MANIFEST.items) || [];
  var AZ_CATS = (window.ADHKAR_MANIFEST && window.ADHKAR_MANIFEST.cats) || [];
  var AZ_COUNTS = (window.ADHKAR_MANIFEST && window.ADHKAR_MANIFEST.counts) || {};
  var azCat = 'sabah', azQuery = '', azCur = -1, azLeft = 0, azAudio = null, azTimer = null;
  var azCatsEl = $('azCats'), azListEl = $('azList'), azQEl = $('azQ'),
      azBarEl = $('azBar'), azNowEl = $('azNow'), azStopEl = $('azStop');
  var azBuilt = false;

  function azRenderCats() {
    if (!azCatsEl) return;
    azCatsEl.innerHTML = AZ_CATS.map(function (c) {
      return '<button class="az-chip' + (c.id === azCat ? ' on' : '') + '" data-cat="' + c.id + '">' +
        esc(c.name) + '<b>' + arNum(AZ_COUNTS[c.id] || 0) + '</b></button>';
    }).join('');
    azCatsEl.scrollLeft = azCatsEl.scrollWidth;
  }

  function azRenderList() {
    if (!azListEl) return;
    var q = azQuery.trim();
    var list = AZ_ITEMS.map(function (it, i) { return { it: it, i: i }; });
    if (q) {
      list = list.filter(function (x) {
        return x.it.text.indexOf(q) >= 0 || String(x.it.chapter_name || '').indexOf(q) >= 0;
      });
    } else {
      list = list.filter(function (x) { return x.it.cat === azCat; });
    }
    if (!list.length) {
      azListEl.innerHTML = '<div class="az-empty">مفيش ذكر مطابق</div>';
      return;
    }
    var lastCh = '';
    var head = '';
    azListEl.innerHTML = list.map(function (x) {
      var it = x.it;
      var rep = (it.repeat > 1) ? '<span class="az-rep">×' + arNum(it.repeat) + '</span>' : '';
      var ch = (!q && it.chapter_name) ? '' : '<span class="az-ch">' + esc(it.chapter_name || azCatName(it.cat)) + '</span>';
      head = '';
      if (!q && it.chapter_name && it.chapter_name !== lastCh) {
        lastCh = it.chapter_name;
        head = '<div class="az-group">' + esc(lastCh) + '</div>';
      }
      return head + '<button class="az-card' + (x.i === azCur ? ' on open' : '') + '" data-i="' + x.i + '">' +
        '<div class="az-card-h"><span class="az-play">▶</span>' + rep + ch + '</div>' +
        '<div class="az-text">' + esc(it.text) + '</div></button>';
    }).join('');
    var mr = $('azMinRow');
    if (mr) mr.hidden = (azCat !== 'salawat');
    if (salMinTimer && azCat !== 'salawat') salMinStop();
  }

  function azCatName(id) {
    var c = AZ_CATS.filter(function (x) { return x.id === id; })[0];
    return c ? c.name : '';
  }

  function azBarShow(it) {
    if (!azBarEl || !azNowEl) return;
    azBarEl.hidden = false;
    var rem = azLeft - 1;
    var rep = (it.repeat > 1) ? (' · ×' + arNum(it.repeat) + (rem > 0 ? ' (فاضل ' + arNum(rem) + ')' : '')) : '';
    azNowEl.textContent = it.text + rep;
  }

  function azMark() {
    if (!azListEl) return;
    Array.prototype.forEach.call(azListEl.querySelectorAll('.az-card'), function (el) {
      var on = Number(el.getAttribute('data-i')) === azCur;
      el.classList.toggle('on', on);
      el.classList.toggle('open', on);
    });
  }

  function azStop() {
    if (azTimer) { clearTimeout(azTimer); azTimer = null; }
    if (azAudio) { try { azAudio.pause(); } catch (e) {} azAudio = null; }
    azCur = -1; azLeft = 0;
    if (azBarEl) azBarEl.hidden = true;
    azMark();
  }

  /* ---- حزمة أصوات الأذكار: مش جوه التطبيق، بتتنزّل مرة واحدة وتتحفظ على الجهاز ---- */
  function packStatus(id) {
    if (!NATIVE) return null;
    try {
      if (id === 'salawat' && NATIVE.packStatus) return JSON.parse(NATIVE.packStatus('salawat'));
      if (NATIVE.audioPackStatus) return JSON.parse(NATIVE.audioPackStatus());
    } catch (e) {}
    return null;
  }
  function adhkarPack() { return packStatus('adhkar'); }
  function packOf(f) { return String(f || '').indexOf('audio/salawat/') === 0 ? 'salawat' : 'adhkar'; }
  function packName(id) { return id === 'salawat' ? 'أصوات الصلاة على النبي' : 'أصوات الأذكار'; }
  function adhkarReady() {
    var s2 = adhkarPack();
    return s2 ? !!s2.ready : true;
  }
  function adhkarSrc(f) {
    if (String(f).indexOf('audio/bundled/') === 0) return f;
    var s2 = packStatus(packOf(f));
    if (!s2 || !s2.ready) return f;
    return 'https://sarrab.local/' + f;
  }
  function adhkarGate(file) {
    var id = packOf(file);
    var s2 = packStatus(id);
    if (!s2 || s2.ready) return true;
    toast(s2.downloading ? 'الأصوات بتتنزّل… استنى شوية' : ('نزّل ' + packName(id) + ' الأول من تبويب التحكم'));
    try {
      var row = $(id === 'salawat' ? 'acPack2' : 'acPack');
      if (row && azTab !== 'ctl') azShowTab('ctl');
      if (row) {
        row.classList.add('ac-pack-flash');
        setTimeout(function () { row.classList.remove('ac-pack-flash'); }, 1400);
      }
    } catch (e) {}
    return false;
  }

  function azTick() {
    var it = AZ_ITEMS[azCur];
    if (!it) return;
    if (!adhkarGate(it.file)) { azStop(); return; }
    try { if (azAudio) azAudio.pause(); } catch (e) {}
    var a = new Audio(adhkarSrc(it.file));
    azAudio = a;
    a.onended = function () {
      azLeft--;
      if (azLeft > 0) { azBarShow(it); azTimer = setTimeout(azTick, 420); }
      else { azStop(); }
    };
    a.onerror = function () { toast('الملف الصوتي مش موجود'); azStop(); };
    var pr = a.play();
    if (pr && pr.catch) pr.catch(function () { toast('تعذّر تشغيل الصوت'); azStop(); });
    azBarShow(it);
    azMark();
  }

  function azPlay(idx) {
    if (azCur === idx && azAudio && !azAudio.paused) { azStop(); return; }
    azStop();
    azCur = idx; azLeft = Math.max(1, AZ_ITEMS[idx].repeat || 1);
    azTick();
  }

  /* ---- وضع «كل دقيقة»: يقلّب على الـ١٠٠ صيغة صيغة كل دقيقة ---- */
  var salMinTimer = null, salMinNext = 1;
  function salFormIdx(k) {
    for (var i = 0; i < AZ_ITEMS.length; i++) {
      if (AZ_ITEMS[i].cat === 'salawat' && AZ_ITEMS[i].num === k) return i;
    }
    return -1;
  }
  function salMinStop() {
    if (salMinTimer) { clearInterval(salMinTimer); salMinTimer = null; }
    var b = $('azMin'); if (b) b.classList.remove('on');
    var t = $('azMinT'); if (t) t.textContent = '';
    try { azStop(); } catch (e) {}
  }
  function salMinTick() {
    var k = salMinNext;
    salMinNext = (k >= 100) ? 1 : k + 1;
    var i = salFormIdx(k);
    if (i < 0) return;
    var it = AZ_ITEMS[i];
    if (!adhkarGate(it.file)) { salMinStop(); return; }
    try { if (azAudio) azAudio.pause(); } catch (e) {}
    var a = new Audio(adhkarSrc(it.file));
    azAudio = a;
    azCur = i; azLeft = 1;
    a.onended = function () { azMark(); };
    a.onerror = function () { toast('الملف الصوتي مش موجود'); };
    var pr = a.play();
    if (pr && pr.catch) pr.catch(function () {});
    azBarShow(it);
    azMark();
    var t = $('azMinT');
    if (t) t.textContent = 'الصيغة ' + arNum(k) + ' من ١٠٠ · الجاية بعد دقيقة';
  }
  function salMinStart() {
    var b = $('azMin');
    if (salMinTimer) { salMinStop(); return; }
    var st = packStatus('salawat');
    if (st && !st.ready) { adhkarGate('audio/salawat/salah_001.mp3'); return; }
    salMinTick();
    salMinTimer = setInterval(salMinTick, 60000);
    if (b) b.classList.add('on');
  }

  function azInit() {
    if (!azBuilt) {
      azBuilt = true;
      azRenderCats();
      if (azCatsEl) azCatsEl.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('.az-chip') : null;
        if (!b) return;
        azCat = b.getAttribute('data-cat');
        azQuery = '';
        if (azQEl) azQEl.value = '';
        azRenderCats();
        azRenderList();
      });
      if (azListEl) azListEl.addEventListener('click', function (e) {
        var c = e.target.closest ? e.target.closest('.az-card') : null;
        if (!c) return;
        azPlay(Number(c.getAttribute('data-i')));
      });
      if (azQEl) azQEl.addEventListener('input', function () {
        azQuery = azQEl.value || '';
        azRenderList();
      });
      if (azStopEl) azStopEl.addEventListener('click', azStop);
      var mn = $('azMin');
      if (mn) mn.addEventListener('click', function () { salMinStart(); });
      var t1 = $('azTabList'), t2 = $('azTabCtl');
      if (t1) t1.addEventListener('click', function () { azShowTab('list'); });
      if (t2) t2.addEventListener('click', function () { azShowTab('ctl'); });
    }
    azRenderCats();
    azRenderList();
  }

  /* ---------------- تبويب التحكم في الأذكار ---------------- */
  var AC_ANCHORS = [
    ['fajr', 'بعد الفجر'], ['dhuhr', 'بعد الظهر'], ['asr', 'بعد العصر'],
    ['maghrib', 'بعد المغرب'], ['isha', 'بعد العشاء'],
    ['every', 'بعد كل صلاة'], ['adhan', 'عند الأذان'],
    ['clock', 'وقت محدد'], ['need', 'عند الحاجة']
  ];
  var AC_PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
  var AC_CAT_DEF = { sabah: 'fajr', masa: 'asr', sleep: 'clock', wake: 'clock', salah: 'every', adhan: 'adhan', salawat: 'fajr' };
  var AC_CAT_AT = { sleep: '22:30', wake: '06:00' };
  var acPaneEl = $('acPane'), azPaneEl = $('azPane'),
      acListEl = $('acList'), acSumEl = $('acSum'), acBarEl = $('acBar'),
      acNowEl = $('acNow'), acStopEl = $('acStop');
  var acAudio = null, acTimer = null, acCurKey = '', acQueue = [], acQI = 0, acSessionName = '';
  var acFired = {}, acBuilt = false, azTab = 'list';

  function acCfg() {
    var c = store.adhkarCfg;
    if (!c || typeof c !== 'object') c = store.adhkarCfg = {};
    if (!c.cats || typeof c.cats !== 'object') c.cats = {};
    if (!c.items || typeof c.items !== 'object') c.items = {};
    return c;
  }
  function acKeyOf(it) { return it.cat + '|' + it.file; }

  function acItemCfg(it) {
    var c = acCfg(), k = acKeyOf(it), o = c.items[k];
    if (!o || typeof o !== 'object') o = c.items[k] = {};
    if (typeof o.on !== 'boolean') o.on = true;
    if (typeof o.repeat !== 'number' || o.repeat < 1) o.repeat = Math.max(1, it.repeat || 1);
    if (!o.time || typeof o.time !== 'object') {
      var dk = AC_CAT_DEF[it.cat] || 'need';
      o.time = dk === 'clock' ? { k: 'clock', at: AC_CAT_AT[it.cat] || '07:00' } : { k: dk };
    }
    if (typeof o.time.k !== 'string') o.time.k = 'need';
    if (typeof o.time.at !== 'string') o.time.at = AC_CAT_AT[it.cat] || '07:00';
    var mm = /^(\d{1,2}):(\d{2})$/.exec(o.time.at);
    if (mm) {
      var hh = (+mm[1]) % 24, mi = Math.round((+mm[2]) / 5) * 5;
      if (mi === 60) { mi = 0; hh = (hh + 1) % 24; }
      o.time.at = (hh < 10 ? '0' : '') + hh + ':' + (mi < 10 ? '0' : '') + mi;
    } else {
      o.time.at = AC_CAT_AT[it.cat] || '07:00';
    }
    return o;
  }
  function acCatCfg(id) {
    var c = acCfg(), o = c.cats[id];
    if (!o || typeof o !== 'object') o = c.cats[id] = { on: true };
    if (typeof o.on !== 'boolean') o.on = true;
    return o;
  }
  function acIsOn(it) { return acItemCfg(it).on && acCatCfg(it.cat).on; }

  function arClock(hhmm) {
    var p = String(hhmm || '07:00').split(':');
    var h = parseInt(p[0], 10); if (!isFinite(h)) h = 7;
    var m = parseInt(p[1], 10); if (!isFinite(m)) m = 0;
    var ap = h < 12 ? 'ص' : 'م';
    var h12 = h % 12; if (!h12) h12 = 12;
    return arNum(h12) + ':' + (m < 10 ? '٠' : '') + arNum(m) + ' ' + ap;
  }
  function acTimeLabel(t) {
    for (var i = 0; i < AC_ANCHORS.length; i++) {
      if (AC_ANCHORS[i][0] !== t.k) continue;
      if (t.k === 'clock') return 'وقت محدد ' + arClock(t.at);
      return AC_ANCHORS[i][1];
    }
    return 'عند الحاجة';
  }
  function acAnchorOptions(t) {
    return AC_ANCHORS.map(function (a) {
      return '<option value="' + a[0] + '"' + (t.k === a[0] ? ' selected' : '') + '>' + a[1] + '</option>';
    }).join('');
  }

  function acCounts() {
    var on = 0, tot = 0;
    AZ_ITEMS.forEach(function (it) { tot++; if (acIsOn(it)) on++; });
    return { on: on, tot: tot };
  }
  function acSummary() {
    if (!acSumEl) return;
    var c = acCounts();
    var files = (window.ADHKAR_MANIFEST && window.ADHKAR_MANIFEST.files) ? 0 : 0;
    acSumEl.innerHTML = '<b>' + arNum(c.tot) + '</b> ذكر في <b>' + arNum(AZ_CATS.length) +
      '</b> تصنيفًا · <b>' + arNum(c.on) + '</b> قيد التشغيل';
  }

  function acHourOpts(t) {
    var h = parseInt(String(t.at).split(':')[0], 10);
    if (!isFinite(h)) h = 7;
    var out = '';
    for (var i = 0; i < 24; i++) {
      out += '<option value="' + i + '"' + (i === h ? ' selected' : '') + '>' + (i < 10 ? '٠' : '') + arNum(i) + '</option>';
    }
    return out;
  }
  function acMinOpts(t) {
    var m = parseInt(String(t.at).split(':')[1], 10);
    if (!isFinite(m)) m = 0;
    m = Math.round(m / 5) * 5; if (m >= 60) m = 55;
    var out = '';
    for (var i = 0; i < 60; i += 5) {
      out += '<option value="' + i + '"' + (i === m ? ' selected' : '') + '>' + (i < 10 ? '٠' : '') + arNum(i) + '</option>';
    }
    return out;
  }

  function acRowHTML(it, i) {
    var o = acItemCfg(it), cat = acCatCfg(it.cat), on = o.on && cat.on;
    return '<article class="ac-row' + (on ? '' : ' off') + '" data-i="' + i + '" data-k="' + esc(acKeyOf(it)) + '">' +
      '<div class="ac-top">' +
        '<button class="ac-play" data-act="play" type="button" aria-label="سماع الذكر">▶</button>' +
        '<div class="ac-text" data-act="text">' + esc(it.text) + '</div>' +
        '<button class="switch ac-sw" data-act="sw" role="switch" data-on="' + (o.on ? '1' : '0') + '" aria-label="تشغيل الذكر"><span></span></button>' +
      '</div>' +
      '<div class="ac-ctl">' +
        '<span class="ac-lbl">الوقت</span>' +
        '<select class="ac-time" data-act="time" aria-label="وقت الذكر">' + acAnchorOptions(o.time) + '</select>' +
        '<span class="ac-clock' + (o.time.k === 'clock' ? '' : ' hide') + '">' +
          '<select class="ac-th" data-act="th" aria-label="الساعة">' + acHourOpts(o.time) + '</select>' +
          '<i>:</i>' +
          '<select class="ac-tm" data-act="tm" aria-label="الدقيقة">' + acMinOpts(o.time) + '</select>' +
        '</span>' +
        '<span class="ac-lbl">التكرار</span>' +
        '<span class="ac-rep">' +
          '<button class="ac-step" data-act="rep-" type="button" aria-label="أقل">−</button>' +
          '<input class="ac-repn" type="number" inputmode="numeric" min="1" max="999" value="' + o.repeat + '" aria-label="عدد التكرار">' +
          '<button class="ac-step" data-act="rep+" type="button" aria-label="أكثر">+</button>' +
        '</span>' +
      '</div>' +
    '</article>';
  }

  function acRender() {
    if (!acListEl) return;
    var html = '';
    AZ_CATS.forEach(function (c) {
      var idxs = [];
      AZ_ITEMS.forEach(function (it, i) { if (it.cat === c.id) idxs.push(i); });
      if (!idxs.length) return;
      var co = acCatCfg(c.id);
      var onN = 0;
      idxs.forEach(function (i) { if (acItemCfg(AZ_ITEMS[i]).on) onN++; });
      html += '<section class="ac-cat' + (co.on ? '' : ' off') + '" data-cat="' + esc(c.id) + '">' +
        '<header class="ac-cat-h">' +
          '<span class="ac-cat-n">' + esc(c.name) + '</span>' +
          '<span class="ac-cat-c">' + arNum(onN) + ' / ' + arNum(idxs.length) + '</span>' +
          '<button class="switch ac-csw" data-act="cat" data-cat="' + esc(c.id) + '" role="switch" data-on="' + (co.on ? '1' : '0') + '" aria-label="تشغيل التصنيف"><span></span></button>' +
        '</header>' +
        '<div class="ac-rows">' + idxs.map(function (i) { return acRowHTML(AZ_ITEMS[i], i); }).join('') + '</div>' +
      '</section>';
    });
    acListEl.innerHTML = html;
    acSummary();
  }

  function acRefreshCat(cat) {
    if (!acListEl) return;
    var sec = acListEl.querySelector('.ac-cat[data-cat="' + cat + '"]');
    if (!sec) return;
    var co = acCatCfg(cat);
    sec.classList.toggle('off', !co.on);
    var sw = sec.querySelector('.ac-csw');
    if (sw) sw.dataset.on = co.on ? '1' : '0';
    var tot = 0, on = 0;
    Array.prototype.forEach.call(sec.querySelectorAll('.ac-row'), function (r) {
      var i = Number(r.getAttribute('data-i'));
      var o = acItemCfg(AZ_ITEMS[i]);
      tot++; if (o.on) on++;
      r.classList.toggle('off', !(o.on && co.on));
    });
    var c = sec.querySelector('.ac-cat-c');
    if (c) c.textContent = arNum(on) + ' / ' + arNum(tot);
    acSummary();
  }

  function acUpdateRow(i) {
    var it = AZ_ITEMS[i];
    if (!it) return;
    var o = acItemCfg(it), on = o.on && acCatCfg(it.cat).on;
    var row = acListEl ? acListEl.querySelector('.ac-row[data-i="' + i + '"]') : null;
    if (row) {
      row.classList.toggle('off', !on);
      var sw = row.querySelector('.ac-sw');
      if (sw) sw.dataset.on = o.on ? '1' : '0';
      var repn = row.querySelector('.ac-repn');
      if (repn && document.activeElement !== repn) repn.value = o.repeat;
      var sel = row.querySelector('.ac-time');
      if (sel) sel.value = o.time.k;
      var clk = row.querySelector('.ac-clock');
      if (clk) {
        clk.classList.toggle('hide', o.time.k !== 'clock');
        var th = clk.querySelector('.ac-th'), tm = clk.querySelector('.ac-tm');
        var hh = String(o.time.at).split(':')[0], mi = String(o.time.at).split(':')[1];
        if (th && document.activeElement !== th) th.value = String(parseInt(hh, 10));
        if (tm && document.activeElement !== tm) tm.value = String(parseInt(mi, 10));
      }
    }
    acRefreshCat(it.cat);
  }

  /* ---- التشغيل ---- */
  function acClearMarks() {
    if (!acListEl) return;
    Array.prototype.forEach.call(acListEl.querySelectorAll('.ac-row.on'), function (r) { r.classList.remove('on'); });
  }
  function acStop() {
    if (acTimer) { clearTimeout(acTimer); acTimer = null; }
    if (acAudio) { try { acAudio.pause(); } catch (e) {} acAudio = null; }
    acCurKey = ''; acQueue = []; acQI = 0; acSessionName = '';
    if (acBarEl) acBarEl.hidden = true;
    acClearMarks();
  }
  function acShowBar(text) {
    if (!acBarEl || !acNowEl) return;
    acBarEl.hidden = false;
    acNowEl.textContent = text;
  }
  function acPlayOne(i, done) {
    var it = AZ_ITEMS[i];
    if (!it) { if (done) done(); return; }
    if (!adhkarGate(it.file)) { if (done) done(); return; }
    acClearMarks();
    var row = acListEl ? acListEl.querySelector('.ac-row[data-i="' + i + '"]') : null;
    if (row) row.classList.add('on');
    var a = new Audio(adhkarSrc(it.file));
    acAudio = a;
    acCurKey = acKeyOf(it);
    a.onended = function () { acAudio = null; if (done) done(); };
    a.onerror = function () { acAudio = null; if (done) done(); };
    try {
      var p = a.play();
      if (p && p.catch) p.catch(function () { acAudio = null; if (done) done(); });
    } catch (e) { acAudio = null; if (done) done(); }
    if (islDhikr) islDhikr.textContent = it.text;
  }
  function acPreview(i) {
    var it = AZ_ITEMS[i];
    if (!it) return;
    if (acCurKey === acKeyOf(it) && acAudio && !acAudio.paused) { acStop(); return; }
    azStop();
    acStop();
    acShowBar('سماع: ' + it.text);
    acPlayOne(i, function () { acStop(); });
  }
  function acNextInQueue() {
    if (acQI >= acQueue.length) { acStop(); return; }
    var i = acQueue[acQI], it = AZ_ITEMS[i];
    acShowBar((acSessionName ? acSessionName + ' · ' : '') +
      arNum(acQI + 1) + ' من ' + arNum(acQueue.length) + ' — ' + it.text);
    acPlayOne(i, function () {
      acQI++;
      if (acTimer) clearTimeout(acTimer);
      acTimer = setTimeout(acNextInQueue, 520);
    });
  }
  function acSession(idxs, name) {
    acQueue = idxs.slice();
    acQI = 0;
    acSessionName = name || '';
    acNextInQueue();
  }

  /* ---- المواعيد ---- */
  function acTargets(o, list) {
    var out = [];
    function pick(k) {
      for (var i = 0; i < list.length; i++) if (list[i].key === k) return list[i].h * 60 + list[i].m;
      return -1;
    }
    if (o.time.k === 'need') return out;
    if (o.time.k === 'clock') {
      var mm = /^(\d{1,2}):(\d{2})$/.exec(String(o.time.at || ''));
      if (mm) out.push((+mm[1]) * 60 + (+mm[2]));
      return out;
    }
    if (o.time.k === 'every' || o.time.k === 'adhan') {
      AC_PRAYERS.forEach(function (k) { var v = pick(k); if (v >= 0) out.push(v); });
      return out;
    }
    var v = pick(o.time.k);
    if (v >= 0) out.push(v);
    return out;
  }
  function acTick(forceWhen) {
    if (store.settings.adhkar === false) return 0;
    if (acAudio) return 0;
    if (voiceBusy()) return 0;
    var now = forceWhen instanceof Date ? forceWhen : new Date();
    var list = prayerListFor(now);
    if (!list.length) return 0;
    var cn = cairoNow(now);
    var mins = cn.h * 60 + cn.min;
    var day = cn.y + '-' + cn.m + '-' + cn.d;
    if (Object.keys(acFired).length > 600) acFired = {};
    var due = [];
    AZ_ITEMS.forEach(function (it, i) {
      if (!acIsOn(it)) return;
      var o = acItemCfg(it);
      var ts = acTargets(o, list);
      for (var j = 0; j < ts.length; j++) {
        var d = mins - ts[j];
        if (d < 0 || d > 1) continue;
        var fk = day + '|' + acKeyOf(it) + '|' + ts[j];
        if (acFired[fk]) continue;
        acFired[fk] = 1;
        due.push(i);
        break;
      }
    });
    if (!due.length) return 0;
    due.sort(function (a, b) { return a - b; });
    var name = azCatName(AZ_ITEMS[due[0]].cat);
    toast('بدأ ' + name + ' · ' + arNum(due.length) + ' ذكر');
    acSession(due, name);
    return due.length;
  }

  /* ---- التبويبات ---- */
  function azShowTab(t) {
    azTab = (t === 'ctl') ? 'ctl' : 'list';
    if (azPaneEl) azPaneEl.hidden = azTab !== 'list';
    if (acPaneEl) acPaneEl.hidden = azTab !== 'ctl';
    var b1 = $('azTabList'), b2 = $('azTabCtl');
    if (b1) { b1.classList.toggle('on', azTab === 'list'); b1.setAttribute('aria-selected', azTab === 'list' ? 'true' : 'false'); }
    if (b2) { b2.classList.toggle('on', azTab === 'ctl'); b2.setAttribute('aria-selected', azTab === 'ctl' ? 'true' : 'false'); }
    if (azTab === 'ctl') { azStop(); acInit(); } else { acStop(); azRenderCats(); azRenderList(); }
    var v = $('view-adhkar');
    if (v) v.scrollTop = 0;
  }

  function acBulk(on) {
    AZ_ITEMS.forEach(function (it) { acItemCfg(it).on = on; });
    AZ_CATS.forEach(function (c) { acCatCfg(c.id).on = on; });
    persist();
    acRender();
    try { applySettings(); } catch (e) {}
    toast(on ? 'اتفعّلت كل الأذكار' : 'اتوقفت كل الأذكار');
  }

  function acClick(e) {
    var b = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!b || !acListEl || !acListEl.contains(b)) return;
    var act = b.getAttribute('data-act');
    var row = b.closest('.ac-row');
    var i = row ? Number(row.getAttribute('data-i')) : -1;
    if (act === 'text' && row) { row.classList.toggle('open'); return; }
    if (act === 'play') { acPreview(i); return; }
    if (act === 'sw' && i >= 0) {
      var o = acItemCfg(AZ_ITEMS[i]);
      o.on = !o.on;
      persist();
      acUpdateRow(i);
      if (acCurKey === acKeyOf(AZ_ITEMS[i])) acStop();
      toast(o.on ? 'الذكر اتفعّل' : 'الذكر اتوقف');
      return;
    }
    if ((act === 'rep-' || act === 'rep+') && i >= 0) {
      var o2 = acItemCfg(AZ_ITEMS[i]);
      o2.repeat = clamp((o2.repeat || 1) + (act === 'rep+' ? 1 : -1), 1, 999);
      persist();
      acUpdateRow(i);
      return;
    }
    if (act === 'cat') {
      var cat = b.getAttribute('data-cat');
      var co = acCatCfg(cat);
      co.on = !co.on;
      persist();
      acRefreshCat(cat);
      try { applySettings(); } catch (e) {}
      toast((co.on ? 'اتفتح تصنيف ' : 'اتقفل تصنيف ') + azCatName(cat));
      return;
    }
  }

  function acChange(e) {
    var b = e.target;
    if (!acListEl || !acListEl.contains(b)) return;
    var row = b.closest ? b.closest('.ac-row') : null;
    if (!row) return;
    var i = Number(row.getAttribute('data-i'));
    var it = AZ_ITEMS[i];
    if (!it) return;
    var o = acItemCfg(it);
    if (b.classList.contains('ac-time')) {
      o.time.k = b.value;
      if (o.time.k === 'clock' && !/^\d{2}:\d{2}$/.test(String(o.time.at || ''))) o.time.at = AC_CAT_AT[it.cat] || '07:00';
      var clk = row.querySelector('.ac-clock');
      if (clk) { clk.hidden = o.time.k !== 'clock'; clk.value = o.time.at; }
      persist();
      toast('وقت الذكر: ' + acTimeLabel(o.time));
      return;
    }
    if (b.classList.contains('ac-th') || b.classList.contains('ac-tm')) {
      var wrap = b.closest('.ac-clock');
      if (!wrap) return;
      var hh2 = parseInt(wrap.querySelector('.ac-th').value, 10);
      var mi2 = parseInt(wrap.querySelector('.ac-tm').value, 10);
      if (!isFinite(hh2)) hh2 = 7;
      if (!isFinite(mi2)) mi2 = 0;
      o.time.at = (hh2 < 10 ? '0' : '') + hh2 + ':' + (mi2 < 10 ? '0' : '') + mi2;
      persist();
      toast('وقت الذكر: ' + acTimeLabel(o.time));
      return;
    }
    if (b.classList.contains('ac-repn')) {
      var n = parseInt(b.value, 10);
      if (!isFinite(n)) n = o.repeat || 1;
      o.repeat = clamp(n, 1, 999);
      b.value = o.repeat;
      persist();
    }
  }

  function acInput(e) {
    var b = e.target;
    if (!acListEl || !acListEl.contains(b) || !b.classList.contains('ac-repn')) return;
    var row = b.closest ? b.closest('.ac-row') : null;
    if (!row) return;
    var it = AZ_ITEMS[Number(row.getAttribute('data-i'))];
    if (!it) return;
    var n = parseInt(b.value, 10);
    if (!isFinite(n) || n < 1) return;
    acItemCfg(it).repeat = clamp(n, 1, 999);
    persist();
  }

  /* ---- دفع خطة التبويب للخدمة الأصلية (أندرويد) ---- */
  var acPlanTimer = null;
  function acBuildPlan() {
    var out = [];
    AZ_ITEMS.forEach(function (it) {
      if (!acIsOn(it)) return;
      var o = acItemCfg(it);
      if (o.time.k === 'need') return;
      out.push({ k: o.time.k, at: o.time.at, f: it.file, c: it.cat });
    });
    return out;
  }
  function pushAdhkarPlan() {
    if (!NATIVE || !NATIVE.setAdhkarPlan) return;
    clearTimeout(acPlanTimer);
    acPlanTimer = setTimeout(function () {
      try { NATIVE.setAdhkarPlan(JSON.stringify({ v: 1, items: acBuildPlan() })); } catch (e) {}
    }, 250);
  }

  var packTimers = {};
  function packRowRender(id) {
    var pre = (id === 'salawat') ? 'acPack2' : 'acPack';
    var box = $(pre), t = $(pre + 'Text'), btn = $(pre + 'Btn'),
        bar = $(pre + 'Bar'), fill = $(pre + 'Fill'), cx = $(pre + 'Cancel');
    if (!box || !t) return;
    var s2 = packStatus(id);
    var stopPoll = function () { if (packTimers[id]) { clearInterval(packTimers[id]); delete packTimers[id]; } };
    if (!s2) { box.hidden = true; stopPoll(); return; }
    box.hidden = false;
    var mb = function (b) { return (b / 1048576).toFixed(1); };
    var nm = packName(id);
    if (s2.ready) {
      t.textContent = nm + ' على الجهاز (' + s2.files + ' ملف). مش محتاج نت للتشغيل.';
      if (btn) btn.hidden = true;
      if (cx) cx.hidden = true;
      if (bar) bar.hidden = true;
      stopPoll();
      return;
    }
    if (fill) fill.style.width = (s2.pct || 0) + '%';
    if (s2.downloading) {
      if (bar) bar.hidden = false;
      t.textContent = 'بننزّل ' + nm + '… ' + s2.pct + '% (' + mb(s2.got) + ' من ' + mb(s2.bytes) + ' ميجا). لو النت قطع بيكمّل من مكانه.';
      if (btn) btn.hidden = true;
      if (cx) cx.hidden = false;
      if (!packTimers[id]) packTimers[id] = setInterval(function () { packRowRender(id); }, 700);
      return;
    }
    stopPoll();
    if (bar) bar.hidden = !(s2.pct > 0);
    if (s2.error) {
      t.textContent = 'التحميل وقف: ' + s2.error + '. جرّب تكمّل من هنا.';
      if (btn) { btn.hidden = false; btn.textContent = 'كمّل التحميل'; }
    } else {
      t.textContent = nm + ' مش على الجهاز. تنزيل مرة واحدة (' + mb(s2.bytes) + ' ميجا) وبعدها كل حاجة تشتغل بدون نت.';
      if (btn) { btn.hidden = false; btn.textContent = 'نزّل الأصوات'; }
    }
    if (cx) cx.hidden = true;
  }
  function acPackRender() { packRowRender('adhkar'); packRowRender('salawat'); }

  function acSvcRefresh() {
    var t = $('acSvcText'), fix = $('acSvcFix'), logBtn = $('acSvcLogBtn'), pre = $('acSvcLog');
    if (!t) return;
    if (!NATIVE || !NATIVE.setAdhkarPlan) {
      t.textContent = DESKTOP
        ? 'التشغيل التلقائي شغال في الخلفية — سَراب بيفضل في شريط المهام، والأذكار بتضرب في مواعيدها والنافذة مقفولة.'
        : 'التشغيل التلقائي شغال من التطبيق.';
      if (fix) fix.hidden = true;
      if (logBtn) logBtn.hidden = true;
      return;
    }
    var exempt = true;
    try { exempt = NATIVE.batteryExempt ? !!NATIVE.batteryExempt() : true; } catch (e) {}
    var log = '';
    try { log = (NATIVE.adhkarLog && NATIVE.adhkarLog()) || ''; } catch (e) {}
    var last = String(log).trim().split('\n')[0] || '';
    t.textContent = (exempt ? 'الخدمة في الخلفية: شغالة' : 'محتاجة استثناء البطارية والتشغيل التلقائي في إعدادات أوبو') +
      (last ? ' · آخر حدث: ' + last : ' · لسه مفيش تشغيل تلقائي');
    if (fix) fix.hidden = !!exempt;
    if (logBtn) logBtn.hidden = !log;
    if (pre) pre.textContent = log;
    acPackRender();
  }

  function acInit() {
    if (!acListEl) return;
    if (!acBuilt) {
      acBuilt = true;
      acListEl.addEventListener('click', acClick);
      acListEl.addEventListener('change', acChange);
      acListEl.addEventListener('input', acInput);
      if (acStopEl) acStopEl.addEventListener('click', function () { acStop(); });
      var on1 = $('acAllOn'), on2 = $('acAllOff');
      if (on1) on1.addEventListener('click', function () { acBulk(true); });
      if (on2) on2.addEventListener('click', function () { acBulk(false); });
      var fx = $('acSvcFix'), lg = $('acSvcLogBtn'), lp = $('acSvcLog');
      if (fx) fx.addEventListener('click', function () { try { NATIVE.requestBatteryExempt(); } catch (e) {} });
      if (lg && lp) lg.addEventListener('click', function () { lp.hidden = !lp.hidden; });
      var pb = $('acPackBtn'), pc = $('acPackCancel');
      if (pb) pb.addEventListener('click', function () {
        try { NATIVE.audioPackStart(); } catch (e) {}
        acPackRender();
      });
      if (pc) pc.addEventListener('click', function () {
        try { NATIVE.audioPackCancel(); } catch (e) {}
        acPackRender();
      });
      var p2b = $('acPack2Btn'), p2c = $('acPack2Cancel');
      if (p2b) p2b.addEventListener('click', function () {
        try { if (NATIVE.packStart) NATIVE.packStart('salawat'); } catch (e) {}
        acPackRender();
      });
      if (p2c) p2c.addEventListener('click', function () {
        try { if (NATIVE.packCancel) NATIVE.packCancel('salawat'); } catch (e) {}
        acPackRender();
      });
      acRender();
      acPackRender();
      pushAdhkarPlan();
      setInterval(function () { if (azTab === 'ctl') acSvcRefresh(); }, 15000);
    }
    acSummary();
    acSvcRefresh();
    pushAdhkarPlan();
  }

  /* ---------------- views ---------------- */
  var currentView = 'holo';
  var viewEls = {
    holo: $('view-holo'), reader: $('view-reader'),
    search: $('view-search'), favorites: $('view-favorites'), settings: $('view-settings'),
    quran: $('view-quran'), adhkar: $('view-adhkar'), adhan: $('view-adhan')
  };
  var railBtns = Array.prototype.slice.call(document.querySelectorAll('.rail-btn[data-view]'));

  function show(name) {
    if (!viewEls[name]) name = 'holo';
    if (currentView === 'adhkar' && name !== 'adhkar') { azStop(); acStop(); }
    currentView = name;
    if (name === 'adhkar') azInit();
    if (name === 'adhan') adInit();
    Object.keys(viewEls).forEach(function (k) {
      if (viewEls[k]) viewEls[k].classList.toggle('active', k === name);
    });
    railBtns.forEach(function (b) { b.classList.toggle('active', b.dataset.view === name); });
    document.body.classList.toggle('reading', name === 'reader');
    if (name === 'holo') { buildHall(); ringStart(); updateIslandBar(); }
    if (name === 'search') { doSearch($('q') ? $('q').value : ''); }
    if (name === 'favorites') renderFavorites();
    if (name === 'reader' && state.book === null) {
      if (store.last && BOOKS[store.last.book]) openBook(store.last.book, { chapter: store.last.chapter, page: store.last.page });
      else show('holo');
    } else if (name === 'reader') {
      requestAnimationFrame(function () { relayoutReader(); });
    }
  }
  railBtns.forEach(function (b) {
    b.addEventListener('click', function () { show(b.dataset.view); });
  });

  /* ---------------- hologram library hall ---------------- */
  var hallEl = $('hall'), hallFar = $('hallFar'), hallArch = $('hallArch'),
      hallShelf = $('hallShelf'), hallRefl = $('hallShelfRefl'),
      hsList = $('hsList'), holoCapT = $('holoCapT');
  var hall = { hot: -1, covers: [], t: null };

  function realChapters(b) {
    var n = 0;
    for (var i = 0; i < b.chapters.length; i++) if (isRealChapter(b.chapters[i].t)) n++;
    return n || b.chapters.length;
  }

  /* deterministic pseudo-random row of book spines (percent widths, height %) */
  function spines(seed, count) {
    var out = '', s = seed || 1;
    for (var i = 0; i < count; i++) {
      s = (s * 9301 + 49297) % 233280;
      var w = 2.4 + (s / 233280) * 3.6;
      s = (s * 9301 + 49297) % 233280;
      var h = 44 + (s / 233280) * 46;
      var g = 0.72 + (s / 233280) * 0.28;
      out += '<i style="flex:0 0 ' + w.toFixed(2) + '%;height:' + h.toFixed(0) + '%;opacity:' + g.toFixed(2) + '"></i>';
    }
    return out;
  }

  function panelHtml(seed, rows) {
    var out = '';
    for (var r = 0; r < rows; r++) {
      out += '<div class="hp-row" style="--i:' + r + '">' + spines(seed + r * 17, 9 + (r % 3) * 2) + '</div>';
    }
    return '<div class="hp-in">' + out + '</div>';
  }

  function setHot(i) {
    hall.hot = i;
    hall.covers.forEach(function (c, k) { c.classList.toggle('hot', k === i); });
    if (hsList) Array.prototype.forEach.call(hsList.querySelectorAll('.hs-i'), function (b, k) {
      b.classList.toggle('hot', k === i);
    });
    if (holoCapT) holoCapT.textContent = (i >= 0 && BOOKS[i]) ? BOOKS[i].title : 'مكتبة سَراب';
  }

  function buildHall() {
    if (!hallFar) return;
    var W = hallEl ? (hallEl.clientWidth || window.innerWidth) : window.innerWidth;
    var narrow = W <= 820;
    var N = narrow ? 5 : 9;
    var step = narrow ? 19 : 13.2;
    var R = narrow ? 330 : 760;
    var pw = narrow ? 96 : 162, ph = narrow ? 150 : 330;

    hallFar.innerHTML = '';
    for (var i = 0; i < N; i++) {
      var a = (i - (N - 1) / 2) * step;
      var p = el('div', 'hp');
      p.style.setProperty('--a', a.toFixed(2) + 'deg');
      p.style.setProperty('--r', R + 'px');
      p.style.setProperty('--w', pw + 'px');
      p.style.setProperty('--h', ph + 'px');
      p.style.setProperty('--d', Math.abs(a).toFixed(1) + 'deg');
      p.innerHTML = panelHtml(i * 41 + 11, narrow ? 4 : 5);
      hallFar.appendChild(p);
    }

    if (hallArch) {
      hallArch.style.setProperty('--aw', (narrow ? 160 : 330) + 'px');
      hallArch.style.setProperty('--ah', (narrow ? 210 : 430) + 'px');
      hallArch.innerHTML = '<div class="arch-in">' + panelHtml(97, narrow ? 4 : 5) + '</div>';
    }

    buildRing(narrow);
    setHot(-1);
  }

  /* ---- carousel: three covers in front, the rest wrapping behind on a ring ---- */
  var hallRing = $('hallRing'), ringToggle = $('ringToggle');
  var ring = { rot: 0, auto: true, hover: false, drag: false, moved: 0, lx: 0, raf: null,
               items: [], n: 0, anim: null, downIdx: -1, downAt: 0 };

  function ringSize() {
    var narrow = (hallEl ? hallEl.clientWidth : window.innerWidth) <= 820;
    return { narrow: narrow, w: narrow ? 96 : 176, r: narrow ? 148 : 372 };
  }

  function ringLayout() {
    if (!ring.items.length) return;
    var sz = ringSize(), N = ring.n || 1;
    var bestD = -2, bestI = 0;
    ring.items.forEach(function (it, i) {
      var a = (i * 360 / N + ring.rot) * Math.PI / 180;
      var depth = Math.cos(a);
      var sinA = Math.sin(a);
      var x, y, sc, op;
      if (sz.narrow) {
        var t = Math.abs(sinA);
        x = sinA * sz.r;
        y = -t * 34 + depth * 12;
        sc = 1 - 0.44 * Math.pow(t, 1.25);
        op = 1 - 0.62 * Math.pow(t, 1.1);
      } else {
        x = sinA * sz.r;
        y = depth * 17;
        var k = (depth + 1) / 2;
        sc = 0.50 + 0.50 * Math.pow(k, 1.15);
        op = 0.28 + 0.72 * Math.pow(k, 1.1);
      }
      it.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0) scale(' + sc.toFixed(3) + ')';
      it.style.zIndex = String(Math.round((depth + 1) * 500));
      it.style.opacity = op.toFixed(2);
      if (depth > bestD) { bestD = depth; bestI = i; }
      it.classList.toggle('front', depth > 0.55);
      it.classList.toggle('back', depth < 0.25);
      var b = it.firstChild;
      if (b) { b.style.width = sz.w + 'px'; b.style.height = Math.round(sz.w * 1.5) + 'px'; }
    });
    if (ring.active !== bestI) {
      ring.active = bestI;
      var bk = BOOKS[bestI];
      var tEl = $('haTitle'), sEl = $('haSub');
      if (tEl && bk) tEl.textContent = bk.title;
      if (sEl && bk) sEl.textContent = arNum(bk.chapters.length) + ' فصلًا' + (bk.mine ? ' · روايتك' : '');
    }
  }

  function ringPaint() {
    if (hallRing) hallRing.style.setProperty('--rot', ring.rot.toFixed(2) + 'deg');
    ringLayout();
  }

  function ringSpinTo(target, ms) {
    var from = ring.rot, delta = target - from;
    var t0 = Date.now();
    ms = ms || 420;
    if (ring.anim) cancelAnimationFrame(ring.anim);
    function step() {
      var k = Math.min(1, (Date.now() - t0) / ms);
      var e = 1 - Math.pow(1 - k, 3);
      ring.rot = from + delta * e;
      ringPaint();
      if (k < 1) ring.anim = requestAnimationFrame(step);
      else { ring.anim = null; ring.rot = target; ringPaint(); }
    }
    ring.anim = requestAnimationFrame(step);
  }

  /* يدوّر العنصر i ليكون في المقدمة */
  function ringBringToFront(i) {
    var N = ring.n || 1;
    var base = -(i * 360 / N);
    var cur = ring.rot;
    var k = Math.round((cur - base) / 360);
    ringSpinTo(base + k * 360);
  }

  function ringStep(dir) {
    var N = ring.n || 1;
    ringSpinTo(ring.rot + dir * (360 / N));
  }

  function buildRing(narrow) {
    if (!hallRing) return;
    var N = BOOKS.length || 1;
    hallRing.innerHTML = '';
    ring.items = [];
    ring.n = N;
    BOOKS.forEach(function (b, i) {
      var it = el('div', 'ring-it');
      it.dataset.i = i;
      var inner = el('button', 'hs-book', '<img src="' + b.cover + '" alt="">');
      inner.type = 'button';
      inner.title = b.title;
      it.appendChild(inner);
      hallRing.appendChild(it);
      ring.items.push(it);
    });
    ringPaint();
  }

  function ringLoop() {
    ring.raf = null;
    if (currentView !== 'holo') return;
    if (ring.auto && !ring.hover && !ring.drag && !ring.anim && !store.settings.calm) {
      ring.rot -= 0.055;
      ringPaint();
    }
    ring.raf = requestAnimationFrame(ringLoop);
  }
  function ringStart() { if (!ring.raf && hallRing) ring.raf = requestAnimationFrame(ringLoop); }

  function setRingAuto(on) {
    ring.auto = !!on;
    if (ringToggle) {
      ringToggle.textContent = ring.auto ? 'إيقاف الدوران' : 'تشغيل الدوران';
      ringToggle.classList.toggle('paused', !ring.auto);
    }
    if (ring.auto) ringStart();
  }

  if (ringToggle) ringToggle.addEventListener('click', function () { setRingAuto(!ring.auto); });

  function ringHit(e) {
    var b = e.target && e.target.closest ? e.target.closest('.hs-book') : null;
    var it = b ? b.closest('.ring-it') : null;
    return it ? parseInt(it.dataset.i, 10) : -1;
  }

  if (hallRing) {
    hallRing.addEventListener('pointerover', function (e) {
      var i = ringHit(e);
      if (i < 0) return;
      ring.hover = true;
      setHot(i);
    });
    hallRing.addEventListener('pointerout', function (e) {
      if (ringHit(e) < 0) return;
      ring.hover = false;
      if (hall.hot >= 0) setHot(-1);
    });
    hallRing.addEventListener('pointerdown', function (e) {
      ring.downIdx = ringHit(e);
      ring.drag = true; ring.moved = 0; ring.lx = e.clientX; ring.downAt = Date.now();
      hallRing.classList.add('grabbing');
      try { hallRing.setPointerCapture(e.pointerId); } catch (err) {}
      ringStart();
    });
    hallRing.addEventListener('pointermove', function (e) {
      if (!ring.drag) return;
      var dx = e.clientX - ring.lx;
      ring.lx = e.clientX;
      ring.moved += Math.abs(dx);
      ring.rot += dx * 0.28;
      ringPaint();
    });
    hallRing.addEventListener('pointerup', function (e) {
      ring.drag = false;
      hallRing.classList.remove('grabbing');
      var idx = ring.downIdx;
      if (idx < 0) idx = ringHit(e);
      if (ring.moved < 10 && idx >= 0) {
        var it = ring.items[idx];
        var isFront = it && it.classList.contains('front');
        if (isFront) {
          var held = ring.downAt ? (Date.now() - ring.downAt) : 0;
          ring.openedAt = Date.now();
          if (held > 480) {
            var nb = BOOKS[idx];
            var ch = nb && nb.chapters.length > 1 ? 1 : 0;
            openBook(idx, { chapter: ch, page: 0 });
            toast('من أول الرواية');
          } else {
            openBook(idx);
          }
          setHot(-1);
        } else if (idx >= 0) {
          ringBringToFront(idx);
        }
      }
      ring.downIdx = -1;
      ring.downAt = 0;
    });
    hallRing.addEventListener('pointercancel', function () {
      ring.drag = false; hallRing.classList.remove('grabbing'); ring.downIdx = -1;
    });
  }

  function buildHallSide() {
    if (!hsList) return;
    hsList.innerHTML = BOOKS.map(function (b, i) {
      var acts = b.mine
        ? '<span class="hs-acts">' +
          '<button class="hs-a" type="button" data-act="get" data-i="' + i + '" title="نزّل الرواية بغلافها وفصولها">⤓</button>' +
          '<button class="hs-a" type="button" data-act="del" data-i="' + i + '" title="احذف الرواية">✕</button>' +
          '</span>'
        : '';
      return '<li class="hs-row' + (b.mine ? ' mine' : '') + '">' +
        '<button class="hs-i" type="button" data-i="' + i + '">' +
        '<span class="hs-n">' + esc(b.title) + '</span>' +
        '<span class="hs-m">' + (b.mine ? 'روايتك · ' : 'رواية · ') + arNum(realChapters(b)) + ' فصلًا</span>' +
        '</button>' + acts + '</li>';
    }).join('');
    Array.prototype.forEach.call(hsList.querySelectorAll('.hs-i'), function (btn) {
      var i = parseInt(btn.dataset.i, 10);
      btn.addEventListener('click', function () { openBook(i); });
      btn.addEventListener('pointerenter', function () { setHot(i); });
      btn.addEventListener('pointerleave', function () { if (hall.hot === i) setHot(-1); });
    });
    Array.prototype.forEach.call(hsList.querySelectorAll('.hs-a'), function (btn) {
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var i = parseInt(btn.dataset.i, 10);
        if (btn.dataset.act === 'get') exportUserBook(i); else askDeleteUserBook(i);
      });
    });
  }

  /* ---------------- reader ---------------- */
  var state = { book: null, chapter: 0, page: 0, pages: 1, pw: 600, gap: 64, mode: 'scroll' };
  state.mode = store.settings.rdMode === 'scroll' ? 'scroll' : 'pages';
  var flow = $('flow'), paper = $('paper');
  var rdBook = $('rdBook'), rdChapter = $('rdChapter'), rdPage = $('rdPage'),
      rdPct = $('rdPct'), rdProg = $('rdProg'), rdFav = $('rdFav'), rdListen = $('rdListen');

  function chapterParagraphs(text) {
    return String(text).split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  function layoutScroll() {
    if (!paper || !flow) return;
    paper.classList.add('scroll');
    paper.classList.remove('single');
    state.spread = false; state.per = 1; state.pages = 1; state.cols = 1;
    flow.style.transform = 'none';
    void flow.offsetWidth;
    updateReaderMeta();
    markScrollEdge();
  }

  function layoutPaper() {
    if (!paper || !flow) return;
    if (state.mode === 'scroll') { layoutScroll(); return; }
    paper.classList.remove('scroll');
    var clip = $('paperClip') || paper;
    var vv = window.visualViewport;
    var vw = Math.round((vv && vv.width) || window.innerWidth || 0);
    var vh = Math.round((vv && vv.height) || window.innerHeight || 0);
    var clipW = Math.min(clip.clientWidth || 0, vw || 0);
    if (!clipW || clipW < 80) clipW = Math.max(180, vw - 44);
    var spread = vw > 820;
    var avail = Math.min(clip.clientHeight || 0, vh || 0) - (spread ? 24 : 0);
    if (clipW <= 0 || avail <= 0) return;
    var gut = spread ? Math.max(40, Math.round(clipW * 0.055)) : 0;
    var pw = spread ? Math.floor((clipW - gut) / 2) : clipW;
    /* the text block may never be wider than the page, whatever the shell reports */
    pw = Math.max(160, Math.min(pw, clipW));
    /* a phone needs a smaller measure than a desktop page */
    var fsWant = (store.settings && store.settings.fs) || 24;
    var fsCap = pw < 380 ? 21 : (pw < 470 ? 23 : 99);
    var fsUse = Math.max(15, Math.min(fsWant, fsCap));
    flow.style.fontSize = fsUse + 'px';
    paper.style.setProperty('--fs', fsUse + 'px');
    state.pwUsed = clipW;
    state.spread = spread;
    state.per = spread ? 2 : 1;
    state.pw = pw;
    state.gap = gut;
    var lh = parseFloat(getComputedStyle(flow).lineHeight) || (store.settings.fs * 1.95);
    /* keep one whole line spare so a page never ends on a half-cut line */
    var h = Math.floor((avail - lh) / lh) * lh;
    if (h < lh * 3) h = Math.floor(avail - lh);
    flow.style.setProperty('--pw', pw + 'px');
    flow.style.setProperty('--gap', gut + 'px');
    flow.style.columnWidth = pw + 'px';
    flow.style.height = Math.floor(h) + 'px';
    paper.style.setProperty('--pw', pw + 'px');
    paper.style.setProperty('--gut', gut + 'px');
    paper.classList.toggle('single', !spread);
    void flow.offsetWidth;
    var total = flow.scrollWidth;
    state.cols = Math.max(1, Math.round((total + gut) / (pw + gut)));
    state.pages = Math.max(1, Math.ceil(state.cols / state.per));
  }

  function setPage(p, animate) {
    if (state.mode === 'scroll') {
      if (p > 0 && flow) flow.scrollTop = p;
      state.page = flow ? flow.scrollTop : 0;
      updateReaderMeta();
      savePosition();
      return;
    }
    state.page = clamp(p, 0, state.pages - 1);
    flow.style.transition = animate === false ? 'none' : '';
    flow.style.setProperty('--tx', (state.page * state.per * (state.pw + state.gap)) + 'px');
    if (animate === false) { void flow.offsetWidth; flow.style.transition = ''; }
    updateReaderMeta();
    savePosition();
  }

  function isRealChapter(t) {
    var v = String(t || '').trim();
    return v.indexOf('الفصل') === 0 || v.indexOf('الباب') === 0;
  }

  function chapterPos(b, idx) {
    if (!b || !b.chapters[idx] || !isRealChapter(b.chapters[idx].t)) return null;
    var n = 0, m = 0;
    for (var i = 0; i < b.chapters.length; i++) {
      if (isRealChapter(b.chapters[i].t)) { m++; if (i <= idx) n++; }
    }
    return { n: n, m: m };
  }

  function updateReaderMeta() {
    var b = BOOKS[state.book];
    if (!b) return;
    var ch = b.chapters[state.chapter];
    rdBook.textContent = b.title;
    rdChapter.textContent = ch.t;
    if (state.mode === 'scroll') {
      var maxS = flow ? Math.max(0, flow.scrollHeight - flow.clientHeight) : 0;
      var frac = maxS > 2 ? clamp(flow.scrollTop / maxS, 0, 1) : 1;
      var ovS = (state.chapter + frac) / b.chapters.length;
      var cpS = chapterPos(b, state.chapter);
      rdPage.textContent = cpS ? ('الفصل ' + arNum(cpS.n) + ' من ' + arNum(cpS.m)) : (ch.t || '');
      rdPct.textContent = Math.round(ovS * 100) + '%';
      rdProg.style.width = (ovS * 100).toFixed(1) + '%';
      rdFav.classList.toggle('on', store.favorites.indexOf(b.id) >= 0);
      return;
    }
    var cpP = chapterPos(b, state.chapter);
    rdPage.textContent = (cpP ? ('الفصل ' + arNum(cpP.n) + ' من ' + arNum(cpP.m) + ' · ') : (ch.t ? (ch.t + ' · ') : '')) +
      'صفحة ' + arNum(state.page + 1) + ' من ' + arNum(state.pages);
    var pfA = $('pfA'), pfB = $('pfB');
    var base = state.page * state.per;
    if (pfA) pfA.setAttribute('data-n', arNum(base + 1));
    if (pfB) {
      var hasB = (base + 2) <= state.cols;
      pfB.setAttribute('data-n', hasB ? arNum(base + 2) : '');
      pfB.classList.toggle('blank', !hasB);
    }
    var overall = (state.chapter + (state.page + 1) / state.pages) / b.chapters.length;
    rdPct.textContent = Math.round(overall * 100) + '%';
    rdProg.style.width = (overall * 100).toFixed(1) + '%';
    rdFav.classList.toggle('on', store.favorites.indexOf(b.id) >= 0);
  }

  function savePosition() {
    if (state.book == null) return;
    store.last = { book: state.book, chapter: state.chapter, page: state.page };
    persist();
  }

  function bare(s) {
    return String(s || '')
      .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
      .replace(/[^\w\u0600-\u06FF ]+/g, ' ')
      .replace(/\s+/g, ' ').trim()
      .replace(/^ال/, '');
  }

  function renderChapter(keepPage) {
    var b = BOOKS[state.book];
    if (!b) return;
    var ch = b.chapters[state.chapter];
    var paras = chapterParagraphs(ch.x);
    // ornament lines are kept (rendered as rules below); only a repeated chapter title is dropped
    var nt = bare(ch.t);
    for (var k = 0; nt && k < Math.min(paras.length, 3); k++) {
      if (!/[A-Za-z0-9\u0600-\u06FF]/.test(paras[k])) continue;   /* skip the divider lines above the title */
      if (paras[k].length < 46) {
        var np = bare(paras[k]);
        if (np && (np === nt || nt.indexOf(np) >= 0 || np.indexOf(nt) >= 0)) paras.splice(k, 1);
      }
      break;
    }
    /* two dividers in a row read as one rule */
    paras = paras.filter(function (p, i) {
      var orn = !/[A-Za-z0-9\u0600-\u06FF]/.test(p);
      var prevOrn = i > 0 && !/[A-Za-z0-9\u0600-\u06FF]/.test(paras[i - 1]);
      return !(orn && prevOrn);
    });
    var ttl = $('paperTitle');
    if (ttl) ttl.textContent = ch.t;
    var html = paras.map(function (p) {
      if (!/[A-Za-z0-9\u0600-\u06FF]/.test(p)) return '<div class="ch-orn">\u2726</div>';
      /* a line with Latin letters and no Arabic reads left-to-right, like the poem pages */
      if (!/[\u0600-\u06FF]/.test(p) && /[A-Za-z]/.test(p)) return '<p class="ltr" dir="ltr">' + esc(p) + '</p>';
      return '<p dir="auto">' + esc(p) + '</p>';
    }).join('');
    html += '<p class="chap-end">— نهاية ' + esc(ch.t) + ' —</p>';
    flow.innerHTML = html;
    flow.style.setProperty('--tx', '0px');
    if (state.mode === 'scroll') flow.scrollTop = 0;
    layoutPaper();
    setPage(keepPage || 0, false);
    buildDrawer();
    buildChaps();
    mountChapterAudio();
    if (typeof updateIslandBar === 'function') updateIslandBar();
  }

  /* re-paginate the open chapter for a new screen size, keeping the reading spot */
  function relayoutReader() {
    if (state.book == null) return;
    var ratio = state.pages > 1 ? state.page / state.pages : 0;
    if (state.mode === 'scroll') { layoutPaper(); return; }
    renderChapter(0);
    setPage(Math.round(ratio * state.pages), false);
  }

  function openBook(i, opts) {
    if (!BOOKS[i]) return;
    if (typeof stopChapterAudio === 'function') stopChapterAudio();
    state.book = i;
    var b = BOOKS[i];
    var chIdx = 0, page = 0;
    if (opts && typeof opts.chapter === 'number') { chIdx = opts.chapter; page = opts.page || 0; }
    else if (store.last && store.last.book === i) { chIdx = store.last.chapter || 0; page = store.last.page || 0; }
    state.chapter = clamp(chIdx, 0, b.chapters.length - 1);
    show('reader');
    state.mode = (store.settings.rdMode === 'scroll' || (!store.rdModeSet && window.__sarrabPhone && window.__sarrabPhone())) ? 'scroll' : 'pages';
    paper.classList.toggle('scroll', state.mode === 'scroll');
    document.body.classList.toggle('rd-pages', state.mode !== 'scroll');
    var mb0 = $('rdMode');
    if (mb0) { mb0.textContent = state.mode === 'scroll' ? 'تقليب' : 'تمرير'; mb0.classList.toggle('on', state.mode === 'scroll'); }
    requestAnimationFrame(function () {
      renderChapter(0);
      if (page > 0) setTimeout(function () { setPage(page); }, 60);
      notify('تفتح الآن: ' + b.title);
    });
  }

  function nextPage() {
    var b = BOOKS[state.book];
    if (!b) return;
    if (state.mode === 'scroll') {
      var mS = Math.max(0, flow.scrollHeight - flow.clientHeight);
      if (flow.scrollTop < mS - 6) { flow.scrollBy({ top: flow.clientHeight * 0.92, behavior: 'smooth' }); return; }
      if (state.chapter < b.chapters.length - 1) {
        state.chapter++;
        renderChapter(0);
        toast('الفصل التالي: ' + b.chapters[state.chapter].t);
      } else {
        toast('وصلت لآخر فصل في ' + b.title);
      }
      return;
    }
    if (state.page < state.pages - 1) { setPage(state.page + 1); return; }
    if (state.chapter < b.chapters.length - 1) {
      state.chapter++;
      renderChapter(0);
      toast('الفصل التالي: ' + b.chapters[state.chapter].t);
    } else {
      toast('وصلت لآخر فصل في ' + b.title);
    }
  }
  function prevPage() {
    if (state.mode === 'scroll') {
      if (flow.scrollTop > 6) { flow.scrollBy({ top: -flow.clientHeight * 0.92, behavior: 'smooth' }); return; }
      if (state.chapter > 0) {
        state.chapter--;
        renderChapter(0);
        setTimeout(function () { flow.scrollTop = flow.scrollHeight; }, 40);
        toast('الفصل السابق: ' + BOOKS[state.book].chapters[state.chapter].t);
      }
      return;
    }
    if (state.page > 0) { setPage(state.page - 1); return; }
    if (state.chapter > 0) {
      state.chapter--;
      renderChapter(0);
      setTimeout(function () { setPage(state.pages - 1); }, 30);
    }
  }

  function gotoChapter(d) {
    var b = BOOKS[state.book];
    if (!b) return;
    var t = clamp(state.chapter + d, 0, b.chapters.length - 1);
    if (t === state.chapter) { toast(d > 0 ? 'هذا آخر فصل في ' + b.title : 'هذا أول فصل في ' + b.title); return; }
    state.chapter = t;
    renderChapter(0);
    toast('الفصل: ' + b.chapters[t].t);
  }
  var bpc = $('btnPrevCh'), bnc = $('btnNextCh');
  if (bpc) bpc.addEventListener('click', function () { gotoChapter(-1); });
  if (bnc) bnc.addEventListener('click', function () { gotoChapter(1); });

  $('rdBack').addEventListener('click', function () { show('holo'); });
  $('zoneNext').addEventListener('click', nextPage);
  $('zonePrev').addEventListener('click', prevPage);

  if (flow) flow.addEventListener('scroll', function () {
    if (state.mode === 'scroll') { updateReaderMeta(); markScrollEdge(); }
  }, { passive: true });
  function markScrollEdge() {
    if (!flow || !paper) return;
    var atEnd = flow.scrollTop + flow.clientHeight >= flow.scrollHeight - 6;
    paper.classList.toggle('at-end', atEnd);
  }

  function setReaderMode(m) {
    state.mode = m === 'pages' ? 'pages' : 'scroll';
    store.settings.rdMode = state.mode;
    store.rdModeSet = true;
    autoScroll.stop();
    persist();
    var btn = $('rdMode');
    if (btn) {
      btn.textContent = state.mode === 'scroll' ? 'تقليب' : 'تمرير';
      btn.classList.toggle('on', state.mode === 'scroll');
    }
    paper.classList.toggle('scroll', state.mode === 'scroll');
    document.body.classList.toggle('rd-pages', state.mode !== 'scroll');
    if (state.mode !== 'scroll') flow.style.transform = '';
    if (state.book != null) renderChapter(0);
    toast(state.mode === 'scroll' ? 'قراءة بتمرير متصل' : 'قراءة بتقليب الصفحات');
  }
  // v1.7.4 — auto scroll engine (shared by reader + mushaf)
  var autoScroll = (function () {
    var el = null, btn = null, on = false, raf = 0, last = 0, speed = 22;
    function paint() {
      if (!btn) return;
      var l = btn.querySelector('.lbl-l'), sh = btn.querySelector('.lbl-s');
      if (l && sh) {
        l.textContent = on ? 'إيقاف' : 'نزول آلي';
        sh.textContent = on ? 'إيقاف' : 'نزول';
      } else {
        btn.textContent = on ? 'إيقاف' : 'نزول آلي';
      }
      btn.classList.toggle('on', on);
    }
    function stop() {
      on = false; last = 0;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      paint();
    }
    var pos = 0;
    function step(t) {
      if (!on || !el) return;
      if (!last) last = t;
      var dt = Math.min(80, t - last); last = t;
      var maxTop = el.scrollHeight - el.clientHeight;
      if (maxTop <= 2) { stop(); return; }
      pos += speed * dt / 1000;
      if (pos >= maxTop - 1) { el.scrollTop = maxTop; stop(); return; }
      el.scrollTop = Math.round(pos);
      raf = requestAnimationFrame(step);
    }
    function start() {
      if (!el) return;
      if (el.scrollHeight - el.clientHeight < 8) return;
      pos = el.scrollTop; on = true; last = 0; paint();
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(step);
    }
    function toggle(target, button, sp) {
      if (!target) return;
      if (el && el !== target) stop();
      el = target; btn = button; speed = sp || 22;
      if (on) stop(); else start();
    }
    function pause() { if (on) stop(); }
    return { toggle: toggle, stop: stop, pause: pause, isOn: function () { return on; } };
  })();
  window.__sarrabAuto = autoScroll;

  var rdModeBtn = $('rdMode');
  if (rdModeBtn) rdModeBtn.addEventListener('click', function () {
    setReaderMode(state.mode === 'scroll' ? 'pages' : 'scroll');
  });

  // v1.7.4 — auto scroll on the reader page
  var rdAutoBtn = $('rdAuto');
  if (rdAutoBtn) rdAutoBtn.addEventListener('click', function () {
    if (state.mode !== 'scroll') setReaderMode('scroll');
    setTimeout(function () { autoScroll.toggle(flow, rdAutoBtn, 22); }, 60);
  });
  if (flow) {
    ['touchstart', 'wheel', 'mousedown'].forEach(function (ev) {
      flow.addEventListener(ev, function () { autoScroll.pause(); }, { passive: true });
    });
  }

  // swipe
  var swipeX = null;
  var pw = $('paperWrap');
  pw.addEventListener('pointerdown', function (e) { swipeX = e.clientX; });
  pw.addEventListener('pointerup', function (e) {
    if (swipeX == null) return;
    var dx = e.clientX - swipeX;
    swipeX = null;
    if (Math.abs(dx) > 60) { if (dx > 0) prevPage(); else nextPage(); }
  });

  function setFontSize(px, silent) {
    px = clamp(Math.round(px), 17, 34);
    var ratio = state.pages > 1 ? state.page / state.pages : 0;
    store.settings.fs = px;
    document.documentElement.style.setProperty('--fs', px + 'px');
    persist();
    var fsVal = $('setFsVal'), fsRange = $('setFs');
    if (fsVal) fsVal.textContent = arNum(px);
    if (fsRange) fsRange.value = px;
    if (state.book != null && currentView === 'reader') {
      var keepTop = flow ? flow.scrollTop : 0;
      layoutPaper();
      if (state.mode === 'scroll') { if (flow) flow.scrollTop = keepTop; updateReaderMeta(); }
      else setPage(Math.round(ratio * state.pages), false);
    }
    if (!silent) toast('حجم الخط: ' + arNum(px));
  }
  $('rdFsUp').addEventListener('click', function () { setFontSize(store.settings.fs + 1, true); });
  $('rdFsDown').addEventListener('click', function () { setFontSize(store.settings.fs - 1, true); });

  $('rdFav').addEventListener('click', function () {
    var id = BOOKS[state.book].id, k = store.favorites.indexOf(id);
    if (k >= 0) { store.favorites.splice(k, 1); toast('أُزيلت من المفضلة'); }
    else { store.favorites.push(id); toast('أُضيفت إلى المفضلة'); }
    persist(); updateReaderMeta();
  });

  /* ---- bookmarks ---- */
  var rdMark = $('rdMark');
  if (rdMark) rdMark.addEventListener('click', function () {
    if (state.book == null) return;
    var b = BOOKS[state.book], ch = b.chapters[state.chapter];
    var snippet = chapterParagraphs(ch.x)[0] || '';
    store.bookmarks.unshift({
      id: Date.now(), book: b.id, chapter: state.chapter, page: state.page,
      snippet: snippet.slice(0, 90)
    });
    store.bookmarks = store.bookmarks.slice(0, 60);
    persist();
    toast('حفظت علامة في «' + ch.t + '»');
  });

  /* ---- drawer ---- */
  var drawer = $('drawer'), drawerList = $('drawerList');
  $('rdToc').addEventListener('click', function () {
    drawer.classList.add('open');
  });
  $('drawerClose').addEventListener('click', function () { drawer.classList.remove('open'); });
  function buildDrawer() {
    var b = BOOKS[state.book];
    if (!b || !drawerList) return;
    drawerList.innerHTML = '';
    b.chapters.forEach(function (ch, i) {
      var btn = el('button', 'drawer-item' + (i === state.chapter ? ' on' : ''),
        '<i>' + arNum(i + 1) + '</i><span>' + esc(ch.lt || ch.t) + '</span>');
      btn.addEventListener('click', function () {
        state.chapter = i;
        renderChapter(0);
        drawer.classList.remove('open');
      });
      drawerList.appendChild(btn);
    });
  }

  /* v1.7.43 — عمود الفصول اللي جوه القارئ (يمين) */
  var rdChapsList = $('rdChapsList');
  function buildChaps() {
    if (!rdChapsList) return;
    var b = BOOKS[state.book];
    if (!b) { rdChapsList.innerHTML = ''; return; }
    rdChapsList.innerHTML = '';
    b.chapters.forEach(function (ch, i) {
      var full = String(ch.lt || ch.t || '');
      var m = full.match(/^\s*(الفصل[^:：\-–—]{0,22}?)\s*[:：]\s*(.+)$/);
      var top = m ? m[1] : (/^الفصل\b/.test(full) ? full : 'الفصل ' + arNum(i + 1));
      var nm = m ? m[2] : (/^الفصل\b/.test(full) ? '' : full);
      var btn = el('button', 'rd-chap' + (i === state.chapter ? ' on' : ''),
        '<span class="rc-k">' + esc(top) + '</span>' + (nm ? '<span class="rc-n">' + esc(nm) + '</span>' : ''));
      btn.title = full;
      btn.addEventListener('click', function () {
        state.chapter = i;
        renderChapter(0);
      });
      rdChapsList.appendChild(btn);
    });
    var on = rdChapsList.querySelector('.rd-chap.on');
    if (on && on.scrollIntoView) { try { on.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
  }

  (function chapToggle() {
    var KEY = 'sarrab:chaps.closed.v1';
    function set(c) { document.body.classList.toggle('chaps-closed', !!c); try { localStorage.setItem(KEY, c ? '1' : '0'); } catch (e) {} }
    try { if (localStorage.getItem(KEY) === '1') document.body.classList.add('chaps-closed'); } catch (e) {}
    var b = document.getElementById('rdChapsToggle');
    if (b) b.addEventListener('click', function () { set(!document.body.classList.contains('chaps-closed')); });
  })();

  /* ---------------- search ---------------- */
  var searchIndex = null;
  function norm(s) {
    return s.replace(/[\u064B-\u0652\u0670\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي');
  }
  function buildIndex() {
    if (searchIndex) return searchIndex;
    searchIndex = BOOKS.map(function (b) {
      return {
        id: b.id, title: b.title,
        chapters: b.chapters.map(function (c) { return { t: c.t, raw: c.x, n: norm(c.x) }; })
      };
    });
    return searchIndex;
  }

  var searchTimer = null;
  function doSearch(q) {
    var meta = $('searchMeta'), box = $('results');
    var query = (q || '').trim();
    if (query.length < 2) {
      meta.textContent = 'روايات حمدي خالد — اختر رواية، أو اكتب كلمة للبحث في نصوصها';
      box.innerHTML = '';
      var grid = el('div', 'fav-grid');
      BOOKS.forEach(function (b) {
        var card = el('button', 'fav-card',
          '<img src="' + b.cover + '" alt=""><div class="fc-t">' + esc(b.title) + '</div>');
        card.addEventListener('click', function () { openBook(b.id - 1); });
        grid.appendChild(card);
      });
      box.appendChild(grid);
      return;
    }
    var idx = buildIndex();
    var nq = norm(query);
    var out = [], total = 0;
    for (var bi = 0; bi < idx.length && out.length < 80; bi++) {
      var book = idx[bi];
      for (var ci = 0; ci < book.chapters.length && out.length < 80; ci++) {
        var ch = book.chapters[ci];
        var pos = ch.n.indexOf(nq);
        if (pos < 0) continue;
        var count = 0, p = pos;
        while (p >= 0 && count < 50) { count++; p = ch.n.indexOf(nq, p + nq.length); }
        total += count;
        var s = Math.max(0, pos - 70), e = Math.min(ch.raw.length, pos + nq.length + 90);
        var pre = ch.raw.slice(s, pos), hit = ch.raw.slice(pos, pos + nq.length), post = ch.raw.slice(pos + nq.length, e);
        out.push({
          book: book.title, bookId: book.id, chapter: ci, chapterTitle: ch.t,
          html: (s > 0 ? '…' : '') + esc(pre).replace(/\n/g, ' ') + '<mark>' + esc(hit) + '</mark>' +
                esc(post).replace(/\n/g, ' ') + (e < ch.raw.length ? '…' : '')
        });
      }
    }
    meta.textContent = out.length
      ? 'وجدت ' + arNum(total) + ' موضعًا في ' + arNum(new Set(out.map(function (r) { return r.bookId; })).size) + ' رواية'
      : 'لا نتائج لـ «' + query + '»';
    if (!out.length) {
      box.innerHTML = '<div class="empty">لا توجد نتيجة لهذه الكلمة. جرّب كلمة أقصر أو صيغة أخرى.</div>';
      return;
    }
    box.innerHTML = '';
    out.forEach(function (r) {
      var btn = el('button', 'res',
        '<div class="res-top"><span class="res-book">' + esc(r.book) + '</span>' +
        '<span class="res-ch">· ' + esc(r.chapterTitle) + '</span></div>' +
        '<div class="res-txt">' + r.html + '</div>');
      btn.addEventListener('click', function () {
        state.book = r.bookId - 1;
        state.chapter = r.chapter;
        show('reader');
        requestAnimationFrame(function () { renderChapter(0); });
        notify('نتيجة بحث: ' + r.book + ' — ' + r.chapterTitle);
      });
      box.appendChild(btn);
    });
  }
  var qInput = $('q');
  qInput.addEventListener('input', function () {
    clearTimeout(searchTimer);
    var v = qInput.value;
    searchTimer = setTimeout(function () { doSearch(v); }, 200);
  });
  $('qClear').addEventListener('click', function () { qInput.value = ''; doSearch(''); qInput.focus(); });

  /* ---------------- favorites ---------------- */
  function renderFavorites() {
    var grid = $('favGrid'), list = $('bmList');
    var favs = store.favorites.map(function (id) { return BOOKS[id - 1]; }).filter(Boolean);
    grid.innerHTML = '';
    if (!favs.length) {
      grid.innerHTML = '<div class="empty">لا توجد رواية في المفضلة بعد. افتح رواية واضغط ★.</div>';
    } else {
      favs.forEach(function (b) {
        var card = el('button', 'fav-card', '<img src="' + b.cover + '" alt=""><div class="fc-t">' + esc(b.title) + '</div>');
        card.addEventListener('click', function () { openBook(b.id - 1); });
        grid.appendChild(card);
      });
    }
    list.innerHTML = '';
    if (!store.bookmarks.length) {
      list.innerHTML = '<div class="empty">لا توجد علامات. في القارئ اضغط «علامة» لحفظ موضعك.</div>';
    } else {
      store.bookmarks.forEach(function (m) {
        var b = BOOKS[m.book - 1];
        if (!b) return;
        var row = el('button', 'bm',
          '<div class="bm-i">❯</div>' +
          '<div class="bm-b"><div class="bm-t">' + esc(b.title) + ' — ' + esc(b.chapters[m.chapter] ? b.chapters[m.chapter].t : '') + '</div>' +
          '<div class="bm-s">' + esc(m.snippet || '') + '</div></div>' +
          '<div class="bm-x" title="حذف">✕</div>');
        row.addEventListener('click', function (e) {
          if (e.target.classList.contains('bm-x')) {
            store.bookmarks = store.bookmarks.filter(function (x) { return x.id !== m.id; });
            persist(); renderFavorites(); toast('أُزيلت العلامة');
            return;
          }
          openBook(m.book - 1, { chapter: m.chapter, page: m.page });
        });
        list.appendChild(row);
      });
    }
  }


  /* ---------------- روايات القارئ: إضافة · تنزيل · حذف ---------------- */
  var UB = window.UserBooks || null;
  var ub = { files: [], cover: '', busy: false };

  function defaultCover(title) {
    var W = 480, H = 720;
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var g = c.getContext('2d');
    var lg = g.createLinearGradient(0, 0, W, H);
    lg.addColorStop(0, '#15110a'); lg.addColorStop(.55, '#0a0a0e'); lg.addColorStop(1, '#171208');
    g.fillStyle = lg; g.fillRect(0, 0, W, H);
    var rg = g.createRadialGradient(W / 2, H * .40, 8, W / 2, H * .40, W * 1.05);
    rg.addColorStop(0, 'rgba(255,206,120,.34)');
    rg.addColorStop(.55, 'rgba(255,196,90,.10)');
    rg.addColorStop(1, 'rgba(255,196,90,0)');
    g.fillStyle = rg; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(240,196,104,.55)'; g.lineWidth = 3; g.strokeRect(16, 16, W - 32, H - 32);
    g.strokeStyle = 'rgba(240,196,104,.22)'; g.lineWidth = 1; g.strokeRect(28, 28, W - 56, H - 56);
    g.textAlign = 'center';
    g.fillStyle = 'rgba(255,233,174,.9)';
    g.font = '600 24px "SarrabKufi", serif';
    g.fillText('\u2726', W / 2, H * .30);
    g.fillStyle = '#ffe9ae';
    g.font = '600 42px "SarrabBody", serif';
    var words = String(title || 'روايتي').split(/\s+/), line = '', y = H * .44;
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (g.measureText(test).width > W - 110 && line) { g.fillText(line, W / 2, y); y += 52; line = words[i]; }
      else line = test;
    }
    if (line) g.fillText(line, W / 2, y);
    g.fillStyle = 'rgba(212,175,55,.7)';
    g.fillRect(W / 2 - 40, H * .74, 80, 2);
    g.font = '600 17px "SarrabKufi", serif';
    g.fillStyle = 'rgba(205,195,165,.82)';
    g.fillText('سَراب', W / 2, H * .80);
    try { return c.toDataURL('image/jpeg', .9); } catch (e) { return ''; }
  }

  function loadUserBooks() {
    if (!UB) return;
    var recs = [];
    try { recs = UB.list() || []; } catch (e) { recs = []; }
    recs.forEach(function (r) {
      if (!r || !r.uuid || !Array.isArray(r.chapters) || !r.chapters.length) return;
      BOOKS.push({
        id: BOOKS.length + 1,
        uuid: r.uuid,
        mine: true,
        title: r.title || 'رواية بدون اسم',
        sub: r.sub || '',
        cover: r.cover || defaultCover(r.title || ''),
        chapters: r.chapters.map(function (c) { return { t: String(c.t || 'فصل'), x: String(c.x || '') }; })
      });
    });
  }

  function placeAddBtn() {
    var wrap = document.querySelector('.hall-add');
    var hero = document.querySelector('.hall-hero');
    var side = $('hallSide');
    if (!wrap || !hero || !side) return;
    var phone = document.body.classList.contains('mobile') ||
      document.documentElement.classList.contains('is-mobile') || window.innerWidth <= 820;
    var host = phone ? hero : side;
    if (wrap.parentNode !== host) host.appendChild(wrap);
  }

  function refreshLibrary() {
    searchIndex = null;
    buildHallSide();
    buildHall();
    if (currentView === 'favorites') renderFavorites();
  }

  function ubMsg(t) { var m = $('ubMsg'); if (m) m.textContent = t || ''; }
  function ubOvEl() { return $('ubOv'); }

  function ubOpen() {
    var ov = ubOvEl();
    if (!ov) return;
    ub = { files: [], cover: '', busy: false };
    var n = $('ubName'), sb = $('ubSub'), cv = $('ubCoverPrev'), ch = $('ubChips'), sv = $('ubSave');
    if (n) n.value = '';
    if (sb) sb.value = '';
    if (cv) cv.innerHTML = '<i>لا غلاف</i>';
    if (ch) ch.innerHTML = '';
    if (sv) { sv.disabled = false; sv.textContent = 'احفظ الرواية'; }
    ubMsg('');
    ov.hidden = false;
    requestAnimationFrame(function () { ov.classList.add('on'); });
    setTimeout(function () { try { n.focus(); } catch (e) {} }, 80);
  }

  function ubClose() {
    var ov = ubOvEl();
    if (!ov) return;
    ov.classList.remove('on');
    setTimeout(function () { ov.hidden = true; }, 190);
  }

  function safeName(s) {
    return String(s || 'رواية').replace(/[\\/:*?"<>|\n\r\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 70) || 'رواية';
  }

  function natSort(a, b) { try { return a.localeCompare(b, 'ar', { numeric: true }); } catch (e) { return a < b ? -1 : 1; } }

  var CH_RE = /^(?:الفصل|الباب|فصل|باب|chapter|part|section)(?:\s|$|[:\-\u2013\u2014])/i;
  function splitChapters(text, fallback) {
    var lines = String(text).replace(/\r\n?/g, '\n').split('\n');
    var chs = [], cur = null, pre = [];
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i].trim();
      if (ln && ln.length <= 90 && CH_RE.test(ln) && !/[.،,;:]$/.test(ln)) {
        if (cur) chs.push(cur);
        else if (pre.join('\n').trim().length > 40) chs.push({ t: 'المقدمة', x: pre.join('\n') });
        cur = { t: ln, x: [] };
        continue;
      }
      if (cur) cur.x.push(lines[i]); else pre.push(lines[i]);
    }
    if (cur) chs.push(cur);
    if (!chs.length) return [{ t: fallback || 'الفصل الأول', x: String(text).trim() }];
    if (pre.join('\n').trim().length > 40) chs.unshift({ t: 'المقدمة', x: pre.join('\n') });
    return chs.map(function (c) {
      return { t: String(c.t || fallback || 'فصل').trim(), x: c.x.join('\n').trim() };
    }).filter(function (c) { return c.x.length > 0; });
  }

  function zipEntries(buf) {
    var u = new Uint8Array(buf), dv = new DataView(buf), eocd = -1;
    var floor = Math.max(0, u.length - 66000);
    for (var i = u.length - 22; i >= floor; i--) {
      if (u[i] === 0x50 && u[i + 1] === 0x4B && u[i + 2] === 0x05 && u[i + 3] === 0x06) { eocd = i; break; }
    }
    if (eocd < 0) return [];
    var count = dv.getUint16(eocd + 10, true), p = dv.getUint32(eocd + 16, true), out = [];
    for (var n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      out.push({
        name: new TextDecoder('utf-8').decode(u.subarray(p + 46, p + 46 + nlen)),
        method: dv.getUint16(p + 10, true),
        csize: dv.getUint32(p + 20, true),
        lo: dv.getUint32(p + 42, true)
      });
      p += 46 + nlen + elen + clen;
    }
    return out;
  }

  function inflateRaw(bytes) {
    return new Promise(function (res, rej) {
      if (typeof DecompressionStream === 'undefined') { rej(new Error('no-inflate')); return; }
      try {
        var ds = new DecompressionStream('deflate-raw');
        var w = ds.writable.getWriter();
        w.write(bytes); w.close();
        new Response(ds.readable).arrayBuffer().then(function (b) { res(new Uint8Array(b)); }, rej);
      } catch (e) { rej(e); }
    });
  }

  function docxToText(buf) {
    return new Promise(function (res, rej) {
      var entries = zipEntries(buf), doc = null;
      for (var i = 0; i < entries.length; i++) if (entries[i].name === 'word/document.xml') doc = entries[i];
      if (!doc) { rej(new Error('no-docx')); return; }
      var u = new Uint8Array(buf);
      var nlen = u[doc.lo + 26] | (u[doc.lo + 27] << 8), elen = u[doc.lo + 28] | (u[doc.lo + 29] << 8);
      var start = doc.lo + 30 + nlen + elen;
      var raw = u.subarray(start, start + doc.csize);
      var body = doc.method === 0 ? Promise.resolve(raw) : inflateRaw(raw);
      body.then(function (xml) {
        var s = new TextDecoder('utf-8').decode(xml);
        s = s.replace(/<w:p\b[^>]*\/>/g, '\n')
             .replace(/<\/w:p>/g, '\n')
             .replace(/<w:tab\b[^>]*\/>/g, ' ')
             .replace(/<w:br\b[^>]*\/>/g, '\n')
             .replace(/<[^>]+>/g, '');
        s = s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
             .replace(/&apos;/g, "'").replace(/&amp;/g, '&');
        res(s.replace(/\n{3,}/g, '\n\n').trim());
      }, rej);
    });
  }

  function readText(file) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { res(String(fr.result || '')); };
      fr.onerror = function () { rej(fr.error || new Error('read')); };
      fr.readAsText(file, 'utf-8');
    });
  }
  function readBuf(file) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { res(fr.result); };
      fr.onerror = function () { rej(fr.error || new Error('read')); };
      fr.readAsArrayBuffer(file);
    });
  }

  function chips() {
    var box = $('ubChips');
    if (!box) return;
    if (!ub.files.length) { box.innerHTML = ''; return; }
    var total = ub.files.reduce(function (a, c) { return a + c.x.length; }, 0);
    box.innerHTML = '<span class="ub-chip ok">' + arNum(ub.files.length) + ' فصل · ' + arNum(total) + ' حرف</span>' +
      ub.files.slice(0, 4).map(function (c) { return '<span class="ub-chip">' + esc(c.t) + '</span>'; }).join('') +
      (ub.files.length > 4 ? '<span class="ub-chip">+' + arNum(ub.files.length - 4) + '</span>' : '');
  }

  function pickFiles(list) {
    var files = Array.prototype.slice.call(list || []);
    if (!files.length) return;
    files.sort(function (a, b) { return natSort(a.name, b.name); });
    ubMsg('جارٍ قراءة الملفات…');
    var out = [];
    var chain = Promise.resolve();
    files.forEach(function (f) {
      chain = chain.then(function () {
        var base = f.name.replace(/\.[^.]+$/, '');
        if (/\.docx$/i.test(f.name)) {
          return readBuf(f).then(docxToText).then(function (txt) { return splitChapters(txt, base); })
            .catch(function () {
              ubMsg('تعذّرت قراءة «' + f.name + '» — حوّله إلى txt وأعد المحاولة');
              return [];
            });
        }
        return readText(f).then(function (txt) { return splitChapters(txt, base); })
          .catch(function () { return []; });
      }).then(function (chs) { out = out.concat(chs); });
    });
    chain.then(function () {
      ub.files = out;
      chips();
      ubMsg(out.length ? '' : 'لم يُقرأ أي نص من هذه الملفات');
    });
  }

  function pickCover(file) {
    if (!file) return;
    var fr = new FileReader();
    fr.onload = function () {
      var img = new Image();
      img.onload = function () {
        var W = 480, H = 720;
        var c = document.createElement('canvas');
        c.width = W; c.height = H;
        var g = c.getContext('2d');
        var s = Math.max(W / img.width, H / img.height);
        var dw = img.width * s, dh = img.height * s;
        g.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
        try { ub.cover = c.toDataURL('image/jpeg', .86); } catch (e) { ub.cover = ''; }
        var prev = $('ubCoverPrev');
        if (prev && ub.cover) prev.innerHTML = '<img src="' + ub.cover + '" alt="">';
      };
      img.onerror = function () { ubMsg('هذه الصورة غير مقروءة، جرّب صورة أخرى'); };
      img.src = String(fr.result);
    };
    fr.readAsDataURL(file);
  }

  function ubSave() {
    if (ub.busy) return;
    var name = (($('ubName') || {}).value || '').trim();
    var sub = (($('ubSub') || {}).value || '').trim();
    if (!name) { ubMsg('اكتب اسم الرواية أولًا'); return; }
    if (!ub.files.length) { ubMsg('اختر ملفًا أو أكثر للفصول'); return; }
    if (!UB) { ubMsg('التخزين غير متاح في هذه النسخة'); return; }
    ub.busy = true;
    var sv = $('ubSave');
    if (sv) { sv.disabled = true; sv.textContent = 'جارٍ الحفظ…'; }
    var rec = {
      uuid: 'ub-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
      title: name,
      sub: sub,
      cover: ub.cover || defaultCover(name),
      chapters: ub.files,
      createdAt: new Date().toISOString()
    };
    var ok = false;
    try { ok = UB.save(rec); } catch (e) { ok = false; }
    if (!ok) {
      ub.busy = false;
      if (sv) { sv.disabled = false; sv.textContent = 'احفظ الرواية'; }
      ubMsg('تعذّر حفظ الرواية — ربما امتلأت المساحة');
      return;
    }
    BOOKS.push({
      id: BOOKS.length + 1, uuid: rec.uuid, mine: true,
      title: rec.title, sub: rec.sub, cover: rec.cover, chapters: rec.chapters
    });
    var idx = BOOKS.length - 1;
    ubClose();
    refreshLibrary();
    toast('أُضيفت إلى مكتبتك: ' + rec.title);
    setTimeout(function () { openBook(idx); }, 220);
  }

  function exportUserBook(i) {
    var b = BOOKS[i];
    if (!b || !b.mine || !UB) return;
    var files = [];
    var m = /^data:image\/([a-zA-Z+]+);base64,([\s\S]*)$/.exec(String(b.cover || ''));
    if (m) {
      var ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
      try { files.push({ name: 'cover.' + ext, data: UB.b64ToBytes(m[2]) }); } catch (e) {}
    }
    b.chapters.forEach(function (c, k) {
      files.push({
        name: 'chapters/' + pad2(k + 1) + ' - ' + safeName(c.t) + '.txt',
        data: new TextEncoder().encode(c.x)
      });
    });
    files.push({
      name: 'book.json',
      data: new TextEncoder().encode(JSON.stringify({
        title: b.title, sub: b.sub, chapters: b.chapters.map(function (c) { return c.t; })
      }, null, 2))
    });
    var bytes = UB.zip(files);
    var fname = safeName(b.title) + '.zip';
    toast('جارٍ تجهيز الملف…');
    UB.exportFile(fname, bytes).then(function (where) {
      toast(where ? ('تم التنزيل: ' + fname) : 'تعذّر حفظ الملف');
      var box = $('ubMsg');
      if (box && currentView === 'holo') { /* keep the library quiet */ }
    }).catch(function () { toast('مقدرتش أحفظ الملف'); });
  }

  function askDeleteUserBook(i) {
    var b = BOOKS[i];
    if (!b || !b.mine) return;
    var ov = $('ubAsk');
    if (!ov) return;
    $('ubAskT').textContent = 'تحذف «' + b.title + '» من مكتبتك؟';
    $('ubAskS').textContent = 'ستُحذف الفصول والغلاف من الجهاز. إن كنت تحتاجها فأنزلها أولًا.';
    ov.hidden = false;
    requestAnimationFrame(function () { ov.classList.add('on'); });
    var yes = $('ubAskYes'), no = $('ubAskNo');
    function close() { ov.classList.remove('on'); setTimeout(function () { ov.hidden = true; }, 190); yes.onclick = null; no.onclick = null; }
    yes.onclick = function () { close(); doDeleteUserBook(i); };
    no.onclick = close;
  }

  function doDeleteUserBook(i) {
    var b = BOOKS[i];
    if (!b || !b.mine) return;
    try { if (UB) UB.remove(b.uuid); } catch (e) {}
    BOOKS.splice(i, 1);
    BOOKS.forEach(function (x, k) { x.id = k + 1; });
    store.favorites = store.favorites.map(function (id) { return id > b.id ? id - 1 : id; })
      .filter(function (id) { return id !== b.id; });
    store.bookmarks = store.bookmarks.filter(function (m) { return m.book !== b.id; })
      .map(function (m) { if (m.book > b.id) m.book--; return m; });
    if (store.last) {
      if (store.last.book === b.id - 1) store.last = null;
      else if (store.last.book > b.id - 1) store.last.book--;
    }
    persist();
    if (currentView === 'reader' && state.book === i) { state.book = null; show('holo'); }
    refreshLibrary();
    toast('تم الحذف: ' + b.title);
  }

  (function wireUserBooks() {
    var addBtn = $('addBookBtn');
    if (addBtn) addBtn.addEventListener('click', ubOpen);
    var close = $('ubClose'), cancel = $('ubCancel'), saveBtn = $('ubSave');
    if (close) close.addEventListener('click', ubClose);
    if (cancel) cancel.addEventListener('click', ubClose);
    if (saveBtn) saveBtn.addEventListener('click', ubSave);
    var ov = ubOvEl();
    if (ov) ov.addEventListener('click', function (e) { if (e.target === ov) ubClose(); });
    var cf = $('ubCoverFile');
    if (cf) cf.addEventListener('change', function () { pickCover(cf.files && cf.files[0]); });
    var ff = $('ubFiles');
    if (ff) ff.addEventListener('change', function () { pickFiles(ff.files); });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      var o = ubOvEl();
      if (o && !o.hidden) { ubClose(); return; }
      var a = $('ubAsk');
      if (a && !a.hidden) { a.classList.remove('on'); setTimeout(function () { a.hidden = true; }, 190); }
    });
  })();


  /* ---------------- الصوت: الذكر والأذكار والأذان ---------------- */
  var ADHKAR_SABAH = [
    'أَصْبَحْنَا وَأَصْبَحَ الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ، لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ',
    'اللَّهُمَّ بِكَ أَصْبَحْنَا، وَبِكَ أَمْسَيْنَا، وَبِكَ نَحْيَا، وَبِكَ نَمُوتُ، وَإِلَيْكَ النُّشُورُ',
    'اللَّهُمَّ أَنْتَ رَبِّي لَا إِلَهَ إِلَّا أَنْتَ، خَلَقْتَنِي وَأَنَا عَبْدُكَ، وَأَنَا عَلَى عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ',
    'حَسْبِيَ اللَّهُ لَا إِلَهَ إِلَّا هُوَ، عَلَيْهِ تَوَكَّلْتُ، وَهُوَ رَبُّ الْعَرْشِ الْعَظِيمِ',
    'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، عَدَدَ خَلْقِهِ، وَرِضَا نَفْسِهِ، وَزِنَةَ عَرْشِهِ، وَمِدَادَ كَلِمَاتِهِ'
  ];
  var ADHKAR_MASA = [
    'أَمْسَيْنَا وَأَمْسَى الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ، لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ',
    'اللَّهُمَّ بِكَ أَمْسَيْنَا، وَبِكَ أَصْبَحْنَا، وَبِكَ نَحْيَا، وَبِكَ نَمُوتُ، وَإِلَيْكَ الْمَصِيرُ',
    'اللَّهُمَّ أَنْتَ رَبِّي لَا إِلَهَ إِلَّا أَنْتَ، خَلَقْتَنِي وَأَنَا عَبْدُكَ، وَأَنَا عَلَى عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ',
    'أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّاتِ مِنْ شَرِّ مَا خَلَقَ',
    'بِسْمِ اللَّهِ الَّذِي لَا يَضُرُّ مَعَ اسْمِهِ شَيْءٌ فِي الْأَرْضِ وَلَا فِي السَّمَاءِ، وَهُوَ السَّمِيعُ الْعَلِيمُ'
  ];

  /* ---- الأذكار المسجّلة بصوت الراوي: لو الملف موجود يتشغّل، ولو مش موجود نرجع لصوت الجهاز ---- */
  var ADHKAR_AUDIO = (window.ADHKAR_MANIFEST && window.ADHKAR_MANIFEST.slots) || {};
  var adhkarAudioIdx = { sabah: 0, masa: 0, dawr: 0 };
  var adhkarAudioEl = null;

  function slotHasAudio(slot) {
    var l = ADHKAR_AUDIO[slot];
    return !!(l && l.length);
  }

  function stopAdhkarAudio() {
    if (adhkarAudioEl) { try { adhkarAudioEl.pause(); } catch (e) {} adhkarAudioEl = null; }
  }

  /* يشغّل الملف المسجّل للذكر؛ لو الملف ناقص أو حصل خطأ → يرجع لصوت الجهاز */
  function playSlotItem(slot, done) {
    var list = ADHKAR_AUDIO[slot];
    if (!list || !list.length) return false;
    var item = list[adhkarAudioIdx[slot] % list.length];
    adhkarAudioIdx[slot]++;
    if (islDhikr && item.text) islDhikr.textContent = item.text;
    var fellBack = false;
    var fallback = function () {
      if (fellBack) return;
      fellBack = true;
      stopAdhkarAudio();
      speakArabic(item.text, done);
    };
    try {
      stopAdhkarAudio();
      var a = new Audio(adhkarSrc(item.file));
      adhkarAudioEl = a;
      a.onended = function () { adhkarAudioEl = null; if (done) done(); };
      a.onerror = fallback;
      var pr = a.play();
      if (pr && pr.catch) pr.catch(fallback);
      return item.text;
    } catch (e) { fallback(); return item.text; }
  }

  function voiceCfg() {
    if (!store.settings.voiceCfg || typeof store.settings.voiceCfg !== 'object') {
      store.settings.voiceCfg = { name: '', rate: 1, pitch: 1 };
    }
    var c = store.settings.voiceCfg;
    if (typeof c.rate !== 'number') c.rate = 1;
    if (typeof c.pitch !== 'number') c.pitch = 1;
    if (typeof c.name !== 'string') c.name = '';
    return c;
  }
  function preferFusha(vs) {
    /* الفصحى أولًا: صوت سعودي فصيح قبل أي صوت بلهجة */
    var f = vs.filter(function (v) { return /^ar[-_]?SA/i.test(v.lang || ''); });
    return f.length ? f[0] : vs[0];
  }
  function chosenVoice() {
    var vs = arabicVoices();
    if (!vs.length) return null;
    var c = voiceCfg();
    for (var i = 0; i < vs.length; i++) if (vs[i].name === c.name) return vs[i];
    return preferFusha(vs);
  }

  function allVoices() {
    try { return (window.speechSynthesis && window.speechSynthesis.getVoices()) || []; } catch (e) { return []; }
  }
  function arabicVoices() {
    return allVoices().filter(function (v) {
      return /^ar(\b|-|_)/i.test(v.lang || '') || /arab|عرب/i.test(v.name || '');
    });
  }
  function voiceBusy() {
    if (adhkarAudioEl && !adhkarAudioEl.paused) return true;
    try {
      return !!(window.speechSynthesis && (window.speechSynthesis.speaking || window.speechSynthesis.pending));
    } catch (e) { return false; }
  }
  function speakArabic(text, done, useVoice) {
    if (!('speechSynthesis' in window)) return false;
    var v = useVoice || chosenVoice();
    if (!v) return false;
    var c = voiceCfg();
    try {
      var u = new SpeechSynthesisUtterance(text);
      u.voice = v;
      u.lang = v.lang || 'ar-EG';
      u.rate = c.rate;
      u.pitch = c.pitch;
      if (done) u.onend = done;
      window.speechSynthesis.speak(u);
      return true;
    } catch (e) { return false; }
  }

  /* ---- اختبر الصوت ---- */
  var voicePanelEl = $('voicePanel'), vpList = $('vpList'), vpMsg = $('vpMsg');

  function renderVoicePanel() {
    if (!voicePanelEl) return;
    var vs = arabicVoices(), all = allVoices();
    if (vs.length) {
      vpList.innerHTML = vs.map(function (v) {
        return '<div class="vp-v"><b>' + esc(v.name) + '</b><span>' + esc(v.lang || '') + '</span>' +
          '<i>' + (v.localService ? 'محلي' : 'أونلاين') + '</i></div>';
      }).join('');
      vpMsg.textContent = 'لديك ' + arNum(vs.length) + ' صوت عربي من إجمالي ' + arNum(all.length) + ' صوت على الجهاز.';
      fillVoiceControls(vs);
    } else {
      vpList.innerHTML = '<div class="vp-none">لا يوجد صوت عربي على الجهاز — يجب تنزيل صوت عربي من إعدادات ويندوز.</div>';
      vpMsg.textContent = all.length
        ? ('الجهاز فيه ' + arNum(all.length) + ' صوت نطق، لكن لا يوجد صوت عربي واحد.')
        : 'التطبيق لا يرى أي صوت نطق على الجهاز.';
      fillVoiceControls(vs);
    }
  }

  function fillVoiceControls(vs) {
    var sel = $('vpVoice');
    var c = voiceCfg();
    if (sel) {
      sel.innerHTML = vs.map(function (v) {
        return '<option value="' + esc(v.name) + '"' + (v.name === (chosenVoice() || {}).name ? ' selected' : '') + '>' +
          esc(v.name + ' — ' + (v.lang || '')) + '</option>';
      }).join('');
      if (!vs.length) sel.innerHTML = '<option>لا يوجد صوت عربي</option>';
    }
    var r = $('vpRate'), pt = $('vpPitch');
    if (r) r.value = c.rate;
    if (pt) pt.value = c.pitch;
    var rv = $('vpRateV'), pv = $('vpPitchV');
    if (rv) rv.textContent = arNum(c.rate.toFixed(2));
    if (pv) pv.textContent = arNum(c.pitch.toFixed(2));
  }

  function openVoicePanel() {
    if (!voicePanelEl) return;
    voicePanelEl.hidden = false;
    renderVoicePanel();
    /* الأصوات بتوصل متأخرة على بعض الأجهزة */
    if (!allVoices().length) setTimeout(renderVoicePanel, 500);
  }

  function testVoice() {
    if (!voicePanelEl) return;
    voicePanelEl.hidden = false;
    var text = 'سبحان الله وبحمده، سبحان الله العظيم';
    if (!arabicVoices().length) {
      renderVoicePanel();
      if (vpMsg) vpMsg.textContent = 'لا يوجد صوت عربي على الجهاز — يجب تنزيل صوت عربي من إعدادات ويندوز.';
      toast('لا يوجد صوت عربي على الجهاز');
      return;
    }
    renderVoicePanel();
    var ok = speakArabic(text, function () {
      if (vpMsg) vpMsg.textContent = 'انتهى النطق. إذا كان الصوت غير واضح أو غير عربي، جرّب صوتًا آخر من إعدادات ويندوز.';
    });
    if (vpMsg) vpMsg.textContent = ok
      ? 'ينطق الآن: «سبحان الله وبحمده، سبحان الله العظيم»'
      : 'تعذّر تشغيل النطق على هذا الجهاز.';
  }

  /* ---- الذكر كل ٥ دقايق ---- */
  var dhikrVoiceIdx = 0;
  var AYAT = ['quran/112001.mp3','quran/112002.mp3','quran/112003.mp3','quran/112004.mp3',
    'quran/108001.mp3','quran/108002.mp3','quran/108003.mp3',
    'quran/103001.mp3','quran/103002.mp3','quran/103003.mp3',
    'quran/001001.mp3','quran/001002.mp3','quran/001003.mp3','quran/001004.mp3',
    'quran/001005.mp3','quran/001006.mp3','quran/001007.mp3'];
  var AYAH_NAMES = { 112: 'سورة الإخلاص', 108: 'سورة الكوثر', 103: 'سورة العصر', 1: 'سورة الفاتحة' };
  var ayahIdx = 0, ayahAudio = null;
  function ayahTick(force) {
    if (store.settings.ayah === false && !force) return false;
    if (voiceBusy()) return false;
    try {
      if (ayahAudio) { try { ayahAudio.pause(); } catch (e) {} }
      var src = AYAT[ayahIdx % AYAT.length];
      ayahIdx++;
      ayahAudio = new Audio(src);
      ayahAudio.volume = 1;
      var pr = ayahAudio.play();
      if (pr && pr.catch) pr.catch(function () {});
      var f = src.split('/').pop().replace('.mp3', '');
      var sn = parseInt(f.slice(0, 3), 10), an = parseInt(f.slice(3, 6), 10);
      toast('آية: ' + (AYAH_NAMES[sn] || '') + ' — الآية ' + arNum(an));
      return true;
    } catch (e) { return false; }
  }

  var dhikrVoiceRot = 0;
  /* الصوت بيتغيّر كل مرة: بنلف على الأصوات العربية المتاحة على الجهاز */
  function rotateVoice() {
    var vs = arabicVoices();
    if (!vs || vs.length < 2) return null;
    dhikrVoiceRot = (dhikrVoiceRot + 1) % vs.length;
    return vs[dhikrVoiceRot];
  }
  function dhikrVoiceTick(force) {
    if (store.settings.dhikrVoice === false && !force) return false;
    if (voiceBusy()) return false;                 /* ما نقطعش تلاوة شغالة */
    var text = DHIKR[dhikrVoiceIdx % DHIKR.length];
    dhikrVoiceIdx++;
    var rec = slotHasAudio('dawr') ? playSlotItem('dawr') : null;
    if (rec) text = rec;
    if (islDhikr) islDhikr.textContent = text;
    var ok = rec ? true : speakArabic(text, null, rotateVoice());
    toast('ذكر: ' + text);
    if (!ok && force) setTimeout(function () { toast('لا يوجد صوت عربي على الجهاز'); }, 2400);
    return ok;
  }

  /* ---- أذكار الصباح والمساء ---- */
  var adhkarIdx = { m: 0, e: 0 }, adhkarSlot = '';
  function cairoNow(date) {
    var d = date || new Date();
    try {
      var dtf = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', hour12: false,
        year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
      var p = {};
      dtf.formatToParts(d).forEach(function (x) { if (x.type !== 'literal') p[x.type] = x.value; });
      return { y: +p.year, m: +p.month, d: +p.day, h: (+p.hour) % 24, min: +p.minute };
    } catch (e) {
      return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), h: d.getHours(), min: d.getMinutes() };
    }
  }

  function prayerListFor(now) {
    var c = cairoNow(now);
    var key = c.y + '-' + c.m + '-' + c.d;
    if (prayerCache.key === key && prayerCache.list.length) return prayerCache.list;
    try { return computePrayers(now); } catch (e) { return []; }
  }
  function adhkarTick(force, when) {
    if (store.settings.adhkar === false && !force) return false;
    if (voiceBusy()) return false;
    var now = when instanceof Date ? when : new Date();
    var list = prayerListFor(now);
    if (!list.length) return false;
    var m = function (p) { return p.h * 60 + p.m; };
    var cn = cairoNow(now);
    var mins = cn.h * 60 + cn.min;
    var slot = null;
    if (mins >= m(list[0]) && mins < m(list[1]) + 30) slot = 'm';        /* الصبح: من الفجر لحد الشروق + نص ساعة */
    else if (mins >= m(list[3]) && mins < m(list[5])) slot = 'e';        /* المساء: من العصر للعشاء */
    else if (cn.h >= 22) slot = 's';                                     /* قبل النوم */
    else if (cn.h >= 5 && cn.h < 9) slot = 'w';                          /* عند الاستيقاظ */
    if (!slot) return false;
    var slotKey = cn.y + '-' + cn.m + '-' + cn.d + ':' + slot + ':' +
      ((slot === 's' || slot === 'w') ? Math.floor(mins / 60) : Math.floor(mins / 10));
    if (adhkarSlot === slotKey) return false;
    adhkarSlot = slotKey;
    var arr = slot === 'm' ? ADHKAR_SABAH : (slot === 'e' ? ADHKAR_MASA :
      (slot === 's' ? ['بِاسْمِكَ اللَّهُمَّ أَمُوتُ وَأَحْيَا', 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، سُبْحَانَ اللَّهِ الْعَظِيمِ'] :
       ['الْحَمْدُ لِلَّهِ الَّذِي أَحْيَانَا بَعْدَ مَا أَمَاتَنَا وَإِلَيْهِ النُّشُورُ', 'أَصْبَحْنَا وَأَصْبَحَ الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ']));
    var text = arr[adhkarIdx[slot] % arr.length];
    adhkarIdx[slot]++;
    var useSlot = slot === 'm' ? 'sabah' : (slot === 'e' ? 'masa' : '');
    var recA = (useSlot && slotHasAudio(useSlot)) ? playSlotItem(useSlot) : null;
    if (recA) text = recA;
    if (islDhikr) islDhikr.textContent = text;
    var okA = recA ? true : speakArabic(text);
    toast((slot === 'm' ? 'أذكار الصباح: ' : slot === 'e' ? 'أذكار المساء: ' : '') + text);
    return okA;
  }

  /* ---- الأذان ---- */
  var adhanAudio = null, adhanLastKey = '', adhanPlaying = false;
  function adhanStop() {
    if (adhanAudio) { try { adhanAudio.pause(); adhanAudio.currentTime = 0; } catch (e) {} }
    adhanPlaying = false;
    var bar = $('adhanBar');
    if (bar) bar.hidden = true;
    document.documentElement.classList.remove('adhan-playing');
    if (islPray) islPray.textContent = nextPrayer();
  }
  function adhanVol() {
    var v = store.settings.adhanVolume;
    if (typeof v !== 'number' || isNaN(v)) return 1;
    return Math.max(0, Math.min(1, v));
  }
  function adhanVoiceSrc() { return store.settings.adhanVoice || 'audio/adhan.ogg'; }
  function playAdhan(name) {
    try {
      var _src = adhanVoiceSrc();
      if (!adhanAudio || adhanAudio.dataset.src !== _src) {
        adhanAudio = new Audio(_src);
        adhanAudio.dataset.src = _src;
        adhanAudio.preload = 'auto';
        adhanAudio.addEventListener('ended', function () {
          adhanPlaying = false;
          var b = $('adhanBar'); if (b) b.hidden = true;
          document.documentElement.classList.remove('adhan-playing');
          if (islPray) islPray.textContent = nextPrayer();
          /* القرآن مربوط بنفس النظام: آية بعد الأذان */
          if (store.settings.quranAtPrayer !== false) setTimeout(function () { ayahTick(true); }, 900);
        });
      }
      adhanAudio.currentTime = 0;
      adhanAudio.volume = adhanVol();
      var pr = adhanAudio.play();
      if (pr && pr.catch) pr.catch(function () { toast('تعذّر تشغيل صوت الأذان'); });
      adhanPlaying = true;
    } catch (e) { toast('تعذّر تشغيل صوت الأذان'); }
    var bar = $('adhanBar'), nm = $('adhanName');
    if (bar) bar.hidden = false;
    document.documentElement.classList.add('adhan-playing');
    if (nm) nm.textContent = 'حان الآن وقت صلاة ' + name;
    if (islPray) islPray.textContent = 'أذان ' + name;
    notify('الأذان: ' + name);
  }
  /* أزرار ضبط الأذان والأذكار تحت المواقيت في الكبسولة الديناميكية */
  (function wireIslandAdhan() {
    var b = $('islAdhan'), t = $('islAdhanTest'), o = $('islAdhkarOpen');
    function paint() {
      if (!b) return;
      var on = store.settings.adhan !== false;
      b.textContent = on ? 'الأذان: يعمل' : 'الأذان: متوقف';
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    if (b) b.addEventListener('click', function () {
      store.settings.adhan = (store.settings.adhan === false);
      persist(); paint();
      toast(store.settings.adhan ? 'الأذان شغال على المواقيت' : 'الأذان مقفول');
    });
    if (t) t.addEventListener('click', function () {
      playAdhan('الظهر');
      toast('شغّلنا صوت الأذان — لو مش سامع حاجة ارفع صوت الجهاز');
    });
    if (o) o.addEventListener('click', function () {
      try { show('adhkar'); } catch (e) {}
      try { if (typeof azShowTab === 'function') azShowTab('ctl'); } catch (e) {}
    });
    paint();
  })();

  /* ---------------- تبويب الأذان (v1.7.44) ---------------- */
  var ADHAN_VOICES = [
    { f: 'audio/adhan.ogg', n: 'أذان المسجد النبوي', d: '٣:٠٦' },
    { f: 'audio/adhan_aaqib.mp3', n: 'أذان عقيب عزيز', d: '١:٢٦' },
    { f: 'audio/adhan_fakhry.mp3', n: 'أذان صباح فخري', d: '٢:٣٨' }
  ];
  var ADHAN_PRAYS = [
    { id: 'fajr', n: 'الفجر' }, { id: 'dhuhr', n: 'الظهر' }, { id: 'asr', n: 'العصر' },
    { id: 'maghrib', n: 'المغرب' }, { id: 'isha', n: 'العشاء' }
  ];
  function adhanPrayers() {
    var m = store.settings.adhanPrayers;
    if (!m || typeof m !== 'object') {
      m = { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true };
      store.settings.adhanPrayers = m;
    }
    return m;
  }
  function adhanPrayerId(arName) {
    for (var i = 0; i < ADHAN_PRAYS.length; i++) if (ADHAN_PRAYS[i].n === arName) return ADHAN_PRAYS[i].id;
    return '';
  }
  function adhanOnFor(arName) {
    if (store.settings.adhan === false) return false;
    var id = adhanPrayerId(arName);
    if (!id) return true;
    return adhanPrayers()[id] !== false;
  }
  var adBuilt = false;
  function adPaint() {
    var map = adhanPrayers();
    var rows = document.querySelectorAll('#adPrays .ad-row');
    for (var i = 0; i < rows.length; i++) {
      var on = map[rows[i].dataset.p] !== false;
      rows[i].classList.toggle('on', on);
      rows[i].setAttribute('aria-checked', on ? 'true' : 'false');
    }
    var vs = document.querySelectorAll('#adVoices .ad-voice');
    for (var j = 0; j < vs.length; j++) vs[j].classList.toggle('on', vs[j].dataset.v === adhanVoiceSrc());
    var vol = $('adVol'), vv = $('adVolVal');
    if (vol) vol.value = String(Math.round(adhanVol() * 100));
    if (vv) vv.textContent = arNum(Math.round(adhanVol() * 100)) + '٪';
    var st = $('adStat');
    if (st) {
      var cnt = 0;
      for (var k = 0; k < ADHAN_PRAYS.length; k++) if (map[ADHAN_PRAYS[k].id] !== false) cnt++;
      st.textContent = (store.settings.adhan === false) ? 'الأذان مقفول من الكبسولة' : 'شغال على ' + arNum(cnt) + ' صلوات من ٥';
    }
  }
  function adInit() {
    var prays = $('adPrays'), voices = $('adVoices');
    if (!prays || !voices) return;
    if (!adBuilt) {
      adBuilt = true;
      prays.innerHTML = ADHAN_PRAYS.map(function (p) {
        return '<button class="ad-row" data-p="' + p.id + '" role="switch" aria-checked="true"><span class="ad-name">' + p.n + '</span><span class="ad-sw" aria-hidden="true"></span></button>';
      }).join('');
      voices.innerHTML = ADHAN_VOICES.map(function (v) {
        return '<button class="ad-voice" data-v="' + v.f + '"><span class="ad-vname">' + v.n + '</span><span class="ad-vdur">' + v.d + '</span></button>';
      }).join('');
      prays.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('.ad-row') : null;
        if (!b) return;
        var map = adhanPrayers(), id = b.dataset.p;
        map[id] = (map[id] === false);
        persist(); adPaint();
        var nm = '';
        for (var i = 0; i < ADHAN_PRAYS.length; i++) if (ADHAN_PRAYS[i].id === id) nm = ADHAN_PRAYS[i].n;
        toast('أذان ' + nm + (map[id] ? ' شغال' : ' مقفول'));
      });
      voices.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('.ad-voice') : null;
        if (!b) return;
        store.settings.adhanVoice = b.dataset.v;
        persist(); adPaint();
        playAdhan('الظهر');
        toast('المؤذن اتغيّر — ده نموذج');
      });
      var volEl = $('adVol');
      if (volEl) volEl.addEventListener('input', function () {
        store.settings.adhanVolume = Math.max(0, Math.min(100, +volEl.value)) / 100;
        if (adhanAudio) adhanAudio.volume = adhanVol();
        var vv2 = $('adVolVal');
        if (vv2) vv2.textContent = arNum(Math.round(adhanVol() * 100)) + '٪';
        persist();
      });
      var tb = $('adTest');
      if (tb) tb.addEventListener('click', function () { playAdhan('الظهر'); toast('بيشتغل الأذان — لو مش سامع ارفع صوت الجهاز'); });
      var sb = $('adStop');
      if (sb) sb.addEventListener('click', function () { adhanStop(); });
    }
    adPaint();
  }
  window.__sarrabAdhanState = function () {
    return { master: store.settings.adhan !== false, prayers: adhanPrayers(), voice: adhanVoiceSrc(), vol: adhanVol(),
             playing: adhanPlaying, times: (prayerCache.list || []).map(function (p) { return { n: p.name, h: p.h, m: p.m }; }) };
  };

  function adhanCheck(nowDate) {
    var now = nowDate || new Date();
    var list = prayerListFor(now);
    if (!list.length) return false;
    var cn = cairoNow(now);
    var mins = cn.h * 60 + cn.min;
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (p.name === 'الشروق') continue;              /* الشروق مش صلاة */
      /* نافذة دقيقتين بعد الموعد: لو الفحص اتأخر لحظة أو الجهاز كان نايم ميفوتش الأذان */
      var _diff = mins - (p.h * 60 + p.m);
      if (_diff < 0 || _diff > 2) continue;
      if (!adhanOnFor(p.name)) continue;
      var k = cn.y + '-' + cn.m + '-' + cn.d + ':' + p.name;
      if (adhanLastKey === k) return false;
      adhanLastKey = k;
      playAdhan(p.name);
      return true;
    }
    return false;
  }

  (function wireAudio() {
    var t = $('btnTestVoice'), c = $('vpClose'), sp = $('vpSpeak'), st = $('adhanStop');
    if (t) t.addEventListener('click', testVoice);
    if (c) c.addEventListener('click', function () { if (voicePanelEl) voicePanelEl.hidden = true; });
    if (sp) sp.addEventListener('click', function () {
      var ok = speakArabic('سبحان الله وبحمده، سبحان الله العظيم');
      if (vpMsg) vpMsg.textContent = ok ? 'ينطق الآن…' : 'لا يوجد صوت عربي على الجهاز — يجب تنزيل صوت عربي من إعدادات ويندوز.';
    });
    if (st) st.addEventListener('click', adhanStop);
    var sel = $('vpVoice'), r = $('vpRate'), pt = $('vpPitch');
    if (sel) sel.addEventListener('change', function () {
      voiceCfg().name = sel.value; persist();
      speakArabic('سبحان الله وبحمده، سبحان الله العظيم');
    });
    if (r) r.addEventListener('input', function () {
      voiceCfg().rate = parseFloat(r.value) || 1; persist();
      var rv = $('vpRateV'); if (rv) rv.textContent = arNum(voiceCfg().rate.toFixed(2));
    });
    if (pt) pt.addEventListener('input', function () {
      voiceCfg().pitch = parseFloat(pt.value) || 1; persist();
      var pv = $('vpPitchV'); if (pv) pv.textContent = arNum(voiceCfg().pitch.toFixed(2));
    });
    if ('speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = function () { if (voicePanelEl && !voicePanelEl.hidden) renderVoicePanel(); };
    }
  })();


  /* ---------------- الثيمات: لكل ثيم صورته الخاصة ومجموعة رموز تصميم كاملة ----------------
     (لون التمييز، الأسطح زجاج/مطفي، الحواف، الأيقونات، توهّج الحلقة، شريط التنقل، ألوان النص) */
  var THEMES = [
    { id: 't001', t: 'قبة عثمانية', img: 't001.jpg', grp: 'مختارة', acc: '#b8babd', hi: '#ddd9cd', mid: '#939597', lo: '#4d4e4f', rgb: '184,186,189', surf: '11,11,13', txt: '#e8e2d5', dim: '#b8af9c', mode: 'dark', scrim: 0.36, sh: { btn: '16px', panel: '20px', card: '18px', blur: '16px', a: 0.7, b: 0.88, ring: 0.5 }, tabs: 'line', icons: 'outline', tabR: '8px' , font:'Cairo' },
    { id: 't002', t: 'مكتبة خشب عتيقة', img: 't002.jpg', grp: 'مختارة', acc: '#cb9d69', hi: '#e6cdaa', mid: '#a27e54', lo: '#55422c', rgb: '203,157,105', surf: '16,11,6', txt: '#ebdec8', dim: '#bda989', mode: 'dark', scrim: 0.35, sh: { btn: '8px', panel: '12px', card: '10px', blur: '6px', a: 0.8, b: 0.92, ring: 0.34 }, tabs: 'pill', icons: 'fill', tabR: '999px' , font:'Tajawal' },
    { id: 't003', t: 'أرفف حديثة', img: 't003.jpg', grp: 'مختارة', acc: '#54565a', hi: '#353739', mid: '#434548', lo: '#232426', rgb: '84,86,90', surf: '242,239,233', txt: '#1a1611', dim: '#484238', mode: 'light', scrim: 0.47, sh: { btn: '3px', panel: '6px', card: '4px', blur: '0px', a: 0.88, b: 0.95, ring: 0.2 }, tabs: 'block', icons: 'dot', tabR: '4px' , font:'Almarai' },
    { id: 't004', t: 'ورشة مخطوطات', img: 't004.jpg', grp: 'مختارة', acc: '#cb9d69', hi: '#e6cdaa', mid: '#a27e54', lo: '#55422c', rgb: '203,157,105', surf: '16,11,6', txt: '#ebdec8', dim: '#bda989', mode: 'dark', scrim: 0.38, sh: { btn: '4px', panel: '8px', card: '6px', blur: '0px', a: 0.9, b: 0.96, ring: 0.18 }, tabs: 'under', icons: 'outline', tabR: '6px' , font:'Amiri' },
    { id: 't005', t: 'ليل صحراوي', img: 't005.jpg', grp: 'مختارة', acc: '#a2b6d2', hi: '#d5d8d6', mid: '#8292a8', lo: '#444c58', rgb: '162,182,210', surf: '7,10,20', txt: '#e5e1d8', dim: '#b4afa0', mode: 'dark', scrim: 0.32, sh: { btn: '12px', panel: '16px', card: '12px', blur: '24px', a: 0.55, b: 0.78, ring: 0.48 }, tabs: 'line', icons: 'fill', tabR: '8px' , font:'ReemKufi' },
    { id: 't006', t: 'صحن أندلسي', img: 't006.jpg', grp: 'مختارة', acc: '#c29572', hi: '#e2caae', mid: '#9b775b', lo: '#513f30', rgb: '194,149,114', surf: '14,10,8', txt: '#eadcca', dim: '#bba78b', mode: 'dark', scrim: 0.41, sh: { btn: '2px', panel: '4px', card: '3px', blur: '10px', a: 0.72, b: 0.9, ring: 0.4 }, tabs: 'pill', icons: 'dot', tabR: '999px' , font:'ElMessiri' },
    { id: 't007', t: 'آرت ديكو', img: 't007.jpg', grp: 'مختارة', acc: '#cb9d69', hi: '#e6cdaa', mid: '#a27e54', lo: '#55422c', rgb: '203,157,105', surf: '16,11,6', txt: '#ebdec8', dim: '#bda989', mode: 'dark', scrim: 0.35, sh: { btn: '6px', panel: '10px', card: '8px', blur: '4px', a: 0.82, b: 0.93, ring: 0.26 }, tabs: 'block', icons: 'outline', tabR: '4px' , font:'NotoNaskh' },
    { id: 't008', t: 'مكتب هادئ', img: 't008.jpg', grp: 'مختارة', acc: '#604527', hi: '#3d2c18', mid: '#4d371f', lo: '#281d10', rgb: '96,69,39', surf: '244,237,227', txt: '#1a1611', dim: '#484238', mode: 'light', scrim: 0.54, sh: { btn: '10px', panel: '14px', card: '12px', blur: '12px', a: 0.66, b: 0.84, ring: 0.45 }, tabs: 'under', icons: 'fill', tabR: '6px' , font:'NotoKufi' },
    { id: 't009', t: 'برج زجاجي', img: 't009.jpg', grp: 'مختارة', acc: '#b8babd', hi: '#ddd9cd', mid: '#939597', lo: '#4d4e4f', rgb: '184,186,189', surf: '11,11,13', txt: '#e8e2d5', dim: '#b8af9c', mode: 'dark', scrim: 0.38, sh: { btn: '16px', panel: '20px', card: '18px', blur: '16px', a: 0.7, b: 0.88, ring: 0.5 }, tabs: 'line', icons: 'dot', tabR: '8px' , font:'Scheherazade' },
    { id: 't010', t: 'قاعة حجرية', img: 't010.jpg', grp: 'مختارة', acc: '#78b2af', hi: '#c3d6c8', mid: '#608e8c', lo: '#324b4a', rgb: '120,178,175', surf: '6,13,14', txt: '#dfe1d3', dim: '#aaae99', mode: 'dark', scrim: 0.43, sh: { btn: '8px', panel: '12px', card: '10px', blur: '6px', a: 0.8, b: 0.92, ring: 0.34 }, tabs: 'pill', icons: 'outline', tabR: '999px' , font:'Lateef' },
    { id: 't011', t: 'إيوان مقرنص', img: 't011.jpg', grp: 'عمارة إسلامية', acc: '#cb9d69', hi: '#e6cdaa', mid: '#a27e54', lo: '#55422c', rgb: '203,157,105', surf: '16,11,6', txt: '#ebdec8', dim: '#bda989', mode: 'dark', scrim: 0.41, sh: { btn: '3px', panel: '6px', card: '4px', blur: '0px', a: 0.88, b: 0.95, ring: 0.2 }, tabs: 'block', icons: 'fill', tabR: '4px' , font:'Harmattan' },
    { id: 't012', t: 'مدرسة عتيقة', img: 't012.jpg', grp: 'عمارة إسلامية', acc: '#cb9d69', hi: '#e6cdaa', mid: '#a27e54', lo: '#55422c', rgb: '203,157,105', surf: '16,11,6', txt: '#ebdec8', dim: '#bda989', mode: 'dark', scrim: 0.47, sh: { btn: '4px', panel: '8px', card: '6px', blur: '0px', a: 0.9, b: 0.96, ring: 0.18 }, tabs: 'under', icons: 'dot', tabR: '6px' , font:'Mada' },
    { id: 't013', t: 'سقف مقرنصات', img: 't013.jpg', grp: 'عمارة إسلامية', acc: '#cb9d69', hi: '#e6cdaa', mid: '#a27e54', lo: '#55422c', rgb: '203,157,105', surf: '16,11,6', txt: '#ebdec8', dim: '#bda989', mode: 'dark', scrim: 0.36, sh: { btn: '12px', panel: '16px', card: '12px', blur: '24px', a: 0.55, b: 0.78, ring: 0.48 }, tabs: 'line', icons: 'outline', tabR: '8px' , font:'Changa' },
    { id: 't014', t: 'نافذة مشربية', img: 't014.jpg', grp: 'عمارة إسلامية', acc: '#cb9d69', hi: '#e6cdaa', mid: '#a27e54', lo: '#55422c', rgb: '203,157,105', surf: '16,11,6', txt: '#ebdec8', dim: '#bda989', mode: 'dark', scrim: 0.43, sh: { btn: '2px', panel: '4px', card: '3px', blur: '10px', a: 0.72, b: 0.9, ring: 0.4 }, tabs: 'pill', icons: 'fill', tabR: '999px' , font:'Rakkas' },
    { id: 't015', t: 'حمام قديم', img: 't015.jpg', grp: 'عمارة إسلامية', acc: '#ac91bd', hi: '#d9c8cd', mid: '#8a7497', lo: '#483d4f', rgb: '172,145,189', surf: '12,8,16', txt: '#e7dcd5', dim: '#b6a69c', mode: 'dark', scrim: 0.42, sh: { btn: '6px', panel: '10px', card: '8px', blur: '4px', a: 0.82, b: 0.93, ring: 0.26 }, tabs: 'block', icons: 'dot', tabR: '4px' , font:'ArefRuqaa' },
    { id: 't016', t: 'خان قوافل', img: 't016.jpg', grp: 'عمارة إسلامية', acc: '#cb9d69', hi: '#e6cdaa', mid: '#a27e54', lo: '#55422c', rgb: '203,157,105', surf: '16,11,6', txt: '#ebdec8', dim: '#bda989', mode: 'dark', scrim: 0.38, sh: { btn: '10px', panel: '14px', card: '12px', blur: '12px', a: 0.66, b: 0.84, ring: 0.45 }, tabs: 'under', icons: 'outline', tabR: '6px' , font:'Lalezar' },
    { id: 't017', t: 'قيسارية السوق', img: 't017.jpg', grp: 'عمارة إسلامية', acc: '#cb9d69', hi: '#e6cdaa', mid: '#a27e54', lo: '#55422c', rgb: '203,157,105', surf: '16,11,6', txt: '#ebdec8', dim: '#bda989', mode: 'dark', scrim: 0.39, sh: { btn: '16px', panel: '20px', card: '18px', blur: '16px', a: 0.7, b: 0.88, ring: 0.5 }, tabs: 'line', icons: 'fill', tabR: '8px' , font:'Marhey' },
    { id: 't018', t: 'قاعة أعمدة', img: 't018.jpg', grp: 'عمارة إسلامية', acc: '#c29572', hi: '#e2caae', mid: '#9b775b', lo: '#513f30', rgb: '194,149,114', surf: '14,10,8', txt: '#eadcca', dim: '#bba78b', mode: 'dark', scrim: 0.41, sh: { btn: '8px', panel: '12px', card: '10px', blur: '6px', a: 0.8, b: 0.92, ring: 0.34 }, tabs: 'pill', icons: 'dot', tabR: '999px' , font:'Kufam' },
    { id: 't019', t: 'رياض بالليمون', img: 't019.jpg', grp: 'عمارة إسلامية', acc: '#c29572', hi: '#e2caae', mid: '#9b775b', lo: '#513f30', rgb: '194,149,114', surf: '14,10,8', txt: '#eadcca', dim: '#bba78b', mode: 'dark', scrim: 0.42, sh: { btn: '3px', panel: '6px', card: '4px', blur: '0px', a: 0.88, b: 0.95, ring: 0.2 }, tabs: 'block', icons: 'outline', tabR: '4px' , font:'Vazirmatn' },
    { id: 't020', t: 'جدار زليج', img: 't020.jpg', grp: 'عمارة إسلامية', acc: '#75c49c', hi: '#c2ddc0', mid: '#5e9d7d', lo: '#315242', rgb: '117,196,156', surf: '6,16,12', txt: '#dfe3d0', dim: '#aab294', mode: 'dark', scrim: 0.38, sh: { btn: '4px', panel: '8px', card: '6px', blur: '0px', a: 0.9, b: 0.96, ring: 0.18 }, tabs: 'under', icons: 'fill', tabR: '6px' , font:'Alexandria' },
    { id: 't021', t: 'مكتبة دير باروكية', img: 't021.jpg', grp: 'مكتبات', acc: '#c29572', hi: '#e2caae', mid: '#9b775b', lo: '#513f30', rgb: '194,149,114', surf: '14,10,8', txt: '#eadcca', dim: '#bba78b', mode: 'dark', scrim: 0.42, sh: { btn: '12px', panel: '16px', card: '12px', blur: '24px', a: 0.55, b: 0.78, ring: 0.48 }, tabs: 'line', icons: 'dot', tabR: '8px' , font:'IBMPlexArabic' },
    { id: 't022', t: 'سكريبتوريوم', img: 't022.jpg', grp: 'مكتبات', acc: '#c29572', hi: '#e2caae', mid: '#9b775b', lo: '#513f30', rgb: '194,149,114', surf: '14,10,8', txt: '#eadcca', dim: '#bba78b', mode: 'dark', scrim: 0.34, sh: { btn: '2px', panel: '4px', card: '3px', blur: '10px', a: 0.72, b: 0.9, ring: 0.4 }, tabs: 'pill', icons: 'outline', tabR: '999px' , font:'Cairo' },
    { id: 't023', t: 'قاعة قراءة فيكتورية', img: 't023.jpg', grp: 'مكتبات', acc: '#c29572', hi: '#e2caae', mid: '#9b775b', lo: '#513f30', rgb: '194,149,114', surf: '14,10,8', txt: '#eadcca', dim: '#bba78b', mode: 'dark', scrim: 0.36, sh: { btn: '6px', panel: '10px', card: '8px', blur: '4px', a: 0.82, b: 0.93, ring: 0.26 }, tabs: 'block', icons: 'fill', tabR: '4px' , font:'Tajawal' },
    { id: 't024', t: 'مكتبة نادٍ خاص', img: 't024.jpg', grp: 'مكتبات', acc: '#c29572', hi: '#e2caae', mid: '#9b775b', lo: '#513f30', rgb: '194,149,114', surf: '14,10,8', txt: '#eadcca', dim: '#bba78b', mode: 'dark', scrim: 0.33, sh: { btn: '10px', panel: '14px', card: '12px', blur: '12px', a: 0.66, b: 0.84, ring: 0.45 }, tabs: 'under', icons: 'dot', tabR: '6px' , font:'Almarai' },
    { id: 't025', t: 'مكتبة قديمة للبيع', img: 't025.jpg', grp: 'مكتبات', acc: '#a2b6d2', hi: '#d5d8d6', mid: '#8292a8', lo: '#444c58', rgb: '162,182,210', surf: '7,10,20', txt: '#e5e1d8', dim: '#b4afa0', mode: 'dark', scrim: 0.38, sh: { btn: '16px', panel: '20px', card: '18px', blur: '16px', a: 0.7, b: 0.88, ring: 0.5 }, tabs: 'line', icons: 'outline', tabR: '8px' , font:'Amiri' },
    { id: 't026', t: 'مكتبة مسلسلة', img: 't026.jpg', grp: 'مكتبات', acc: '#c29572', hi: '#e2caae', mid: '#9b775b', lo: '#513f30', rgb: '194,149,114', surf: '14,10,8', txt: '#eadcca', dim: '#bba78b', mode: 'dark', scrim: 0.37, sh: { btn: '8px', panel: '12px', card: '10px', blur: '6px', a: 0.8, b: 0.92, ring: 0.34 }, tabs: 'pill', icons: 'fill', tabR: '999px' , font:'ReemKufi' },
    { id: 't027', t: 'غرفة الخرائط', img: 't027.jpg', grp: 'مكتبات', acc: '#c29572', hi: '#e2caae', mid: '#9b775b', lo: '#513f30', rgb: '194,149,114', surf: '14,10,8', txt: '#eadcca', dim: '#bba78b', mode: 'dark', scrim: 0.37, sh: { btn: '3px', panel: '6px', card: '4px', blur: '0px', a: 0.88, b: 0.95, ring: 0.2 }, tabs: 'block', icons: 'dot', tabR: '4px' , font:'ElMessiri' },
    { id: 't028', t: 'مرصد فلكي', img: 't028.jpg', grp: 'مكتبات', acc: '#c29572', hi: '#e2caae', mid: '#9b775b', lo: '#513f30', rgb: '194,149,114', surf: '14,10,8', txt: '#eadcca', dim: '#bba78b', mode: 'dark', scrim: 0.35, sh: { btn: '4px', panel: '8px', card: '6px', blur: '0px', a: 0.9, b: 0.96, ring: 0.18 }, tabs: 'under', icons: 'outline', tabR: '6px' , font:'NotoNaskh' },
    { id: 't029', t: 'ديوان عثماني', img: 't029.jpg', grp: 'مكتبات', acc: '#dab869', hi: '#ecd9aa', mid: '#ae9354', lo: '#5c4d2c', rgb: '218,184,105', surf: '14,11,5', txt: '#ede2c8', dim: '#c0af89', mode: 'dark', scrim: 0.38, sh: { btn: '12px', panel: '16px', card: '12px', blur: '24px', a: 0.55, b: 0.78, ring: 0.48 }, tabs: 'line', icons: 'fill', tabR: '8px' , font:'NotoKufi' },
    { id: 't030', t: 'ورشة المنمنمات', img: 't030.jpg', grp: 'مكتبات', acc: '#78b2af', hi: '#c3d6c8', mid: '#608e8c', lo: '#324b4a', rgb: '120,178,175', surf: '6,13,14', txt: '#dfe1d3', dim: '#aaae99', mode: 'dark', scrim: 0.4, sh: { btn: '2px', panel: '4px', card: '3px', blur: '10px', a: 0.72, b: 0.9, ring: 0.4 }, tabs: 'pill', icons: 'dot', tabR: '999px' , font:'Scheherazade' },
    { id: 't031', t: 'مكتبة مغولية', img: 't031.jpg', grp: 'مكتبات', acc: '#dab869', hi: '#ecd9aa', mid: '#ae9354', lo: '#5c4d2c', rgb: '218,184,105', surf: '14,11,5', txt: '#ede2c8', dim: '#c0af89', mode: 'dark', scrim: 0.39, sh: { btn: '6px', panel: '10px', card: '8px', blur: '4px', a: 0.82, b: 0.93, ring: 0.26 }, tabs: 'block', icons: 'outline', tabR: '4px' , font:'Lateef' },
    { id: 't032', t: 'مكتبة رياض', img: 't032.jpg', grp: 'مكتبات', acc: '#dab869', hi: '#ecd9aa', mid: '#ae9354', lo: '#5c4d2c', rgb: '218,184,105', surf: '14,11,5', txt: '#ede2c8', dim: '#c0af89', mode: 'dark', scrim: 0.37, sh: { btn: '10px', panel: '14px', card: '12px', blur: '12px', a: 0.66, b: 0.84, ring: 0.45 }, tabs: 'under', icons: 'fill', tabR: '6px' , font:'Harmattan' },
    { id: 't033', t: 'مكتبة خرسانية', img: 't033.jpg', grp: 'عمارة حديثة', acc: '#dab869', hi: '#ecd9aa', mid: '#ae9354', lo: '#5c4d2c', rgb: '218,184,105', surf: '14,11,5', txt: '#ede2c8', dim: '#c0af89', mode: 'dark', scrim: 0.4, sh: { btn: '16px', panel: '20px', card: '18px', blur: '16px', a: 0.7, b: 0.88, ring: 0.5 }, tabs: 'line', icons: 'dot', tabR: '8px' , font:'Mada' },
    { id: 't034', t: 'مكتبة خشب أسود', img: 't034.jpg', grp: 'عمارة حديثة', acc: '#b8babd', hi: '#ddd9cd', mid: '#939597', lo: '#4d4e4f', rgb: '184,186,189', surf: '11,11,13', txt: '#e8e2d5', dim: '#b8af9c', mode: 'dark', scrim: 0.38, sh: { btn: '8px', panel: '12px', card: '10px', blur: '6px', a: 0.8, b: 0.92, ring: 0.34 }, tabs: 'pill', icons: 'outline', tabR: '999px' , font:'Changa' },
    { id: 't035', t: 'أتريوم زجاجي', img: 't035.jpg', grp: 'عمارة حديثة', acc: '#ac91bd', hi: '#d9c8cd', mid: '#8a7497', lo: '#483d4f', rgb: '172,145,189', surf: '12,8,16', txt: '#e7dcd5', dim: '#b6a69c', mode: 'dark', scrim: 0.5, sh: { btn: '3px', panel: '6px', card: '4px', blur: '0px', a: 0.88, b: 0.95, ring: 0.2 }, tabs: 'block', icons: 'fill', tabR: '4px' , font:'Rakkas' },
    { id: 't036', t: 'أرشيف تحت الأرض', img: 't036.jpg', grp: 'عمارة حديثة', acc: '#b8babd', hi: '#ddd9cd', mid: '#939597', lo: '#4d4e4f', rgb: '184,186,189', surf: '11,11,13', txt: '#e8e2d5', dim: '#b8af9c', mode: 'dark', scrim: 0.38, sh: { btn: '4px', panel: '8px', card: '6px', blur: '0px', a: 0.9, b: 0.96, ring: 0.18 }, tabs: 'under', icons: 'dot', tabR: '6px' , font:'ArefRuqaa' },
    { id: 't037', t: 'جاليري منحوتات', img: 't037.jpg', grp: 'عمارة حديثة', acc: '#b86665', hi: '#ddb7a9', mid: '#935251', lo: '#4d2b2a', rgb: '184,102,101', surf: '15,7,8', txt: '#e8d6c8', dim: '#b89d88', mode: 'dark', scrim: 0.32, sh: { btn: '12px', panel: '16px', card: '12px', blur: '24px', a: 0.55, b: 0.78, ring: 0.48 }, tabs: 'line', icons: 'outline', tabR: '8px' , font:'Lalezar' },
    { id: 't038', t: 'كنيسة مكتبة', img: 't038.jpg', grp: 'عمارة حديثة', acc: '#dab869', hi: '#ecd9aa', mid: '#ae9354', lo: '#5c4d2c', rgb: '218,184,105', surf: '14,11,5', txt: '#ede2c8', dim: '#c0af89', mode: 'dark', scrim: 0.42, sh: { btn: '2px', panel: '4px', card: '3px', blur: '10px', a: 0.72, b: 0.9, ring: 0.4 }, tabs: 'pill', icons: 'fill', tabR: '999px' , font:'Marhey' },
    { id: 't039', t: 'لوفت صناعي', img: 't039.jpg', grp: 'عمارة حديثة', acc: '#dab869', hi: '#ecd9aa', mid: '#ae9354', lo: '#5c4d2c', rgb: '218,184,105', surf: '14,11,5', txt: '#ede2c8', dim: '#c0af89', mode: 'dark', scrim: 0.37, sh: { btn: '6px', panel: '10px', card: '8px', blur: '4px', a: 0.82, b: 0.93, ring: 0.26 }, tabs: 'block', icons: 'dot', tabR: '4px' , font:'Kufam' },
    { id: 't040', t: 'أرشيف ياباني', img: 't040.jpg', grp: 'عمارة حديثة', acc: '#75c49c', hi: '#c2ddc0', mid: '#5e9d7d', lo: '#315242', rgb: '117,196,156', surf: '6,16,12', txt: '#dfe3d0', dim: '#aab294', mode: 'dark', scrim: 0.42, sh: { btn: '10px', panel: '14px', card: '12px', blur: '12px', a: 0.66, b: 0.84, ring: 0.45 }, tabs: 'under', icons: 'outline', tabR: '6px' , font:'Vazirmatn' },
    { id: 't041', t: 'منحدر خرساني', img: 't041.jpg', grp: 'عمارة حديثة', acc: '#b8babd', hi: '#ddd9cd', mid: '#939597', lo: '#4d4e4f', rgb: '184,186,189', surf: '11,11,13', txt: '#e8e2d5', dim: '#b8af9c', mode: 'dark', scrim: 0.37, sh: { btn: '16px', panel: '20px', card: '18px', blur: '16px', a: 0.7, b: 0.88, ring: 0.5 }, tabs: 'line', icons: 'fill', tabR: '8px' , font:'Alexandria' },
    { id: 't042', t: 'دفيئة قراءة', img: 't042.jpg', grp: 'عمارة حديثة', acc: '#dab869', hi: '#ecd9aa', mid: '#ae9354', lo: '#5c4d2c', rgb: '218,184,105', surf: '14,11,5', txt: '#ede2c8', dim: '#c0af89', mode: 'dark', scrim: 0.39, sh: { btn: '8px', panel: '12px', card: '10px', blur: '6px', a: 0.8, b: 0.92, ring: 0.34 }, tabs: 'pill', icons: 'dot', tabR: '999px' , font:'IBMPlexArabic' },
    { id: 't043', t: 'مكتبة السطح', img: 't043.jpg', grp: 'عمارة حديثة', acc: '#b8babd', hi: '#ddd9cd', mid: '#939597', lo: '#4d4e4f', rgb: '184,186,189', surf: '11,11,13', txt: '#e8e2d5', dim: '#b8af9c', mode: 'dark', scrim: 0.4, sh: { btn: '3px', panel: '6px', card: '4px', blur: '0px', a: 0.88, b: 0.95, ring: 0.2 }, tabs: 'block', icons: 'outline', tabR: '4px' , font:'Cairo' },
    { id: 't044', t: 'قاعة بلاط', img: 't044.jpg', grp: 'عمارة حديثة', acc: '#dab869', hi: '#ecd9aa', mid: '#ae9354', lo: '#5c4d2c', rgb: '218,184,105', surf: '14,11,5', txt: '#ede2c8', dim: '#c0af89', mode: 'dark', scrim: 0.41, sh: { btn: '4px', panel: '8px', card: '6px', blur: '0px', a: 0.9, b: 0.96, ring: 0.18 }, tabs: 'under', icons: 'fill', tabR: '6px' , font:'Tajawal' },
    { id: 't045', t: 'ضوء شموع', img: 't045.jpg', grp: 'ضوء وطقس', acc: '#a2b6d2', hi: '#d5d8d6', mid: '#8292a8', lo: '#444c58', rgb: '162,182,210', surf: '7,10,20', txt: '#e5e1d8', dim: '#b4afa0', mode: 'dark', scrim: 0.32, sh: { btn: '12px', panel: '16px', card: '12px', blur: '24px', a: 0.55, b: 0.78, ring: 0.48 }, tabs: 'line', icons: 'dot', tabR: '8px' , font:'Almarai' },
    { id: 't046', t: 'مصابيح زيت', img: 't046.jpg', grp: 'ضوء وطقس', acc: '#dab869', hi: '#ecd9aa', mid: '#ae9354', lo: '#5c4d2c', rgb: '218,184,105', surf: '14,11,5', txt: '#ede2c8', dim: '#c0af89', mode: 'dark', scrim: 0.35, sh: { btn: '2px', panel: '4px', card: '3px', blur: '10px', a: 0.72, b: 0.9, ring: 0.4 }, tabs: 'pill', icons: 'outline', tabR: '999px' , font:'Amiri' },
    { id: 't047', t: 'مكتبة بمدفأة', img: 't047.jpg', grp: 'ضوء وطقس', acc: '#dab869', hi: '#ecd9aa', mid: '#ae9354', lo: '#5c4d2c', rgb: '218,184,105', surf: '14,11,5', txt: '#ede2c8', dim: '#c0af89', mode: 'dark', scrim: 0.33, sh: { btn: '6px', panel: '10px', card: '8px', blur: '4px', a: 0.82, b: 0.93, ring: 0.26 }, tabs: 'block', icons: 'fill', tabR: '4px' , font:'ReemKufi' },
    { id: 't048', t: 'قمر على القاعة', img: 't048.jpg', grp: 'ضوء وطقس', acc: '#b8babd', hi: '#ddd9cd', mid: '#939597', lo: '#4d4e4f', rgb: '184,186,189', surf: '11,11,13', txt: '#e8e2d5', dim: '#b8af9c', mode: 'dark', scrim: 0.4, sh: { btn: '10px', panel: '14px', card: '12px', blur: '12px', a: 0.66, b: 0.84, ring: 0.45 }, tabs: 'under', icons: 'dot', tabR: '6px' , font:'ElMessiri' },
    { id: 't049', t: 'فجر بين الأقواس', img: 't049.jpg', grp: 'ضوء وطقس', acc: '#e0d4bb', hi: '#eee4cc', mid: '#b3aa96', lo: '#5e594f', rgb: '224,212,187', surf: '13,12,10', txt: '#eee6d4', dim: '#c1b59b', mode: 'dark', scrim: 0.49, sh: { btn: '16px', panel: '20px', card: '18px', blur: '16px', a: 0.7, b: 0.88, ring: 0.5 }, tabs: 'line', icons: 'outline', tabR: '8px' , font:'NotoNaskh' },
    { id: 't050', t: 'مطر على الزجاج', img: 't050.jpg', grp: 'ضوء وطقس', acc: '#78b2af', hi: '#c3d6c8', mid: '#608e8c', lo: '#324b4a', rgb: '120,178,175', surf: '6,13,14', txt: '#dfe1d3', dim: '#aaae99', mode: 'dark', scrim: 0.35, sh: { btn: '8px', panel: '12px', card: '10px', blur: '6px', a: 0.8, b: 0.92, ring: 0.34 }, tabs: 'pill', icons: 'fill', tabR: '999px' , font:'NotoKufi' },
    { id: 't051', t: 'ثلج خارج والنافذة', img: 't051.jpg', grp: 'ضوء وطقس', acc: '#e0d4bb', hi: '#eee4cc', mid: '#b3aa96', lo: '#5e594f', rgb: '224,212,187', surf: '13,12,10', txt: '#eee6d4', dim: '#c1b59b', mode: 'dark', scrim: 0.38, sh: { btn: '3px', panel: '6px', card: '4px', blur: '0px', a: 0.88, b: 0.95, ring: 0.2 }, tabs: 'block', icons: 'dot', tabR: '4px' , font:'Scheherazade' },
    { id: 't052', t: 'ضباب وفوانيس', img: 't052.jpg', grp: 'ضوء وطقس', acc: '#e0d4bb', hi: '#eee4cc', mid: '#b3aa96', lo: '#5e594f', rgb: '224,212,187', surf: '13,12,10', txt: '#eee6d4', dim: '#c1b59b', mode: 'dark', scrim: 0.45, sh: { btn: '4px', panel: '8px', card: '6px', blur: '0px', a: 0.9, b: 0.96, ring: 0.18 }, tabs: 'under', icons: 'outline', tabR: '6px' , font:'Lateef' },
    { id: 't053', t: 'أشعة من مشربية', img: 't053.jpg', grp: 'ضوء وطقس', acc: '#e0d4bb', hi: '#eee4cc', mid: '#b3aa96', lo: '#5e594f', rgb: '224,212,187', surf: '13,12,10', txt: '#eee6d4', dim: '#c1b59b', mode: 'dark', scrim: 0.41, sh: { btn: '12px', panel: '16px', card: '12px', blur: '24px', a: 0.55, b: 0.78, ring: 0.48 }, tabs: 'line', icons: 'fill', tabR: '8px' , font:'Harmattan' },
    { id: 't054', t: 'ثريا كبيرة', img: 't054.jpg', grp: 'ضوء وطقس', acc: '#e0d4bb', hi: '#eee4cc', mid: '#b3aa96', lo: '#5e594f', rgb: '224,212,187', surf: '13,12,10', txt: '#eee6d4', dim: '#c1b59b', mode: 'dark', scrim: 0.39, sh: { btn: '2px', panel: '4px', card: '3px', blur: '10px', a: 0.72, b: 0.9, ring: 0.4 }, tabs: 'pill', icons: 'dot', tabR: '999px' , font:'Mada' },
    { id: 't055', t: 'كتب متراكمة', img: 't055.jpg', grp: 'مخطوطات وتحف', acc: '#ac91bd', hi: '#d9c8cd', mid: '#8a7497', lo: '#483d4f', rgb: '172,145,189', surf: '12,8,16', txt: '#e7dcd5', dim: '#b6a69c', mode: 'dark', scrim: 0.37, sh: { btn: '6px', panel: '10px', card: '8px', blur: '4px', a: 0.82, b: 0.93, ring: 0.26 }, tabs: 'block', icons: 'outline', tabR: '4px' , font:'Changa' },
    { id: 't056', t: 'مخطوط مذهّب', img: 't056.jpg', grp: 'مخطوطات وتحف', acc: '#e0d4bb', hi: '#eee4cc', mid: '#b3aa96', lo: '#5e594f', rgb: '224,212,187', surf: '13,12,10', txt: '#eee6d4', dim: '#c1b59b', mode: 'dark', scrim: 0.44, sh: { btn: '10px', panel: '14px', card: '12px', blur: '12px', a: 0.66, b: 0.84, ring: 0.45 }, tabs: 'under', icons: 'fill', tabR: '6px' , font:'Rakkas' },
    { id: 't057', t: 'أسطرلاب نحاسي', img: 't057.jpg', grp: 'مخطوطات وتحف', acc: '#e0d4bb', hi: '#eee4cc', mid: '#b3aa96', lo: '#5e594f', rgb: '224,212,187', surf: '13,12,10', txt: '#eee6d4', dim: '#c1b59b', mode: 'dark', scrim: 0.39, sh: { btn: '16px', panel: '20px', card: '18px', blur: '16px', a: 0.7, b: 0.88, ring: 0.5 }, tabs: 'line', icons: 'dot', tabR: '8px' , font:'ArefRuqaa' },
    { id: 't058', t: 'دواة وريشة', img: 't058.jpg', grp: 'مخطوطات وتحف', acc: '#e0d4bb', hi: '#eee4cc', mid: '#b3aa96', lo: '#5e594f', rgb: '224,212,187', surf: '13,12,10', txt: '#eee6d4', dim: '#c1b59b', mode: 'dark', scrim: 0.34, sh: { btn: '8px', panel: '12px', card: '10px', blur: '6px', a: 0.8, b: 0.92, ring: 0.34 }, tabs: 'pill', icons: 'outline', tabR: '999px' , font:'Lalezar' },
    { id: 't059', t: 'جلد مذهّب الأطراف', img: 't059.jpg', grp: 'مخطوطات وتحف', acc: '#e0d4bb', hi: '#eee4cc', mid: '#b3aa96', lo: '#5e594f', rgb: '224,212,187', surf: '13,12,10', txt: '#eee6d4', dim: '#c1b59b', mode: 'dark', scrim: 0.35, sh: { btn: '3px', panel: '6px', card: '4px', blur: '0px', a: 0.88, b: 0.95, ring: 0.2 }, tabs: 'block', icons: 'fill', tabR: '4px' , font:'Marhey' },
    { id: 't060', t: 'مصحف على رحل', img: 't060.jpg', grp: 'مخطوطات وتحف', acc: '#75c49c', hi: '#c2ddc0', mid: '#5e9d7d', lo: '#315242', rgb: '117,196,156', surf: '6,16,12', txt: '#dfe3d0', dim: '#aab294', mode: 'dark', scrim: 0.35, sh: { btn: '4px', panel: '8px', card: '6px', blur: '0px', a: 0.9, b: 0.96, ring: 0.18 }, tabs: 'under', icons: 'dot', tabR: '6px' , font:'Kufam' },
    { id: 't061', t: 'تفصيل زليج وذهب', img: 't061.jpg', grp: 'مخطوطات وتحف', acc: '#e0d4bb', hi: '#eee4cc', mid: '#b3aa96', lo: '#5e594f', rgb: '224,212,187', surf: '13,12,10', txt: '#eee6d4', dim: '#c1b59b', mode: 'dark', scrim: 0.37, sh: { btn: '12px', panel: '16px', card: '12px', blur: '24px', a: 0.55, b: 0.78, ring: 0.48 }, tabs: 'line', icons: 'outline', tabR: '8px' , font:'Vazirmatn' },
    { id: 't062', t: 'خرائط وبوصلة', img: 't062.jpg', grp: 'مخطوطات وتحف', acc: '#b86665', hi: '#ddb7a9', mid: '#935251', lo: '#4d2b2a', rgb: '184,102,101', surf: '15,7,8', txt: '#e8d6c8', dim: '#b89d88', mode: 'dark', scrim: 0.37, sh: { btn: '2px', panel: '4px', card: '3px', blur: '10px', a: 0.72, b: 0.9, ring: 0.4 }, tabs: 'pill', icons: 'fill', tabR: '999px' , font:'Alexandria' },
    { id: 't063', t: 'شمعدان ورَق', img: 't063.jpg', grp: 'مخطوطات وتحف', acc: '#e3d1ac', hi: '#efe3c6', mid: '#b6a78a', lo: '#5f5848', rgb: '227,209,172', surf: '13,12,9', txt: '#efe5d2', dim: '#c2b598', mode: 'dark', scrim: 0.35, sh: { btn: '6px', panel: '10px', card: '8px', blur: '4px', a: 0.82, b: 0.93, ring: 0.26 }, tabs: 'block', icons: 'dot', tabR: '4px' , font:'IBMPlexArabic' },
    { id: 't064', t: 'موازين نحاسية', img: 't064.jpg', grp: 'مخطوطات وتحف', acc: '#e3d1ac', hi: '#efe3c6', mid: '#b6a78a', lo: '#5f5848', rgb: '227,209,172', surf: '13,12,9', txt: '#efe5d2', dim: '#c2b598', mode: 'dark', scrim: 0.32, sh: { btn: '10px', panel: '14px', card: '12px', blur: '12px', a: 0.66, b: 0.84, ring: 0.45 }, tabs: 'under', icons: 'outline', tabR: '6px' , font:'Cairo' },
    { id: 't065', t: 'أفق القباب', img: 't065.jpg', grp: 'مشاهد ليلية', acc: '#a2b6d2', hi: '#d5d8d6', mid: '#8292a8', lo: '#444c58', rgb: '162,182,210', surf: '7,10,20', txt: '#e5e1d8', dim: '#b4afa0', mode: 'dark', scrim: 0.36, sh: { btn: '16px', panel: '20px', card: '18px', blur: '16px', a: 0.7, b: 0.88, ring: 0.5 }, tabs: 'line', icons: 'fill', tabR: '8px' , font:'Tajawal' },
    { id: 't066', t: 'مآذن الغروب', img: 't066.jpg', grp: 'مشاهد ليلية', acc: '#b86665', hi: '#ddb7a9', mid: '#935251', lo: '#4d2b2a', rgb: '184,102,101', surf: '15,7,8', txt: '#e8d6c8', dim: '#b89d88', mode: 'dark', scrim: 0.35, sh: { btn: '8px', panel: '12px', card: '10px', blur: '6px', a: 0.8, b: 0.92, ring: 0.34 }, tabs: 'pill', icons: 'dot', tabR: '999px' , font:'Almarai' },
    { id: 't067', t: 'قلعة صحراوية', img: 't067.jpg', grp: 'مشاهد ليلية', acc: '#b86665', hi: '#ddb7a9', mid: '#935251', lo: '#4d2b2a', rgb: '184,102,101', surf: '15,7,8', txt: '#e8d6c8', dim: '#b89d88', mode: 'dark', scrim: 0.35, sh: { btn: '3px', panel: '6px', card: '4px', blur: '0px', a: 0.88, b: 0.95, ring: 0.2 }, tabs: 'block', icons: 'outline', tabR: '4px' , font:'Amiri' },
    { id: 't068', t: 'دير الجبل', img: 't068.jpg', grp: 'مشاهد ليلية', acc: '#b86665', hi: '#ddb7a9', mid: '#935251', lo: '#4d2b2a', rgb: '184,102,101', surf: '15,7,8', txt: '#e8d6c8', dim: '#b89d88', mode: 'dark', scrim: 0.4, sh: { btn: '4px', panel: '8px', card: '6px', blur: '0px', a: 0.9, b: 0.96, ring: 0.18 }, tabs: 'under', icons: 'fill', tabR: '6px' , font:'ReemKufi' },
    { id: 't069', t: 'حصن ساحلي', img: 't069.jpg', grp: 'مشاهد ليلية', acc: '#b8babd', hi: '#ddd9cd', mid: '#939597', lo: '#4d4e4f', rgb: '184,186,189', surf: '11,11,13', txt: '#e8e2d5', dim: '#b8af9c', mode: 'dark', scrim: 0.37, sh: { btn: '12px', panel: '16px', card: '12px', blur: '24px', a: 0.55, b: 0.78, ring: 0.48 }, tabs: 'line', icons: 'dot', tabR: '8px' , font:'ElMessiri' },
    { id: 't070', t: 'بوابة المدينة', img: 't070.jpg', grp: 'مشاهد ليلية', acc: '#78b2af', hi: '#c3d6c8', mid: '#608e8c', lo: '#324b4a', rgb: '120,178,175', surf: '6,13,14', txt: '#dfe1d3', dim: '#aaae99', mode: 'dark', scrim: 0.36, sh: { btn: '2px', panel: '4px', card: '3px', blur: '10px', a: 0.72, b: 0.9, ring: 0.4 }, tabs: 'pill', icons: 'outline', tabR: '999px' , font:'NotoNaskh' },
    { id: 't071', t: 'قصر الواحة', img: 't071.jpg', grp: 'مشاهد ليلية', acc: '#b86665', hi: '#ddb7a9', mid: '#935251', lo: '#4d2b2a', rgb: '184,102,101', surf: '15,7,8', txt: '#e8d6c8', dim: '#b89d88', mode: 'dark', scrim: 0.4, sh: { btn: '6px', panel: '10px', card: '8px', blur: '4px', a: 0.82, b: 0.93, ring: 0.26 }, tabs: 'block', icons: 'fill', tabR: '4px' , font:'NotoKufi' },
    { id: 't072', t: 'مئذنة في الثلج', img: 't072.jpg', grp: 'مشاهد ليلية', acc: '#b86665', hi: '#ddb7a9', mid: '#935251', lo: '#4d2b2a', rgb: '184,102,101', surf: '15,7,8', txt: '#e8d6c8', dim: '#b89d88', mode: 'dark', scrim: 0.34, sh: { btn: '10px', panel: '14px', card: '12px', blur: '12px', a: 0.66, b: 0.84, ring: 0.45 }, tabs: 'under', icons: 'dot', tabR: '6px' , font:'Scheherazade' },
    { id: 't073', t: 'أطلال مكتبة', img: 't073.jpg', grp: 'مشاهد ليلية', acc: '#e3d1ac', hi: '#efe3c6', mid: '#b6a78a', lo: '#5f5848', rgb: '227,209,172', surf: '13,12,9', txt: '#efe5d2', dim: '#c2b598', mode: 'dark', scrim: 0.36, sh: { btn: '16px', panel: '20px', card: '18px', blur: '16px', a: 0.7, b: 0.88, ring: 0.5 }, tabs: 'line', icons: 'outline', tabR: '8px' , font:'Lateef' },
    { id: 't074', t: 'زقاق الفوانيس', img: 't074.jpg', grp: 'مشاهد ليلية', acc: '#e3d1ac', hi: '#efe3c6', mid: '#b6a78a', lo: '#5f5848', rgb: '227,209,172', surf: '13,12,9', txt: '#efe5d2', dim: '#c2b598', mode: 'dark', scrim: 0.34, sh: { btn: '8px', panel: '12px', card: '10px', blur: '6px', a: 0.8, b: 0.92, ring: 0.34 }, tabs: 'pill', icons: 'fill', tabR: '999px' , font:'Harmattan' },
    { id: 't075', t: 'قاعة العرش', img: 't075.jpg', grp: 'قصور وقاعات', acc: '#ac91bd', hi: '#d9c8cd', mid: '#8a7497', lo: '#483d4f', rgb: '172,145,189', surf: '12,8,16', txt: '#e7dcd5', dim: '#b6a69c', mode: 'dark', scrim: 0.37, sh: { btn: '3px', panel: '6px', card: '4px', blur: '0px', a: 0.88, b: 0.95, ring: 0.2 }, tabs: 'block', icons: 'dot', tabR: '4px' , font:'Mada' },
    { id: 't076', t: 'قاعة المرايا', img: 't076.jpg', grp: 'قصور وقاعات', acc: '#e3d1ac', hi: '#efe3c6', mid: '#b6a78a', lo: '#5f5848', rgb: '227,209,172', surf: '13,12,9', txt: '#efe5d2', dim: '#c2b598', mode: 'dark', scrim: 0.38, sh: { btn: '4px', panel: '8px', card: '6px', blur: '0px', a: 0.9, b: 0.96, ring: 0.18 }, tabs: 'under', icons: 'outline', tabR: '6px' , font:'Changa' },
    { id: 't077', t: 'سلم رخامي', img: 't077.jpg', grp: 'قصور وقاعات', acc: '#e3d1ac', hi: '#efe3c6', mid: '#b6a78a', lo: '#5f5848', rgb: '227,209,172', surf: '13,12,9', txt: '#efe5d2', dim: '#c2b598', mode: 'dark', scrim: 0.36, sh: { btn: '12px', panel: '16px', card: '12px', blur: '24px', a: 0.55, b: 0.78, ring: 0.48 }, tabs: 'line', icons: 'fill', tabR: '8px' , font:'Rakkas' },
    { id: 't078', t: 'صالون مخمل', img: 't078.jpg', grp: 'قصور وقاعات', acc: '#e3d1ac', hi: '#efe3c6', mid: '#b6a78a', lo: '#5f5848', rgb: '227,209,172', surf: '13,12,9', txt: '#efe5d2', dim: '#c2b598', mode: 'dark', scrim: 0.34, sh: { btn: '2px', panel: '4px', card: '3px', blur: '10px', a: 0.72, b: 0.9, ring: 0.4 }, tabs: 'pill', icons: 'dot', tabR: '999px' , font:'ArefRuqaa' },
    { id: 't079', t: 'قاعة رقص', img: 't079.jpg', grp: 'قصور وقاعات', acc: '#e3d1ac', hi: '#efe3c6', mid: '#b6a78a', lo: '#5f5848', rgb: '227,209,172', surf: '13,12,9', txt: '#efe5d2', dim: '#c2b598', mode: 'dark', scrim: 0.38, sh: { btn: '6px', panel: '10px', card: '8px', blur: '4px', a: 0.82, b: 0.93, ring: 0.26 }, tabs: 'block', icons: 'outline', tabR: '4px' , font:'Lalezar' },
    { id: 't080', t: 'جناح المكتبة', img: 't080.jpg', grp: 'قصور وقاعات', acc: '#75c49c', hi: '#c2ddc0', mid: '#5e9d7d', lo: '#315242', rgb: '117,196,156', surf: '6,16,12', txt: '#dfe3d0', dim: '#aab294', mode: 'dark', scrim: 0.38, sh: { btn: '10px', panel: '14px', card: '12px', blur: '12px', a: 0.66, b: 0.84, ring: 0.45 }, tabs: 'under', icons: 'fill', tabR: '6px' , font:'Marhey' },
    { id: 't081', t: 'ممر مذهّب', img: 't081.jpg', grp: 'قصور وقاعات', acc: '#e3d1ac', hi: '#efe3c6', mid: '#b6a78a', lo: '#5f5848', rgb: '227,209,172', surf: '13,12,9', txt: '#efe5d2', dim: '#c2b598', mode: 'dark', scrim: 0.41, sh: { btn: '16px', panel: '20px', card: '18px', blur: '16px', a: 0.7, b: 0.88, ring: 0.5 }, tabs: 'line', icons: 'dot', tabR: '8px' , font:'Kufam' },
    { id: 't082', t: 'مجلس بسجاد', img: 't082.jpg', grp: 'قصور وقاعات', acc: '#b86665', hi: '#ddb7a9', mid: '#935251', lo: '#4d2b2a', rgb: '184,102,101', surf: '15,7,8', txt: '#e8d6c8', dim: '#b89d88', mode: 'dark', scrim: 0.35, sh: { btn: '8px', panel: '12px', card: '10px', blur: '6px', a: 0.8, b: 0.92, ring: 0.34 }, tabs: 'pill', icons: 'outline', tabR: '999px' , font:'Vazirmatn' },
    { id: 't083', t: 'قاعة كهرمانية', img: 't083.jpg', grp: 'قصور وقاعات', acc: '#e3d1ac', hi: '#efe3c6', mid: '#b6a78a', lo: '#5f5848', rgb: '227,209,172', surf: '13,12,9', txt: '#efe5d2', dim: '#c2b598', mode: 'dark', scrim: 0.45, sh: { btn: '3px', panel: '6px', card: '4px', blur: '0px', a: 0.88, b: 0.95, ring: 0.2 }, tabs: 'block', icons: 'fill', tabR: '4px' , font:'Alexandria' },
    { id: 't084', t: 'سقف خشب منقوش', img: 't084.jpg', grp: 'قصور وقاعات', acc: '#b86665', hi: '#ddb7a9', mid: '#935251', lo: '#4d2b2a', rgb: '184,102,101', surf: '15,7,8', txt: '#e8d6c8', dim: '#b89d88', mode: 'dark', scrim: 0.36, sh: { btn: '4px', panel: '8px', card: '6px', blur: '0px', a: 0.9, b: 0.96, ring: 0.18 }, tabs: 'under', icons: 'dot', tabR: '6px' , font:'IBMPlexArabic' },
    { id: 't085', t: 'مكتبة لا نهائية', img: 't085.jpg', grp: 'عمارة خيالية', acc: '#a2b6d2', hi: '#d5d8d6', mid: '#8292a8', lo: '#444c58', rgb: '162,182,210', surf: '7,10,20', txt: '#e5e1d8', dim: '#b4afa0', mode: 'dark', scrim: 0.37, sh: { btn: '12px', panel: '16px', card: '12px', blur: '24px', a: 0.55, b: 0.78, ring: 0.48 }, tabs: 'line', icons: 'outline', tabR: '8px' , font:'Cairo' },
    { id: 't086', t: 'كاتدرائية الكتب', img: 't086.jpg', grp: 'عمارة خيالية', acc: '#b86665', hi: '#ddb7a9', mid: '#935251', lo: '#4d2b2a', rgb: '184,102,101', surf: '15,7,8', txt: '#e8d6c8', dim: '#b89d88', mode: 'dark', scrim: 0.39, sh: { btn: '2px', panel: '4px', card: '3px', blur: '10px', a: 0.72, b: 0.9, ring: 0.4 }, tabs: 'pill', icons: 'fill', tabR: '999px' , font:'Tajawal' },
    { id: 't087', t: 'برج الكتب الحلزوني', img: 't087.jpg', grp: 'عمارة خيالية', acc: '#cd7d84', hi: '#e6c0b6', mid: '#a4646a', lo: '#563537', rgb: '205,125,132', surf: '18,7,10', txt: '#ebd9cc', dim: '#bda28f', mode: 'dark', scrim: 0.34, sh: { btn: '6px', panel: '10px', card: '8px', blur: '4px', a: 0.82, b: 0.93, ring: 0.26 }, tabs: 'block', icons: 'dot', tabR: '4px' , font:'Almarai' },
    { id: 't088', t: 'مكتبة تحت الماء', img: 't088.jpg', grp: 'عمارة خيالية', acc: '#78b2af', hi: '#c3d6c8', mid: '#608e8c', lo: '#324b4a', rgb: '120,178,175', surf: '6,13,14', txt: '#dfe1d3', dim: '#aaae99', mode: 'dark', scrim: 0.4, sh: { btn: '10px', panel: '14px', card: '12px', blur: '12px', a: 0.66, b: 0.84, ring: 0.45 }, tabs: 'under', icons: 'outline', tabR: '6px' , font:'Amiri' },
    { id: 't089', t: 'مكتبة الشجرة', img: 't089.jpg', grp: 'عمارة خيالية', acc: '#cd7d84', hi: '#e6c0b6', mid: '#a4646a', lo: '#563537', rgb: '205,125,132', surf: '18,7,10', txt: '#ebd9cc', dim: '#bda28f', mode: 'dark', scrim: 0.37, sh: { btn: '16px', panel: '20px', card: '18px', blur: '16px', a: 0.7, b: 0.88, ring: 0.5 }, tabs: 'line', icons: 'fill', tabR: '8px' , font:'ReemKufi' },
    { id: 't090', t: 'مكتبة الكهف', img: 't090.jpg', grp: 'عمارة خيالية', acc: '#78b2af', hi: '#c3d6c8', mid: '#608e8c', lo: '#324b4a', rgb: '120,178,175', surf: '6,13,14', txt: '#dfe1d3', dim: '#aaae99', mode: 'dark', scrim: 0.4, sh: { btn: '8px', panel: '12px', card: '10px', blur: '6px', a: 0.8, b: 0.92, ring: 0.34 }, tabs: 'pill', icons: 'dot', tabR: '999px' , font:'ElMessiri' },
    { id: 't091', t: 'مكتبة الجرف', img: 't091.jpg', grp: 'عمارة خيالية', acc: '#b8babd', hi: '#ddd9cd', mid: '#939597', lo: '#4d4e4f', rgb: '184,186,189', surf: '11,11,13', txt: '#e8e2d5', dim: '#b8af9c', mode: 'dark', scrim: 0.36, sh: { btn: '3px', panel: '6px', card: '4px', blur: '0px', a: 0.88, b: 0.95, ring: 0.2 }, tabs: 'block', icons: 'outline', tabR: '4px' , font:'NotoNaskh' },
    { id: 't092', t: 'مكتبة الساعات', img: 't092.jpg', grp: 'عمارة خيالية', acc: '#cd7d84', hi: '#e6c0b6', mid: '#a4646a', lo: '#563537', rgb: '205,125,132', surf: '18,7,10', txt: '#ebd9cc', dim: '#bda28f', mode: 'dark', scrim: 0.37, sh: { btn: '4px', panel: '8px', card: '6px', blur: '0px', a: 0.9, b: 0.96, ring: 0.18 }, tabs: 'under', icons: 'fill', tabR: '6px' , font:'NotoKufi' },
    { id: 't093', t: 'عربة مكتبة', img: 't093.jpg', grp: 'عمارة خيالية', acc: '#cd7d84', hi: '#e6c0b6', mid: '#a4646a', lo: '#563537', rgb: '205,125,132', surf: '18,7,10', txt: '#ebd9cc', dim: '#bda28f', mode: 'dark', scrim: 0.36, sh: { btn: '12px', panel: '16px', card: '12px', blur: '24px', a: 0.55, b: 0.78, ring: 0.48 }, tabs: 'line', icons: 'dot', tabR: '8px' , font:'Scheherazade' },
    { id: 't094', t: 'مكتبة المنطاد', img: 't094.jpg', grp: 'عمارة خيالية', acc: '#cd7d84', hi: '#e6c0b6', mid: '#a4646a', lo: '#563537', rgb: '205,125,132', surf: '18,7,10', txt: '#ebd9cc', dim: '#bda28f', mode: 'dark', scrim: 0.35, sh: { btn: '2px', panel: '4px', card: '3px', blur: '10px', a: 0.72, b: 0.9, ring: 0.4 }, tabs: 'pill', icons: 'outline', tabR: '999px' , font:'Lateef' },
    { id: 't095', t: 'غرفة زمردية', img: 't095.jpg', grp: 'ألوان فاخرة', acc: '#ac91bd', hi: '#d9c8cd', mid: '#8a7497', lo: '#483d4f', rgb: '172,145,189', surf: '12,8,16', txt: '#e7dcd5', dim: '#b6a69c', mode: 'dark', scrim: 0.33, sh: { btn: '6px', panel: '10px', card: '8px', blur: '4px', a: 0.82, b: 0.93, ring: 0.26 }, tabs: 'block', icons: 'fill', tabR: '4px' , font:'Harmattan' },
    { id: 't096', t: 'قاعة ياقوتية', img: 't096.jpg', grp: 'ألوان فاخرة', acc: '#a2b6d2', hi: '#d5d8d6', mid: '#8292a8', lo: '#444c58', rgb: '162,182,210', surf: '7,10,20', txt: '#e5e1d8', dim: '#b4afa0', mode: 'dark', scrim: 0.36, sh: { btn: '10px', panel: '14px', card: '12px', blur: '12px', a: 0.66, b: 0.84, ring: 0.45 }, tabs: 'under', icons: 'dot', tabR: '6px' , font:'Mada' },
    { id: 't097', t: 'صالون قرمزي', img: 't097.jpg', grp: 'ألوان فاخرة', acc: '#cd7d84', hi: '#e6c0b6', mid: '#a4646a', lo: '#563537', rgb: '205,125,132', surf: '18,7,10', txt: '#ebd9cc', dim: '#bda28f', mode: 'dark', scrim: 0.34, sh: { btn: '16px', panel: '20px', card: '18px', blur: '16px', a: 0.7, b: 0.88, ring: 0.5 }, tabs: 'line', icons: 'outline', tabR: '8px' , font:'Changa' },
    { id: 't098', t: 'نحاس وأسود', img: 't098.jpg', grp: 'ألوان فاخرة', acc: '#cd7d84', hi: '#e6c0b6', mid: '#a4646a', lo: '#563537', rgb: '205,125,132', surf: '18,7,10', txt: '#ebd9cc', dim: '#bda28f', mode: 'dark', scrim: 0.36, sh: { btn: '8px', panel: '12px', card: '10px', blur: '6px', a: 0.8, b: 0.92, ring: 0.34 }, tabs: 'pill', icons: 'fill', tabR: '999px' , font:'Rakkas' },
    { id: 't099', t: 'عاج وذهب', img: 't099.jpg', grp: 'ألوان فاخرة', acc: '#cd7d84', hi: '#e6c0b6', mid: '#a4646a', lo: '#563537', rgb: '205,125,132', surf: '18,7,10', txt: '#ebd9cc', dim: '#bda28f', mode: 'dark', scrim: 0.48, sh: { btn: '3px', panel: '6px', card: '4px', blur: '0px', a: 0.88, b: 0.95, ring: 0.2 }, tabs: 'block', icons: 'dot', tabR: '4px' , font:'ArefRuqaa' },
    { id: 't100', t: 'غرفة النجوم', img: 't100.jpg', grp: 'ألوان فاخرة', acc: '#75c49c', hi: '#c2ddc0', mid: '#5e9d7d', lo: '#315242', rgb: '117,196,156', surf: '6,16,12', txt: '#dfe3d0', dim: '#aab294', mode: 'dark', scrim: 0.32, sh: { btn: '4px', panel: '8px', card: '6px', blur: '0px', a: 0.9, b: 0.96, ring: 0.18 }, tabs: 'under', icons: 'outline', tabR: '6px' , font:'Lalezar' }
  ];

  function themeById(id) {
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === id) return THEMES[i];
    return null;
  }
  function themeCount() { return THEMES.length; }

  function applyHallBg() {
    var th = themeById(store.settings.hallTheme) || themeById('t002') || THEMES[0];
    if (th && th.id !== store.settings.hallTheme) { store.settings.hallTheme = th.id; persist(); }
    var layer = document.getElementById('hallBgLayer');
    if (layer) {
      layer.style.backgroundImage = 'url(img/' + th.img + ')';
      layer.style.filter = 'none';
    }
    var tint = document.getElementById('hallTint');
    if (tint) { tint.style.background = 'none'; tint.style.opacity = '0'; }

    var r = document.documentElement, sh = th.sh;
    r.setAttribute('data-themed', '1');
    r.setAttribute('data-tabs', th.tabs);
    r.setAttribute('data-mode', th.mode || 'dark');
    r.setAttribute('data-icons', th.icons);
    r.style.setProperty('--acc', th.acc);
    r.style.setProperty('--acc-rgb', th.rgb);
    r.style.setProperty('--acc-hi', th.hi);
    r.style.setProperty('--acc-mid', th.mid);
    r.style.setProperty('--acc-lo', th.lo);
    r.style.setProperty('--acc-glow', 'rgba(' + th.rgb + ',.42)');
    r.style.setProperty('--ring-glow', 'rgba(' + th.rgb + ',' + sh.ring + ')');
    r.style.setProperty('--surf-rgb', th.surf);
    r.style.setProperty('--surf-a', String(sh.a));
    r.style.setProperty('--surf-b', String(sh.b));
    r.style.setProperty('--surf-blur', sh.blur);
    r.style.setProperty('--rad-btn', sh.btn);
    r.style.setProperty('--rad-panel', sh.panel);
    r.style.setProperty('--rad-card', sh.card);
    r.style.setProperty('--tab-radius', th.tabR || '8px');
    r.style.setProperty('--font-body', '"Th' + (th.font || 'Cairo') + '", system-ui, sans-serif');
    r.style.setProperty('--font-head', '"Th' + (th.font || 'Cairo') + '", system-ui, sans-serif');
    r.style.setProperty('--txt', th.txt);
    r.style.setProperty('--txt-dim', th.dim);
    r.style.setProperty('--scene-scrim', 'rgba(' + th.surf + ',' + th.scrim + ')');
    var now = $('thNow');
    if (now) now.textContent = th.t;
    var grid = $('thGrid');
    if (grid) {
      [].forEach.call(grid.querySelectorAll('.th-cell'), function (c) {
        c.classList.toggle('on', c.dataset.id === th.id);
      });
    }
  }

  function renderThemes() {
    var grid = $('thGrid');
    if (!grid) return;
    var desc = $('thDesc');
    if (desc) desc.textContent = themeCount() + ' ثيم للمكتبة — يُطبَّق فورًا ويُحفظ';
    var groups = {}, order = [];
    THEMES.forEach(function (th) {
      if (!groups[th.grp]) { groups[th.grp] = []; order.push(th.grp); }
      groups[th.grp].push(th);
    });
    grid.innerHTML = order.map(function (g) {
      return '<div class="th-group"><div class="th-gname">' + g + '</div><div class="th-row">' +
        groups[g].map(function (th) {
          return '<button class="th-cell" type="button" data-id="' + th.id + '">' +
            '<span class="th-sw" style="background-image:url(img/' + th.img + ');border-color:rgba(' + th.rgb + ',.55)">' +
            '<u style="position:absolute;left:5px;right:5px;bottom:4px;height:3px;border-radius:2px;background:' + th.acc + ';display:block"></u>' +
            '</span><span>' + th.t + '</span></button>';
        }).join('') + '</div></div>';
    }).join('');
    grid.addEventListener('click', function (e) {
      var c = e.target && e.target.closest ? e.target.closest('.th-cell') : null;
      if (!c) return;
      store.settings.hallTheme = c.dataset.id;
      persist();
      applyHallBg();
    });
    applyHallBg();
  }

  /* ---------------- إعدادات المواقيت والقبلة ---------------- */
  function fmtOff(v) { return (v > 0 ? '+' : '') + arNum(v); }

  function prayerChanged() {
    prayerCache.key = '';
    try { renderPrayers(); } catch (e) {}
    try { persist(); } catch (e) {}
    renderQibla();
    try { updateIslandBar(); } catch (e) {}
  }

  function renderPrayerSettings() {
    var cfg = prayerCfg();
    var citySel = $('setCity'), dstSel = $('setDst'), clockSel = $('setClock');
    var latIn = $('setLat'), lonIn = $('setLon'), poList = $('prayOff'), secBtn = $('setSecs');
    if (citySel) {
      citySel.innerHTML = CITIES.map(function (c) {
        return '<option value="' + c.k + '"' + (c.k === cfg.city ? ' selected' : '') + '>' + c.n + '</option>';
      }).join('');
    }
    if (dstSel) dstSel.value = cfg.dst;
    if (clockSel) clockSel.value = cfg.clock24 ? '24' : '12';
    if (secBtn) secBtn.dataset.on = cfg.seconds ? '1' : '0';
    if (latIn) latIn.value = cfg.lat.toFixed(4);
    if (lonIn) lonIn.value = cfg.lon.toFixed(4);
    if (poList) {
      poList.innerHTML = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'].map(function (k) {
        var idx = PRAYER_KEYS.indexOf(k);
        return '<div class="po-row"><span>' + PRAYER_NAMES[idx] + '</span>' +
          '<button class="po-b" data-p="' + k + '" data-d="-1" type="button" aria-label="إنقاص">−</button>' +
          '<b id="po-' + k + '">' + fmtOff(cfg.offsets[k]) + '</b>' +
          '<button class="po-b" data-p="' + k + '" data-d="1" type="button" aria-label="زيادة">+</button></div>';
      }).join('');
    }
  }

  (function wirePrayerSettings() {
    var citySel = $('setCity'), dstSel = $('setDst'), clockSel = $('setClock');
    var latIn = $('setLat'), lonIn = $('setLon'), poList = $('prayOff'), secBtn = $('setSecs');

    if (citySel) citySel.addEventListener('change', function () {
      var cfg = prayerCfg();
      var c = CITIES.filter(function (x) { return x.k === citySel.value; })[0];
      if (!c) return;
      cfg.city = c.k;
      if (c.k !== 'manual') { cfg.lat = c.lat; cfg.lon = c.lon; }
      if (latIn) latIn.value = cfg.lat.toFixed(4);
      if (lonIn) lonIn.value = cfg.lon.toFixed(4);
      prayerChanged();
    });

    function readCoord() {
      var cfg = prayerCfg();
      var la = parseFloat(latIn && latIn.value), lo = parseFloat(lonIn && lonIn.value);
      if (!isNaN(la) && la >= -90 && la <= 90) cfg.lat = la;
      if (!isNaN(lo) && lo >= -180 && lo <= 180) cfg.lon = lo;
      cfg.city = 'manual';
      if (citySel) citySel.value = 'manual';
      prayerChanged();
    }
    if (latIn) latIn.addEventListener('change', readCoord);
    if (lonIn) lonIn.addEventListener('change', readCoord);

    if (dstSel) dstSel.addEventListener('change', function () {
      prayerCfg().dst = dstSel.value;
      prayerChanged();
    });
    if (clockSel) clockSel.addEventListener('change', function () {
      prayerCfg().clock24 = clockSel.value === '24';
      persist();
      tickClock();
    });
    if (secBtn) secBtn.addEventListener('click', function () {
      var cfg = prayerCfg();
      cfg.seconds = !cfg.seconds;
      secBtn.dataset.on = cfg.seconds ? '1' : '0';
      persist();
      tickClock();
    });
    if (poList) poList.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.po-b') : null;
      if (!b) return;
      var cfg = prayerCfg();
      var k = b.getAttribute('data-p'), d = Number(b.getAttribute('data-d')) || 0;
      cfg.offsets[k] = clamp((Number(cfg.offsets[k]) || 0) + d, -60, 60);
      var lbl = $('po-' + k);
      if (lbl) lbl.textContent = fmtOff(cfg.offsets[k]);
      prayerChanged();
    });
  })();

  /* ---- القبلة ---- */
  var qbHeading = null, qbGotEvent = false;
  function renderQibla() {
    var cfg = prayerCfg();
    var b = qiblaBearing(cfg.lat, cfg.lon);
    var needle = $('qbNeedle'), deg = $('qbDeg'), note = $('qbNote');
    if (deg) deg.textContent = arNum(Math.round(b)) + '° من الشمال';
    if (needle) needle.style.transform = 'rotate(' + (b - (qbHeading == null ? 0 : qbHeading)).toFixed(1) + 'deg)';
    if (note) {
      if (qbHeading == null) note.textContent = 'قرص ثابت على الشمال — لا يوجد حساس اتجاه على هذا الجهاز';
      else note.textContent = 'الحساس يقرأ ' + arNum(Math.round(qbHeading)) + '° — وجّه الجهاز أفقيًا بعيدًا عن المعادن';
    }
  }
  function onOrient(e) {
    var h = null;
    if (e && typeof e.webkitCompassHeading === 'number') h = e.webkitCompassHeading;
    else if (e && typeof e.alpha === 'number') h = 360 - e.alpha;
    if (h == null || isNaN(h)) return;
    qbGotEvent = true;
    qbHeading = fixHour(h);
    renderQibla();
  }
  if (typeof window !== 'undefined' && window.DeviceOrientationEvent) {
    window.addEventListener('deviceorientationabsolute', onOrient, true);
    window.addEventListener('deviceorientation', onOrient, true);
  }

  /* ---------------- settings ---------------- */
  function applySettings() {
    var s = store.settings;
    document.documentElement.style.setProperty('--fs', s.fs + 'px');
    document.body.classList.toggle('calm', !!s.calm);
    document.body.classList.toggle('noglow', !s.glow);
    var fsVal = $('setFsVal'), fsRange = $('setFs');
    if (fsVal) fsVal.textContent = arNum(s.fs);
    if (fsRange) fsRange.value = s.fs;
    [['setTop', 'top'], ['setMini', 'mini'], ['setOrb', 'orb'], ['setGlow', 'glow'], ['setCalm', 'calm'],
     ['setDhikrVoice', 'dhikrVoice'], ['setAyah', 'ayah'], ['setAdhkar', 'adhkar'], ['setAdhan', 'adhan']].forEach(function (p) {
      var b = $(p[0]);
      if (b) b.dataset.on = s[p[1]] ? '1' : '0';
    });
    if (NATIVE && NATIVE.setAdhkarNative) {
      try {
        var acCatOn = function (id) { try { return acCatCfg(id).on; } catch (e) { return true; } };
        NATIVE.setAdhkarNative(JSON.stringify({
          on: s.dhikrVoice !== false || s.ayah !== false || s.adhkar !== false,
          shortMin: 5, ayahMin: 10,
          morning: s.adhkar !== false && acCatOn('sabah'),
          evening: s.adhkar !== false && acCatOn('masa'),
          sleep: s.adhkar !== false && acCatOn('sleep'),
          wake: s.adhkar !== false && acCatOn('wake'),
          adhan: s.adhan !== false,
          lat: prayerCfg().lat, lon: prayerCfg().lon
        }));
      } catch (e) {}
    }
    if (NATIVE && NATIVE.setTop) {
      try { NATIVE.setTop(!!s.top); } catch (e) {}
      try {
        var canOverlay = !NATIVE.overlayAllowed || NATIVE.overlayAllowed();
        if (!s.mini) setMiniNative(false, false);
        else if (canOverlay) setMiniNative(true, false);
      } catch (e) {}
    } else if (DESKTOP) {
      window.sarrabDesktop.setAlwaysOnTop(!!s.top);
      if (window.sarrabDesktop.setOrb) { try { window.sarrabDesktop.setOrb(s.orb !== false); } catch (e) {} }
    } else if ($('rowMini')) {
      $('rowMini').style.display = 'none';
    }
  }

  function bindSwitch(id, key, after) {
    var b = $(id);
    if (!b) return;
    b.addEventListener('click', function () {
      store.settings[key] = !store.settings[key];
      persist(); applySettings();
      if (after) after(store.settings[key]);
    });
  }
  bindSwitch('setTop', 'top', function (on) {
    if (NATIVE && NATIVE.setTop) { try { NATIVE.setTop(!!on); } catch (e) {} }
  });
  bindSwitch('setGlow', 'glow');
  bindSwitch('setCalm', 'calm');
  bindSwitch('setMini', 'mini', function (on) { setMiniNative(on, true); });
  bindSwitch('setDhikrVoice', 'dhikrVoice', function (on) {
    toast(on ? 'سيعمل الذكر كل ٥ دقائق' : 'أُوقف الذكر الصوتي');
    if (on) dhikrVoiceTick(true);
  });
  bindSwitch('setAyah', 'ayah', function (on) {
    toast(on ? 'آية قرآنية كل ١٠ دقائق' : 'أُوقفت الآيات');
    if (on) ayahTick(true);
  });
  bindSwitch('setAdhkar', 'adhkar', function (on) {
    toast(on ? 'أُشغّلت أذكار الصباح والمساء' : 'أُوقفت أذكار الصباح والمساء');
  });
  bindSwitch('setAdhan', 'adhan', function (on) {
    toast(on ? 'سيعمل الأذان مع كل موعد' : 'أُوقف الأذان التلقائي');
    if (!on) adhanStop();
  });
  bindSwitch('setOrb', 'orb', function (on) {
    if (DESKTOP && window.sarrabDesktop.setOrb) { try { window.sarrabDesktop.setOrb(!!on); } catch (e) {} }
    toast(on ? 'أصبحت الكرة متحركة' : 'توقفت الكرة في مكانها');
  });

  if ($('setFs')) {
    $('setFs').addEventListener('input', function () {
      setFontSize(parseInt(this.value, 10), true);
    });
  }
  if ($('btnGoAzCtl')) {
    $('btnGoAzCtl').addEventListener('click', function () { show('adhkar'); azShowTab('ctl'); });
  }

  if ($('setReset')) {
    $('setReset').addEventListener('click', function () {
      store.favorites = []; store.bookmarks = []; store.last = null;
      persist(); renderFavorites();
      toast('مُسحت المفضلة والعلامات');
    });
  }

  var aboutEl = $('about');
  if (aboutEl) {
    var ver = window.SARRAB_VERSION || (window.sarrabDesktop && window.sarrabDesktop.version) || (NATIVE ? 'android' : 'web');
    aboutEl.innerHTML =
      '<b>سَراب</b> — مكتبة هولوجرام لروايات حمدي خالد.<br>' +
      arNum(BOOKS.length) + ' رواية، ' + arNum(BOOKS.reduce(function (a, b) { return a + b.chapters.length; }, 0)) + ' فصلًا، تعمل كلها بدون إنترنت.<br>' +
      'نسخة الويب: ' + esc(String(ver)) + (NATIVE ? ' · أندرويد' : (DESKTOP ? ' · ويندوز' : '')) + '<br>' +
      '<span id="appRelease">آخر إصدار للتطبيق: بيتم الجلب من GitHub…</span>';
  }

  /* آخر إصدار للتطبيق (ويندوز/أندرويد) من GitHub Releases — نفس منطق صفحة البرامج */
  var RELEASES_API = 'https://api.github.com/repos/seemoova-source/siraj-reading/releases?per_page=100';
  var RELEASE_TAG = /^sarrab-(android-)?v(\d+)\.(\d+)\.(\d+)$/;
  function cmpVer(a, b) {
    for (var i = 0; i < 3; i++) { if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1; }
    return 0;
  }
  function loadAppRelease() {
    var el = document.getElementById('appRelease');
    if (!el || !window.fetch) return;
    fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } })
      .then(function (r) { if (!r.ok) throw new Error('github ' + r.status); return r.json(); })
      .then(function (list) {
        var best = {};
        (list || []).forEach(function (rel) {
          if (!rel || rel.draft || rel.prerelease) return;
          var m = RELEASE_TAG.exec(String(rel.tag_name || ''));
          if (!m) return;
          var plat = m[1] ? 'android' : 'windows';
          var v = [+m[2], +m[3], +m[4]];
          var asset = (rel.assets || []).filter(function (a) {
            return plat === 'windows' ? /win.*\.zip$/i.test(String(a.name || '')) : /\.apk$/i.test(String(a.name || ''));
          })[0];
          if (!asset) return;
          if (!best[plat] || cmpVer(v, best[plat].v) > 0) {
            best[plat] = { v: v, s: v.join('.'), url: asset.browser_download_url };
          }
        });
        var parts = [];
        if (best.windows) parts.push('ويندوز <bdi dir="ltr">' + esc(best.windows.s) + '</bdi> <a href="' + esc(best.windows.url) + '" target="_blank" rel="noopener">تحميل</a>');
        if (best.android) parts.push('أندرويد <bdi dir="ltr">' + esc(best.android.s) + '</bdi> <a href="' + esc(best.android.url) + '" target="_blank" rel="noopener">تحميل</a>');
        el.innerHTML = parts.length
          ? 'آخر إصدار للتطبيق: ' + parts.join(' · ')
          : 'آخر إصدار للتطبيق: <a href="https://github.com/seemoova-source/siraj-reading/releases" target="_blank" rel="noopener">شوف صفحة الإصدارات</a>';
      })
      .catch(function () {
        el.innerHTML = 'آخر إصدار للتطبيق: <a href="https://github.com/seemoova-source/siraj-reading/releases" target="_blank" rel="noopener">شوف صفحة الإصدارات</a>';
      });
  }
  if (document.getElementById('appRelease')) loadAppRelease();

  /* ---------------- TTS ---------------- */
  var tts = {
    speaking: false,
    chunks: [],
    idx: 0,
    native: !!(NATIVE && NATIVE.ttsSpeak),
    voices: [],
    warned: false,
    rate: 0.95
  };

  function loadVoices() {
    if (!('speechSynthesis' in window)) return;
    tts.voices = window.speechSynthesis.getVoices() || [];
  }
  if ('speechSynthesis' in window) {
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }
  function arabicVoice() {
    var v = tts.voices.filter(function (x) { return /^ar/i.test(x.lang); });
    if (!v.length) return null;
    var c = store.settings.voiceCfg || {};
    for (var i = 0; i < v.length; i++) if (c.name && v[i].name === c.name) return v[i];
    var sa = v.filter(function (x) { return /^ar[-_]?SA/i.test(x.lang || ''); });
    if (sa.length) return sa[0];
    var eg = v.filter(function (x) { return /EG|Egypt/i.test(x.lang + ' ' + x.name); });
    return eg[0] || v[0];
  }

  function chunkText(text, max) {
    max = max || 220;
    var parts = String(text).replace(/\s+/g, ' ').match(/[^.!?؟\n]+[.!?؟]?/g) || [text];
    var out = [], cur = '';
    parts.forEach(function (p) {
      p = p.trim();
      if (!p) return;
      if ((cur + ' ' + p).length > max && cur) { out.push(cur.trim()); cur = p; }
      else cur = (cur ? cur + ' ' : '') + p;
    });
    if (cur.trim()) out.push(cur.trim());
    return out;
  }

  function nativeSpeak(text) {
    if (!(NATIVE && NATIVE.ttsSpeak)) return false;
    var c = voiceCfg();
    try { return !!NATIVE.ttsSpeak(text, c.rate || 0.95, c.pitch || 1); } catch (e) { return false; }
  }

  function ttsState(text, live) {
    if (islAudio) islAudio.textContent = text;
    if (island) island.dataset.live = live ? '1' : '0';
    if (islNow && live) islNow.textContent = text;
    if (rdListen) {
      rdListen.classList.toggle('speaking', !!live);
      rdListen.textContent = live ? 'إيقاف' : 'استمع';
    }
    var islPlay = $('islPlay');
    if (islPlay) islPlay.textContent = live ? 'إيقاف' : 'استمع';
    if (!live && islNow && currentView !== 'reader') islNow.textContent = 'سَراب جاهز';
  }

  function stopTTS(silent) {
    tts.speaking = false;
    if (tts.native) { try { NATIVE.ttsStop(); } catch (e) {} }
    else if ('speechSynthesis' in window) { try { window.speechSynthesis.cancel(); } catch (e) {} }
    ttsState('متوقف', false);
    if (!silent) toast('وقفت الاستماع');
  }

  function speakChapter() {
    if (tts.speaking) { stopTTS(); return; }
    var b = BOOKS[state.book];
    if (!b) { toast('افتح رواية أولًا'); return; }
    var ch = b.chapters[state.chapter];
    var text = chapterParagraphs(ch.x).join('\n');
    if (!text) { toast('الفصل فارغ'); return; }

    if (!tts.native) {
      if (!('speechSynthesis' in window)) { toast('الصوت غير متاح على هذا الجهاز'); return; }
      loadVoices();
      if (!arabicVoice()) {
        ttsState('لا يوجد صوت عربي مثبت', false);
        toast('لا يوجد صوت عربي على الجهاز — ثبّت حزمة الصوت العربي من إعدادات ويندوز');
        if (DESKTOP && window.sarrabDesktop.openSpeechSettings) window.sarrabDesktop.openSpeechSettings();
        return;
      }
    }
    var chunks = chunkText(text);
    var startAt = 0;
    if (state.pages > 1 && state.page > 0) startAt = Math.floor((state.page / state.pages) * chunks.length);
    tts.chunks = chunks;
    tts.idx = clamp(startAt, 0, chunks.length - 1);
    tts.speaking = true;
    notify('يقرأ: ' + b.title + ' — ' + ch.t);
    speakNext();
  }

  function speakNext() {
    if (!tts.speaking) return;
    if (tts.idx >= tts.chunks.length) {
      tts.speaking = false;
      ttsState('انتهى الفصل', false);
      toast('خلص الفصل');
      return;
    }
    var part = tts.chunks[tts.idx];
    ttsState('الفصل الصوتي: ' + BOOKS[state.book].chapters[state.chapter].t + ' · مقطع ' + arNum(tts.idx + 1) + '/' + arNum(tts.chunks.length), true);

    if (tts.native) {
      try { NATIVE.ttsSpeak(part); } catch (e) { tts.speaking = false; ttsState('تعذّر التشغيل', false); }
      return;
    }
    var u = new SpeechSynthesisUtterance(part);
    var v = arabicVoice();
    if (v) u.voice = v;
    u.lang = (v && v.lang) || 'ar-EG';
    u.rate = (store.settings.voiceCfg && store.settings.voiceCfg.rate) || tts.rate;
    u.pitch = (store.settings.voiceCfg && store.settings.voiceCfg.pitch) || 1;
    u.onend = function () { tts.idx++; speakNext(); };
    u.onerror = function (e) {
      if (e && (e.error === 'interrupted' || e.error === 'canceled')) return;
      tts.speaking = false;
      ttsState('تعذّر التشغيل', false);
    };
    window.speechSynthesis.speak(u);
  }

  window.__sarrabOnTTS = function (ev) {
    if (ev === 'done') { tts.idx++; speakNext(); }
    else if (ev === 'error') { tts.speaking = false; ttsState('تعذّر التشغيل', false); }
  };

  rdListen.addEventListener('click', voiceHub);


  /* ---------------- مشغّل الفصل الصوتي داخل صفحة الفصل ----------------
     نفس الملف اللي في البيان، بيشتغل في ويندوز وأندرويد والويب (HTML5 Audio فوق https). */
  var chAud = { el: null, key: '', url: '' };

  function fmtClock(s) {
    s = Math.max(0, Math.floor(s || 0));
    var m = Math.floor(s / 60), r = s % 60;
    return arNum(m) + ':' + (r < 10 ? '٠' : '') + arNum(r);
  }

  function audioPosKey() { return state.book + ':' + state.chapter; }

  function stopChapterAudio() {
    if (chAud.el) { try { chAud.el.pause(); } catch (e) {} }
    var b = $('chaPlay'); if (b) b.textContent = '▶';
  }

  function paintChapterAudio() {
    var el = chAud.el, bar = $('chaFill'), tm = $('chaTime'), btn = $('chaPlay');
    if (!el) return;
    var d = el.duration || 0;
    if (bar) bar.style.width = d ? (Math.min(1, el.currentTime / d) * 100).toFixed(2) + '%' : '0%';
    if (tm) tm.textContent = fmtClock(el.currentTime) + (d ? ' / ' + fmtClock(d) : '');
    if (btn) btn.textContent = el.paused ? '▶' : '❚❚';
  }

  function mountChapterAudio() {
    var row = $('chAudio'), none = $('chaNone');
    var audio = chapterAudio();
    if (!row || !none) return;
    if (!audio) {
      row.hidden = true; none.hidden = false;
      if (chAud.el) stopChapterAudio();
      return;
    }
    none.hidden = true; row.hidden = false;
    var key = audioPosKey();
    if (chAud.key !== key || !chAud.el || chAud.url !== audio.url) {
      if (chAud.el) { try { chAud.el.pause(); } catch (e) {} }
      chAud.el = new Audio();
      chAud.el.preload = 'metadata';
      chAud.el.src = audio.url;
      chAud.key = key;
      chAud.url = audio.url;
      var saved = (store.audioPos || {})[key] || 0;
      if (saved > 3) {
        chAud.el.addEventListener('loadedmetadata', function () {
          try { chAud.el.currentTime = Math.min(saved, (chAud.el.duration || 0) - 2); } catch (e) {}
        }, { once: true });
      }
      chAud.el.addEventListener('timeupdate', function () {
        paintChapterAudio();
        if (chAud.el && chAud.el.currentTime > 3) {
          store.audioPos = store.audioPos || {};
          store.audioPos[key] = Math.round(chAud.el.currentTime);
          if (!mountChapterAudio.tick || Date.now() - mountChapterAudio.tick > 5000) {
            mountChapterAudio.tick = Date.now(); persist();
          }
        }
      });
      chAud.el.addEventListener('play', paintChapterAudio);
      chAud.el.addEventListener('pause', paintChapterAudio);
      chAud.el.addEventListener('ended', function () { paintChapterAudio(); });
      chAud.el.addEventListener('error', function () {
        var tm = $('chaTime'); if (tm) tm.textContent = 'تعذّر التحميل';
      });
    }
    paintChapterAudio();
  }

  function toggleChapterAudio() {
    var audio = chapterAudio();
    if (!audio) { renderVoiceSheet && renderVoiceSheet(); return; }
    if (!chAud.el || chAud.url !== audio.url) mountChapterAudio();
    if (!chAud.el) return;
    if (chAud.el.paused) {
      var p = chAud.el.play();
      if (p && p.catch) p.catch(function () { toast('تعذّر تشغيل التسجيل — جرّب التحميل'); });
    } else {
      chAud.el.pause();
    }
  }

  (function wireChapterAudio() {
    var play = $('chaPlay'), bar = $('chaBar'), dl = $('chaDl');
    if (play) play.addEventListener('click', toggleChapterAudio);
    if (bar) bar.addEventListener('click', function (e) {
      if (!chAud.el || !chAud.el.duration) return;
      var r = bar.getBoundingClientRect();
      var f = (e.clientX - r.left) / r.width;
      chAud.el.currentTime = Math.max(0, Math.min(chAud.el.duration - 0.5, f * chAud.el.duration));
      paintChapterAudio();
    });
    if (dl) dl.addEventListener('click', function () {
      var audio = chapterAudio();
      if (!audio) return;
      var a = document.createElement('a');
      a.href = audio.url; a.download = ''; a.click();
    });
  })();

  /* ---------------- صوت الراوي: مدخل واحد لكل أزرار الصوت ----------------
     الحالة تُعرض بصدق: تسجيل موجود / لم يُسجَّل بعد / صوت الجهاز متاح أو غير مثبّت. */
  var NARRATION_MANIFEST = 'data/narration-manifest.json';   /* يُضبط بمجرد وصول رابط البيان — مسار الجلب والتخزين جاهز تحته */
  var narration = { chapters: {}, ready: false, lastError: '' };

  function narrationCacheKey() { return 'sarrab.narration.v1'; }

  function loadNarrationCache() {
    try {
      var raw = localStorage.getItem(narrationCacheKey());
      if (!raw) return;
      var j = JSON.parse(raw);
      if (j && j.chapters) { narration.chapters = j.chapters; narration.ready = true; }
    } catch (e) {}
  }

  function fetchNarration() {
    if (!NARRATION_MANIFEST) return Promise.resolve(false);
    return fetch(NARRATION_MANIFEST, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (j) {
      var map = {};
      var novels = (j && j.novels) || [];
      novels.forEach(function (n) {
        if (!n) return;
        var key = narKey(n.title || n.id || '');
        var list = (n.chapters || []).filter(function (c) { return c && c.url; })
          .sort(function (x, y) { return (x.chapter || 0) - (y.chapter || 0); })
          .map(function (c) {
            return {
              n: c.chapter, url: c.url, secs: c.duration_sec || c.secs || 0,
              bytes: c.size_bytes || c.bytes || 0, title: c.title || '', alt: c.library_title || ''
            };
          });
        map[key] = list;
      });
      narration.chapters = map; narration.ready = true; narration.lastError = '';
      try { localStorage.setItem(narrationCacheKey(), JSON.stringify({ chapters: map })); } catch (e) {}
      return true;
    }).catch(function (e) { narration.lastError = String(e && e.message || e); return false; });
  }
  loadNarrationCache();
  fetchNarration();

  function narKey(s) {
    return String(s || '').replace(/[\u064B-\u0652]/g, '')
      .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
      .replace(/[\s_\-:.,،]/g, '').trim();
  }

  function chapterAudio() {
    var b = BOOKS[state.book];
    if (!b) return null;
    var list = narration.chapters[narKey(b.title)];
    /* v1.7.52: «من كتبنا؟» صارت «الورقة السوداء»؛ التسجيلات ما زالت مفهرسة بالعنوان القديم في البيان */
    if ((!list || !list.length) && narKey(b.title) === narKey('الورقة السوداء')) list = narration.chapters[narKey('من كتبنا؟')];
    if (!list || !list.length) return null;
    var ch = b.chapters[state.chapter] || {};
    var nt = narKey(ch.t);
    var i;
    /* ١) العنوان بالظبط، سواء عنوان التسجيل أو عنوان الفصل في المكتبة */
    for (i = 0; i < list.length; i++) if (list[i].title && narKey(list[i].title) === nt) return list[i];
    for (i = 0; i < list.length; i++) if (list[i].alt && narKey(list[i].alt) === nt) return list[i];
    /* ٢) واحد فيهم جوه التاني، للتسجيلات اللي مالها عنوان مكتبة بس.
       اللي ليه عنوان مكتبة بيطابق بالظبط، فالمطابقة الجزئية بتخليه يسرق فصل تاني
       زي «كلمة المؤلف» و«كلمة المؤلف ٢». */
    for (i = 0; i < list.length; i++) {
      if (narKey(list[i].alt || '')) continue;
      var lt = narKey(list[i].title || '');
      if (!lt || !nt) continue;
      if (lt.indexOf(nt) >= 0 || nt.indexOf(lt) >= 0) return list[i];
    }
    /* ٣) الرقم، وده للتسجيلات اللي من غير عنوان بس.
       لو التسجيل ليه عنوان ومطابقش، ما ينفعش نربطه بالرقم: كان بيربط صوت فصل بفصل تاني. */
    var first = narKey((b.chapters[0] || {}).t || '');
    var hasFront = /^(الاهداء|اهداء|مقدمه|المقدمه|نبذه|تصدير|تقديم)/.test(first);
    var want = hasFront ? state.chapter : state.chapter + 1;
    for (i = 0; i < list.length; i++) {
      if (narKey(list[i].title || '') || narKey(list[i].alt || '')) continue;
      if (list[i].n === want) return list[i];
    }
    return null;
  }

  function ttsInfo() {
    if (NATIVE && NATIVE.ttsStatus) {
      try {
        var raw = NATIVE.ttsStatus();
        var j = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (j) return { ok: !!j.ok, engine: j.engine || '', lang: j.lang || '', detail: j.detail || '' };
      } catch (e) {}
    }
    if (!('speechSynthesis' in window)) return { ok: false, engine: '', lang: '', detail: 'no-api' };
    loadVoices();
    var v = arabicVoice();
    return v ? { ok: true, engine: v.name, lang: v.lang, detail: '' } : { ok: false, engine: '', lang: '', detail: 'no-arabic' };
  }

  function openTtsSettings() {
    if (NATIVE && NATIVE.openTtsSettings) { try { NATIVE.openTtsSettings(); return; } catch (e) {} }
    if (DESKTOP && window.sarrabDesktop && window.sarrabDesktop.openSpeechSettings) {
      try { window.sarrabDesktop.openSpeechSettings(); return; } catch (e) {}
    }
    toast('افتح إعدادات الجهاز ثم الصوت ثم تحويل النص إلى كلام، ونزّل حزمة العربية');
  }

  function renderVoiceSheet() {
    var sheet = $('voiceSheet');
    if (!sheet) return;
    var b = BOOKS[state.book];
    var ch = b && b.chapters[state.chapter];
    var title = $('vsNarrTitle'), st = $('vsNarrState'), play = $('vsPlay'), dl = $('vsDl');
    var ttsState = $('vsTtsState'), ttsBtn = $('vsTts'), instRow = $('vsInstallRow'), note = $('vsNote');
    if (title) title.textContent = (ch && ch.t) ? ('تسجيل: ' + ch.t) : 'تسجيل الفصل';
    var audio = chapterAudio();
    if (audio) {
      if (st) st.textContent = 'التسجيل متاح (' + Math.round((audio.secs || 0) / 60) + ' دقيقة)';
      if (play) play.hidden = false;
      if (dl) { dl.hidden = false; dl.textContent = 'حمّل'; }
    } else {
      if (st) st.textContent = 'الصوت لسه متسجلش';
      if (play) play.hidden = true;
      if (dl) dl.hidden = true;
    }
    var t = ttsInfo();
    if (ttsState) ttsState.textContent = t.ok ? ('المحرّك: ' + (t.engine || 'الجهاز') + (t.lang ? ' · ' + t.lang : '')) : 'مفيش صوت عربي على الجهاز';
    if (ttsBtn) ttsBtn.disabled = !t.ok;
    if (instRow) instRow.hidden = !!t.ok;
    if (note) {
      var base = audio ? 'التسجيل يُشغَّل بدون إنترنت بعد التحميل.'
        : (t.ok ? 'الفصل ده ملوش تسجيل لسه، وتقدر تسمعه بصوت الجهاز من غير إنترنت.'
                : 'الفصل ده ملوش تسجيل لسه، ومفيش محرّك صوت عربي مثبّت على الجهاز.');
      if (!audio && narration.lastError) base += ' (تعذّر تحديث قائمة التسجيلات، وهنعيد المحاولة في المرة الجاية.)';
      note.textContent = base;
    }
  }

  function voiceHub() {
    var sheet = $('voiceSheet');
    if (!sheet) { speakChapter(); return; }
    renderVoiceSheet();
    sheet.hidden = false;
  }

  var vsSheet = $('voiceSheet');
  if (vsSheet) {
    var vsClose = $('vsClose'); if (vsClose) vsClose.addEventListener('click', function () { vsSheet.hidden = true; });
    var vsInstall = $('vsInstall'); if (vsInstall) vsInstall.addEventListener('click', openTtsSettings);
    var vsTts = $('vsTts'); if (vsTts) vsTts.addEventListener('click', function () { vsSheet.hidden = true; speakChapter(); });
    var vsPlay = $('vsPlay'); if (vsPlay) vsPlay.addEventListener('click', function () {
      if (!chapterAudio()) { renderVoiceSheet(); return; }
      vsSheet.hidden = true;
      toggleChapterAudio();
    });
    var vsDl = $('vsDl'); if (vsDl) vsDl.addEventListener('click', function () {
      var a3 = chapterAudio(); if (!a3) { renderVoiceSheet(); return; }
      var a4 = document.createElement('a'); a4.href = a3.url; a4.download = ''; a4.click();
    });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && !vsSheet.hidden) renderVoiceSheet();
    });
    window.addEventListener('sarrab:resume', function () {
      if (vsSheet && !vsSheet.hidden) renderVoiceSheet();
    });
  }
  var rdVoiceBtn = $('rdVoice');
  if (rdVoiceBtn) rdVoiceBtn.addEventListener('click', voiceHub);
  var islPlayBtn = $('islPlay');
  if (islPlayBtn) islPlayBtn.addEventListener('click', voiceHub);

  var islPlay = $('islPlay'), islStop = $('islStop');
  if (islPlay) islPlay.addEventListener('click', speakChapter);
  if (islStop) islStop.addEventListener('click', function () { stopTTS(); });

  /* ---------------- keyboard ---------------- */
  document.addEventListener('keydown', function (e) {
    var tag = (e.target && e.target.tagName) || '';
    var typing = tag === 'INPUT' || tag === 'TEXTAREA';
    if (e.key === 'Escape') {
      if (drawer.classList.contains('open')) { drawer.classList.remove('open'); return; }
      if (island && island.dataset.open === '1') { islandOpen(false); return; }
      if (currentView !== 'holo') { show('holo'); return; }
      return;
    }
    if (typing) return;
    if (currentView === 'holo' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      if (ring.anim) return;
      ringStep(e.key === 'ArrowLeft' ? 1 : -1);
      setRingAuto(false);
      return;
    }
    if (currentView === 'reader') {
      if (e.key === 'ArrowLeft' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); nextPage(); return; }
      if (e.key === 'ArrowRight' || e.key === 'PageUp') { e.preventDefault(); prevPage(); return; }
    }
    if (e.key === 'f' || e.key === 'F') { show('search'); e.preventDefault(); return; }
    if (e.key === 'm' || e.key === 'M') { toggleMini(); return; }
  });

  function setMiniNative(on, ask) {
    if (NATIVE && NATIVE.setMini) {
      var allowed = !NATIVE.overlayAllowed || NATIVE.overlayAllowed();
      if (on && !allowed) {
        if (ask) {
          toast('فعّل صلاحية «الظهور فوق التطبيقات» لسَراب');
          if (NATIVE.requestOverlay) { try { NATIVE.requestOverlay(); } catch (e) {} }
        }
        return false;
      }
      try { NATIVE.setMini(!!on); } catch (e) {}
      return true;
    }
    if (DESKTOP) { try { window.sarrabDesktop.setMini(!!on); } catch (e) {} return true; }
    return false;
  }

  /* ---- touch: swipe the page, long press a cover ---- */
  (function () {
    var rd = $('view-reader');
    if (rd) {
      var sx = 0, sy = 0, st = 0, live = false;
      rd.addEventListener('touchstart', function (e) {
        if (!e.touches || e.touches.length !== 1) { live = false; return; }
        live = true;
        sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now();
      }, { passive: true });
      rd.addEventListener('touchend', function (e) {
        if (!live) return;
        live = false;
        var t = e.changedTouches && e.changedTouches[0];
        if (!t) return;
        var dx = t.clientX - sx, dy = t.clientY - sy;
        if (Date.now() - st > 800) return;
        if (Math.abs(dx) < 46 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
        /* RTL: swipe right goes back, swipe left goes forward */
        if (dx > 0) prevPage(); else nextPage();
      }, { passive: true });
    }
  })();

  function toggleMini() {
    if (NATIVE && NATIVE.setMini) {
      var on = !store.settings.mini;
      if (!setMiniNative(on, true)) return;
      store.settings.mini = on;
      persist(); applySettings();
      toast(on ? 'شُغّلت الكرة العائمة — اسحبها إلى أي موضع' : 'أُغلقت الكرة العائمة');
      return;
    }
    if (!DESKTOP) { toast('الوضع المصغّر على ويندوز فقط'); return; }
    store.settings.mini = !store.settings.mini;
    persist(); applySettings();
    window.sarrabDesktop.setMini(store.settings.mini);
  }
  if ($('btnMini')) $('btnMini').addEventListener('click', toggleMini);

  /* ---------------- window buttons ---------------- */
  if (DESKTOP) {
    $('btnMin').addEventListener('click', function () { window.sarrabDesktop.minimize(); });
    $('btnMax').addEventListener('click', function () { window.sarrabDesktop.maximize(); });
    $('btnClose').addEventListener('click', function () { window.sarrabDesktop.close(); });
  } else {
    var wb = $('winbtns');
    if (wb) wb.style.display = 'none';
  }

  /* ---------------- dust particles ---------------- */
  function startDust() {
    var cv = $('dustc');
    if (!cv) return;
    var ctx = cv.getContext('2d');
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W = 0, H = 0, pts = [];
    function resize() {
      W = cv.clientWidth; H = cv.clientHeight;
      cv.width = Math.floor(W * dpr); cv.height = Math.floor(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var n = Math.round(Math.min(90, (W * H) / 26000));
      pts = [];
      for (var i = 0; i < n; i++) {
        pts.push({
          x: Math.random() * W, y: Math.random() * H,
          r: Math.random() * 1.5 + 0.4,
          vx: (Math.random() - 0.5) * 0.10,
          vy: -0.06 - Math.random() * 0.16,
          a: 0.12 + Math.random() * 0.5
        });
      }
    }
    resize();
    var rzT = null;
    window.addEventListener('resize', function () {
      clearTimeout(rzT);
      rzT = setTimeout(function () {
        if (currentView === 'holo') buildHall();
        if (state.book != null && currentView === 'reader') relayoutReader();
      }, 200);
    });
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', function () { setTimeout(resize, 260); });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', function () { clearTimeout(rzT); rzT = setTimeout(resize, 220); });
    /* safety net: some phone shells resize the web view without firing a resize event */
    setInterval(function () {
      if (currentView !== 'reader' || state.book == null || state.mode === 'scroll') return;
      var c = $('paperClip') || paper; if (!c) return;
      var vw2 = Math.round((window.visualViewport && window.visualViewport.width) || window.innerWidth || 0);
      var w = Math.min(c.clientWidth || 0, vw2 || 0);
      if (w > 80 && Math.abs(w - (state.pwUsed || 0)) > 2) relayoutReader();
    }, 1200);
    function frame() {
      ctx.clearRect(0, 0, W, H);
      for (var i = 0; i < pts.length; i++) {
        var p = pts[i];
        p.x += p.vx; p.y += p.vy;
        if (p.y < -8) { p.y = H + 8; p.x = Math.random() * W; }
        if (p.x < -8) p.x = W + 8; if (p.x > W + 8) p.x = -8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, 6.2832);
        ctx.fillStyle = 'rgba(212,175,55,' + p.a.toFixed(2) + ')';
        ctx.fill();
      }
      requestAnimationFrame(frame);
    }
    if (!store.settings.calm) requestAnimationFrame(frame);
  }

  /* ---------------- mini window ---------------- */
  function initMini() {
    document.body.classList.add('mini');
    document.body.innerHTML = '';
    var wrap = el('div', 'orb-wrap');
    var orb = el('div', 'orb');
    var core = el('div', 'orb-core');
    var face = document.createElement('img');
    face.className = 'orb-img';
    face.src = 'img/orb-glow.png';
    face.alt = 'سَراب';
    face.draggable = false;
    core.appendChild(face);
    orb.appendChild(core);
    var lab = el('div', 'orb-label', 'سَراب');
    wrap.appendChild(orb); wrap.appendChild(lab);
    document.body.appendChild(wrap);
    var hint = el('div', 'orb-hint', 'نقرة واحدة: متابعة القراءة · نقرتان: افتح سَراب');
    wrap.appendChild(hint);
    var dragging = false, sx = 0, sy = 0, moved = 0, lastTap = 0, tapTimer = null;

    function openApp(view) { if (DESKTOP) window.sarrabDesktop.restore(view); }

    orb.addEventListener('pointerenter', function () {
      wrap.classList.add('hot');
      if (DESKTOP && window.sarrabDesktop.orbHover) window.sarrabDesktop.orbHover(true);
    });
    orb.addEventListener('pointerleave', function () {
      wrap.classList.remove('hot');
      if (DESKTOP && window.sarrabDesktop.orbHover) window.sarrabDesktop.orbHover(false);
    });
    orb.addEventListener('pointerdown', function (e) {
      dragging = true; moved = 0; sx = e.clientX; sy = e.clientY;
      try { orb.setPointerCapture(e.pointerId); } catch (err) {}
      if (DESKTOP && window.sarrabDesktop.orbGrab) window.sarrabDesktop.orbGrab();
      e.preventDefault();
    });
    orb.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - sx, dy = e.clientY - sy;
      moved += Math.abs(dx) + Math.abs(dy);
      sx = e.clientX; sy = e.clientY;
      if (DESKTOP) {
        if (window.sarrabDesktop.orbDrag) window.sarrabDesktop.orbDrag(dx, dy);
        else window.sarrabDesktop.moveBy(dx, dy);
      }
    });
    orb.addEventListener('pointerup', function () {
      if (!dragging) return;
      dragging = false;
      if (DESKTOP && window.sarrabDesktop.orbRelease) window.sarrabDesktop.orbRelease(0, 0);
      if (moved > 7) return;
      var now = Date.now();
      if (now - lastTap < 340) {
        lastTap = 0;
        if (tapTimer) { clearTimeout(tapTimer); tapTimer = null; }
        openApp('holo');
        return;
      }
      lastTap = now;
      if (tapTimer) clearTimeout(tapTimer);
      tapTimer = setTimeout(function () {
        tapTimer = null;
        if (Date.now() - lastTap >= 320) openApp('reader');
      }, 320);
    });
    orb.addEventListener('pointercancel', function () {
      dragging = false;
      if (DESKTOP && window.sarrabDesktop.orbRelease) window.sarrabDesktop.orbRelease(0, 0);
    });
    document.addEventListener('contextmenu', function (e) {
      e.preventDefault();
      if (DESKTOP && window.sarrabDesktop.orbHome) window.sarrabDesktop.orbHome();
    });
  }

  /* ---------------- boot ---------------- */
  function boot() {
    if (MINI) { initMini(); return; }
    if (CAPTURE) document.body.classList.add('capture');
    if (window.__sarrabApplyPhone) window.__sarrabApplyPhone();
    else if (window.innerWidth <= 820) document.body.classList.add('mobile');
    var lastPhone = document.body.classList.contains('mobile');
    function onViewportChange() {
      if (window.__sarrabApplyPhone) window.__sarrabApplyPhone();
      placeAddBtn();
      var nowPhone = document.body.classList.contains('mobile');
      if (nowPhone !== lastPhone) {
        lastPhone = nowPhone;
        if (currentView === 'holo') { clearTimeout(hall.t); hall.t = setTimeout(buildHall, 60); }
      }
      if (currentView === 'reader') relayoutReader();
      if (currentView === 'holo') { clearTimeout(hall.t); hall.t = setTimeout(buildHall, 160); }
    }
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('orientationchange', function () { setTimeout(onViewportChange, 120); });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', function () {
        if (currentView === 'reader') relayoutReader();
      });
    }

    loadUserBooks();
    show('holo');
    buildHallSide();
    buildHall();
    placeAddBtn();
    if (DESKTOP && window.sarrabDesktop.onShowView) {
      window.sarrabDesktop.onShowView(function (v) { if (v) show(v); });
    }
    setRingAuto(true);
    ringStart();
    document.documentElement.style.setProperty('--fs', store.settings.fs + 'px');
    applySettings();
    startDust();
    tickClock(); setInterval(tickClock, 10000);
    updateIslandBar(); setInterval(updateIslandBar, 60000);
    setInterval(function () { if (islEq) islEq.classList.toggle('live', audioLive()); }, 900);
    renderPrayers(); setInterval(renderPrayers, 60000);
    try { renderPrayerSettings(); renderQibla(); } catch (e) {}
    try { renderThemes(); applyHallBg(); } catch (e) {}
    (function () {
      var btn = $('btnThemes'), panel = $('themePanel'), close = $('thClose');
      if (btn && panel) btn.addEventListener('click', function () {
        panel.hidden = !panel.hidden;
        if (!panel.hidden) { try { panel.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
      });
      if (close && panel) close.addEventListener('click', function () { panel.hidden = true; });
    })();
    setInterval(function () { adhanCheck(); acTick(); }, 30000);
    setInterval(function () { dhikrVoiceTick(); }, 300000);
    setInterval(function () { ayahTick(); }, 600000);
    tickDhikr(); setInterval(tickDhikr, 25000);

    if (store.last && BOOKS[store.last.book]) {
      var b = BOOKS[store.last.book];
      notify('آخر قراءة: ' + b.title + ' — ' + b.chapters[store.last.chapter || 0].t);
    } else {
      notify('مرحبًا بك في سَراب — اختر رواية من القائمة');
    }
    if (!store.favorites.length && !store.seen) {
      store.seen = true; persist();
    }

    // deep test/automation API
    window.__sarrab = {
      show: show,
      refreshLibrary: refreshLibrary,
      booksList: function () { return BOOKS.map(function (b) { return { id: b.id, title: b.title, sub: b.sub || '', cover: b.cover || '', n: (b.chapters || []).length }; }); },
      bookGet: function (id) { var b = BOOKS.filter(function (x) { return x.id === id; })[0]; return b ? { id: b.id, title: b.title, sub: b.sub || '', cover: b.cover || '', chapters: (b.chapters || []).map(function (c) { return { t: c.t, x: c.x }; }) } : null; },
      makeCover: defaultCover,
      ubSave: function (rec) { return UB ? UB.save(rec) : false; },
      ubList: function () { return UB ? UB.list() : []; },
      openBook: openBook,
      gotoPage: function (n) { setPage(n, false); },
      nextPage: nextPage,
      search: function (q) { show('search'); var i = $('q'); i.value = q; doSearch(q); },
      setFont: function (n) { setFontSize(n, true); },
      island: islandOpen,
      hall: buildHall,
      ring: ring,
      ringAuto: setRingAuto,
      state: state,
      store: store,
      addUserBook: function (rec) { ub.files = rec.chapters || []; ub.cover = rec.cover || ''; $('ubName').value = rec.title || ''; $('ubSub').value = rec.sub || ''; ubOpen(); ubSave(); },
      exportUserBook: exportUserBook,
      deleteUserBook: askDeleteUserBook,
      refreshLibrary: refreshLibrary,
      ubOpen: ubOpen,
      ubSave: ubSave,
      ubPickFiles: pickFiles,
      adhanTest: function (name) { playAdhan(name || 'المغرب'); },
      adhanCheckAt: function (ms) { return adhanCheck(new Date(ms)); },
      adhkarTest: function (ms) { return adhkarTick(true, ms ? new Date(ms) : null); },
      dhikrTest: function () { return dhikrVoiceTick(true); },
      testVoice: testVoice,
      prayerTimes: function () { return prayerCache.list || []; },
      settings: function () { return store.settings; },
      prayerCfg: function () { return prayerCfg(); },
      setPrayerCfg: function (o) {
        var c = prayerCfg();
        Object.keys(o || {}).forEach(function (k) {
          if (k === 'offsets') { Object.keys(o.offsets || {}).forEach(function (p) { c.offsets[p] = o.offsets[p]; }); }
          else c[k] = o[k];
        });
        persist(); renderPrayerSettings(); prayerChanged();
        return c;
      },
      qiblaDeg: function () { return qiblaBearing(prayerCfg().lat, prayerCfg().lon); },
      hallTheme: function (id) { if (id) { store.settings.hallTheme = id; persist(); applyHallBg(); } return store.settings.hallTheme; },
      qiblaHeading: function () { return qbHeading; },
      clockText: function (ms) { return clockText(ms ? new Date(ms) : new Date()); },
      cairoNow: function () { return cairoNow(); },
      voiceCfg: function () { return voiceCfg(); },
      setVoiceCfg: function (o) {
        var c = voiceCfg();
        if (o && typeof o.rate === 'number') c.rate = o.rate;
        if (o && typeof o.pitch === 'number') c.pitch = o.pitch;
        if (o && typeof o.name === 'string') c.name = o.name;
        persist(); renderVoicePanel();
        return c;
      },
      openVoicePanel: openVoicePanel,
      voices: function () { return { all: allVoices().length, ar: arabicVoices().map(function (v) { return v.name + ' (' + v.lang + ')'; }) }; },
      adhanState: function () { return { playing: adhanPlaying, t: adhanAudio ? Math.round(adhanAudio.currentTime * 10) / 10 : -1, paused: adhanAudio ? adhanAudio.paused : true }; },
      adhanSeek: function (t) { try { if (adhanAudio) adhanAudio.currentTime = t; return true; } catch (e) { return false; } },
      ayahTest: function () { return ayahTick(true); },
      setSlot: function (slot, idx) { adhkarAudioIdx[slot] = idx | 0; return true; },
      azState: function () {
        return {
          cur: azCur, left: azLeft,
          playing: !!(azAudio && !azAudio.paused),
          file: (azCur >= 0 && AZ_ITEMS[azCur]) ? AZ_ITEMS[azCur].file : '',
          repeat: (azCur >= 0 && AZ_ITEMS[azCur]) ? AZ_ITEMS[azCur].repeat : 0,
          cards: azListEl ? azListEl.querySelectorAll('.az-card').length : 0,
          cats: azCatsEl ? azCatsEl.querySelectorAll('.az-chip').length : 0
        };
      },
      azCat: function (id) { azCat = id; azRenderCats(); azRenderList(); return true; },
      azPlayIdx: function (i) { azPlay(i); return true; },
      azFind: function (q) {
        for (var i = 0; i < AZ_ITEMS.length; i++) if (AZ_ITEMS[i].file.indexOf(q) >= 0) return i;
        return -1;
      },
      playSlot: function (slot, idx) {
        if (typeof idx === 'number') adhkarAudioIdx[slot] = idx;
        return playSlotItem(slot);
      },
      adhkarState: function () {
        return {
          hasAudio: { sabah: slotHasAudio('sabah'), masa: slotHasAudio('masa'), dawr: slotHasAudio('dawr') },
          playing: !!(adhkarAudioEl && !adhkarAudioEl.paused),
          src: adhkarAudioEl ? String(adhkarAudioEl.src).split('/').pop() : '',
          island: islDhikr ? islDhikr.textContent : ''
        };
      },
      acState: function () {
        var c = acCounts();
        return {
          rows: acListEl ? acListEl.querySelectorAll('.ac-row').length : 0,
          cats: acListEl ? acListEl.querySelectorAll('.ac-cat').length : 0,
          on: c.on, total: c.tot, tab: azTab,
          playing: !!(acAudio && !acAudio.paused), key: acCurKey,
          queue: acQueue.length, qi: acQI, name: acSessionName,
          bar: acBarEl ? !acBarEl.hidden : false,
          barText: acNowEl ? acNowEl.textContent : ''
        };
      },
      acTab: function (t) { azShowTab(t === 'ctl' ? 'ctl' : 'list'); return azTab; },
      acTickAt: function (ms) { return acTick(ms ? new Date(ms) : new Date()); },
      acSet: function (file, patch) {
        for (var i = 0; i < AZ_ITEMS.length; i++) {
          if (AZ_ITEMS[i].file.indexOf(file) < 0) continue;
          var o = acItemCfg(AZ_ITEMS[i]);
          Object.keys(patch || {}).forEach(function (k) {
            if (k === 'time') o.time = patch.time;
            else if (k === 'cat') { var c = acCatCfg(AZ_ITEMS[i].cat); c.on = !!patch.cat; }
            else o[k] = patch[k];
          });
          persist(); acUpdateRow(i);
          return { i: i, cfg: JSON.parse(JSON.stringify(o)) };
        }
        return null;
      },
      acPreviewFile: function (file) {
        for (var i = 0; i < AZ_ITEMS.length; i++) {
          if (AZ_ITEMS[i].file.indexOf(file) >= 0) { acPreview(i); return i; }
        }
        return -1;
      },
      acRows: function () {
        if (!acListEl) return [];
        return Array.prototype.map.call(acListEl.querySelectorAll('.ac-row'), function (r) {
          var i = Number(r.getAttribute('data-i'));
          var o = acItemCfg(AZ_ITEMS[i]);
          return { i: i, file: AZ_ITEMS[i].file, on: o.on, repeat: o.repeat, time: o.time.k, at: o.time.at };
        });
      },
      acSvc: function () { acSvcRefresh(); return { text: ($('acSvcText') || {}).textContent || '', log: (NATIVE && NATIVE.adhkarLog) ? NATIVE.adhkarLog() : '' }; },
      acPushPlan: function () { pushAdhkarPlan(); return true; },
      acPlan: function () { return acBuildPlan(); },
      acPackState: function () { acPackRender(); return adhkarPack(); },
      acGate: function () { return adhkarGate(); },
      acReset: function () { store.adhkarCfg = { cats: {}, items: {} }; persist(); acRender(); return true; },
      ayahState: function () { return { playing: !!(ayahAudio && !ayahAudio.paused), src: ayahAudio ? String(ayahAudio.src).split('/').pop() : '' }; },
      ubState: function () { return { files: ub.files.length, titles: ub.files.map(function (c) { return c.t; }), cover: !!ub.cover, busy: ub.busy }; }
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
