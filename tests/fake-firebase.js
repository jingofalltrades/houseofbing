/* In-memory stand-in for the Firebase compat SDK (app + database + Google sign-in), for browser tests only.
   The tree is mirrored to localStorage so several pages in one browser context share it. */
(function () {
  var KEY = '__fakeRtdb';
  var tree = JSON.parse(localStorage.getItem(KEY) || '{}');
  var listeners = [];
  var TS = { '.sv': 'timestamp' };
  var segs = function (p) { return String(p || '').split('/').filter(Boolean); };
  function get(path) { var n = tree; for (var s of segs(path)) { if (n == null || typeof n !== 'object') return null; n = n[s]; } return n == null ? null : n; }
  function resolve(v) {
    if (v && typeof v === 'object') { if (v['.sv'] === 'timestamp') return Date.now(); if (Array.isArray(v)) return v.map(resolve); var o = {}; for (var k in v) { var r = resolve(v[k]); if (r != null) o[k] = r; } return Object.keys(o).length ? o : null; }
    return v;
  }
  function put(path, val) {
    var s = segs(path); val = resolve(val);
    if (!s.length) { tree = val || {}; return; }
    var n = tree, chain = [];
    for (var i = 0; i < s.length - 1; i++) { if (n[s[i]] == null || typeof n[s[i]] !== 'object') n[s[i]] = {}; chain.push([n, s[i]]); n = n[s[i]]; }
    if (val == null) delete n[s[s.length - 1]]; else n[s[s.length - 1]] = val;
    for (var j = chain.length - 1; j >= 0; j--) { var p = chain[j]; if (p[0][p[1]] && !Object.keys(p[0][p[1]]).length) delete p[0][p[1]]; }
  }
  function snap(path) {
    var v = get(path), k = segs(path).pop() || null;
    return { key: k, val: function () { return v == null ? null : JSON.parse(JSON.stringify(v)); }, exists: function () { return v != null; },
      forEach: function (cb) { if (v && typeof v === 'object') Object.keys(v).sort().forEach(function (c) { cb(snap(path + '/' + c)); }); } };
  }
  var last = {};
  function notify() {
    listeners.forEach(function (l) { var s = JSON.stringify(get(l.path)); if (s !== last[l.id]) { last[l.id] = s; l.cb(snap(l.path)); } });
  }
  function commit() { localStorage.setItem(KEY, JSON.stringify(tree)); setTimeout(notify, 0); return Promise.resolve(); }
  addEventListener('storage', function (e) { if (e.key === KEY) { tree = JSON.parse(e.newValue || '{}'); notify(); } });
  var lid = 0;
  function ref(path) {
    return {
      key: segs(path).pop() || null,
      set: function (v) { put(path, v); return commit(); },
      update: function (o) { for (var k in o) put(path + '/' + k, o[k]); return commit(); },
      remove: function () { put(path, null); return commit(); },
      once: function () { return Promise.resolve(snap(path)); },
      on: function (ev, cb) { var l = { id: ++lid, path: path, cb: cb }; listeners.push(l); last[l.id] = JSON.stringify(get(path)); setTimeout(function () { cb(snap(path)); }, 0); return cb; },
      off: function (ev, cb) { listeners = listeners.filter(function (l) { return l.cb !== cb; }); }
    };
  }
  var dbObj = { ref: function (p) { return p === '.info/serverTimeOffset' ? { on: function (e, cb) { cb({ val: function () { return 0; } }); } } : ref(p); } };
  var database = function () { return dbObj; };
  database.ServerValue = { TIMESTAMP: TS };
  // Google sign-in stand-in: signInWithPopup signs in a fixed test user, kept in localStorage like the real SDK
  var UKEY = '__fakeUser', authCbs = [], authObj = {
    get currentUser() { return JSON.parse(localStorage.getItem(UKEY) || 'null'); },
    onAuthStateChanged: function (cb) { authCbs.push(cb); var u = authObj.currentUser; setTimeout(function () { cb(u); }, 0); return function () { authCbs = authCbs.filter(function (f) { return f !== cb; }); }; },
    signInWithPopup: function () {
      var u = window.__fakeAuthUser || { uid: 'u-test', displayName: 'Test Person', email: 'test@example.com' };
      localStorage.setItem(UKEY, JSON.stringify(u)); authCbs.forEach(function (cb) { cb(u); });
      return Promise.resolve({ user: u });
    },
    signOut: function () { localStorage.removeItem(UKEY); authCbs.forEach(function (cb) { cb(null); }); return Promise.resolve(); }
  };
  var auth = function () { return authObj; };
  auth.GoogleAuthProvider = function () { this.setCustomParameters = function () { }; };
  window.firebase = { initializeApp: function () {}, database: database, auth: auth };
  window.__fakeTree = function () { return JSON.parse(JSON.stringify(tree)); };
})();
