/* ============ سَراب: صوت الراوي + القرآن الكريم ============ */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function pad(n, l) { n = '' + n; while (n.length < l) n = '0' + n; return n; }
  function arNum(s) { return String(s).replace(/[0-9]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[+d]; }); }
  function stateOf() {
    try {
      var st = window.__sarrab && window.__sarrab.state;
      if (typeof st === 'function') st = st();
      return st || {};
    } catch (e) { return {}; }
  }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  /* ---------------- صوت الراوي ---------------- */
  var ABASE = 'https://seemoova-source.github.io/siraj-audio/reading/';
  var PREVIEW = 30, unlocked = false;
  function isAndroid() {
    return document.documentElement.classList.contains('android') || /Android/i.test(navigator.userAgent || '');
  }
  var aud = $('aud'), audPlay = $('audPlay'), audTitle = $('audTitle'), audTime = $('audTime'),
      audBar = $('audBar'), audFill = $('audFill'), audClose = $('audClose'),
      gate = $('audGate'), audFull = $('audFull'), rl = $('rdVoice');
  var au = new Audio();
  au.preload = 'none';
  var cur = { b: -1, c: -1, title: '' };

  function fmt(t) {
    if (!isFinite(t) || t < 0) t = 0;
    return Math.floor(t / 60) + ':' + pad(Math.floor(t % 60), 2);
  }
  function chapterUrl(b, c) { return ABASE + 'c' + pad(b + 1, 2) + '-' + pad(c + 1, 3) + '.mp3'; }

  window.__sarrabAud = function () { return { src: au.src || '', paused: au.paused, t: au.currentTime, dur: au.duration }; };

  function setPlayIcon() { if (audPlay) audPlay.textContent = au.paused ? '▶' : '❚❚'; }

  function loadChapter(b, c, autoplay) {
    if (typeof b !== 'number') { var s = stateOf(); b = s.book; c = s.chapter; }
    if (b == null || b < 0 || typeof b !== 'number') return;
    cur = { b: b, c: c || 0, title: '' };
    var book = (window.NOVELS || [])[b];
    var ttl = book ? book.chapters[cur.c].t : '';
    cur.title = ttl;
    var netUrl = chapterUrl(b, cur.c);
    var go = function (src) {
      au.src = src;
      if (aud) aud.hidden = false;
      if (gate) gate.hidden = true;
      if (audTitle) audTitle.textContent = 'صوت الراوي · ' + ttl;
      if (autoplay !== false) {
        var p = au.play();
        if (p && p.catch) p.catch(function () {
          if (audTitle) audTitle.textContent = 'تعذّر تشغيل الصوت — تحقق من اتصال الإنترنت';
        });
      }
    };
    if (window.SarrabOffline) {
      window.SarrabOffline.src('chapter:' + b + ':' + cur.c).then(function (u) { go(u || netUrl); },
        function () { go(netUrl); });
    } else go(netUrl);
  }

  if (au) {
    au.addEventListener('play', setPlayIcon);
    au.addEventListener('pause', setPlayIcon);
    au.addEventListener('timeupdate', function () {
      if (audFill) audFill.style.width = (au.duration ? (au.currentTime / au.duration) * 100 : 0).toFixed(1) + '%';
      if (audTime) audTime.textContent = arNum(fmt(au.currentTime));
      if (!unlocked && au.currentTime >= PREVIEW) {
        au.pause();
        if (gate) gate.hidden = false;
      }
    });
    au.addEventListener('ended', function () {
      var book = (window.NOVELS || [])[cur.b];
      if (book && cur.c < book.chapters.length - 1) {
        if (window.__sarrab) window.__sarrab.openBook(cur.b, { chapter: cur.c + 1 });
        loadChapter(cur.b, cur.c + 1, true);
      } else {
        setPlayIcon();
        if (audTitle) audTitle.textContent = 'خلصت الرواية — ' + (book ? book.title : '');
      }
    });
    au.addEventListener('error', function () {
      if (audTitle && au.src) audTitle.textContent = 'الملف الصوتي غير متاح الآن';
    });
  }

  if (rl) rl.addEventListener('click', function (e) {
    e.preventDefault();
    loadChapter(undefined, undefined, true);
  });
  if (audPlay) audPlay.addEventListener('click', function () { if (au.paused) au.play(); else au.pause(); });
  if (audClose) audClose.addEventListener('click', function () { au.pause(); aud.hidden = true; if (gate) gate.hidden = true; });
  function downloadAndPlay() {
    var url = chapterUrl(cur.b, cur.c);
    au.pause();
    if (audTitle) audTitle.textContent = 'جارٍ تحميل الفصل كاملًا…';
    fetch(url).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      var total = +(r.headers.get('content-length') || 0), got = 0, chunks = [];
      var reader = r.body.getReader();
      return (function pump() {
        return reader.read().then(function (res) {
          if (res.done) return new Blob(chunks, { type: 'audio/mpeg' });
          chunks.push(res.value); got += res.value.length;
          if (audTitle && total) audTitle.textContent = 'بيتحمّل الفصل كامل… ' + Math.round(got / total * 100) + '٪';
          return pump();
        });
      })();
    }).then(function (blob) {
      au.src = URL.createObjectURL(blob);
      if (audTitle) audTitle.textContent = 'صوت الراوي · ' + cur.title;
      var p = au.play();
      if (p && p.catch) p.catch(function () {});
    }).catch(function () {
      if (audTitle) audTitle.textContent = 'فشل التنزيل — أعد المحاولة';
    });
  }

  if (audFull) audFull.addEventListener('click', function () {
    unlocked = true;
    if (gate) gate.hidden = true;
    if (isAndroid()) downloadAndPlay(); else au.play();
  });
  if (audBar) audBar.addEventListener('click', function (ev) {
    if (!au.duration) return;
    var r = audBar.getBoundingClientRect();
    var ratio = (ev.clientX - r.left) / r.width;
    au.currentTime = Math.max(0, Math.min(au.duration, ratio * au.duration));
  });

  /* ---------------- القرآن الكريم — كتاب 3D + مصحف المدينة ---------------- */
  var Q = window.QURAN || [], PG = window.QURAN_PAGES || [];
  var offsets = [], acc = 0, qi;
  for (qi = 0; qi < Q.length; qi++) { offsets[qi] = acc; acc += Q[qi].ayahs.length; }

  window.__sarrabNativeCmd = function (cmd) {
    try {
      if (cmd === 'stop') {
        try { au.pause(); } catch (e) {}
        try { qAudio.pause(); } catch (e) {}
        return;
      }
      if (cmd === 'play') {
        if (au && au.src) { au.play(); return; }
        if (qAudio && qAudio.src) { qAudio.play(); return; }
        if (window.__sarrab && window.__sarrab.show) window.__sarrab.show('quran');
        var b = document.getElementById('qfPlay');
        if (b) b.click();
      }
    } catch (e) {}
  };

  function surahAt(g) {
    var lo = 0, hi = offsets.length - 1;
    while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (offsets[mid] <= g) lo = mid; else hi = mid - 1; }
    return lo;
  }

  function stripBasmala(t) {
    t = String(t).replace(/^\ufeff/, '');
    if (t.indexOf('بِسْمِ') !== 0) return t;
    var m = t.match(/^(\S+\s+){4}/);
    return m ? t.slice(m[0].length) : t;
  }

  /* الشيوخ: surah=true يعني السورة كاملة في ملف واحد، وغيره آية آية (ترقيم الآية عالمي ١..٦٢٣٦) */
  var AYAH_128 = 'https://cdn.islamic.network/quran/audio/128/';
  var AYAH_64 = 'https://cdn.islamic.network/quran/audio/64/';
  var SURAH_128 = 'https://cdn.islamic.network/quran/audio-surah/128/';
  var RECITERS = [
    { id: 'ar.alafasy', avg: 364000, name: 'مشاري راشد العفاسي', surah: true, sbase: SURAH_128 + 'ar.alafasy/', abase: AYAH_128 + 'ar.alafasy/' },
    { id: 'ar.abdulbasitmurattal', name: 'عبد الباسط عبد الصمد', surah: true, sbase: SURAH_128 + 'ar.abdulbasitmurattal/', abase: AYAH_64 + 'ar.abdulbasitmurattal/' },
    { id: 'ar.husary', avg: 427000, name: 'محمود خليل الحصري', abase: AYAH_128 + 'ar.husary/' },
    { id: 'ar.minshawi', avg: 341000, name: 'محمد صديق المنشاوي', abase: AYAH_128 + 'ar.minshawi/' },
    { id: 'ar.mahermuaiqly', avg: 124000, name: 'ماهر المعيقلي', abase: AYAH_128 + 'ar.mahermuaiqly/' },
    { id: 'ar.shaatree', avg: 294000, name: 'أبو بكر الشاطري', abase: AYAH_128 + 'ar.shaatree/' },
    { id: 'ar.hudhaify', avg: 349000, name: 'علي الحذيفي', abase: AYAH_128 + 'ar.hudhaify/' },
    { id: 'ar.muhammadayyoub', avg: 175000, name: 'محمد أيوب', abase: AYAH_128 + 'ar.muhammadayyoub/' },
    { id: 'ar.ahmedajamy', avg: 309000, name: 'أحمد بن علي العجمي', abase: AYAH_128 + 'ar.ahmedajamy/' },
    { id: 'ar.abdurrahmaansudais', name: 'عبد الرحمن السديس', abase: AYAH_64 + 'ar.abdurrahmaansudais/' },
    { id: 'ar.mustafaismail', name: 'مصطفى إسماعيل', surah: true, sbase: SURAH_128 + 'ar.mustafaismail/' }
  ];

  var rec = 0, page = 0, qPlay = false, qG = 0;
  var mode = 'book', spread = 0, flipping = false, opened = false;

  var pgR = $('pgR'), pgL = $('pgL'), leaf = $('leaf'), leafF = $('leafF'), leafB = $('leafB'),
      cover = $('cover'), bookWrap = $('bookWrap'), flatStage = $('flatStage'),
      qfText = $('qfText'), qfBand = $('qfBand'), qfPageNo = $('qfPageNo'),
      qfSura = $('qfSura'), qfPageLab = $('qfPageLab'), qfPlay = $('qfPlay'),
      qfReciterName = $('qfReciterName'), qfSurahGrid = $('qfSurahGrid'), qfRecList = $('qfRecList'),
      qfSurahSheet = $('qfSurahSheet'), qfRecSheet = $('qfRecSheet');

  function faceHtml(p, pref) {
    if (!PG.length) return { html: '', names: [], page: 0 };
    p = Math.max(0, Math.min(PG.length - 1, p));
    var r = PG[p], html = '', lastS = -1, names = [], g, sIdx, a, txt;
    for (g = r[0]; g <= r[1]; g++) {
      sIdx = surahAt(g); a = g - offsets[sIdx];
      if (sIdx !== lastS) {
        if (names.indexOf(Q[sIdx].name) < 0) names.push(Q[sIdx].name);
        lastS = sIdx;
      }
      /* اسم السورة والبسملة في أول السورة بس. قبل كده كانت البسملة تتكتب في أول كل صفحة
         حتى لو السورة مكمّلة من الصفحة اللي قبلها، فكانت تبان في وسط السورة. */
      if (a === 0) {
        html += '<div class="ms-sura"><span>' + esc(Q[sIdx].name) + '</span></div>';
        if (sIdx !== 0 && sIdx !== 8) html += '<div class="ms-basmala">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</div>';
      }
      txt = Q[sIdx].ayahs[a];
      if (a === 0 && sIdx !== 0) txt = stripBasmala(txt);
      html += '<span class="ay" id="' + pref + '-ay-' + g + '">' + esc(txt) +
        '<span class="ayn">' + arNum(a + 1) + '</span></span> ';
    }
    /* شريط أعلى الصفحة يبان بس لما الصفحة مكمّلة سورة؛ لو السورة بادئة هنا
       الاسم بيظهر في إطار السورة نفسه فمش محتاجينه مرتين */
    var firstS = surahAt(r[0]);
    var bandNames = (r[0] - offsets[firstS]) === 0 ? [] : [Q[firstS].name];
    return { html: html, names: names, band: bandNames, page: p };
  }

  function bandHtml(names) {
    return names && names.length ? '<div class="pg-band"><span>' + names.join(' · ') + '</span></div>' : '';
  }

  function updateBar(names) {
    if (qfSura) qfSura.textContent = (names && names.length) ? names.join(' · ') : '';
    if (qfPageLab) qfPageLab.textContent = 'صفحة ' + arNum(page + 1) + ' من ' + arNum(PG.length);
  }


  /* ---- v1.4.0: صفحة المصحف تظبط نفسها على ارتفاع الشاشة ---- */
  var qfFit = { key: '', fs: 0, chars: null };

  function pageChars() {
    if (qfFit.chars) return qfFit.chars;
    var arr = [], k, g, si, t, s;
    for (k = 0; k < PG.length; k++) {
      s = 0;
      for (g = PG[k][0]; g <= PG[k][1]; g++) {
        si = surahAt(g);
        t = (Q[si] && Q[si].ayahs[g - offsets[si]]) || '';
        s += t.length;
      }
      arr.push(s);
    }
    qfFit.chars = arr;
    return arr;
  }
  function longestPage() {
    var arr = pageChars(), best = 0;
    for (var i = 1; i < arr.length; i++) if (arr[i] > arr[best]) best = i;
    return best;
  }
  function ensureProbe() {
    var p = $('qfProbe');
    if (!p) {
      p = document.createElement('div');
      p.id = 'qfProbe';
      p.className = 'pg';
      p.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;height:auto;overflow:visible;z-index:-1';
      document.body.appendChild(p);
    }
    return p;
  }
  /* يقيس أطول صفحة في المصحف ويختار أكبر حجم خط يخليها كاملة على الشاشة */
  function fitQuranBook(maxH) {
    var root = $('view-quran');
    if (!root || !pgR || !pgR.clientWidth) return;
    var narrow = window.innerWidth <= 820;
    root.style.setProperty('--qf-lh', narrow ? '1.80' : '1.96');
    var cs = getComputedStyle(pgR);
    /* المساحة المتاحة هي صندوق الصفحة نفسه، مش الحاوية الكبيرة حواليه:
       لو اتقاس على الحاوية يطلع الخط أكبر من الصفحة فالسطور تتقطع من تحت */
    var pageH = maxH || pgR.clientHeight || (bookWrap ? bookWrap.clientHeight : 0);
    var avail = pageH - parseFloat(cs.paddingTop || 0) - parseFloat(cs.paddingBottom || 0) - 30;
    if (avail < 60) return;
    var key = 'b' + Math.round(pgR.clientWidth) + 'x' + Math.round(avail);
    if (qfFit.key !== key) {
      var probe = ensureProbe();
      /* measure at the width the text really gets inside the page, not the page's outer width */
      var innerW = pgR.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
      /* العرض الداخلي بالظبط، والمقاس بلا حشو: لو سيبنا حشو الصفحة على المقاس
         بيتحسب على عرض أضيق من الحقيقي فيطلع الخط أصغر من اللازم */
      probe.style.width = Math.max(120, innerW) + 'px';
      probe.style.padding = '0';
      probe.style.lineHeight = narrow ? '1.80' : '1.96';
      /* أطول صفحة بالحروف مش دايمًا أطول صفحة بالارتفاع، فبنقيس مجموعة من أطول الصفحات
         وناخد أطولهم فعليًا */
      var chars = pageChars(), order = [];
      for (var pi = 0; pi < chars.length; pi++) order.push(pi);
      order.sort(function (a, b) { return chars[b] - chars[a]; });
      order = order.slice(0, 16);
      var faces = order.map(function (ix) {
        var f = faceHtml(ix, 'p');
        return '<div class="pg-in">' + bandHtml(f.band) + f.html + '</div>';
      });
      var lo = 9, hi = narrow ? 19 : 27, best = lo;
      for (var i = 0; i < 8; i++) {
        var mid = (lo + hi) / 2;
        probe.style.fontSize = mid.toFixed(2) + 'px';
        var need = 0;
        for (var k = 0; k < faces.length; k++) {
          probe.innerHTML = faces[k];
          var hh = probe.firstChild ? probe.firstChild.getBoundingClientRect().height : 0;
          if (hh > need) need = hh;
        }
        if (need <= avail) { best = mid; lo = mid; } else { hi = mid; }
      }
      qfFit.key = key;
      qfFit.fs = best;
    }
    root.style.setProperty('--qf-fs', qfFit.fs.toFixed(2) + 'px');
  }
  /* الوضع المسطّح: نفس الفكرة على ارتفاع المنطقة المرئية */
  function fitQuranFlat() {
    var root = $('view-quran');
    if (!root || !qfText || qfText.clientHeight < 80) return;
    var lo = 12, hi = 34, best = lo;
    for (var i = 0; i < 7; i++) {
      var mid = (lo + hi) / 2;
      root.style.setProperty('--qf-ffs', mid.toFixed(2) + 'px');
      if (qfText.scrollHeight <= qfText.clientHeight) { best = mid; lo = mid; } else { hi = mid; }
    }
    root.style.setProperty('--qf-ffs', best.toFixed(2) + 'px');
  }
  function fitQuranAll() { fitBook(); fitQuranFlat(); }

  /* the page keeps a fixed width and a readable type size; the text inside scrolls up and down */
  function fitBook() {
    var book = $('book');
    if (!book || !bookWrap || !pgR) return;
    var avail = (bookWrap.clientHeight || 520) - 6;
    var bw = bookWrap.clientWidth || 320;
    var phone = window.__sarrabPhone ? window.__sarrabPhone() : (window.innerWidth <= 820);
    if (phone) {
      book.style.width = Math.max(200, bw - 2) + 'px';
      book.style.height = Math.max(240, Math.round(avail)) + 'px';
    } else {
      book.style.width = '';
      book.style.height = Math.max(230, Math.round(avail)) + 'px';
    }
    var pageW = phone ? (book.clientWidth || bw) : Math.round((book.clientWidth || bw) / 2);
    var fs = Math.max(15, Math.min(21, pageW * 0.048));
    var root = $('view-quran');
    if (root) {
      /* حجم مبدئي بس؛ الحجم النهائي بييجي من قياس الصفحة نفسها تحت */
      root.style.setProperty('--qf-fs', fs.toFixed(2) + 'px');
      root.style.setProperty('--qf-lh', phone ? '1.80' : '1.96');
    }
    qfFit.scroll = true;
    /* القياس على صندوق الصفحة هو اللي بيحدد الخط، مش نسبة من عرض الصفحة:
       من غير كده الخط بيطلع أكبر من الصفحة والسطور تتقطع من تحت */
    if (pgR && pgR.clientHeight > 80) fitQuranBook();
  }

  /* ---- v1.7.43: كل صفحة تاخد حجم خط يملأ صفحتها زي المصحف المطبوع ---- */
  var faceFit = {};
  function sizeFace(el, p) {
    if (!el || !el.clientHeight || !el.clientWidth) return;
    var cs = getComputedStyle(el);
    var padT = parseFloat(cs.paddingTop) || 0, padB = parseFloat(cs.paddingBottom) || 0;
    var padL = parseFloat(cs.paddingLeft) || 0, padR = parseFloat(cs.paddingRight) || 0;
    var avail = el.clientHeight - padT - padB - 4;
    var innerW = el.clientWidth - padL - padR;
    if (avail < 60 || innerW < 80) return;
    var fsNow = parseFloat(cs.fontSize) || 20;
    var lh = (parseFloat(cs.lineHeight) || (fsNow * 2)) / fsNow;
    var key = p + '|' + Math.round(innerW) + 'x' + Math.round(avail) + '|' + lh.toFixed(2);
    var best = faceFit[key];
    if (best == null) {
      var probe = ensureProbe();
      probe.style.width = innerW + 'px';
      probe.style.padding = '0';
      probe.style.height = 'auto';
      probe.style.lineHeight = String(lh);
      probe.innerHTML = el.innerHTML;
      var content = probe.firstElementChild || probe;
      var lo = 9, hi = 34;
      best = lo;
      for (var i = 0; i < 9; i++) {
        var mid = (lo + hi) / 2;
        probe.style.fontSize = mid.toFixed(2) + 'px';
        var hh = content.getBoundingClientRect().height;
        if (hh <= avail) { best = mid; lo = mid; } else { hi = mid; }
      }
      faceFit[key] = best;
    }
    el.style.fontSize = best.toFixed(2) + 'px';
  }
  function sizeFaces() {
    if (singlePage()) { sizeFace(pgR, page); return; }
    if (pgR) sizeFace(pgR, spread * 2);
    if (pgL && pgL.innerHTML) sizeFace(pgL, spread * 2 + 1);
  }

  function singlePage() { return window.__sarrabPhone ? window.__sarrabPhone(560) : (window.innerWidth <= 560); }

  function renderSpread(s) {
    var bkEl = $('book');
    var one = singlePage();
    setTimeout(function () {
      try { if (pgR) pgR.scrollTop = 0; } catch (e) {}
      try { if (pgL) pgL.scrollTop = 0; } catch (e) {}
    }, 0);
    if (bkEl) bkEl.classList.toggle('single', one);
    if (one) {
      spread = Math.max(0, Math.min(PG.length - 1, s));
      var f1 = faceHtml(spread, 'r');
      if (pgR) pgR.innerHTML = '<div class="pg-in">' + bandHtml(f1.band) + f1.html + '</div>' +
        '<div class="pg-num">' + arNum(f1.page + 1) + '</div>';
      if (pgL) pgL.innerHTML = '';
      page = f1.page;
      updateBar(f1.names);
      fitBook();
      sizeFaces();
      return;
    }
    var last = Math.floor((PG.length - 1) / 2);
    spread = Math.max(0, Math.min(last, s));
    var right = faceHtml(spread * 2, 'r');
    var left = faceHtml(spread * 2 + 1, 'l');
    if (pgR) pgR.innerHTML = '<div class="pg-in">' + bandHtml(right.band) + right.html + '</div>' +
      '<div class="pg-num">' + arNum(right.page + 1) + '</div>';
    if (pgL) pgL.innerHTML = '<div class="pg-in">' + (left.html ? bandHtml(left.band) + left.html : '') + '</div>' +
      '<div class="pg-num">' + (left.html ? arNum(left.page + 1) : '') + '</div>';
    page = right.page;
    var names = right.names.slice();
    if (left.names && left.names[0] && names.indexOf(left.names[0]) < 0) names = names.concat(left.names);
    updateBar(names);
    fitBook();
    sizeFaces();
  }

  function renderFlat(p) {
    page = Math.max(0, Math.min(PG.length - 1, p));
    var f = faceHtml(page, 't');
    if (qfText) { qfText.innerHTML = f.html; qfText.scrollTop = 0; }
    if (qfBand) qfBand.textContent = f.names.join(' · ');
    if (qfPageNo) qfPageNo.textContent = arNum(page + 1);
    updateBar(f.names);
    fitQuranFlat();
  }

  function openBook() {
    if (opened) return;
    opened = true;
    var bk = $('book');
    if (bk) bk.classList.remove('covered');
    if (cover) cover.classList.add('open');
  }

  function flipNext() {
    if (flipping) return;
    if (!opened) { openBook(); return; }
    if (singlePage()) { if (spread >= PG.length - 1) return; renderSpread(spread + 1); return; }
    if (spread >= Math.floor((PG.length - 1) / 2)) return;
    flipping = true;
    var front = faceHtml(spread * 2, 'f');
    var under = faceHtml(spread * 2 + 2, 'r');
    var back = faceHtml(spread * 2 + 3, 'b');
    if (leafF) leafF.innerHTML = '<div class="pg-in">' + bandHtml(front.band) + front.html + '</div>';
    if (leafB) leafB.innerHTML = back.html ? '<div class="pg-in">' + bandHtml(back.band) + back.html + '</div>' : '';
    if (pgR) pgR.innerHTML = '<div class="pg-in">' + bandHtml(under.band) + under.html + '</div>' +
      '<div class="pg-num">' + arNum(under.page + 1) + '</div>';
    fitBook();
    sizeFace(pgR, spread * 2 + 2);
    if (leafF && leafF.innerHTML) sizeFace(leafF, spread * 2);
    if (leafB && leafB.innerHTML) sizeFace(leafB, spread * 2 + 3);
    if (leaf) {
      leaf.classList.add('on');
      void leaf.offsetWidth;
      requestAnimationFrame(function () { leaf.classList.add('flip'); });
    }
    setTimeout(function () {
      spread = spread + 1;
      if (leaf) { leaf.style.transition = 'none'; leaf.classList.remove('flip'); }
      if (leafF) leafF.innerHTML = '';
      if (leafB) leafB.innerHTML = '';
      renderSpread(spread);
      if (leaf) { void leaf.offsetWidth; leaf.style.transition = ''; setTimeout(function () { leaf.classList.remove('on'); }, 40); }
      flipping = false;
    }, 800);
  }

  function flipPrev() {
    if (flipping) return;
    if (!opened) { openBook(); return; }
    if (singlePage()) { if (spread <= 0) return; renderSpread(spread - 1); return; }
    if (spread <= 0) return;
    flipping = true;
    var back = faceHtml(spread * 2 + 1, 'b');
    var front = faceHtml(spread * 2 - 2, 'f');
    var leftUnder = faceHtml(spread * 2 - 1, 'l');
    if (leafF) leafF.innerHTML = front.html ? '<div class="pg-in">' + bandHtml(front.band) + front.html + '</div>' : '';
    if (leafB) leafB.innerHTML = '<div class="pg-in">' + bandHtml(back.band) + back.html + '</div>';
    if (pgL) pgL.innerHTML = leftUnder.html ? '<div class="pg-in">' + bandHtml(leftUnder.band) + leftUnder.html + '</div>' +
      '<div class="pg-num">' + arNum(leftUnder.page + 1) + '</div>' : '';
    if (leafF && leafF.innerHTML) sizeFace(leafF, spread * 2 - 2);
    if (leafB && leafB.innerHTML) sizeFace(leafB, spread * 2 + 1);
    if (pgL && pgL.innerHTML) sizeFace(pgL, spread * 2 - 1);
    if (leaf) {
      leaf.classList.add('on');
      leaf.style.transition = 'none';
      leaf.classList.add('flip');
      void leaf.offsetWidth;
      leaf.style.transition = '';
      requestAnimationFrame(function () { leaf.classList.remove('flip'); });
    }
    setTimeout(function () {
      spread = spread - 1;
      if (leafF) leafF.innerHTML = '';
      if (leafB) leafB.innerHTML = '';
      renderSpread(spread);
      if (leaf) setTimeout(function () { leaf.classList.remove('on'); }, 40);
      flipping = false;
    }, 800);
  }

  function goNext() { if (mode === 'book') flipNext(); else { stopPlay(); renderFlat(page + 1); } }
  function goPrev() { if (mode === 'book') flipPrev(); else { stopPlay(); renderFlat(page - 1); } }

  function setMode(m) {
    mode = m;
    var vb = $('qfModeBook'), vf = $('qfModeFlat');
    if (vb) vb.classList.toggle('on', m === 'book');
    if (vf) vf.classList.toggle('on', m === 'flat');
    if (bookWrap) bookWrap.hidden = m !== 'book';
    if (flatStage) flatStage.hidden = m !== 'flat';
    if (m === 'book') { renderSpread(singlePage() ? page : Math.floor(page / 2)); if (!opened) openBook(); fitQuranBook(); }
    else { renderFlat(page); fitQuranFlat(); }
  }

  /* ---- تشغيل التلاوة: عنصرين صوت عشان الآيات تتلاحق من غير فراغ ---- */
  var qAudio = new Audio(), qPre = new Audio();
  qAudio.preload = 'auto';
  qPre.preload = 'auto';
  qAudio.addEventListener('ended', onAyahEnded);
  qPre.addEventListener('ended', onAyahEnded);

  function recAyahBase() {
    var r = RECITERS[rec] || {};
    return r.abase || (AYAH_128 + 'ar.alafasy/');
  }
  function ayahUrl(g) { return recAyahBase() + (g + 1) + '.mp3'; }
  function ayahUrlFor(rid, gn) {
    var r = null;
    for (var i = 0; i < RECITERS.length; i++) if (RECITERS[i].id === rid) r = RECITERS[i];
    return ((r && r.abase) || (AYAH_128 + 'ar.alafasy/')) + gn + '.mp3';
  }
  function curRid() { return (RECITERS[rec] || {}).id || 'ar.alafasy'; }

  function clearPlaying() {
    var on = document.querySelectorAll('.ay.playing');
    for (var i = 0; i < on.length; i++) on[i].classList.remove('playing');
  }

  function stopPlay() {
    qPlay = false;
    try { qAudio.pause(); } catch (e) {}
    try { qPre.pause(); } catch (e) {}
    if (qfPlay) qfPlay.textContent = '▶';
    clearPlaying();
  }

  function markPlaying(g) {
    clearPlaying();
    var node = $('r-ay-' + g) || $('t-ay-' + g);
    if (node) {
      node.classList.add('playing');
      if (node.scrollIntoView) node.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }

  /* مصدر الآية: من الجهاز لو متحمّلة، وإلا من الشبكة */
  function srcFor(g) {
    var gn = g + 1;
    if (window.SarrabOffline) {
      return window.SarrabOffline.src('qay:' + curRid() + ':' + gn).then(function (u) {
        return u || ayahUrl(g);
      }, function () { return ayahUrl(g); });
    }
    return Promise.resolve(ayahUrl(g));
  }

  function prefetch(g) {
    if (g > 6235 || !qPlay) return;
    srcFor(g).then(function (src) {
      if (!qPlay || qG + 1 !== g) return;
      try { qPre.src = src; qPre.load(); } catch (e) {}
    });
  }

  function startAt(g, src) {
    var usePre = !!(qPre.src && qPre.src === src);
    if (usePre) {
      var t = qPre;
      qPre = qAudio;
      qAudio = t;
    } else {
      qAudio.src = src;
    }
    markPlaying(g);
    var pr = qAudio.play();
    if (pr && pr.catch) pr.catch(function () { stopPlay(); });
    prefetch(g + 1);
  }

  function playAyah(g) {
    if (g > 6235) { stopPlay(); return; }
    if (mode === 'book' && PG[page] && g > PG[page][1]) { renderSpread(Math.floor((page + 1) / 2)); }
    if (mode === 'flat' && PG[page] && g > PG[page][1]) { renderFlat(page + 1); }
    qG = g;
    markPlaying(g);
    srcFor(g).then(function (src) {
      if (!qPlay || qG !== g) return;
      startAt(g, src);
    });
  }

  function onAyahEnded(ev) {
    if (ev && ev.target !== qAudio) return;
    if (!qPlay) return;
    if (RECITERS[rec].surah) { qPlay = false; if (qfPlay) qfPlay.textContent = '▶'; return; }
    playAyah(qG + 1);
  }

  function surahOfAyah(g) {
    for (var k = Q.length - 1; k >= 0; k--) if (g >= offsets[k]) return k;
    return 0;
  }

  function playWholeSurah(k) {
    clearPlaying();
    var r = RECITERS[rec];
    if (!r.surah) { playAyah(offsets[k] || 0); return; }
    var go = function (src) {
      qAudio.src = src;
      var pr = qAudio.play();
      if (pr && pr.catch) pr.catch(function () { stopPlay(); });
    };
    var file = r.sbase + (k + 1) + '.mp3';
    if (window.SarrabOffline) {
      window.SarrabOffline.src('quran:' + r.id + ':' + (k + 1)).then(function (u) {
        go(u || file);
      }, function () { go(file); });
    } else go(file);
  }

  function togglePlay() {
    if (qPlay) { stopPlay(); return; }
    qPlay = true;
    if (qfPlay) qfPlay.textContent = '❚❚';
    var firstG = PG[page] ? PG[page][0] : 0;
    if (RECITERS[rec].surah) { playWholeSurah(surahOfAyah(firstG)); return; }
    playAyah(firstG);
  }

  /* ---- فهرس السور ---- */
  function pageOfAyah(g) {
    for (var p = 0; p < PG.length; p++) if (g >= PG[p][0] && g <= PG[p][1]) return p;
    return 0;
  }

  function buildSurahGrid() {
    if (!qfSurahGrid) return;
    var html = '';
    for (var k = 0; k < Q.length; k++) {
      html += '<button class="qf-card" id="qfc-' + k + '" data-i="' + k + '">' +
        '<span class="qf-cnum">' + arNum(Q[k].n) + '</span>' +
        '<span class="qf-cname">' + esc(Q[k].name.replace(/^سورة\s*/, '')) + '</span>' +
        '<span class="qf-cayah">' + arNum(Q[k].ayahs.length) + ' آية</span></button>';
    }
    qfSurahGrid.innerHTML = html;
  }

  function buildReciters() {
    if (!qfRecList) return;
    var html = '';
    for (var k = 0; k < RECITERS.length; k++) {
      html += '<button class="qf-rec' + (k === rec ? ' on' : '') + '" data-r="' + k + '">' +
        '<span>' + RECITERS[k].name + '</span><small>' + (k === rec ? 'مختار · ' : '') + (RECITERS[k].surah ? 'سورة كاملة' : 'آية آية') + '</small></button>';
    }
    qfRecList.innerHTML = html;
  }

  if (qfSurahGrid) qfSurahGrid.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('.qf-card') : null;
    if (!b) return;
    stopPlay();
    var pg = pageOfAyah(offsets[parseInt(b.dataset.i, 10)]);
    if (mode === 'book') { openBook(); renderSpread(Math.floor(pg / 2)); } else renderFlat(pg);
    if (qfSurahSheet) qfSurahSheet.hidden = true;
  });

  if (qfRecList) qfRecList.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('.qf-rec') : null;
    if (!b) return;
    var was = qPlay;
    rec = parseInt(b.dataset.r, 10);
    if (qfReciterName) qfReciterName.textContent = RECITERS[rec].name;
    buildReciters();
    if (qfRecSheet) qfRecSheet.hidden = true;
    if (was) { stopPlay(); togglePlay(); }
  });

  var qfPlayBtn = qfPlay, qfListen = $('qfListen');
  if (qfPlayBtn) qfPlayBtn.addEventListener('click', togglePlay);
  if (qfListen) qfListen.addEventListener('click', togglePlay);

  ['qfPrev', 'qfPrev2'].forEach(function (id) { var b = $(id); if (b) b.addEventListener('click', goPrev); });
  ['qfNext', 'qfNext2'].forEach(function (id) { var b = $(id); if (b) b.addEventListener('click', goNext); });

  var bm = $('qfModeBook'), fm = $('qfModeFlat');
  if (bm) bm.addEventListener('click', function () { setMode('book'); });
  if (fm) fm.addEventListener('click', function () { setMode('flat'); });

  if (cover) cover.addEventListener('click', function () { openBook(); });
  var qfTouchAt = 0;
  if (pgR) pgR.addEventListener('click', function () {
    if (Date.now() - qfTouchAt < 650) return;
    flipNext();
  });
  if (pgR) {
    var qtx = 0, qty = 0;
    pgR.addEventListener('touchstart', function (e) {
      var t = e.touches[0]; qtx = t.clientX; qty = t.clientY;
      if (window.__sarrabAuto && window.__sarrabAuto.isOn()) { qfTouchAt = Date.now(); window.__sarrabAuto.pause(); }
    }, { passive: true });
    pgR.addEventListener('touchend', function (e) {
      var t = e.changedTouches[0];
      var dx = t.clientX - qtx, dy = t.clientY - qty;
      if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.6) {
        qfTouchAt = Date.now();
        if (dx > 0) flipPrev(); else flipNext();
      }
    }, { passive: true });
  }
  /* ---- تحميل التلاوة أوفلاين (1.7.5) ---- */
  var offBusy = {}, offState = {}, offEls = {}, offTotal = 0;
  function offRec() { return RECITERS[rec] || RECITERS[0]; }
  function offRid() { return offRec().id; }
  function offKey(k) { return 'quran:' + offRid() + ':' + (k + 1); }
  function offUrl(k) { return offRec().sbase + (k + 1) + '.mp3'; }
  function mb(b) { return (b / 1048576).toFixed(1) + ' ميجا'; }
  function estSize(k) {
    var n = (Q[k] && Q[k].ayahs) ? Q[k].ayahs.length : 5;
    if (offRec().surah) return Math.max(1500000, n * (offRid() === 'ar.alafasy' ? 430000 : 820000));
    var per = offRec().avg || (String(offRec().abase || '').indexOf('/64/') > 0 ? 130000 : 300000);
    return Math.max(200000, n * per);
  }
  function offPaint() {
    var done = 0, bytes = 0;
    for (var k = 0; k < Q.length; k++) {
      var st = offState[k];
      var row = offEls[k];
      if (!row) continue;
      var btn = row.querySelector('.off-btn'), sz = row.querySelector('.off-size');
      var bar = row.querySelector('.off-bar');
      if (st && st.size) { var sb = st.bytes || st.size; done++; bytes += sb; row.classList.add('on'); sz.textContent = mb(sb); btn.textContent = 'حذف'; btn.disabled = false; if (bar) bar.style.width = '0'; }
      else if (offBusy[k]) { row.classList.remove('on'); sz.textContent = mb(estSize(k)); btn.textContent = offBusy[k] + '٪'; btn.disabled = true; if (bar) bar.style.width = offBusy[k] + '%'; }
      else { row.classList.remove('on'); sz.textContent = '≈ ' + mb(estSize(k)); btn.textContent = 'تحميل'; btn.disabled = false; if (bar) bar.style.width = '0'; }
    }
    var stat = $('qfOffStat');
    if (stat) stat.textContent = 'محمّل: ' + done + ' من ١١٤ سورة · ' + mb(bytes);
    return { done: done, bytes: bytes };
  }
  function buildOffline() {
    var host = $('qfOffList');
    if (!host || host.childNodes.length) { offPaint(); return; }
    var frag = document.createDocumentFragment();
    for (var k = 0; k < Q.length; k++) {
      var row = document.createElement('div');
      row.className = 'off-row';
      row.innerHTML = '<span class="off-name">' + (Q[k].name || ('سورة ' + (k + 1))) + '</span>' +
        '<span class="off-size">—</span><button class="off-btn">تحميل</button><i class="off-bar"></i>';
      row.setAttribute('data-k', k);
      frag.appendChild(row);
      offEls[k] = row;
    }
    host.appendChild(frag);
    host.addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('.off-btn') : null;
      if (!b) return;
      var r = b.parentNode, k = +r.getAttribute('data-k');
      if (offState[k]) { offRemove(k); } else { offDownload(k); }
    });
    window.SarrabOffline.list('quran').then(function (rows) {
      offState = {};
      for (var i = 0; i < rows.length; i++) {
        var parts = rows[i].k.split(':');
        if (parts[1] !== offRid()) continue;
        offState[+parts[2] - 1] = rows[i];
      }
      offPaint();
    });
  }
  function offAsk(k, quiet) {
    if (quiet) return true;
    var est = estSize(k);
    if (est < 30 * 1048576) return true;
    return window.confirm('سورة ' + (Q[k].name || '') + ' هتاخد حوالي ' + mb(est) + ' على الجهاز. نكمل؟');
  }
  function offDownload(k, quiet) {
    if (offBusy[k] || offState[k]) return Promise.resolve();
    if (!offAsk(k, quiet)) return Promise.resolve();
    if (!offRec().surah) return offDownloadAyahs(k, quiet);
    offBusy[k] = 1; offPaint();
    return window.SarrabOffline.download(offUrl(k), offKey(k), { kind: 'quran', label: Q[k].name },
      function (got, total) {
        var pct = total ? Math.min(99, Math.round(got / total * 100)) : 50;
        offBusy[k] = pct; offPaint();
      }).then(function (r) {
        delete offBusy[k]; offState[k] = r; offPaint();
      }).catch(function () {
        delete offBusy[k]; offPaint();
        if (!quiet) { var s = $('qfOffStat'); if (s) s.textContent = 'فشل التحميل — تحقق من الاتصال وأعد المحاولة'; }
      });
  }
  /* الشيخ اللي بيقرأ آية آية: بننزّل آيات السورة كلها ونحفظ فهرسها */
  function offDownloadAyahs(k, quiet) {
    var rid = offRid();
    var start = offsets[k] || 0, n = (Q[k] && Q[k].ayahs) ? Q[k].ayahs.length : 0;
    if (!n) return Promise.resolve();
    offBusy[k] = 1; offPaint();
    var done = 0, bytes = 0;
    function step(i) {
      if (i >= n) return Promise.resolve();
      var gn = start + i + 1;
      var key = 'qay:' + rid + ':' + gn;
      return window.SarrabOffline.get(key).then(function (ex) {
        if (ex) { bytes += ex.bytes || ex.size || 0; return null; }
        return window.SarrabOffline.download(ayahUrlFor(rid, gn), key, { kind: 'quran-ay', label: 'آية ' + gn },
          function (got, total) {
            var frac = total ? Math.min(1, got / total) : 0.5;
            offBusy[k] = Math.min(99, Math.round((done + frac) * 100 / n));
            offPaint();
          }).then(function (r) { bytes += r.bytes || r.size || 0; });
      }).then(function () {
        done++;
        offBusy[k] = Math.min(99, Math.round(done * 100 / n));
        offPaint();
        return step(i + 1);
      });
    }
    return step(0).then(function () {
      var man = JSON.stringify({ v: 1, rid: rid, g0: start + 1, n: n, bytes: bytes });
      return window.SarrabOffline.put(offKey(k), new Blob([man], { type: 'application/json' }),
        { kind: 'quran', label: Q[k].name, bytes: bytes });
    }).then(function (r) {
      delete offBusy[k]; offState[k] = r; offPaint();
    }).catch(function () {
      delete offBusy[k]; offPaint();
      if (!quiet) { var s = $('qfOffStat'); if (s) s.textContent = 'التحميل وقف — جرّب تاني'; }
    });
  }
  function offRemove(k) {
    var rid = offRid();
    var start = offsets[k] || 0, n = (Q[k] && Q[k].ayahs) ? Q[k].ayahs.length : 0;
    window.SarrabOffline.revoke(offKey(k));
    var chain = Promise.resolve();
    if (!offRec().surah) {
      for (var i = 0; i < n; i++) {
        (function (gn) {
          chain = chain.then(function () {
            var key = 'qay:' + rid + ':' + gn;
            window.SarrabOffline.revoke(key);
            return window.SarrabOffline.del(key);
          });
        })(start + i + 1);
      }
    }
    chain.then(function () { return window.SarrabOffline.del(offKey(k)); })
      .then(function () { delete offState[k]; offPaint(); });
  }
  function offDownloadAll() {
    var total = 0, list = [];
    for (var k = 0; k < Q.length; k++) if (!offState[k]) { list.push(k); total += estSize(k); }
    if (!list.length) return;
    if (!window.confirm('هيتحمّل حوالي ' + mb(total) + ' (' + list.length + ' سورة). هل نكمل؟')) return;
    var i = 0;
    (function next() {
      if (i >= list.length) return;
      var k = list[i++];
      offDownload(k, true).then(function () { setTimeout(next, 60); }, function () { setTimeout(next, 60); });
    })();
  }
  /* ---- تحميل صوت الروايات أوفلاين (1.7.7) ---- */
  var chBusy = {}, chState = {}, chEls = {}, chBook = -1;
  function chKey(b, c) { return 'chapter:' + b + ':' + c; }
  function chList() { var nb = (window.NOVELS || [])[chBook]; return (nb && nb.chapters) ? nb.chapters : []; }
  function chPaint() {
    var list = chList(), done = 0, bytes = 0;
    for (var i = 0; i < list.length; i++) {
      var row = chEls[i]; if (!row) continue;
      var btn = row.querySelector('.off-btn'), sz = row.querySelector('.off-size'), bar = row.querySelector('.off-bar');
      var st = chState[i];
      if (st && st.size) { done++; bytes += st.size; row.classList.add('on'); sz.textContent = mb(st.size); btn.textContent = 'حذف'; btn.disabled = false; if (bar) bar.style.width = '0'; }
      else if (chBusy[i]) { row.classList.remove('on'); sz.textContent = row.getAttribute('data-est') || '—'; btn.textContent = chBusy[i] + '٪'; btn.disabled = true; if (bar) bar.style.width = chBusy[i] + '%'; }
      else { row.classList.remove('on'); sz.textContent = row.getAttribute('data-est') || '—'; btn.textContent = 'تحميل'; btn.disabled = false; if (bar) bar.style.width = '0'; }
    }
    var stat = $('rdOffStat');
    if (stat) stat.textContent = 'محمّل: ' + done + ' من ' + list.length + ' فصل · ' + mb(bytes);
  }
  function chBuild() {
    var host = $('rdOffList');
    if (!host) return;
    var nb = (window.NOVELS || [])[chBook];
    var t = $('rdOffTitle');
    if (t) t.textContent = 'تحميل صوت الرواية — ' + (nb ? nb.title : '');
    host.innerHTML = '';
    chEls = {};
    var list = chList(), frag = document.createDocumentFragment();
    for (var i = 0; i < list.length; i++) {
      var row = document.createElement('div');
      row.className = 'off-row';
      row.innerHTML = '<span class="off-name">' + (list[i].t || ('الفصل ' + (i + 1))) + '</span>' +
        '<span class="off-size">—</span><button class="off-btn">تحميل</button><i class="off-bar"></i>';
      row.setAttribute('data-c', i);
      frag.appendChild(row); chEls[i] = row;
    }
    host.appendChild(frag);
    chState = {};
    window.SarrabOffline.list('chapter').then(function (rows) {
      for (var k = 0; k < rows.length; k++) {
        var p = rows[k].k.split(':');
        if (+p[1] !== chBook) continue;
        chState[+p[2]] = rows[k];
        if (chEls[+p[2]]) chEls[+p[2]].setAttribute('data-est', mb(rows[k].size));
      }
      chPaint();
    });
    chPaint();
    for (var j = 0; j < list.length; j++) {
      (function (idx) {
        fetch(chapterUrl(chBook, idx), { method: 'HEAD' }).then(function (r) {
          var n = +(r.headers.get('content-length') || 0);
          if (n && chEls[idx] && !chState[idx]) { chEls[idx].setAttribute('data-est', mb(n)); chPaint(); }
        }).catch(function () {});
      })(j);
    }
  }
  function chDownload(c, quiet) {
    if (chBusy[c] || chState[c]) return Promise.resolve();
    chBusy[c] = 1; chPaint();
    var nb = (window.NOVELS || [])[chBook];
    return window.SarrabOffline.download(chapterUrl(chBook, c), chKey(chBook, c),
      { kind: 'chapter', label: (nb && nb.chapters[c] ? nb.chapters[c].t : '') },
      function (got, total) { chBusy[c] = total ? Math.min(99, Math.round(got / total * 100)) : 50; chPaint(); }
    ).then(function (r) { delete chBusy[c]; chState[c] = r; chPaint(); },
      function () { delete chBusy[c]; chPaint(); if (!quiet) { var s = $('rdOffStat'); if (s) s.textContent = 'فشل التحميل — تحقق من الاتصال'; } });
  }
  function chRemove(c) {
    window.SarrabOffline.revoke(chKey(chBook, c));
    window.SarrabOffline.del(chKey(chBook, c)).then(function () { delete chState[c]; chPaint(); });
  }
  var rdOffBtn = $('rdOffline');
  if (rdOffBtn) rdOffBtn.addEventListener('click', function () {
    var st = (window.__sarrab && window.__sarrab.state) || {};
    if (typeof st === 'function') { try { st = st(); } catch (e) { st = {}; } }
    chBook = (typeof st.book === 'number' && st.book >= 0) ? st.book : 0;
    var sh = $('rdOffSheet'); if (sh) sh.hidden = false;
    chBuild();
  });
  var rdOffClose = $('rdOffClose');
  if (rdOffClose) rdOffClose.addEventListener('click', function () { $('rdOffSheet').hidden = true; });
  var rdOffList = $('rdOffList');
  if (rdOffList) rdOffList.addEventListener('click', function (ev) {
    var b = ev.target.closest ? ev.target.closest('.off-btn') : null;
    if (!b) return;
    var c = +b.parentNode.getAttribute('data-c');
    if (chState[c]) chRemove(c); else chDownload(c);
  });
  var rdOffAll = $('rdOffAll');
  if (rdOffAll) rdOffAll.addEventListener('click', function () {
    var list = chList(), todo = [], total = 0;
    for (var i = 0; i < list.length; i++) if (!chState[i]) { todo.push(i); var r = chEls[i]; var e = r && r.getAttribute('data-est') || ''; var m = parseFloat(e); if (m) total += m; }
    if (!todo.length) return;
    if (!window.confirm('هيتحمّل ' + todo.length + ' فصل' + (total ? ' (حوالي ' + total.toFixed(1) + ' ميجا)' : '') + '. نكمل؟')) return;
    var i2 = 0;
    (function next() { if (i2 >= todo.length) return; var c = todo[i2++]; chDownload(c, true).then(function () { setTimeout(next, 60); }, function () { setTimeout(next, 60); }); })();
  });
  var rdOffClear = $('rdOffClear');
  if (rdOffClear) rdOffClear.addEventListener('click', function () {
    for (var i = 0; i < chList().length; i++) if (chState[i]) chRemove(i);
  });

  var qfOffBtn = $('qfOffline');
  if (qfOffBtn) qfOffBtn.addEventListener('click', function () {
    var sh = $('qfOffSheet');
    if (sh) sh.hidden = false;
    var t = $('qfOffTitle');
    if (t) t.textContent = 'تحميل التلاوة أوفلاين — ' + RECITERS[rec].name + (RECITERS[rec].surah ? ' (سورة كاملة)' : ' (آية آية)');
    buildOffline();
  });
  var qfOffClose = $('qfOffClose');
  if (qfOffClose) qfOffClose.addEventListener('click', function () { $('qfOffSheet').hidden = true; });
  var qfOffAll = $('qfOffAll');
  if (qfOffAll) qfOffAll.addEventListener('click', offDownloadAll);
  var qfOffClear = $('qfOffClear');
  if (qfOffClear) qfOffClear.addEventListener('click', function () {
    for (var k = 0; k < Q.length; k++) if (offState[k]) offRemove(k);
  });

  var qfAutoBtn = $('qfAuto');
  if (qfAutoBtn) qfAutoBtn.addEventListener('click', function () {
    var target = (mode === 'book') ? pgR : qfText;
    if (target) window.__sarrabAuto.toggle(target, qfAutoBtn, 24);
  });

  var qfSurahs = $('qfSurahs'), qfReciter = $('qfReciter'),
      qfSurahClose = $('qfSurahClose'), qfRecClose = $('qfRecClose');
  if (qfSurahs) qfSurahs.addEventListener('click', function () { if (qfSurahSheet) qfSurahSheet.hidden = false; });
  if (qfReciter) qfReciter.addEventListener('click', function () { if (qfRecSheet) qfRecSheet.hidden = false; });
  if (qfSurahClose) qfSurahClose.addEventListener('click', function () { qfSurahSheet.hidden = true; });
  if (qfRecClose) qfRecClose.addEventListener('click', function () { qfRecSheet.hidden = true; });

  if (Q.length && PG.length) {
    var bk0 = $('book');
    if (bk0) bk0.classList.add('covered');
    buildSurahGrid();
    buildReciters();
    renderSpread(0);
    renderFlat(0);
    if (qfReciterName) qfReciterName.textContent = RECITERS[rec].name;
  }

  var wasSingle = singlePage();
  window.addEventListener('resize', function () {
    if (mode === 'book') {
      if (singlePage() !== wasSingle) {
        wasSingle = singlePage();
        renderSpread(wasSingle ? page : Math.floor(page / 2));
      } else fitBook();
    } else fitQuranFlat();
  });

  window.__sarrabQuran = {
    open: function (i) { var pg = pageOfAyah(offsets[i]); if (mode === 'book') { openBook(); renderSpread(singlePage() ? pg : Math.floor(pg / 2)); } else renderFlat(pg); },
    page: function (n) { var pg = n - 1; if (mode === 'book') { openBook(); renderSpread(singlePage() ? pg : Math.floor(pg / 2)); } else renderFlat(pg); },
    spread: function (n) { openBook(); renderSpread(n); },
    flip: function () { flipNext(); },
    coverOpen: function () { openBook(); },
    reset: function () { opened = false; var bk = $('book'); if (bk) bk.classList.add('covered'); if (cover) cover.classList.remove('open'); },
    mode: function (m) { setMode(m); },
    play: function () { if (!qPlay) togglePlay(); },
    stop: function () { stopPlay(); },
    reciter: function (i) { rec = i; if (qfReciterName) qfReciterName.textContent = RECITERS[i].name; buildReciters(); },
    sheet: function (which, on) {
      if (which === 'surah' && qfSurahSheet) qfSurahSheet.hidden = !on;
      if (which === 'rec' && qfRecSheet) qfRecSheet.hidden = !on;
    },
    flat: function (p) { setMode('flat'); renderFlat(p); return page; },
    longest: longestPage,
    fs: function () { return { book: qfFit.fs, page: page, spread: spread }; },
    fit: fitQuranAll,
    face: function (n) { var f = faceHtml(n - 1, 'p'); return bandHtml(f.band) + f.html; },
    count: Q.length, pages: PG.length,
    current: function () { return page + 1; },
    state: function () { return { mode: mode, spread: spread, page: page + 1, playing: qPlay, reciter: RECITERS[rec].name }; },
    /* خطّافات اختبار التلاوة */
    q: function () {
      return { rec: RECITERS[rec].id, surah: !!RECITERS[rec].surah, g: qG, play: qPlay,
               src: String(qAudio.src || ''), pre: String(qPre.src || ''), page: page + 1,
               reciters: RECITERS.length };
    },
    off: function (k, quiet) { return offDownload(k, !!quiet); },
    offState: function () {
      var o = {};
      for (var k in offState) if (offState[k]) o[k] = { bytes: offState[k].bytes || offState[k].size, label: offState[k].label };
      var b = {};
      for (var k2 in offBusy) if (offBusy[k2]) b[k2] = offBusy[k2];
      return { done: o, busy: b };
    },
    offClear: function () { for (var k = 0; k < Q.length; k++) if (offState[k]) offRemove(k); }
  };
})();
