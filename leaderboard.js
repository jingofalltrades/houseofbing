/* The night's leaderboard, for a TV. Open leaderboard.html?room=CODE.
   Reads the tally the shell already keeps (rooms/CODE/night/scores and players), so every game
   that reports points shows up here with no extra work. Writes only night/reveal, which drives
   the final reveal on every screen showing the board. */
(function () {
  'use strict';

  // Ranking and drawing live in core/board.js (HOBBoard), shared with the TV screen (index.html?tv=1).
  var B = typeof module !== 'undefined' && module.exports ? require('./core/board.js') : window.HOBBoard;
  var standings = B.standings, hiddenCount = B.hiddenCount;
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

  function render() {
    var list = rows(), n = list.length, hid = hiddenCount(n, RV), t = Date.now(), c = esc(CURRENCY);
    $('#subtitle').textContent = 'Leaderboard · ' + CURRENCY;
    var bots = PL.filter(function (p) { return p.bot; }).length, delta = {}, bump = {};
    // no +N badges during the final reveal: they would give away who scored last
    if (!RV.on) list.forEach(function (r) { var d = deltas[r.id]; if (d && t - d.t < 8000) { delta[r.id] = d.v; bump[r.id] = true; } });
    var lay = B.layout(n);
    $('#board').style.setProperty('--cols', lay.cols);
    $('#board').style.setProperty('--rows', lay.rows);
    var inner = B.html(list, {
      hidden: hid, just: justShown, delta: delta, bump: bump, currency: CURRENCY,
      empty: bots && !showBots ? 'Only test bots so far. Tick "Show test bots" to see them.' : 'Nobody has joined yet.',
      face: function (r) { var ph = PH[r.id]; return window.HOBPortrait ? HOBPortrait.html(byId(r.id), '', ph && ph.url) : ''; }
    });
    $('#board').innerHTML = inner.replace(/^<ol[^>]*>|<\/ol>$/g, '');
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
