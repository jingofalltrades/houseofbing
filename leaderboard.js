/* The night's leaderboard, for a TV. Open leaderboard.html?room=CODE.
   Reads the tally the shell already keeps (rooms/CODE/night/scores and players), so every game
   that reports points shows up here with no extra work. Writes only night/reveal, which drives
   the final reveal on every screen showing the board. */
(function () {
  'use strict';

  /* ---------- pure logic (also used by tests/leaderboard.test.js) ---------- */
  // scores: { games: { runId: { playerId: pts } }, runs: { runId: { title } }, adj: { playerId: pts } }
  // Returns ranked rows. Ties share the better place (1, 2, 2, 4). Rows carry a per-game breakdown,
  // with runs of the same title added together and host adjustments shown as "Host bonus".
  function standings(players, scores, opts) {
    opts = opts || {};
    var G = (scores && scores.games) || {}, R = (scores && scores.runs) || {}, A = (scores && scores.adj) || {};
    var order = Object.keys(G).sort(); // run ids start with a base-36 timestamp, so this is play order
    var rows = (players || []).filter(function (p) { return !(opts.hideBots && p.bot); }).map(function (p) {
      var by = [], idx = {}, total = 0;
      order.forEach(function (run) {
        var v = Number((G[run] || {})[p.id]) || 0, t = (R[run] && R[run].title) || 'Game';
        total += v;
        if (!(t in idx)) { idx[t] = by.length; by.push({ title: t, pts: 0 }); }
        by[idx[t]].pts += v;
      });
      var adj = Number(A[p.id]) || 0;
      if (adj) by.push({ title: 'Host bonus', pts: adj });
      total += adj;
      return { id: p.id, name: p.name || 'Guest', bot: !!p.bot, total: total, byGame: by.filter(function (b) { return b.pts; }) };
    });
    rows.sort(function (a, b) { return b.total - a.total || String(a.name).localeCompare(String(b.name)); });
    var rank = 0, prev = null;
    rows.forEach(function (r, i) { if (r.total !== prev) { rank = i + 1; prev = r.total; } r.rank = rank; });
    return rows;
  }
  // How many rows from the top are still hidden during a final reveal.
  function hiddenCount(n, reveal) { return reveal && reveal.on ? Math.max(0, n - (reveal.shown || 0)) : 0; }

  if (typeof module !== 'undefined' && module.exports) { module.exports = { standings: standings, hiddenCount: hiddenCount }; return; }

  /* ---------- page ---------- */
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var params = new URLSearchParams(location.search);
  var CURRENCY = 'tickets';
  var db = null, PL = [], PH = {}, SC = {}, RV = { on: false, shown: 0 }, gotScores = false, prev = null, deltas = {}, events = [], justShown = null;
  var showBots = params.get('bots') === '1';

  function flash(t) { var m = $('#msg'); m.innerHTML = '<div class="flash"></div>'; m.firstChild.textContent = t; clearTimeout(flash.t); flash.t = setTimeout(function () { m.innerHTML = ''; }, 6000); }
  var rows = function () { return standings(PL, SC, { hideBots: !showBots }); };

  var byId = function (id) { return PL.find(function (p) { return p.id === id; }) || { id: id }; };
  var ord = function (n) { var t = n % 100, u = n % 10; return t > 10 && t < 14 ? 'th' : u === 1 ? 'st' : u === 2 ? 'nd' : u === 3 ? 'rd' : 'th'; };

  function render() {
    var list = rows(), n = list.length, hid = hiddenCount(n, RV), t = Date.now(), c = esc(CURRENCY);
    $('#subtitle').textContent = 'Leaderboard · ' + CURRENCY;
    // one column up to 8 guests, two after that; rows split evenly so everyone fits on one screen
    var cols = n > 8 ? 2 : 1;
    $('#board').style.setProperty('--cols', cols);
    $('#board').style.setProperty('--rows', Math.max(1, Math.ceil(n / cols)));
    var bots = PL.filter(function (p) { return p.bot; }).length;
    if (!n) {
      $('#board').innerHTML = '<li class="empty" style="display:block">' +
        (bots && !showBots ? 'Only test bots so far. Tick "Show test bots" to see them.' : 'Nobody has joined yet.') + '</li>';
    } else {
      $('#board').innerHTML = list.map(function (r, i) {
        // no +N badges during the final reveal: they would give away who scored last
        var hidden = i < hid, d = deltas[r.id], live = !RV.on && d && t - d.t < 8000, cls = [];
        if (!hidden && r.rank <= 3) cls.push('p' + r.rank);
        if (hidden) cls.push('hidden');
        if (live) cls.push('bump');
        if (!hidden && justShown === r.id) cls.push('just');
        var games = r.byGame.map(function (g) { return '<span>' + esc(g.title) + ' ' + g.pts + '</span>'; }).join('');
        var badge = live ? '<span class="delta' + (d.v < 0 ? ' neg' : '') + '">' + (d.v > 0 ? '+' : '') + d.v + '</span>' : '';
        var ph = PH[r.id], face = hidden ? '<span class="portrait back"><b>?</b></span>' : (window.HOBPortrait ? HOBPortrait.html(byId(r.id), '', ph && ph.url) : '');
        return '<li class="' + cls.join(' ') + '"><span class="rk">' + (hidden ? '?' : r.rank + '<small>' + ord(r.rank) + '</small>') + '</span>' +
          '<span class="frame">' + face + '</span>' +
          '<div class="who"><div class="nm">' + (hidden ? '? ? ?' : esc(r.name) + badge) + '</div><div class="games">' + (hidden ? '<span>hidden</span>' : games) + '</div></div>' +
          '<div class="tot">' + (hidden ? '000' : r.total) + '<span class="cur">' + c + '</span></div></li>';
      }).join('');
    }
    $('#ticker').textContent = RV.on ? (hid ? 'Final reveal in progress' : 'Final standings') : events.slice(-3).reverse().map(function (e) { return e.name + ' ' + (e.v > 0 ? '+' : '') + e.v; }).join('   ·   ');
    if (!$('#host').hidden) {
      var shown = Math.min(RV.shown || 0, n);
      $('#rv-state').textContent = RV.on ? 'Revealed ' + shown + ' of ' + n + '. ' + (shown >= n ? 'Everyone is shown.' : 'Next up: place ' + list[n - 1 - shown].rank + '.') : 'Board is showing normally.';
      $('#rv-next').disabled = !RV.on || shown >= n;
    }
  }

  // Track who just gained or lost points, for the +N badges and the ticker.
  function noteChanges() {
    var all = standings(PL, SC, {}), cur = {}, t = Date.now();
    all.forEach(function (r) { cur[r.id] = r; });
    if (prev) all.forEach(function (r) {
      var was = prev[r.id] == null ? 0 : prev[r.id];
      if (r.total !== was) { deltas[r.id] = { v: r.total - was, t: t }; events.push({ name: r.name, v: r.total - was }); }
    });
    prev = {}; all.forEach(function (r) { prev[r.id] = r.total; });
    if (events.length > 20) events = events.slice(-20);
  }

  function setReveal(on, shown) {
    return db.doc('night/reveal').set({ on: on, shown: shown }).catch(function (e) { flash('Could not save: ' + ((e && (e.message || e.code)) || e)); });
  }
  function act(e) {
    var b = e.target.closest('[data-act]'); if (!b) return;
    var a = b.dataset.act;
    if (a === 'rv-start') setReveal(true, 0);
    else if (a === 'rv-next') setReveal(true, Math.min(rows().length, (RV.shown || 0) + 1));
    else if (a === 'rv-end') setReveal(false, 0);
  }

  function start() {
    var cfg = window.FIREBASE_CONFIG;
    if (!cfg || !cfg.databaseURL || !window.firebase) { flash('Firebase is not set up. See firebase-config.js.'); $('#status').textContent = 'setup needed'; return; }
    if (!ROOM) {
      $('#status').textContent = 'no room';
      $('#msg').innerHTML = '<div class="flash">Open this page from the host\'s Invite tab, or add ?room=CODE to the address.</div>';
      return;
    }
    var fb = window.storeInit(cfg);
    db = fb.room(ROOM);
    $('#main').hidden = false;
    $('#status').textContent = 'room ' + ROOM;
    $('#showbots').checked = showBots;
    $('#showbots').onchange = function () { showBots = this.checked; render(); };
    var isHost = params.get('host') === '1';
    try { isHost = isHost || localStorage.getItem('mp-host-' + ROOM) === '1'; } catch (e) { }
    var setHost = function (on) { $('#host').hidden = !on; $('#hosttoggle').textContent = on ? 'Hide host controls' : 'Host controls'; render(); };
    $('#hosttoggle').hidden = !isHost;
    $('#hosttoggle').onclick = function () { setHost($('#host').hidden); };
    setHost(isHost && params.get('host') === '1');
    $('#main').addEventListener('click', act);
    document.addEventListener('keydown', function (e) {
      if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
      if ((e.key === ' ' || e.key === 'ArrowRight') && RV.on && !$('#host').hidden) { e.preventDefault(); $('#rv-next').click(); }
    });
    var err = function (e) { flash('Lost connection to the room (' + ((e && e.code) || 'error') + ').'); };
    db.collection('players').onSnapshot(function (s) {
      // guests on the list who have not joined yet are left off the board
      PL = s.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }).filter(function (p) { return !p.expected; });
      if (gotScores) noteChanges();
      render();
    }, err);
    db.collection('photos').onSnapshot(function (s) { PH = {}; s.docs.forEach(function (d) { PH[d.id] = d.data(); }); render(); }, err);
    db.doc('night/scores').onSnapshot(function (s) {
      SC = s.exists ? s.data() || {} : {};
      if (!gotScores) { gotScores = true; prev = null; }
      noteChanges();
      render();
    }, err);
    db.doc('night/reveal').onSnapshot(function (s) {
      var before = RV.shown || 0;
      RV = s.exists && s.data() ? s.data() : { on: false, shown: 0 };
      justShown = null;
      if (RV.on && (RV.shown || 0) > before) { var l = rows(), r = l[l.length - RV.shown]; if (r) justShown = r.id; }
      render();
    }, err);
    // Clears the +N badges once they expire.
    setInterval(function () { var t = Date.now(); if (Object.keys(deltas).some(function (id) { return t - deltas[id].t < 9000; })) render(); }, 2000);
  }
  start();
})();
