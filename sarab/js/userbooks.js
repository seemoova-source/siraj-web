/* ============================================================
   سَراب — روايات القارئ
   تخزين محلي لروايات المستخدم (على القرص على ويندوز وأندرويد،
   و localStorage كخطة احتياطية)، وتصديرها في ملف zip بغلافها وفصولها.
   ============================================================ */
(function () {
  'use strict';

  var KEY = 'sarrab.userbooks.v1';

  function desk() {
    var d = window.sarrabDesktop;
    return (d && typeof d.booksList === 'function') ? d : null;
  }
  function nat() {
    var n = window.SarrabNative;
    return (n && typeof n.booksList === 'function') ? n : null;
  }
  function parseList(s) {
    try { var a = JSON.parse(s || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function lsRead() { try { var a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function lsWrite(a) { try { localStorage.setItem(KEY, JSON.stringify(a)); return true; } catch (e) { return false; } }

  function list() {
    var d = desk();
    if (d) { try { return parseList(d.booksList()); } catch (e) { return []; } }
    var n = nat();
    if (n) { try { return parseList(n.booksList()); } catch (e) { return []; } }
    return lsRead();
  }

  function save(rec) {
    var json = JSON.stringify(rec);
    var d = desk();
    if (d) { try { return d.booksSave(json) === true; } catch (e) { return false; } }
    var n = nat();
    if (n) {
      try { var r = n.booksSave(json); return r === true || r === 'true' || r === 1; } catch (e) { return false; }
    }
    var a = lsRead().filter(function (x) { return x.uuid !== rec.uuid; });
    a.push(rec);
    return lsWrite(a);
  }

  function remove(uuid) {
    var d = desk();
    if (d) { try { return d.booksRemove(uuid) === true; } catch (e) { return false; } }
    var n = nat();
    if (n) {
      try { var r = n.booksRemove(uuid); return r === true || r === 'true' || r === 1; } catch (e) { return false; }
    }
    return lsWrite(lsRead().filter(function (x) { return x.uuid !== uuid; }));
  }

  function b64(bytes) {
    var s = '', chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(s);
  }

  /* ---- minimal zip writer (stored, utf-8 names) ---- */
  var CRC = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(b) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function enc(s) { return new TextEncoder().encode(s); }
  function dosTime(d) {
    var t = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() / 2) & 31);
    var dt = (((d.getFullYear() - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
    return { t: t, d: dt };
  }
  function zip(files) {
    var now = dosTime(new Date()), parts = [], central = [], offset = 0;
    function u16(v) { return [v & 255, (v >>> 8) & 255]; }
    function u32(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
    files.forEach(function (f) {
      var name = enc(f.name), data = f.data, c = crc32(data);
      var lh = [].concat([0x50, 0x4B, 0x03, 0x04], u16(20), u16(0x0800), u16(0), u16(now.t), u16(now.d),
        u32(c), u32(data.length), u32(data.length), u16(name.length), u16(0));
      parts.push(new Uint8Array(lh), name, data);
      central.push([].concat([0x50, 0x4B, 0x01, 0x02], u16(20), u16(20), u16(0x0800), u16(0), u16(now.t), u16(now.d),
        u32(c), u32(data.length), u32(data.length), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset)));
      central[central.length - 1].name = name;
      offset += lh.length + name.length + data.length;
    });
    var cd = [];
    central.forEach(function (h) { cd.push(new Uint8Array(h), h.name); });
    var cdSize = cd.reduce(function (a, x) { return a + x.length; }, 0);
    var eocd = new Uint8Array([].concat([0x50, 0x4B, 0x05, 0x06], u16(0), u16(0), u16(central.length), u16(central.length),
      u32(cdSize), u32(offset), u16(0)));
    var total = offset + cdSize + eocd.length, out = new Uint8Array(total), p = 0;
    parts.concat(cd, [eocd]).forEach(function (x) { out.set(x, p); p += x.length; });
    return out;
  }

  function b64ToBytes(s) {
    var bin = atob(s), a = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return a;
  }

  /* write a file the user can find: save dialog on windows, Downloads on android */
  function exportFile(name, bytes) {
    var d = desk();
    if (d && typeof d.booksExport === 'function') {
      return Promise.resolve(d.booksExport(name, b64(bytes)));
    }
    var n = nat();
    if (n && typeof n.saveFile === 'function') {
      var r = '';
      try { r = n.saveFile(name, b64(bytes)); } catch (e) { r = ''; }
      return Promise.resolve(r || '');
    }
    try {
      var blob = new Blob([bytes], { type: 'application/zip' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 4000);
      return Promise.resolve('التنزيلات');
    } catch (e) { return Promise.resolve(''); }
  }

  window.UserBooks = {
    list: list,
    save: save,
    remove: remove,
    zip: zip,
    b64: b64,
    b64ToBytes: b64ToBytes,
    exportFile: exportFile,
    where: function () { return desk() ? 'ملفات التطبيق' : (nat() ? 'ذاكرة التطبيق' : 'المتصفح'); }
  };
})();
