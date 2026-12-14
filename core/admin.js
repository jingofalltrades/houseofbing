/* HOBAdmin: the site-wide admin passcode (not a room's host code). It unlocks the start page's
   Setup card (narrator) and Delete an old room, and the narrator page itself.
   admin-config.js holds only a salted, stretched hash of the passcode (window.HOB_ADMIN =
   {salt, iter, hash}); make it with `node tools/admin-hash.js`. Unlocking is remembered on the
   device (localStorage) until Lock, or until the passcode changes.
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

  var KEY = 'hob-admin';
  function config() { var c = root.HOB_ADMIN; return c && c.hash && c.salt ? c : null; }
  function store() { try { return root.localStorage || null; } catch (e) { return null; } }
  function unlocked() { var c = config(), s = store(); return !!(c && s && s.getItem(KEY) === c.hash); }
  // resolves true when the passcode matches (and remembers it on this device)
  function unlock(pass) {
    return new Promise(function (res) {
      setTimeout(function () { // let "Checking…" paint before the hashing blocks for a moment
        var c = config(); if (!c || !String(pass || '').trim()) return res(false);
        var ok = derive(pass, c.salt, c.iter) === c.hash;
        if (ok) { var s = store(); if (s) s.setItem(KEY, c.hash); }
        res(ok);
      }, 30);
    });
  }
  function lock() { var s = store(); if (s) s.removeItem(KEY); }

  var api = { sha256: function (s) { return hex(sha256(utf8(s))); }, derive: derive, configured: function () { return !!config(); }, unlocked: unlocked, unlock: unlock, lock: lock };
  root.HOBAdmin = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
