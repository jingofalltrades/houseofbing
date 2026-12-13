/* Party-wide ticket ledger.

   Every game at the party pays into one ledger, so guests carry one balance across games.
   Data lives in Firebase Realtime Database under parties/<PARTY>/:

     meta/                 { name, currency }                 party title and what the points are called
     guests/<guestId>      { name, bot, seenAt }              one row per person (guestId = the device's mp-id)
     ledger/<entryKey>     { guest, amount, game, label, room, at }

   Entries are keyed, not pushed. A game builds the key from what the payment is for
   (game, room, game run, round, guest), so paying the same thing twice overwrites instead
   of double counting. That is what lets a host re-score a round safely.
   An amount of 0 deletes the entry. Negative amounts are spending or penalties.

   The pure functions (key, balances, standings) also run in Node for the tests. */
(function (root) {
  var GAME_NAMES = { 'memory-poker': 'Memory Poker', manual: 'Bonuses' };

  // Firebase keys cannot contain . # $ [ ] / and must be short. Keep letters, digits, - and _.
  function part(s) { return String(s == null ? '' : s).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 60) || '_'; }
  function key() { return Array.prototype.map.call(arguments, part).join('~'); }

  function cleanCode(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12); }

  function gameName(id) { return GAME_NAMES[id] || String(id || 'Other'); }

  // entries: { key: entry } -> { guestId: { total, byGame: { game: n }, count } }
  function balances(entries) {
    var out = {};
    Object.keys(entries || {}).forEach(function (k) {
      var e = entries[k];
      if (!e || !e.guest) return;
      var amt = Number(e.amount);
      if (!isFinite(amt)) return;
      var b = out[e.guest] || (out[e.guest] = { total: 0, byGame: {}, count: 0 });
      b.total += amt;
      b.count += 1;
      var g = e.game || 'other';
      b.byGame[g] = (b.byGame[g] || 0) + amt;
    });
    return out;
  }

  // Ranked list of guests. Guests with no row still show if they have entries.
  // Ties share the better place (1, 2, 2, 4).
  function standings(guests, entries, opts) {
    opts = opts || {};
    var bal = balances(entries), ids = {};
    Object.keys(guests || {}).forEach(function (id) { ids[id] = 1; });
    Object.keys(bal).forEach(function (id) { ids[id] = 1; });
    var list = Object.keys(ids).map(function (id) {
      var g = (guests && guests[id]) || {}, b = bal[id] || { total: 0, byGame: {}, count: 0 };
      return { id: id, name: g.name || 'Guest', bot: !!g.bot, total: b.total, byGame: b.byGame, count: b.count };
    });
    if (opts.hideBots) list = list.filter(function (r) { return !r.bot; });
    list.sort(function (a, b) { return b.total - a.total || String(a.name).localeCompare(String(b.name)); });
    var rank = 0, prev = null;
    list.forEach(function (r, i) { if (r.total !== prev) { rank = i + 1; prev = r.total; } r.rank = rank; });
    return list;
  }

  // Connect to one party. rdb is firebase.database().
  function connect(rdb, partyId) {
    var P = cleanCode(partyId);
    if (!P) return null;
    var ref = function (p) { return rdb.ref('parties/' + P + (p ? '/' + p : '')); };
    var clean = function (d) { return JSON.parse(JSON.stringify(d)); };
    var at = function () { return firebase.database.ServerValue.TIMESTAMP; };

    return {
      party: P,
      // Add or rename guests. guests: [{ id, name, bot }]
      setGuests: function (guests) {
        var up = {};
        (guests || []).forEach(function (g) {
          if (!g || !g.id) return;
          up['guests/' + part(g.id) + '/name'] = String(g.name || 'Guest').slice(0, 30);
          up['guests/' + part(g.id) + '/bot'] = !!g.bot;
          up['guests/' + part(g.id) + '/seenAt'] = at();
        });
        return Object.keys(up).length ? ref().update(up) : Promise.resolve();
      },
      // Write payments in one atomic update. entries: [{ key, guest, amount, game, label, room }]
      // An amount of 0 (or null) removes that key.
      pay: function (entries) {
        var up = {};
        (entries || []).forEach(function (e) {
          if (!e || !e.key) return;
          var k = 'ledger/' + e.key, amt = Math.round(Number(e.amount) || 0);
          if (!amt) { up[k] = null; return; }
          up[k] = clean({ guest: part(e.guest), amount: amt, game: e.game || 'other', label: String(e.label || '').slice(0, 80), room: e.room || '' });
          up[k].at = at();
        });
        return Object.keys(up).length ? ref().update(up) : Promise.resolve();
      },
      remove: function (keys) {
        var up = {};
        (keys || []).forEach(function (k) { up['ledger/' + k] = null; });
        return Object.keys(up).length ? ref().update(up) : Promise.resolve();
      },
      removeGuests: function (ids) {
        var up = {};
        (ids || []).forEach(function (id) { up['guests/' + part(id)] = null; });
        return Object.keys(up).length ? ref().update(up) : Promise.resolve();
      },
      setMeta: function (meta) { return ref('meta').update(clean(meta)); },
      // cb({ meta, guests, entries }) on every change. Returns an unsubscribe function.
      watch: function (cb, onErr) {
        var r = ref();
        var f = r.on('value', function (s) {
          var v = s.val() || {};
          cb({ meta: v.meta || {}, guests: v.guests || {}, entries: v.ledger || {} });
        }, function (e) { if (onErr) onErr(e); });
        return function () { r.off('value', f); };
      }
    };
  }

  var api = { key: key, part: part, cleanCode: cleanCode, gameName: gameName, balances: balances, standings: standings, connect: connect };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Ledger = api;
})(this);
