/* استوديو سَراب: يولّد ٣ فصول من فكرة، ويحفظها في المكتبة، ويكمّل من أي سطر. */
(function () {
  var CSS = [
    '.st-ov{position:fixed;inset:0;z-index:80;background:rgba(6,6,9,.96);display:flex;align-items:stretch;justify-content:center;padding:var(--topbar,46px) 0 0;opacity:0;transition:opacity .2s;-webkit-app-region:no-drag}',
    '.st-ov.on{opacity:1}',
    '.st-ov[hidden]{display:none!important}',
    '.st-box{width:100%;max-width:900px;display:flex;flex-direction:column;min-height:0;background:#0a0a0e}',
    '.st-head{display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid rgba(255,255,255,.07);-webkit-app-region:no-drag}',
    '.st-title{font-size:16px;font-weight:800;color:#ffe9ae;flex:1}',
    '.st-x{border:1px solid rgba(255,255,255,.12);background:transparent;color:#cdc5a5;border-radius:10px;padding:8px 16px;font-family:inherit;font-size:12.5px;font-weight:800;cursor:pointer;-webkit-app-region:no-drag}',
    '.st-foot{display:flex;align-items:center;justify-content:flex-end;gap:8px;padding:10px 16px;border-top:1px solid rgba(255,255,255,.07);background:#0a0a0e;-webkit-app-region:no-drag}',
    '.st-body{flex:1;overflow:auto;padding:14px 16px 28px}',
    '.st-lab{font-size:11.5px;font-weight:800;color:#cdc5a5;margin:0 0 6px}',
    '.st-idea{width:100%;min-height:74px;resize:vertical;background:#111116;border:1px solid rgba(255,255,255,.1);border-radius:12px;color:#efe7cf;font-family:"ThNotoNaskh","SarrabNaskh",serif;font-size:15px;line-height:1.9;padding:10px 12px;letter-spacing:0}',
    '.st-name{width:100%;background:#111116;border:1px solid rgba(255,255,255,.1);border-radius:12px;color:#efe7cf;font-family:inherit;font-size:13px;padding:9px 12px;margin-bottom:10px}',
    '.st-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}',
    '.st-btn{border:1px solid rgba(240,196,104,.5);background:rgba(240,196,104,.12);color:#ffe9ae;border-radius:11px;padding:9px 16px;font-family:inherit;font-size:12.5px;font-weight:800;cursor:pointer}',
    '.st-btn[disabled]{opacity:.45;cursor:default}',
    '.st-btn.alt{border-color:rgba(255,255,255,.14);background:transparent;color:#cdc5a5}',
    '.st-stat{font-size:11px;color:#8f8871;margin-top:8px;line-height:1.8}',
    '.st-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:16px 0 10px}',
    '.st-tab{border:1px solid rgba(255,255,255,.12);background:transparent;color:#b9b09a;border-radius:999px;padding:6px 13px;font-family:inherit;font-size:11.5px;font-weight:700;cursor:pointer}',
    '.st-tab.on{background:rgba(240,196,104,.16);border-color:rgba(240,196,104,.55);color:#ffe9ae}',
    '.st-txt{background:#0e0e13;border:1px solid rgba(255,255,255,.07);border-radius:14px;padding:16px 18px;color:#efe8d2;font-family:"ThNotoNaskh","SarrabNaskh",serif;font-size:17.5px;line-height:2;white-space:pre-wrap;text-align:right;text-align-last:right;letter-spacing:0}',
    '.st-txt .s{cursor:pointer;border-radius:4px;padding:0 1px}',
    '.st-txt.sel .s:hover{background:rgba(240,196,104,.14)}',
    '.st-txt .s.on{background:rgba(240,196,104,.28);color:#fff8e2}',
    '.st-edit{width:100%;min-height:320px;background:#0e0e13;border:1px solid rgba(240,196,104,.35);border-radius:14px;color:#efe8d2;font-family:"ThNotoNaskh","SarrabNaskh",serif;font-size:17px;line-height:2;padding:14px;letter-spacing:0}',
    '.st-msg{font-size:11.5px;color:#e0b96a;margin-top:8px;min-height:16px}',
    '.st-saved{font-size:11.5px;color:#8fd18f}',
    '.st-lib{border:1px solid rgba(214,176,86,.22);background:rgba(255,255,255,.02);border-radius:14px;padding:12px 14px;margin-bottom:14px}',
    '.st-lib-h{display:flex;align-items:center;gap:8px;margin-bottom:10px}',
    '.st-lib-t{flex:1;font-size:12px;font-weight:800;color:#d9c68d}',
    '.st-lib-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:9px}',
    '.st-lib-e{display:flex;gap:8px;align-items:center;padding:7px;border-radius:11px;border:1px solid rgba(255,255,255,.08);background:rgba(255,255,255,.02);cursor:pointer;text-align:start}',
    '.st-lib-e:hover{border-color:rgba(240,196,104,.45)}',
    '.st-lib-cv{width:38px;height:52px;border-radius:6px;flex:0 0 auto;object-fit:cover;background:linear-gradient(160deg,#3a2d13,#12100a);display:grid;place-items:center;font-family:var(--font-head),sans-serif;font-size:15px;color:#f3dfa6}',
    '.st-lib-nm{font-size:12px;font-weight:800;color:#efe7cf;line-height:1.4}',
    '.st-lib-mt{font-size:10.5px;color:#9c937c;margin-top:2px}',
    '.st-lib-empty{font-size:11.5px;color:#9c937c}',
    '.st-lib-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}'
  ].join('\n');

  var ov = null, box = null, state = null;

  function el(tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  }
  function uuid() {
    var s = 'st-' + Date.now().toString(36) + '-';
    for (var i = 0; i < 6; i++) s += Math.floor(Math.random() * 36).toString(36);
    return s;
  }
  function arNum(n) { return String(n).split('').map(function (d) { return /[0-9]/.test(d) ? '٠١٢٣٤٥٦٧٨٩'[+d] : d; }).join(''); }

  function build() {
    if (ov) return;
    var st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);

    ov = el('div', 'st-ov');
    ov.hidden = true;
    box = el('div', 'st-box');

    var head = el('div', 'st-head');
    var t = el('div', 'st-title', 'الاستوديو — رواية جديدة');
    var x = el('button', 'st-x', 'إغلاق');
    x.onclick = function (ev) { if (ev && ev.stopPropagation) ev.stopPropagation(); close(); };
    ov.addEventListener('click', function (ev) { if (ev.target === ov) close(); });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && ov && !ov.hidden) close(); });
    head.appendChild(t);
    head.appendChild(x);

    var body = el('div', 'st-body');

    var l1 = el('div', 'st-lab', 'الفكرة');
    var idea = el('textarea', 'st-idea');
    idea.placeholder = 'اكتب فكرة الرواية في سطر أو سطرين…';
    var l2 = el('div', 'st-lab', 'اسم الرواية (اختياري)');
    l2.style.marginTop = '10px';
    var name = el('input', 'st-name');
    name.placeholder = 'لو سيبته فاضي، الاسم هيطلع من الفكرة';

    var row = el('div', 'st-row');
    var go = el('button', 'st-btn', 'ولّد ثلاثة فصول');
    var stat = el('div', 'st-stat', '');
    row.appendChild(go);

    var msg = el('div', 'st-msg', '');
    var out = el('div', '');

    var lib = el('div', 'st-lib');
    var libH = el('div', 'st-lib-h');
    var libT = el('div', 'st-lib-t', 'رواياتك المحفوظة');
    var libR = el('button', 'st-btn alt', 'تحديث');
    libR.style.padding = '4px 10px'; libR.style.fontSize = '11px';
    libR.onclick = function () { renderLib(); };
    libH.appendChild(libT); libH.appendChild(libR);
    var libList = el('div', 'st-lib-list');
    var libRow = el('div', 'st-lib-row');
    var addFile = el('button', 'st-btn alt', '\u0623\u0636\u0641 \u0631\u0648\u0627\u064a\u0629 \u0645\u0646 \u0645\u0644\u0641\u0627\u062a\u064a');
    addFile.id = 'stAddFile';
    addFile.onclick = function () { close(); setTimeout(function () { try { if (window.__sarrab && window.__sarrab.ubOpen) window.__sarrab.ubOpen(); } catch (e) {} }, 260); };
    var pickLib = el('button', 'st-btn alt', '\u0627\u0628\u062f\u0623 \u0645\u0646 \u0631\u0648\u0627\u064a\u0629 \u0641\u064a \u0633\u064e\u0631\u0627\u0628');
    pickLib.id = 'stPickLib';
    pickLib.onclick = function () { renderPicker(); };
    libRow.appendChild(addFile); libRow.appendChild(pickLib);
    lib.appendChild(libH); lib.appendChild(libList); lib.appendChild(libRow);

    body.appendChild(lib);
    body.appendChild(l1); body.appendChild(idea);
    body.appendChild(l2); body.appendChild(name);
    body.appendChild(row);
    body.appendChild(msg);
    body.appendChild(stat);
    body.appendChild(out);

    var foot = el('div', 'st-foot');
    var back = el('button', 'st-btn alt', '\u0631\u062c\u0648\u0639 \u0644\u0644\u0645\u0643\u062a\u0628\u0629');
    back.id = 'stBackBtn';
    back.onclick = function (ev) { if (ev && ev.stopPropagation) ev.stopPropagation(); close(); };
    foot.appendChild(back);
    box.appendChild(head);
    box.appendChild(body);
    box.appendChild(foot);
    ov.appendChild(box);
    document.body.appendChild(ov);

    state = { idea: idea, name: name, go: go, msg: msg, stat: stat, out: out, rec: null, cur: 0, sel: null, busy: false, libList: libList, libRow: libRow };

    go.onclick = function () { generate(); };
  }

  function open(rec, saved) {
    build();
    ov.hidden = false;
    ov.style.pointerEvents = '';
    requestAnimationFrame(function () { ov.classList.add('on'); });
    if (rec) loadRecord(rec, saved);
    try { renderLib(); } catch (e) {}
    setTimeout(function () { try { state.idea.focus(); } catch (e) {} }, 90);
  }
  function close() {
    if (!ov) return;
    ov.classList.remove('on');
    ov.style.pointerEvents = 'none';
    setTimeout(function () { ov.hidden = true; ov.style.pointerEvents = ''; }, 190);
  }

  function setMsg(t, ok) { if (state) { state.msg.textContent = t || ''; state.msg.className = ok ? 'st-saved' : 'st-msg'; } }

  function generate() {
    if (state.busy) return;
    var idea = String(state.idea.value || '').trim();
    if (idea.length < 4) { setMsg('اكتب فكرة أولًا (٤ حروف على الأقل).'); return; }
    var G = window.SarrabGen;
    if (!G) { setMsg('المولّد مش متحمّل.'); return; }
    state.busy = true;
    state.go.disabled = true;
    setMsg('بيكتب…');
    state.stat.textContent = '';
    state.out.innerHTML = '';
    setTimeout(function () {
      var t0 = Date.now();
      var res = G.generate({ idea: idea, wordsPerChapter: 1800, chapters: 3 });
      var title = String(state.name.value || '').trim() || res.title;
      var rec = {
        uuid: uuid(),
        title: title,
        sub: idea,
        cover: (window.__sarrab && window.__sarrab.makeCover) ? window.__sarrab.makeCover(title) : '',
        chapters: res.chapters.map(function (c) { return { t: c.t, x: c.x }; }),
        ctx: res.ctx,
        idea: idea,
        made: Date.now()
      };
      state.rec = rec;
      state.cur = 0;
      state.busy = false;
      state.go.disabled = false;
      setMsg('');
      state.stat.textContent = 'اتولّد ' + arNum(res.stats.words) + ' كلمة في ' + arNum(res.chapters.length) +
        ' فصول، و' + arNum(res.stats.sentences) + ' جملة كلها مختلفة. الوقت: ' + ((Date.now() - t0) / 1000).toFixed(1) + ' ثانية.';
      render();
    }, 30);
  }

  function loadRecord(rec, saved) {
    state.rec = rec;
    state.cur = 0;
    state.editing = false;
    state.sel = null;
    state.selMode = false;
    state.savedUuid = (saved && rec && rec.uuid) ? rec.uuid : null;
    state.idea.value = rec.idea || rec.sub || '';
    state.name.value = rec.title || '';
    state.stat.textContent = '';
    render();
  }

  function render() {
    var out = state.out;
    out.innerHTML = '';
    if (!state.rec) return;
    var rec = state.rec;

    var tabs = el('div', 'st-tabs');
    rec.chapters.forEach(function (c, i) {
      var b = el('button', 'st-tab' + (i === state.cur ? ' on' : ''), c.t);
      b.onclick = function () { state.cur = i; state.sel = null; render(); };
      tabs.appendChild(b);
    });
    out.appendChild(tabs);

    var ch = rec.chapters[state.cur];
    if (!ch) return;

    if (state.editing) {
      var ta = el('textarea', 'st-edit');
      ta.value = ch.x;
      out.appendChild(ta);
      var er = el('div', 'st-row');
      var sv = el('button', 'st-btn', 'احفظ التعديل');
      var cn = el('button', 'st-btn alt', 'إلغاء');
      sv.onclick = function () {
        ch.x = ta.value;
        state.editing = false;
        state.savedUuid = rec.uuid;
        var okE = persist();
        try { if (okE && window.__sarrab && window.__sarrab.refreshLibrary) window.__sarrab.refreshLibrary(); } catch (e) {}
        try { renderLib(); } catch (e) {}
        setMsg(okE ? '\u0627\u062a\u062d\u0641\u0638 \u0627\u0644\u062a\u0639\u062f\u064a\u0644 \u0641\u064a \u0646\u0641\u0633 \u0627\u0644\u0631\u0648\u0627\u064a\u0629.' : '\u0627\u0644\u062d\u0641\u0638 \u0641\u0634\u0644.', okE);
        render();
      };
      cn.onclick = function () { state.editing = false; render(); };
      er.appendChild(sv); er.appendChild(cn);
      out.appendChild(er);
      return;
    }

    var txt = el('div', 'st-txt' + (state.selMode ? ' sel' : ''));
    var parts = String(ch.x).split(/(?<=[.؟!])\s+/);
    parts.forEach(function (p, i) {
      var sp = el('span', 's', p);
      if (state.selMode) {
        if (state.sel && state.sel.ch === state.cur && state.sel.i === i) sp.className = 's on';
        sp.onclick = function () { state.sel = { ch: state.cur, i: i, text: p }; render(); };
      }
      txt.appendChild(sp);
      txt.appendChild(document.createTextNode(' '));
    });
    out.appendChild(txt);

    var row = el('div', 'st-row');
    var saveBtn = el('button', 'st-btn', state.savedUuid ? 'احفظ التعديلات' : 'احفظ في المكتبة');
    saveBtn.onclick = function () { save(); };
    var editBtn = el('button', 'st-btn alt', 'عدّل الفصل');
    editBtn.onclick = function () { state.editing = true; render(); };
    var contBtn = el('button', 'st-btn alt', state.selMode ? 'اختار سطرًا…' : 'كمّل من هنا');
    contBtn.onclick = function () {
      state.selMode = !state.selMode;
      if (!state.selMode) state.sel = null;
      render();
    };
    row.appendChild(saveBtn); row.appendChild(editBtn); row.appendChild(contBtn);
    out.appendChild(row);

    if (state.selMode && state.sel) {
      var r2 = el('div', 'st-row');
      var b2 = el('button', 'st-btn', 'ابنِ الفصل التالي من السطر المختار');
      b2.onclick = function () { cont(); };
      r2.appendChild(b2);
      out.appendChild(r2);
    }
    if (state.savedUuid) {
      var s = el('div', 'st-saved', 'محفوظة في المكتبة: ' + rec.title);
      out.appendChild(s);
    }
  }

  function cont() {
    var G = window.SarrabGen;
    var rec = state.rec, sel = state.sel;
    if (!sel) return;
    var all = rec.chapters.map(function (c) { return c.x; }).join('\n');
    var guard = G.guardFromText(all);
    var res = G.continueFrom({
      from: sel.text,
      ctx: rec.ctx,
      guard: guard,
      index: rec.chapters.length + 1,
      words: 1800
    });
    rec.chapters.push({ t: 'الفصل ' + G.arNum(rec.chapters.length + 1), x: res.chapter.x });
    rec.ctx = res.ctx || rec.ctx;
    state.cur = rec.chapters.length - 1;
    state.sel = null;
    state.selMode = false;
    if (state.savedUuid) persist();
    setMsg('اتبنى فصل جديد من السطر اللي اخترته.', true);
    render();
  }

  function save() {
    var rec = state.rec;
    if (!rec) return;
    var ok = persist();
    if (ok) {
      state.savedUuid = rec.uuid;
      try { renderLib(); } catch (e) {}
      setMsg('اتحفظت في المكتبة — هتلاقيها مع رواياتك.', true);
      try { if (window.__sarrab && window.__sarrab.refreshLibrary) window.__sarrab.refreshLibrary(); } catch (e) {}
    } else {
      setMsg('الحفظ فشل. جرّب تاني.');
    }
    render();
  }

  function persist() {
    var rec = state.rec;
    if (!rec) return false;
    var UB = window.UserBooks;
    if (!UB) return false;
    try { return UB.save(rec) === true; } catch (e) { return false; }
  }

  function chaptersOf(rec) { return (rec && rec.chapters) ? rec.chapters.length : 0; }
  function renderLib() {
    if (!state || !state.libList) return;
    var list = [];
    try { list = (window.__sarrab && window.__sarrab.ubList) ? window.__sarrab.ubList() : []; } catch (e) { list = []; }
    list = (list || []).filter(function (r) { return r && r.uuid && Array.isArray(r.chapters) && r.chapters.length; });
    state.libList.innerHTML = '';
    if (!list.length) {
      var em = el('div', 'st-lib-empty', '\u0644\u0633\u0651\u0647 \u0645\u0641\u064a\u0634 \u0631\u0648\u0627\u064a\u0627\u062a \u0645\u062d\u0641\u0648\u0638\u0629 \u2014 \u0648\u0644\u0651\u062f \u0648\u0627\u062d\u062f\u0629 \u0623\u0648 \u0627\u0636\u063a\u0637 \u00ab\u0623\u0636\u0641 \u0631\u0648\u0627\u064a\u0629 \u0645\u0646 \u0645\u0644\u0641\u0627\u062a\u064a\u00bb.');
      state.libList.appendChild(em);
      return;
    }
    list.forEach(function (r) {
      var card = el('div', 'st-lib-e');
      if (r.cover) {
        var im = document.createElement('img'); im.className = 'st-lib-cv'; im.src = r.cover; im.alt = '';
        card.appendChild(im);
      } else {
        var ph = el('div', 'st-lib-cv', (r.title || '\u0631').trim().charAt(0));
        card.appendChild(ph);
      }
      var tx = el('div', '');
      tx.appendChild(el('div', 'st-lib-nm', r.title || '\u0631\u0648\u0627\u064a\u0629 \u0628\u062f\u0648\u0646 \u0627\u0633\u0645'));
      tx.appendChild(el('div', 'st-lib-mt', arNum(chaptersOf(r)) + ' \u0641\u0635\u0644'));
      card.appendChild(tx);
      card.onclick = function () { open(r, true); setMsg('\u0627\u062a\u0641\u062a\u062d\u062a \u00ab' + (r.title || '') + '\u00bb \u2014 \u0623\u064a \u062a\u0639\u062f\u064a\u0644 \u0648\u0627\u0636\u063a\u0637 \u00ab\u062d\u0641\u0638\u00bb \u064a\u0631\u062c\u0639 \u0644\u0646\u0641\u0633 \u0627\u0644\u0645\u062f\u062e\u0644.', true); };
      state.libList.appendChild(card);
    });
  }
  function renderPicker() {
    if (!state || !state.libRow) return;
    var books = [];
    try { books = (window.__sarrab && window.__sarrab.booksList) ? window.__sarrab.booksList() : []; } catch (e) { books = []; }
    books = (books || []).filter(function (b) { return b && b.title && b.n; });
    state.libList.innerHTML = '';
    if (!books.length) { state.libList.appendChild(el('div', 'st-lib-empty', '\u0645\u0641\u064a\u0634 \u0631\u0648\u0627\u064a\u0627\u062a \u0641\u064a \u0645\u0643\u062a\u0628\u0629 \u0633\u064e\u0631\u0627\u0628.')); return; }
    books.slice(0, 40).forEach(function (b) {
      var card = el('div', 'st-lib-e');
      var tx = el('div', '');
      tx.appendChild(el('div', 'st-lib-nm', b.title));
      tx.appendChild(el('div', 'st-lib-mt', arNum(b.n) + ' \u0641\u0635\u0644'));
      card.appendChild(tx);
      card.onclick = function () {
        var B = null;
        try { B = (window.__sarrab.bookGet) ? window.__sarrab.bookGet(b.id) : null; } catch (e) { B = null; }
        if (!B || !B.chapters || !B.chapters.length) { setMsg('\u0645\u0642\u062f\u0631\u062a\u0634 \u0623\u0641\u062a\u062d \u0627\u0644\u0631\u0648\u0627\u064a\u0629 \u062f\u064a.'); return; }
        open({ uuid: uuid(), title: (B.title || '') + ' \u2014 \u0646\u0633\u062e\u0629', sub: B.sub || '', cover: B.cover || '', chapters: B.chapters });
        setMsg('\u0627\u062a\u0641\u062a\u062d\u062a \u0646\u0633\u062e\u0629 \u0645\u0646 \u00ab' + (b.title || '') + '\u00bb \u2014 \u0627\u0636\u063a\u0637 \u00ab\u062d\u0641\u0638\u00bb \u0639\u0634\u0627\u0646 \u062a\u062a\u0636\u0627\u0641 \u0644\u0631\u0648\u0627\u064a\u0627\u062a\u0643.', true);
        renderLib();
      };
      state.libList.appendChild(card);
    });
  }

  function placeButton() {
    var host = document.getElementById('addBookBtn');
    if (!host || document.getElementById('stOpenBtn')) return;
    var b = document.createElement('button');
    b.className = 'add-book-btn';
    b.id = 'stOpenBtn';
    b.type = 'button';
    b.innerHTML = '<i>\u270e</i><span>الاستوديو</span>';
    b.onclick = function () { open(); };
    host.parentNode.appendChild(b);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(placeButton, 500); });
  } else { setTimeout(placeButton, 500); }

  window.SarrabStudio = {
    open: open,
    close: close,
    openRecord: open,
    isOpen: function () { return !!(ov && !ov.hidden); }
  };
})();
