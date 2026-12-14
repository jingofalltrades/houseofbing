/* HOBRooms: the rooms this person hosted or joined, for "Your rooms" on the start page.
   Always kept on this device (localStorage hob-rooms). Signing in with Google is optional: once
   signed in, the list is also kept at users/{uid}/rooms/{CODE} so it shows on any device.
   An entry: {code, at, host (the room's host code, or true when this device hosted it before
   host codes were remembered), pid + name (the player this person was), fp (the room's host
   code as last seen, so a code reused for a new room after a delete is not mistaken for the old one)}.
   Load after firebase-config.js; call HOBRooms.init() after storeInit(). */
(function () {
  var KEY = 'hob-rooms', FIELDS = ['host', 'pid', 'name', 'fp'], DAY = 864e5;
  var auth = null, rdb = null, user = null, remote = {}, remoteRef = null, remoteCb = null, subs = [], ready = false;

  function loadLocal() {
    var m = {};
    try { m = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { m = {}; }
    // rooms this device hosted before the list existed (the host screen marks them mp-host-CODE)
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i), c = /^mp-host-([A-Z0-9]{1,6})$/.exec(k || '');
        if (c && localStorage.getItem(k) === '1' && !(m[c[1]] && m[c[1]].host)) m[c[1]] = Object.assign({ code: c[1], at: 0 }, m[c[1]], { host: true });
      }
    } catch (e) { }
    return m;
  }
  function saveLocal(m) { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch (e) { } }
  function pick(o) { var r = {}; FIELDS.forEach(function (f) { if (o[f] != null && o[f] !== '') r[f] = o[f]; }); return r; }
  function emit() { var l = list(); subs.forEach(function (cb) { try { cb(l, user); } catch (e) { console.error(e); } }); }
  function userRef(code) { return rdb.ref('users/' + user.uid + '/rooms' + (code ? '/' + code : '')); }
  // a host code beats the bare "hosted here" flag
  function merge(a, b) {
    var o = Object.assign({}, a, b);
    if (a && b && typeof a.host === 'string' && b.host === true) o.host = a.host;
    o.at = Math.max((a && a.at) || 0, (b && b.at) || 0);
    return o;
  }

  function list() {
    var m = loadLocal(), all = {};
    Object.keys(remote).forEach(function (c) { all[c] = Object.assign({ code: c }, remote[c]); });
    Object.keys(m).forEach(function (c) { all[c] = merge(all[c], m[c]); all[c].code = c; });
    return Object.keys(all).map(function (c) { return all[c]; }).sort(function (a, b) { return (b.at || 0) - (a.at || 0) || (a.code < b.code ? -1 : 1); });
  }

  // record (or refresh) a room; cheap to call on every snapshot, it only writes when something changed
  function remember(code, patch) {
    if (!/^[A-Z0-9]{1,6}$/.test(code || '')) return;
    patch = pick(patch || {});
    var m = loadLocal(), cur = m[code] || remote[code] || {}, t = Date.now();
    var changed = FIELDS.some(function (f) { return patch[f] != null && patch[f] !== cur[f] && !(f === 'host' && patch[f] === true && typeof cur[f] === 'string'); });
    if (!changed && cur.at && t - cur.at < DAY && m[code]) return;
    var next = merge(Object.assign({ code: code }, cur), Object.assign({}, patch, { at: t }));
    m[code] = next; saveLocal(m);
    if (user && rdb) userRef(code).set(Object.assign(pick(next), { at: next.at })).catch(function () { });
    emit();
  }
  function forget(code) {
    var m = loadLocal(); delete m[code]; saveLocal(m);
    try { localStorage.removeItem('mp-host-' + code); } catch (e) { }
    delete remote[code];
    if (user && rdb) userRef(code).remove().catch(function () { });
    emit();
  }

  // on sign-in, rooms already on this device join the account's list
  function pushLocal() {
    var m = loadLocal();
    Object.keys(m).forEach(function (c) {
      var r = remote[c], next = merge(r, m[c]);
      if (r && JSON.stringify(pick(r)) === JSON.stringify(pick(next)) && (r.at || 0) >= (next.at || 0)) return;
      userRef(c).set(Object.assign(pick(next), { at: next.at || Date.now() })).catch(function () { });
    });
  }
  function watchUser(u) {
    if (remoteRef) { remoteRef.off('value', remoteCb); remoteRef = null; }
    user = u ? { uid: u.uid, name: u.displayName || '', email: u.email || '' } : null;
    remote = {};
    if (!user) { ready = true; emit(); return; }
    var first = true;
    remoteRef = userRef();
    remoteCb = remoteRef.on('value', function (s) {
      remote = (s && s.val && s.val()) || {};
      if (first) { first = false; pushLocal(); }
      ready = true; emit();
    }, function () { ready = true; emit(); });
  }

  window.HOBRooms = {
    init: function () {
      if (rdb || !window.firebase) return;
      try { rdb = firebase.database(); } catch (e) { return; }
      if (typeof firebase.auth === 'function') {
        try { auth = firebase.auth(); auth.onAuthStateChanged(watchUser); } catch (e) { auth = null; }
      }
      if (!auth) ready = true;
    },
    canSignIn: function () { return !!auth; },
    ready: function () { return ready; },
    user: function () { return user; },
    // a popup, not a redirect: redirect sign-in breaks in Safari when the app and authDomain differ
    signIn: function () {
      if (!auth) return Promise.reject(new Error('Sign-in is not available.'));
      var p = new firebase.auth.GoogleAuthProvider();
      try { p.setCustomParameters({ prompt: 'select_account' }); } catch (e) { }
      return auth.signInWithPopup(p);
    },
    signOut: function () { return auth ? auth.signOut() : Promise.resolve(); },
    list: list,
    remember: remember,
    forget: forget,
    onChange: function (cb) { subs.push(cb); if (ready) cb(list(), user); }
  };
})();
