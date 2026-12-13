/* Thin layer over Firebase Realtime Database.
   Exposes the same doc()/collection() calls the game page already uses, scoped to one room. */
(function () {
  var params = new URLSearchParams(location.search);
  window.ROOM = (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

  var clean = function (d) { return JSON.parse(JSON.stringify(d)); };

  window.storeInit = function (cfg) {
    firebase.initializeApp(cfg);
    var rdb = firebase.database();

    function room(code) {
      var base = function (p) { return rdb.ref('rooms/' + code + '/' + p); };
      var snapDoc = function (s) { return { id: s.key, exists: s.exists(), data: function () { return s.val() || undefined; } }; };
      var snapCol = function (s) {
        var docs = [];
        s.forEach(function (c) { var v = c.val(); docs.push({ id: c.key, exists: true, data: function () { return v; } }); });
        return { docs: docs, size: docs.length, empty: !docs.length };
      };
      var errOf = function (cb) { return function (e) { if (cb) cb({ code: (e && e.code) || 'error', message: (e && e.message) || '' }); }; };
      return {
        doc: function (path) {
          var r = base(path);
          return {
            get: function () { return r.once('value').then(snapDoc); },
            set: function (d) { return r.set(clean(d)); },
            update: function (d) { return r.update(clean(d)); },
            delete: function () { return r.remove(); },
            onSnapshot: function (next, err) {
              var f = r.on('value', function (s) { next(snapDoc(s)); }, errOf(err));
              return function () { r.off('value', f); };
            }
          };
        },
        collection: function (path) {
          var r = base(path);
          return {
            get: function () { return r.once('value').then(snapCol); },
            onSnapshot: function (next, err) {
              var f = r.on('value', function (s) { next(snapCol(s)); }, errOf(err));
              return function () { r.off('value', f); };
            }
          };
        }
      };
    }

    return {
      rdb: rdb,
      room: room,
      roomExists: function (code) {
        return rdb.ref('rooms/' + code + '/game/state').once('value').then(function (s) { return s.exists(); });
      },
      onOffset: function (cb) {
        rdb.ref('.info/serverTimeOffset').on('value', function (s) { cb(s.val() || 0); });
      }
    };
  };
})();
