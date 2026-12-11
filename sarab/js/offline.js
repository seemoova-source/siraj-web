/* سَراب — تخزين أوفلاين (IndexedDB) للصوت: تلاوة القرآن وصوت الروايات */
(function () {
  var DB = 'sarrab-offline', VER = 1, STORE = 'files', dbp = null, urls = {};

  function open() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      var r = indexedDB.open(DB, VER);
      r.onupgradeneeded = function () {
        var d = r.result;
        if (!d.objectStoreNames.contains(STORE)) {
          var s = d.createObjectStore(STORE, { keyPath: 'k' });
          s.createIndex('kind', 'kind', { unique: false });
        }
      };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
    return dbp;
  }

  function tx(mode) {
    return open().then(function (d) { return d.transaction(STORE, mode).objectStore(STORE); });
  }

  function req(r) {
    return new Promise(function (res, rej) {
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }

  function get(k) { return tx('readonly').then(function (s) { return req(s.get(k)); }); }
  function del(k) { return tx('readwrite').then(function (s) { return req(s.delete(k)); }); }
  function put(k, blob, meta) {
    var rec = { k: k, kind: (meta && meta.kind) || 'misc', label: (meta && meta.label) || '', size: blob.size, bytes: (meta && meta.bytes) || blob.size, ts: Date.now(), blob: blob };
    return tx('readwrite').then(function (s) { return req(s.put(rec)); }).then(function () { return rec; });
  }
  function list(kind) {
    return tx('readonly').then(function (s) {
      var out = [];
      var r = kind ? s.index('kind').openCursor(IDBKeyRange.only(kind)) : s.openCursor();
      return new Promise(function (res, rej) {
        r.onsuccess = function () {
          var c = r.result;
          if (!c) return res(out);
          out.push({ k: c.value.k, kind: c.value.kind, label: c.value.label, size: c.value.size, bytes: c.value.bytes || c.value.size, ts: c.value.ts });
          c.continue();
        };
        r.onerror = function () { rej(r.error); };
      });
    });
  }
  function usage() {
    return list().then(function (a) {
      var t = 0;
      for (var i = 0; i < a.length; i++) t += a[i].bytes || a[i].size || 0;
      return { count: a.length, bytes: t };
    });
  }

  function download(url, k, meta, onProgress) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      var total = +(r.headers.get('content-length') || 0), got = 0, chunks = [];
      if (!r.body || !r.body.getReader) {
        return r.blob().then(function (b) {
          if (onProgress) onProgress(b.size, b.size);
          return b;
        });
      }
      var reader = r.body.getReader();
      return (function pump() {
        return reader.read().then(function (res) {
          if (res.done) return new Blob(chunks, { type: 'audio/mpeg' });
          chunks.push(res.value); got += res.value.length;
          if (onProgress) onProgress(got, total);
          return pump();
        });
      })();
    }).then(function (blob) { return put(k, blob, meta); });
  }

  function src(k) {
    if (urls[k]) return Promise.resolve(urls[k]);
    return get(k).then(function (rec) {
      if (!rec || !rec.blob) return null;
      urls[k] = URL.createObjectURL(rec.blob);
      return urls[k];
    });
  }

  window.SarrabOffline = {
    get: get, put: put, del: del, list: list, usage: usage,
    download: download, src: src,
    revoke: function (k) { if (urls[k]) { URL.revokeObjectURL(urls[k]); delete urls[k]; } }
  };
})();
