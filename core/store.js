/* Thin layer over Firebase Realtime Database.
   Exposes doc() / collection() / scope() calls, all rooted at one room.
   scope(prefix) returns a store rooted deeper (one per game run) that can unsubscribe everything at once. */
(function () {
  var params = new URLSearchParams(location.search);
  window.ROOM = (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

  var clean = function (d) { return JSON.parse(JSON.stringify(d)); };
  window.hobClean = clean;

  function make(rdb, basePath, track) {
    var ref = function (p) { return rdb.ref(basePath + '/' + p); };
    var snapDoc = function (s) { return { id: s.key, exists: s.exists(), data: function () { return s.val() || undefined; } }; };
    var snapCol = function (s) {
      var docs = [];
      s.forEach(function (c) { var v = c.val(); docs.push({ id: c.key, exists: true, data: function () { return v; } }); });
      return { docs: docs, size: docs.length, empty: !docs.length };
    };
    var errOf = function (cb) { return function (e) { if (cb) cb({ code: (e && e.code) || 'error', message: (e && e.message) || '' }); }; };
    var listen = function (r, wrap, next, err) {
      var f = r.on('value', function (s) { next(wrap(s)); }, errOf(err));
      var off = function () { r.off('value', f); };
      if (track) track.push(off);
      return off;
    };
    return {
      doc: function (path) {
        var r = ref(path);
        return {
          get: function () { return r.once('value').then(snapDoc); },
          set: function (d) { return r.set(clean(d)); },
          update: function (d) { return r.update(clean(d)); },
          delete: function () { return r.remove(); },
          onSnapshot: function (next, err) { return listen(r, snapDoc, next, err); }
        };
      },
      collection: function (path) {
        var r = ref(path);
        return {
          get: function () { return r.once('value').then(snapCol); },
          onSnapshot: function (next, err) { return listen(r, snapCol, next, err); }
        };
      },
      scope: function (prefix) {
        var subs = [];
        var s = make(rdb, basePath + '/' + prefix, subs);
        s.destroy = function () { subs.splice(0).forEach(function (f) { f(); }); };
        return s;
      }
    };
  }

  window.storeInit = function (cfg) {
    firebase.initializeApp(cfg);
    var rdb = firebase.database();
    return {
      room: function (code) { return make(rdb, 'rooms/' + code, null); },
      roomExists: function (code) {
        return rdb.ref('rooms/' + code + '/night/state').once('value').then(function (s) { return s.exists(); })
          .then(function (a) { return a || rdb.ref('rooms/' + code + '/players').once('value').then(function (s) { return s.exists(); }); });
      },
      hostPin: function (code) {
        return rdb.ref('rooms/' + code + '/host/pin').once('value').then(function (s) { return s.val(); });
      },
      onOffset: function (cb) {
        rdb.ref('.info/serverTimeOffset').on('value', function (s) { cb(s.val() || 0); });
      }
    };
  };
})();
