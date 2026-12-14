/* HOBAdmin: the site-wide admin passcode (not a room's host code). It unlocks the start page's
   Setup card (narrator) and Delete an old room, and the narrator page itself.
   Only a salted, stretched hash is stored: in the database at site/admin (set and changed from the
   start page's Admin link), or in admin-config.js if that sets window.HOB_ADMIN (from
   `node tools/admin-hash.js`; it wins over the database). Unlocking is remembered on the
   device (localStorage) until Lock, or until the passcode changes. Call load() first.
   This is a static site: the check runs in the browser, so it hides the tools from guests but does
   not stop someone who reads the source and edits their own browser storage.
   Pure-JS SHA-256 so it works on plain http too (crypto.subtle needs https). Works in node. */
(function (root) {
  'use strict';
  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  var W = new Array(64);

  function utf8(s) {
    s = unescape(encodeURIComponent(String(s)));
    var b = new Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b;
  }
  // bytes (array of 0..255) -> 32 bytes
  function sha256(bytes) {
    var n = bytes.length, m = bytes.slice(); m.push(0x80);
    while (m.length % 64 !== 56) m.push(0);
    var bits = n * 8; m.push(0, 0, 0, (bits / 0x100000000) >>> 0 & 0xff, bits >>> 24 & 0xff, bits >>> 16 & 0xff, bits >>> 8 & 0xff, bits & 0xff);
    var h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a, h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    for (var o = 0; o < m.length; o += 64) {
      for (var i = 0; i < 16; i++) W[i] = (m[o + i * 4] << 24) | (m[o + i * 4 + 1] << 16) | (m[o + i * 4 + 2] << 8) | m[o + i * 4 + 3];
      for (i = 16; i < 64; i++) {
        var x = W[i - 15], y = W[i - 2];
        var s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        var s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
      }
      var a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (i = 0; i < 64; i++) {
        var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        var t1 = (h + S1 + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
        var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        var t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
      h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
    }
    var out = [];
    [h0, h1, h2, h3, h4, h5, h6, h7].forEach(function (v) { out.push(v >>> 24 & 0xff, v >>> 16 & 0xff, v >>> 8 & 0xff, v & 0xff); });
    return out;
  }
  function hex(b) { var s = ''; for (var i = 0; i < b.length; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16); return s; }

  // passcode -> hex hash: SHA-256 of salt + passcode, then SHA-256 again iter times (slows guessing)
  function derive(pass, salt, iter) {
    var h = sha256(utf8(String(salt) + ':' + String(pass).trim()));
    for (var i = 0; i < (iter || 1); i++) h = sha256(h);
    return hex(h);
  }

  /* Where the passcode hash lives: admin-config.js if it sets one, otherwise the database at
     site/admin (set from the start page's Admin link, no computer needed):
       site/admin/pub  = {salt, iter, hash}   readable, used to check the passcode
       site/admin/wkey = derive(pass, salt + ':write')   not readable; database.rules.json only lets a
                         write replace site/admin when it carries proof = the current wkey, so changing
                         the passcode needs the current one. The first set is open until someone sets it. */
  var KEY = 'hob-admin', ITER = 200000, PATH = 'site/admin';
  var st = { cfg: null, source: null, error: null, loaded: false };
  function fileCfg() { var c = root.HOB_ADMIN; return c && c.hash && c.salt ? c : null; }
  function store() { try { return root.localStorage || null; } catch (e) { return null; } }
  function db() {
    var fb = root.firebase, cfg = root.FIREBASE_CONFIG;
    if (!fb || !fb.database) return null;
    if (fb.apps ? !fb.apps.length : !db.inited) { if (!cfg) return null; fb.initializeApp(cfg); db.inited = true; }
    return fb.database();
  }
  function salt() {
    var b = new Uint8Array(16), c = root.crypto;
    if (c && c.getRandomValues) c.getRandomValues(b); else for (var i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
    return hex(Array.prototype.slice.call(b));
  }
  function later(f) { return new Promise(function (res, rej) { setTimeout(function () { try { res(f()); } catch (e) { rej(e); } }, 30); }); }
  function denied(e) { return /permission/i.test(String((e && (e.code || e.message)) || e)); }

  // Promise<config or null>; sets source ('file' | 'db' | null) and error ('rules' | 'offline' | null)
  function load() {
    var f = fileCfg();
    if (f) { st = { cfg: f, source: 'file', error: null, loaded: true }; return Promise.resolve(f); }
    var d = db();
    if (!d) { st = { cfg: null, source: null, error: 'offline', loaded: true }; return Promise.resolve(null); }
    return d.ref(PATH + '/pub').once('value').then(function (s) {
      var v = s.val(); st = { cfg: v && v.hash && v.salt ? v : null, source: v ? 'db' : null, error: null, loaded: true }; return st.cfg;
    }, function (e) { st = { cfg: null, source: null, error: denied(e) ? 'rules' : 'offline', loaded: true }; return null; });
  }
  function configured() { return !!st.cfg; }
  function unlocked() { var s = store(); return !!(st.cfg && s && s.getItem(KEY) === st.cfg.hash); }
  // resolves true when the passcode matches (and remembers it on this device)
  function unlock(pass) {
    return later(function () {
      var c = st.cfg; if (!c || !String(pass || '').trim()) return false;
      var ok = derive(pass, c.salt, c.iter) === c.hash;
      if (ok) { var s = store(); if (s) s.setItem(KEY, c.hash); }
      return ok;
    });
  }
  function lock() { var s = store(); if (s) s.removeItem(KEY); }
  function record(pass) { var sa = salt(); return { pub: { salt: sa, iter: ITER, hash: derive(pass, sa, ITER) }, wkey: derive(pass, sa + ':write', ITER) }; }
  // first set (only while nothing is set). Rejects with Error('taken' | 'rules' | 'file' | ...)
  function setFirst(pass) {
    if (fileCfg()) return Promise.reject(new Error('file'));
    var d = db(); if (!d) return Promise.reject(new Error('offline'));
    return load().then(function (c) {
      if (c) throw new Error('taken');
      if (st.error === 'rules') throw new Error('rules');
      return later(function () { return record(pass); });
    }).then(function (r) {
      return d.ref(PATH).set(r).then(function () { return r; });
    }).then(function (r) {
      st = { cfg: r.pub, source: 'db', error: null, loaded: true }; var s = store(); if (s) s.setItem(KEY, r.pub.hash); return true;
    }, function (e) { throw denied(e) ? new Error('rules') : e; });
  }
  // change: needs the current passcode. Rejects with Error('wrong' | 'rules' | 'file' | ...)
  function change(oldPass, newPass) {
    if (fileCfg()) return Promise.reject(new Error('file'));
    var d = db(); if (!d) return Promise.reject(new Error('offline'));
    return load().then(function (c) {
      if (!c) throw new Error('unset');
      return later(function () {
        if (derive(oldPass, c.salt, c.iter) !== c.hash) throw new Error('wrong');
        var r = record(newPass); r.proof = derive(oldPass, c.salt + ':write', c.iter); return r;
      });
    }).then(function (r) {
      return d.ref(PATH).set(r).then(function () { return r; });
    }).then(function (r) {
      st = { cfg: r.pub, source: 'db', error: null, loaded: true }; var s = store(); if (s) s.setItem(KEY, r.pub.hash); return true;
    }, function (e) { throw denied(e) ? new Error('rules') : e; });
  }
  /* The admin form, shared by the start page and narrator.html. mode: 'auto' (set when nothing is
     set, else unlock) or 'change'. done() runs after a successful unlock, set or change. */
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var MSG = {
    rules: 'The database is not allowing an admin passcode yet. Publish the rules in database.rules.json in the Firebase console (Realtime Database, Rules tab), then reload.',
    offline: 'Could not reach the database. Check the connection and reload.',
    taken: 'Someone set an admin passcode a moment ago. Reload and unlock with it, or reset it in the Firebase console.',
    wrong: 'That is not the current admin passcode.',
    file: 'This passcode is set in admin-config.js. Change it there with node tools/admin-hash.js.'
  };
  function field(id, label, auto) { return '<label for="' + id + '">' + label + '</label><input id="' + id + '" type="password" autocomplete="' + auto + '">'; }
  function mount(el, mode, done) {
    el.innerHTML = '<p class="hint">Checking…</p>';
    return load().then(function () {
      var q = function (s) { return el.querySelector(s); }, html, go;
      var form = function (body, btn) { return body + '<p class="hint adm-msg" role="status"></p><button class="btn block" data-adm="go">' + btn + '</button>'; };
      var say = function (t) { q('.adm-msg').textContent = t; };
      var busy = function (on) { q('[data-adm=go]').disabled = on; if (on) say('Working… this takes a second.'); };
      var pair = function () {
        var a = q('#adm-new').value, b = q('#adm-new2').value;
        if (a.trim().length < 8) { say('Use at least 8 characters. A few words works well.'); return null; }
        if (a.trim() !== b.trim()) { say('The two passcodes do not match.'); return null; }
        return a;
      };
      var fail = function (e) { busy(false); var k = e && e.message; say(MSG[k] || ('Could not save: ' + (k || e))); };
      if (mode === 'change') {
        if (st.source === 'file') { el.innerHTML = '<p class="hint">' + MSG.file + '</p>'; return; }
        html = form(field('adm-cur', 'Current admin passcode', 'current-password') + field('adm-new', 'New admin passcode', 'new-password') + field('adm-new2', 'New passcode again', 'new-password'), 'Change passcode');
        go = function () { var p = pair(); if (p == null) return; busy(true); change(q('#adm-cur').value, p).then(function () { busy(false); done && done('changed'); }, fail); };
      } else if (!st.cfg && st.error) {
        el.innerHTML = '<p class="hint">' + esc(MSG[st.error]) + '</p>'; return;
      } else if (!st.cfg) {
        html = form('<p>No admin passcode is set for this site yet. Choose one now. Until it is set, anyone who opens this page could set it.</p>' +
          field('adm-new', 'New admin passcode', 'new-password') + field('adm-new2', 'Type it again', 'new-password') +
          '<p class="hint">Saved only as a scrambled (hashed) value. Write it down: it cannot be recovered, only reset in the Firebase console.</p>', 'Set admin passcode');
        go = function () { var p = pair(); if (p == null) return; busy(true); setFirst(p).then(function () { busy(false); done && done('set'); }, fail); };
      } else {
        html = form(field('adm-pass', 'Admin passcode', 'current-password'), 'Unlock on this device');
        go = function () {
          busy(true); say('Checking…');
          unlock(q('#adm-pass').value).then(function (ok) { busy(false); if (ok) { done && done('unlocked'); } else say('That is not the admin passcode.'); });
        };
      }
      el.innerHTML = html;
      q('[data-adm=go]').onclick = go;
      el.querySelectorAll('input').forEach(function (i) { i.onkeydown = function (e) { if (e.key === 'Enter') go(); }; });
      var first = q('input'); if (first && el.offsetParent) first.focus();
    });
  }
  function source() { return st.source; }
  function error() { return st.error; }

  var api = { sha256: function (s) { return hex(sha256(utf8(s))); }, derive: derive, load: load, configured: configured, source: source, error: error, unlocked: unlocked, unlock: unlock, lock: lock, setFirst: setFirst, change: change, mount: mount, ITER: ITER };
  root.HOBAdmin = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
