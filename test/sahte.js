/* Google servislerinin yalnızca testte kullanılan, bellekte çalışan taklitleri. Gerçek panelde kullanılmaz. */
var SAHTE = { sahip: true, gunluk: [], ozellik: {}, onbellek: {}, defter: null };

(function () {
  function sha256(b) {
    var K = [], H = [], n = 2, f = function (x) { return ((x - Math.floor(x)) * 4294967296) | 0; };
    while (K.length < 64) {
      var asal = true;
      for (var i = 2; i * i <= n; i++) if (n % i === 0) asal = false;
      if (asal) { if (H.length < 8) H.push(f(Math.sqrt(n))); K.push(f(Math.cbrt(n))); }
      n++;
    }
    var m = b.slice(), l = b.length * 8;
    m.push(128);
    while (m.length % 64 !== 56) m.push(0);
    for (var s = 7; s >= 0; s--) m.push(Math.floor(l / Math.pow(2, s * 8)) & 255);
    var r = function (x, c) { return (x >>> c) | (x << (32 - c)); };
    for (var o = 0; o < m.length; o += 64) {
      var w = [];
      for (var t = 0; t < 64; t++) {
        if (t < 16) w[t] = (m[o + t * 4] << 24) | (m[o + t * 4 + 1] << 16) | (m[o + t * 4 + 2] << 8) | m[o + t * 4 + 3];
        else {
          var a0 = r(w[t - 15], 7) ^ r(w[t - 15], 18) ^ (w[t - 15] >>> 3), a1 = r(w[t - 2], 17) ^ r(w[t - 2], 19) ^ (w[t - 2] >>> 10);
          w[t] = (w[t - 16] + a0 + w[t - 7] + a1) | 0;
        }
      }
      var h = H.slice();
      for (t = 0; t < 64; t++) {
        var x1 = (h[7] + (r(h[4], 6) ^ r(h[4], 11) ^ r(h[4], 25)) + ((h[4] & h[5]) ^ (~h[4] & h[6])) + K[t] + w[t]) | 0;
        var x2 = ((r(h[0], 2) ^ r(h[0], 13) ^ r(h[0], 22)) + ((h[0] & h[1]) ^ (h[0] & h[2]) ^ (h[1] & h[2]))) | 0;
        h = [(x1 + x2) | 0, h[0], h[1], h[2], (h[3] + x1) | 0, h[4], h[5], h[6]];
      }
      H = H.map(function (v, j) { return (v + h[j]) | 0; });
    }
    var c = [];
    H.forEach(function (v) { c.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255); });
    return c;
  }
  var bayt = function (s) { return Array.from(new TextEncoder().encode(s)); };
  function hmac(m, a) {
    a = bayt(a); m = bayt(m);
    if (a.length > 64) a = sha256(a);
    while (a.length < 64) a.push(0);
    return sha256(a.map(function (x) { return x ^ 92; }).concat(sha256(a.map(function (x) { return x ^ 54; }).concat(m))));
  }
  SAHTE.hmac = hmac;
  var b64 = function (d) { return btoa(String.fromCharCode.apply(null, (typeof d === 'string' ? bayt(d) : d).map(function (x) { return x & 255; }))); };

  window.Utilities = {
    Charset: { UTF_8: 'UTF-8' },
    getUuid: function () { return Array.from(crypto.getRandomValues(new Uint8Array(16))).map(function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); },
    base64Encode: b64,
    base64EncodeWebSafe: function (d) { return b64(d).replace(/\+/g, '-').replace(/\//g, '_'); },
    computeHmacSha256Signature: function (m, a) { return hmac(m, a).map(function (x) { return x > 127 ? x - 256 : x; }); },
    formatDate: function (d, dilim, bicim) {
      var s = new Intl.DateTimeFormat('sv-SE', { timeZone: dilim, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(d);
      return s.slice(0, bicim.length);
    }
  };
  window.PropertiesService = { getScriptProperties: function () { return {
    getProperty: function (a) { return SAHTE.ozellik[a] || null; }, setProperty: function (a, d) { SAHTE.ozellik[a] = d; }
  }; } };
  window.CacheService = { getScriptCache: function () { return {
    get: function (a) { return SAHTE.onbellek[a] || null; }, put: function (a, d) { SAHTE.onbellek[a] = d; }, remove: function (a) { delete SAHTE.onbellek[a]; },
    getAll: function (l) { var o = {}; l.forEach(function (a) { if (a in SAHTE.onbellek) o[a] = SAHTE.onbellek[a]; }); return o; },
    putAll: function (o) { Object.keys(o).forEach(function (a) { if (new Blob([o[a]]).size > 100000) throw new Error('Önbellek sınırı'); SAHTE.onbellek[a] = o[a]; }); },
    removeAll: function (l) { l.forEach(function (a) { delete SAHTE.onbellek[a]; }); }
  }; } };
  window.LockService = { getScriptLock: function () { return { tryLock: function () { return true; }, releaseLock: function () {} }; } };
  window.Session = {
    getActiveUser: function () { return { getEmail: function () { return SAHTE.sahip ? 'sahip@ornek.test' : ''; } }; },
    getEffectiveUser: function () { return { getEmail: function () { return 'sahip@ornek.test'; } }; }
  };

  function Sayfa() { this.s = []; this.enFazla = 1000; }
  Sayfa.prototype = {
    getLastRow: function () { return this.s.length; }, getMaxRows: function () { return this.enFazla; },
    insertRowsAfter: function (n, a) { this.enFazla += a; }, setFrozenRows: function () {},
    deleteRows: function (n, a) { this.s.splice(n - 1, a); },
    getRange: function (r, c, nr, nc) {
      var t = this;
      return {
        setNumberFormat: function () { return this; },
        getValues: function () { return t.s.slice(r - 1, r - 1 + nr).map(function (x) { return x.slice(c - 1, c - 1 + nc); }); },
        setValues: function (v) {
          if (r > t.enFazla) throw new Error('Satır sınırı aşıldı');
          v.forEach(function (x, i) { t.s[r - 1 + i] = x.map(function (y) { if (/^=/.test(y)) throw new Error('FORMÜL yazıldı: ' + y); return y; }); });
          return this;
        }
      };
    }
  };
  function Defter() { this.y = {}; }
  Defter.prototype = {
    getId: function () { return 'defter'; }, getSheetByName: function (a) { return this.y[a] || null; },
    insertSheet: function (a) { return this.y[a] = new Sayfa(); }
  };
  SAHTE.defter = new Defter();
  window.SpreadsheetApp = { getActiveSpreadsheet: function () { return SAHTE.defter; }, openById: function () { SAHTE.acilis = (SAHTE.acilis || 0) + 1; return SAHTE.defter; }, flush: function () {} };

  var eskiLog = console.log;
  console.log = function (m) { SAHTE.gunluk.push(String(m)); eskiLog.apply(console, arguments); };

  window.ContentService = {
    MimeType: { JSON: 'application/json' },
    createTextOutput: function (m) { return { metin: m, setMimeType: function () { return this; } }; }
  };
  // Ekranların gönderdiği istekler gerçek doPost fonksiyonuna verilir.
  window.PANEL_SUNUCU = 'https://sunucu.ornek.test/exec';
  window.fetch = function (adres, secim) {
    if (adres !== window.PANEL_SUNUCU || secim.method !== 'POST' || secim.headers) return Promise.reject(new Error('Beklenmeyen istek'));
    return new Promise(function (tamam) {
      setTimeout(function () { SAHTE.istekler = (SAHTE.istekler || []).concat(JSON.parse(secim.body).eylem);
        tamam(new Response(SAHTE.bozuk ? 'hata' : window.doPost({ postData: { contents: secim.body } }).metin)); }, SAHTE.gecikme || 20);
    });
  };
})();
