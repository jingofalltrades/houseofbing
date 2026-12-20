/* The House of Bing shell.
   Owns rooms, players, the lineup (plan), the night's state, shared scoring and story cards.
   Games plug in through HOB.register(); see docs/ADDING-A-GAME.md. */
(function () {
  'use strict';
  var HOB = window.HOB = { games: {}, register: function (g) { HOB.games[g.id] = g; } };

  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var clean = function (d) { return JSON.parse(JSON.stringify(d)); };
  var CURRENCY = 'tickets';

  /* Playtest rooms (playtest.html): ?pt=1 keeps the room off Your rooms; ?guest=1 opens a plain phone
     view even on a device that hosts the room; ?me=ID plays as that player in this view only. */
  var QS = new URLSearchParams(location.search), PT = QS.get('pt') === '1';
  var db = null, fb = null, myId = null, myName = '', isHost = false, isTV = false, tab = 'play', sub = 'run', gotState = false, OFFSET = 0;
  var _dn = Date.now.bind(Date);
  var now = function () { return _dn() + OFFSET; };
  var PL = [], ROSTER = [], PH = {}, PLAN = null, DEFAULT = null, NS = { mode: 'lobby' }, SC = { games: {}, runs: {}, adj: {} }, RV = { on: false, shown: 0 }, RUN = null;
  var OPEN = new Set(), resetArm = 0, leaveArm = false, DEL = null, GONE = false;
  /* Host access. Each room has a host code (rooms/CODE/host/pin) that opens the host screen on any device.
     Several host screens can be open at once (say a phone and an iPad); one of them, the timer host,
     holds host/lease and is the only one that ends timed phases. Another host screen takes over if it
     goes quiet for LEASE_MS (a phone locks, a tab goes to the background) or when asked to. */
  var HPIN = null, LEASE = null, gotHost = false, LEASE_MS = 12000, TAB = null, leadWas = null;
  var deviceLabel = function () {
    var u = navigator.userAgent || '';
    if (/iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1)) return 'iPad';
    if (/iPhone/.test(u)) return 'iPhone';
    if (/Android/.test(u)) return /Mobile/.test(u) ? 'Android phone' : 'Android tablet';
    if (/Macintosh/.test(u)) return 'Mac'; if (/Windows/.test(u)) return 'Windows PC';
    return 'another device';
  };
  var newPin = function () { var n = ''; for (var i = 0; i < 6; i++) n += Math.floor(Math.random() * 10); return n; };
  var cleanPin = function (v) { return String(v == null ? '' : v).replace(/\D/g, '').slice(0, 6); };
  function leads() { return isHost && !!LEASE && LEASE.id === TAB; }
  function beat(force) {
    if (!isHost || !TAB || !gotHost || GONE) return; // wait to see the current lease before claiming it
    var t = now(), mine = LEASE && LEASE.id === TAB, stale = !LEASE || !LEASE.at || t - LEASE.at > LEASE_MS;
    if (!(force || mine || stale)) return;
    var l = { id: TAB, dev: deviceLabel(), at: t };
    if (!mine) LEASE = l; // claim at once; the snapshot settles a tie between two screens
    db.doc('host/lease').set(l);
  }

  /* ---------- small helpers ---------- */
  function flash(t) {
    var m = $('#msg'); m.innerHTML = '<div class="flash"></div>'; m.firstChild.textContent = t;
    clearTimeout(flash.t); flash.t = setTimeout(function () { m.innerHTML = ''; }, 6000);
  }
  var enq = (function () {
    var c = Promise.resolve();
    return function (f) { c = c.then(function () { if (!GONE) return f(); }).catch(function (e) { flash('Write failed: ' + ((e && (e.message || e.code)) || e)); }); return c; };
  })();
  var rid = function () { return _dn().toString(36) + Math.random().toString(36).slice(2, 6); };
  var shuffle = function (a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; };

  /* ---------- guest photos ----------
     rooms/CODE/photos/{id} = { url, kind } from the photo booth (booth.html). Every screen draws a
     guest through face(), so a booth or default photo shows wherever that guest's name does. */
  function personOf(id) { return PL.find(function (p) { return p.id === id; }) || ROSTER.find(function (p) { return p.id === id; }) || { id: id }; }
  function face(p, cls) {
    if (typeof p === 'string') p = personOf(p);
    if (!window.HOBPortrait || !p) return '';
    var ph = PH[p.id];
    return HOBPortrait.html(p, cls || 'mini', ph && ph.url);
  }
  // a face, then the name (and any extra HTML, such as a .sub line) in a span that can ellipsize
  function who(p, extra) { return face(p) + '<span class="nm-t">' + esc(p.name) + (extra || '') + '</span>'; }
  HOB.face = face; HOB.who = who;

  /* ---------- plan, night state, scores ---------- */
  function defaultPlan() {
    var its = Object.keys(HOB.games).filter(function (id) { return !HOB.games[id].interlude; }).map(function (id) { return { key: 'k' + rid(), type: 'game', game: id, enabled: true, title: HOB.games[id].name }; });
    return { items: its };
  }
  function plan() { return PLAN || DEFAULT || (DEFAULT = defaultPlan()); }
  function items() { return plan().items || []; }
  function itemByKey(k) { return items().find(function (x) { return x.key === k; }); }
  function curItem() { return NS.mode === 'play' ? itemByKey(NS.key) : null; }
  // a choice interlude (games/choice.js): a lineup item that runs like a game but is not counted as one
  function isChoice(it) { return !!(it && it.type === 'game' && HOB.games[it.game] && HOB.games[it.game].interlude); }
  function tagOf(it) { return it.type === 'story' ? 'STORY' : isChoice(it) ? 'CHOICE' : 'GAME'; }
  function settingsOf(it) { var reg = HOB.games[it.game]; return Object.assign({}, (reg && reg.defaults) || {}, it.settings || {}); }
  function nextKey(from) {
    var its = items(), i = from ? its.findIndex(function (x) { return x.key === from; }) : -1;
    for (var j = i + 1; j < its.length; j++) if (its[j].enabled !== false) return its[j].key;
    return null;
  }
  function firstKey() { var its = items(); for (var j = 0; j < its.length; j++) if (its[j].enabled !== false) return its[j].key; return null; }
  function writePlan(p) { PLAN = p; var c = clean(p); enq(function () { return db.doc('night/plan').set(c); }); sched(); }
  function editPlan(fn) { var p = clean(plan()); p.items = p.items || []; fn(p); writePlan(p); }

  /* goTo starts an item fresh. A game gets a new run; earlier runs of the same lineup item are set aside
     (night/scores/replaced), so replaying a game replaces its tickets instead of adding to them. Host adjustments stay. */
  function goTo(key) {
    var it = itemByKey(key); if (!it) return;
    var st = { mode: 'play', key: key, phase: 'running' };
    if (it.type === 'game') st.run = 'r' + rid();
    if (introOn(it)) { st.phase = 'intro'; st.intro = { n: rid(), from: 0 }; }
    enq(function () { return (PLAN ? Promise.resolve() : db.doc('night/plan').set(clean(plan()))).then(function () { return db.doc('night/state').set(st); }); });
    if (st.run) startRun(it, st.run);
  }
  function startRun(it, run) {
    dropRuns(it.key);
    var R = Object.assign({}, SC.runs || {}); R[run] = { title: it.title || (HOB.games[it.game] || {}).name || 'Game', key: it.key, at: now() };
    SC = Object.assign({}, SC, { runs: R }); writeScores();
  }
  /* ---------- narrated intros (core/narrator.js, narration/scripts.js) ---------- */
  var NAR = window.HOBNarrator || null;
  function introOn(it) { return !!(NAR && it && it.type === 'game' && it.intro !== false && NAR.has(it.game)); }
  function introLines(it) { return NAR && it ? NAR.lines(it.game, settingsOf(it), PL.length) : []; }
  function introFacts(it) { return NAR && it ? NAR.facts(it.game, settingsOf(it), PL.length) : { rows: [] }; }
  function introStart() { if (NS.phase !== 'intro') return; var st = Object.assign({}, NS, { phase: 'running' }); delete st.intro; enq(function () { return db.doc('night/state').set(clean(st)); }); }
  /* from: the line to play from. step (-1 previous, 0 replay, 1 next, 'end' skip to the summary card) moves
     relative to the line the TV is on, so the host needs no copy of the TV's position. */
  function introPlay(from, step) {
    var it = curItem(); if (!it || it.type !== 'game' || !NS.run) return;
    var intro = { n: rid(), from: from || 0 }; if (step != null) intro.step = step;
    var st = Object.assign({}, NS, { phase: 'intro', intro: intro });
    enq(function () { return db.doc('night/state').set(clean(st)); });
  }
  var narOpen = false;
  /* The TV plays the intro: NS.intro.n changes on every start or replay, NS.intro.from is the first line. */
  var TVN = { n: null, i: 0, done: false, player: null, k: 0 };
  function tvIntroSync() {
    var it = curItem(), on = isTV && NAR && it && it.type === 'game' && NS.phase === 'intro' && NS.intro;
    if (!on) { if (TVN.player) TVN.player.stop(); TVN.n = null; return; }
    if (TVN.n === NS.intro.n) return;
    var was = TVN.n, step = NS.intro.step, at = TVN.done ? introLines(it).length : TVN.i;
    TVN.n = NS.intro.n;
    if (step === 'end') tvIntroGo(Infinity);
    else if (step != null && was) tvIntroGo(at + (+step || 0));
    else tvIntroGo(NS.intro.from || 0);
  }
  /* Play the intro on this TV from line i (past the last line: the summary card). */
  function tvIntroGo(i) {
    var it = curItem(); if (!it || !NAR) return;
    var ls = introLines(it);
    if (TVN.player) TVN.player.stop();
    if (i >= ls.length) { TVN.done = true; TVN.i = ls.length - 1; sched(); return; }
    TVN.done = false; TVN.i = Math.max(0, i);
    TVN.player = new NAR.Player({ game: it.game, onLine: function (j, L) {
      TVN.i = j; TVN.k++;
      var XP = window.HOBExplainer;
      if (XP && XP.has(it.game)) {
        if (L.show === 'title' || L.scene === 'title') XP.hit('boom');
        else { XP.hit('step'); setTimeout(function () { XP.hit('slam'); }, 260); } // swipe out, then the next picture lands
      }
      sched();
    }, onEnd: function () { TVN.done = true; sched(); } });
    TVN.player.play(ls, TVN.i);
    sched();
  }
  function tvIntroOn() { var it = curItem(); return !!(isTV && NAR && it && it.type === 'game' && NS.phase === 'intro' && NS.intro && TVN.n); }
  /* Until someone taps or clicks the TV, browsers keep it silent: a large prompt says so. */
  function unmuteHTML() {
    return NAR.prefs().sound !== 'off' && NAR.isBlocked() ? '<div class="nar-unmute" role="button"><b>Tap or click anywhere for sound</b><span>The narrator can\'t speak until this screen has been touched once</span></div>' : '';
  }
  function introKeyStep(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || '')) return null;
    var k = e.key;
    if (k === 'ArrowRight' || k === 'PageDown') return 1;
    if (k === 'ArrowLeft' || k === 'PageUp') return -1;
    if (k === 'r' || k === 'R' || k === 'ArrowUp') return 0;
    if (k === 'End' || k === 'Escape') return 'end';
    return null;
  }
  function tvIntroHTML(it) {
    var ls = introLines(it), i = Math.max(0, Math.min(TVN.i, ls.length - 1)), L = ls[i] || { text: '', show: '' }, f = introFacts(it);
    var steps = NAR.phoneSteps(it.game), stepsHTML = '<ol class="nar-steps">' + steps.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol>';
    var show = TVN.done ? 'end' : L.show, gn = gameNumber(it), say, panel = '';
    var XP = window.HOBExplainer;
    if (XP && XP.has(it.game) && !TVN.done) return tvExplainerHTML(it, ls, i, L, f, gn);
    if (show === 'end') { say = stepsHTML + '<p class="nar-wait">Waiting for the host to begin.</p>'; panel = '<div class="tv-sub">How you score</div>' + scoreTable(f.rows, 'nar-score'); }
    else {
      say = (show === 'title' ? '<div class="nar-big">' + esc(it.title) + '</div>' : '') + '<p class="nar-line" data-i="' + i + '">' + esc(L.text) + '</p>';
      if (show === 'steps') panel = '<div class="tv-sub">How to play</div>' + stepsHTML;
      if (show === 'score') panel = '<div class="tv-sub">How you score</div>' + scoreTable(f.rows, 'nar-score');
    }
    var pips = ls.map(function (x, j) { return '<i class="' + (TVN.done || j < i ? 'done' : j === i ? 'on' : '') + '"></i>'; }).join('');
    return '<div class="nar nar-' + (show || 'plain') + '">' + tvHead('How to play' + (gn ? ' · ' + gn : ''), esc(it.title)) +
      '<div class="nar-stage' + (panel ? ' has-panel' : '') + '"><div class="nar-say">' + say + '</div>' + (panel ? '<aside class="nar-panel">' + panel + '</aside>' : '') + '</div>' +
      '<div class="nar-foot"><div class="nar-pips">' + pips + '</div></div>' + unmuteHTML() + '</div>';
  }
  /* Animated explainer (core/explainer.js, narration/scenes.js): a badge with the game's name, the
     line's scene, and the narrator's words as a subtitle. The two example players are the first
     two guests at the table, so the example uses real faces. */
  function tvExplainerHTML(it, ls, i, L, f, gn) {
    var players = PL.slice().sort(function (a, b) { return (a.joinedAt || 0) - (b.joinedAt || 0) || String(a.id).localeCompare(String(b.id)); }).slice(0, 2);
    var stage = HOBExplainer.html(it.game, L, f, { players: players, face: function (p) { return face(p, 'tile'); }, title: it.title, gameNo: gn, cardStyle: settingsOf(it).cardStyle });
    var pips = ls.map(function (x, j) { return '<i class="' + (j < i ? 'done' : j === i ? 'on' : '') + '"></i>'; }).join('');
    var isTitle = (L.scene || (L.show === 'title' ? 'title' : '')) === 'title';
    return '<div class="nar xp' + (isTitle ? ' xp-is-title' : '') + '" data-line="' + i + '" data-k="' + TVN.k + '">' +
      '<div class="xp-badge"><span>How to play' + (gn ? ' · ' + esc(gn) : '') + '</span><b>' + esc(it.title) + '</b></div>' +
      '<div class="xp-stage">' + stage + '</div>' +
      '<div class="xp-cap"><p class="nar-line" data-i="' + i + '">' + esc(L.text) + '</p></div>' +
      '<div class="nar-foot"><div class="nar-pips">' + pips + '</div><span class="nar-keys">← → step · R replay</span></div>' + unmuteHTML() + '</div>';
  }
  function gameNumber(it) {
    if (isChoice(it)) return '';
    var gs = items().filter(function (x) { return x.type === 'game' && x.enabled !== false && !isChoice(x); });
    var i = gs.findIndex(function (x) { return x.key === it.key; });
    return i < 0 ? '' : 'Game ' + (i + 1) + ' of ' + gs.length;
  }
  function scoreTable(rows, cls) {
    return '<table class="' + cls + '">' + (rows || []).map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td></tr>'; }).join('') + '</table>';
  }

  function startNight() { var k = firstKey(); if (!k) { flash('Turn on at least one game in the Lineup tab.'); return; } goTo(k); }
  function next() { var k = nextKey(NS.key); if (k) visit(k); else enq(function () { return db.doc('night/state').set({ mode: 'end' }); }); }
  function endGame() {
    if (!NS.key) return;
    var st = Object.assign({}, NS, { phase: 'done' });
    if (NS.run) {
      var it = itemByKey(NS.key) || {}, R = Object.assign({}, SC.runs || {});
      R[NS.run] = Object.assign({ title: it.title || 'Game', key: NS.key, at: now() }, R[NS.run] || {}, { done: true });
      SC = Object.assign({}, SC, { runs: R }); writeScores();
      settleWagers();
    }
    enq(function () { return db.doc('night/state').set(clean(st)); }); }
  /* ---------- going back ---------- */
  function prevKey(from) {
    var its = items(), i = from ? its.findIndex(function (x) { return x.key === from; }) : its.length;
    for (var j = i - 1; j >= 0; j--) if (its[j].enabled !== false) return its[j].key;
    return null;
  }
  function lastKey() { return prevKey(null); }
  function runsOf(key) {
    var R = SC.runs || {};
    return Object.keys(R).filter(function (r) { return R[r] && R[r].key === key; }).sort(function (a, b) { return (R[a].at || 0) - (R[b].at || 0) || (a < b ? -1 : 1); });
  }
  function finishedRun(key) { var rs = runsOf(key).filter(function (r) { return SC.runs[r].done; }); return rs.length ? rs[rs.length - 1] : null; }
  // Sets aside runs of a lineup item (all of them, or those `which` picks): their tickets stop counting but are kept under replaced/.
  function dropRuns(key, which) {
    var rs = runsOf(key).filter(function (r) { return !which || which(SC.runs[r], r); });
    if (!rs.length) return false;
    var G = Object.assign({}, SC.games || {}), R = Object.assign({}, SC.runs || {}), X = Object.assign({}, SC.replaced || {}), t = now();
    rs.forEach(function (r) { X[r] = Object.assign({}, R[r], { scores: G[r] || null, setAside: t }); delete G[r]; delete R[r]; });
    SC = Object.assign({}, SC, { games: G, runs: R, replaced: X }); writeScores(); sched();
    settleWagers();
    return true;
  }
  // Moves to an item without replaying it: a game that already finished shows its results again.
  function visit(key) {
    var it = itemByKey(key); if (!it) return;
    var fr = it.type === 'game' ? finishedRun(key) : null;
    if (!fr) { goTo(key); return; }
    dropRuns(key, function (x, r) { return r !== fr; }); // a half-played later attempt no longer counts
    var st = { mode: 'play', key: key, phase: 'done', run: fr };
    enq(function () { return db.doc('night/state').set(st); });
  }
  function back() {
    var k = NS.mode === 'end' ? lastKey() : NS.mode === 'play' ? prevKey(NS.key) : null;
    if (!k) return;
    var cur = curItem();
    // leaving a game that hasn't finished: whatever it paid so far is set aside
    if (cur && cur.type === 'game' && NS.phase !== 'done') dropRuns(cur.key, function (x) { return !x.done; });
    visit(k);
  }
  function restart() { if (NS.mode === 'play' && NS.key) goTo(NS.key); }
  /* Two-tap confirm for host buttons marked data-confirm: the first tap arms it for 4 seconds. */
  var ARM = null;
  function armed(b) { return ARM && ARM.id === b.dataset.act + '|' + (b.dataset.key || '') && _dn() < ARM.until; }
  function arm(b) { ARM = { id: b.dataset.act + '|' + (b.dataset.key || ''), until: _dn() + 4000 }; sched(); setTimeout(sched, 4100); }
  function confirmBtn(act, label, warn) {
    var on = ARM && ARM.id === act + '|' && _dn() < ARM.until;
    return '<button class="btn' + (on ? '' : ' ghost') + '" data-act="' + act + '" data-confirm="1">' + (on ? 'Tap again: ' + label.replace(/^← /, '') : label) + '</button>' + (on ? '<p class="hint confirm-note">' + warn + '</p>' : '');
  }
  // "Run now" in the night's lineup. On a game that already paid out it replays it, so it asks first.
  function jumpBtn(i) {
    if (!(i.type === 'game' && finishedRun(i.key))) return '<button class="btn ghost sm" data-act="jump" data-key="' + esc(i.key) + '">Run now</button>';
    var on = ARM && ARM.id === 'jump|' + i.key && _dn() < ARM.until;
    return '<button class="btn sm' + (on ? '' : ' ghost') + '" data-act="jump" data-key="' + esc(i.key) + '" data-confirm="1"' + (on ? ' title="Its earlier tickets are taken back"' : '') + '>' + (on ? 'Tap again: replay, tickets reset' : 'Play again') + '</button>';
  }
  function recoveryHTML(it) {
    var out = '', pk = NS.mode === 'end' ? lastKey() : prevKey(NS.key), pit = pk ? itemByKey(pk) : null;
    if (NS.mode === 'play' && it && it.type === 'game') {
      var live = NS.phase !== 'done';
      out += confirmBtn('restart', live ? 'Restart this ' + (isChoice(it) ? 'choice' : 'game') : 'Replay ' + esc(it.title),
        esc(it.title) + ' starts over from the beginning. Tickets from ' + (live ? 'this attempt' : 'when it was played') + ' are taken back and it pays out again when it ends. Host adjustments stay.');
    }
    if (pit) {
      var cur = it && it.type === 'game' && NS.mode === 'play' && NS.phase !== 'done';
      var pf = pit.type === 'game' && finishedRun(pk);
      out += confirmBtn('back', '← Back: ' + esc(pit.title),
        (cur ? esc(it.title) + ' stops and the tickets it paid so far are taken back. ' : '') +
        (pit.type === 'story' ? 'The room sees ' + esc(pit.title) + ' again.' : pf ? 'Everyone sees the ' + esc(pit.title) + ' results again. Its tickets stay. Replay it from there if needed.' : esc(pit.title) + ' never finished, so it starts fresh.'));
    }
    return out ? '<div class="row recover" style="margin-top:8px">' + out + '</div>' : '';
  }
  function backToLobby() { enq(function () { return db.doc('night/state').set({ mode: 'lobby' }); }); }
  function resetNight() {
    // back to the lobby first so no game is running, then delete every score and every game's data
    SC = { games: {}, runs: {}, adj: {} };
    enq(function () { return db.doc('night/state').set({ mode: 'lobby' }); });
    enq(function () { return db.doc('night/scores').delete(); });
    enq(function () { return db.doc('night/reveal').delete(); });
    enq(function () { return db.doc('games').delete(); });
    sched();
  }
  // Before the party: clear scores and game data like resetNight, keep the lineup, settings, guest
  // list, photos and host code, put every guest-list name back to "not joined" so guests can claim
  // it on their own phone, and remove test bots and players who joined without being on the list.
  function partyReset() {
    resetNight();
    var all = PL.slice();
    enq(function () {
      var p = db.doc('games').delete();
      all.forEach(function (pl) {
        p = p.then(function () {
          if (pl.addedAt && !pl.bot) return db.doc('players/' + pl.id).update({ expected: true, joinedAt: null });
          return db.doc('players/' + pl.id).delete().then(function () { return pl.bot ? null : db.doc('photos/' + pl.id).delete(); });
        });
      });
      return p;
    });
    flash('Ready for the party. Scores are cleared and every guest is back on the list.');
  }

  /* ---------- permanent deletes (Players tab, "Delete data") ----------
     Each asks the host to type the room code first. Nothing here can be undone. */
  var DELS = {
    history: { btn: 'Delete game history and scores', what: function () { var n = Object.keys(SC.runs || {}).length; return 'Every score, every game played' + (n ? ' (' + n + ')' : '') + ' and its saved answers. The night goes back to the lobby. Guests, photos and the lineup stay.'; } },
    photos: { btn: 'Delete all guest photos', what: function () { var n = Object.keys(PH).length; return (n ? n + ' photo' + (n === 1 ? '' : 's') : 'All photos') + ', booth and default. Guests get drawn portraits until new photos are taken. Guests stay.'; } },
    room: { btn: 'Delete this room', what: function () { return 'Everything in room ' + ROOM + ': ' + (PL.length + ROSTER.length) + ' guest' + (PL.length + ROSTER.length === 1 ? '' : 's') + ', ' + Object.keys(PH).length + ' photo' + (Object.keys(PH).length === 1 ? '' : 's') + ', the lineup, all scores and game data, and the host code. Every screen in the room goes back to the start page.'; } }
  };
  function renderDanger() {
    var el = $('#danger'); if (!el) return;
    var d = DEL && DELS[DEL];
    el.innerHTML = '<h2>Delete data</h2><p class="hint">Deletes are permanent. Each one asks you to type the room code first.</p>' +
      '<div class="row">' + Object.keys(DELS).map(function (k) { return '<button class="btn sm ghost" data-act="del-open" data-what="' + k + '"' + (DEL === k ? ' aria-pressed="true"' : '') + '>' + DELS[k].btn + '</button>'; }).join('') + '</div>' +
      (d ? '<div class="del-confirm"><p><b>' + esc(d.btn) + '?</b> ' + esc(d.what()) + ' This cannot be undone.</p>' +
        '<label for="del-type">Type ' + esc(ROOM) + ' to confirm</label><input id="del-type" type="text" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="' + esc(ROOM) + '">' +
        '<div class="row" style="margin-top:10px"><button class="btn sm" data-act="del-go" id="del-go" disabled>Delete forever</button><button class="btn sm ghost" data-act="del-cancel">Cancel</button></div></div>' : '');
    if (d) { var inp = $('#del-type'); inp.oninput = function () { $('#del-go').disabled = inp.value.toUpperCase().replace(/[^A-Z0-9]/g, '') !== ROOM; }; inp.onkeydown = function (e) { if (e.key === 'Enter' && !$('#del-go').disabled) runDelete(); }; inp.focus(); }
  }
  function runDelete() {
    var k = DEL, typed = $('#del-type') && $('#del-type').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!k || typed !== ROOM) return;
    DEL = null; renderDanger();
    if (k === 'history') { resetNight(); flash('Game history and scores deleted.'); }
    else if (k === 'photos') { PH = {}; enq(function () { return db.doc('photos').delete(); }).then(function () { flash('Guest photos deleted.'); }); sched(); }
    else if (k === 'room') {
      GONE = true; $('#role').textContent = 'deleting room ' + ROOM;
      // remove twice: a write already in flight from another screen (a timer heartbeat) can land just after the first
      fb.deleteRoom(ROOM).then(function () { return new Promise(function (r) { setTimeout(r, 1500); }); }).then(function () { return fb.deleteRoom(ROOM); })
        .then(function () { roomGone('Room ' + ROOM + ' was deleted.'); }, function (e) { GONE = false; flash('Could not delete the room: ' + ((e && (e.message || e.code)) || e)); });
    }
  }
  // the room was deleted (here or on another screen): stop writing and go to the start page
  function roomGone(msg) {
    GONE = true;
    try { localStorage.removeItem('mp-host-' + ROOM); sessionStorage.setItem('hob-flash', msg); } catch (e) { }
    if (window.HOBRooms) HOBRooms.forget(ROOM);
    location.replace(location.pathname);
  }

  function total(id) {
    var t = (SC.adj && SC.adj[id]) || 0, G = SC.games || {};
    for (var r in G) t += (G[r] && G[r][id]) || 0;
    return t;
  }
  function totals() { var m = {}; PL.forEach(function (p) { m[p.id] = total(p.id); }); return m; }
  function writeScores() { var c = clean(SC); enq(function () { return db.doc('night/scores').set(c); }); }
  function setGameScores(run, title, map, key) {
    SC = Object.assign({}, SC, { games: Object.assign({}, SC.games || {}, (function () { var o = {}; o[run] = map; return o; })()), runs: Object.assign({}, SC.runs || {}, (function () { var o = {}; o[run] = Object.assign({ key: key, at: now() }, (SC.runs || {})[run] || {}, { title: title }); return o; })()) });
    writeScores(); sched();
  }
  function adjust(id, d) {
    var adj = Object.assign({}, SC.adj || {}); adj[id] = (adj[id] || 0) + d;
    SC = Object.assign({}, SC, { adj: adj }); writeScores(); sched();
  }

  /* Wagers (Double or Safe in games/choice.js): a run can leave runs/{run}/wager = {game, target, picks, c}.
     When the target lineup item's game ends, the host works out what the wager pays from that game's
     tickets (the registered game's settle()) and writes it as the wager run's tickets. Replaying or
     backing out of the target takes the payout back until it finishes again; replaying the interlude
     itself drops its run and the wager with it. */
  function settleWagers() {
    if (!isHost) return;
    var R = SC.runs || {}, G = Object.assign({}, SC.games || {}), changed = false;
    Object.keys(R).forEach(function (r) {
      var w = R[r] && R[r].wager, reg = w && HOB.games[w.game];
      if (!reg || !reg.settle) return;
      var fr = w.target ? finishedRun(w.target) : null, have = {};
      PL.forEach(function (p) { have[p.id] = total(p.id) - ((G[r] || {})[p.id] || 0); });
      var map = fr ? reg.settle(w, G[fr] || {}, PL, have) : {};
      for (var id in map) if (!map[id]) delete map[id];
      if (JSON.stringify(map) !== JSON.stringify(G[r] || {})) { G[r] = map; changed = true; }
    });
    if (changed) { SC = Object.assign({}, SC, { games: G }); writeScores(); sched(); }
  }
  function setWager(run, w) {
    var R = Object.assign({}, SC.runs || {}), x = Object.assign({}, R[run] || {});
    if (w) x.wager = w; else delete x.wager;
    R[run] = x; SC = Object.assign({}, SC, { runs: R }); writeScores(); settleWagers();
  }
  // wager payouts that came from finishing this lineup item: { id: tickets }
  function wagerGains(key) {
    var R = SC.runs || {}, G = SC.games || {}, out = {};
    Object.keys(R).forEach(function (r) { var w = R[r] && R[r].wager; if (w && w.target === key) for (var id in (G[r] || {})) out[id] = (out[id] || 0) + G[r][id]; });
    return out;
  }
  // the next game after a lineup item (skipping interludes and story cards)
  function nextGameAfter(key) {
    var its = items(), i = its.findIndex(function (x) { return x.key === key; });
    for (var j = i + 1; j < its.length; j++) if (its[j].enabled !== false && its[j].type === 'game' && !isChoice(its[j])) return { key: its[j].key, title: its[j].title || (HOB.games[its[j].game] || {}).name || 'Game' };
    return null;
  }

  function standingsList(map) {
    return PL.map(function (p) { return Object.assign({}, p, { pts: map ? (map[p.id] || 0) : total(p.id) }); })
      .sort(function (a, b) { return b.pts - a.pts || String(a.name).localeCompare(String(b.name)); });
  }
  function standingsHTML(map, limit, meId) {
    var st = standingsList(map), list = limit ? st.slice(0, limit) : st, rank = 0, prev = null;
    var li = list.map(function (p, i) {
      if (p.pts !== prev) { rank = i + 1; prev = p.pts; }
      return '<li class="' + (p.id === meId ? 'me' : '') + '"><span class="n">' + rank + '</span><span class="nm">' + who(p) + '</span><span class="v">' + p.pts + '</span></li>';
    }).join('');
    return '<ul class="lb">' + (li || '<li><span></span><span class="hint">No players yet</span><span></span></li>') + '</ul>';
  }
  /* A phone card: where this guest stands in the current game after a round, with every player's
     tickets from the game (pts), what they gained this round (gain) and their place tonight. */
  function gameStandingsCard(o) {
    o = o || {};
    var it = curItem(), title = (it && it.title) || 'this game', pts = o.pts || (RUN && SC.games && SC.games[RUN.run]) || {};
    var st = standingsList(pts), me = null, rank = 0, prev = null, overall = standingsList(null), meN = null, rN = 0, pN = null;
    st.forEach(function (p, i) { if (p.pts !== prev) { rank = i + 1; prev = p.pts; } p.rank = rank; if (p.id === myId) me = p; });
    overall.forEach(function (p, i) { if (p.pts !== pN) { rN = i + 1; pN = p.pts; } if (p.id === myId) meN = { rank: rN, pts: p.pts }; });
    var gain = o.gain || {}, h = '<div class="card"><div class="h3" style="margin-top:0">' + esc(o.label || 'Standings') + '</div>';
    if (me) h += '<div class="res"><span class="rank">#' + me.rank + '</span><span>of ' + st.length + ' in ' + esc(title) + ' · ' + me.pts + ' ' + CURRENCY + '</span></div>' +
      (meN ? '<p class="hint" style="margin:4px 0 10px">Tonight overall: #' + meN.rank + ' of ' + overall.length + ' with ' + meN.pts + ' ' + CURRENCY + '.</p>' : '');
    h += '<ul class="lb">' + st.map(function (p) {
      return '<li' + (p.id === myId ? ' class="me"' : '') + '><span class="n">' + p.rank + '</span><span class="nm">' + who(p, gain[p.id] != null ? '<span class="sub">+' + gain[p.id] + ' this round</span>' : '') + '</span><span class="v">' + p.pts + '</span></li>';
    }).join('') + '</ul></div>';
    return h;
  }

  /* ---------- the ranked board on the TV (core/board.js) ----------
     Round standings inside a game, the overall standings between games (animated in), and the end of the night. */
  var BOARD = window.HOBBoard || null;
  function boardFace(r) { var p = personOf(r.id); var ph = PH[r.id]; return window.HOBPortrait ? HOBPortrait.html(p, '', ph && ph.url) : ''; }
  function tvBoardHTML(rows, opts) { return '<div class="tv-board">' + BOARD.html(rows, Object.assign({ face: boardFace, currency: CURRENCY, empty: 'No players yet' }, opts || {})) + '</div>'; }
  // One game's standings: pts = { id: tickets from this game } (defaults to what the game reported),
  // gain = { id: tickets this round } shown as +N, detail = { id: 'text under the name' }.
  // After the first round, the board starts from the last round's standings and slides everyone to their new place.
  function tvGameBoard(o) {
    o = o || {};
    var pts = o.pts || (RUN && SC.games && SC.games[RUN.run]) || {}, gain = o.gain || {}, rows = BOARD.gameRows(PL, pts, o.detail);
    var was = {}, ok = true;
    PL.forEach(function (p) { was[p.id] = (Number(pts[p.id]) || 0) - (Number(gain[p.id]) || 0); if (was[p.id] < 0) ok = false; });
    var prev = BOARD.gameRows(PL, was);
    if (!ok || !BOARD.hasStandings(prev)) return tvBoardHTML(rows, { delta: gain });
    var redraw = RUN && RUN.tvRedraw;
    return tvReorderHTML('gb:' + (RUN ? RUN.run : '') + ':' + JSON.stringify(gain), prev, rows, gain, function () { if (redraw) redraw(); });
  }
  /* The board reordering, timed from when the TV first drew it (key): the old standings hold for a beat,
     then rows slide to their new places and the totals, places and +N switch to the new ones. */
  function tvReorderHTML(key, prev, rows, delta, redraw) {
    if (!BEATS[key]) { BEATS[key] = _dn(); setTimeout(redraw, BOARD.REORDER.hold + 30); }
    var f = BOARD.reorderFrame(prev, rows, _dn() - BEATS[key]);
    return tvBoardHTML(f.rows, { move: f.phase === 'done' ? null : f.move, delay: f.delay, delta: f.phase === 'before' ? {} : delta });
  }
  /* Beats on the TV: true once ms have passed since the TV first asked about key. The game's
     redraw runs when the time is up, and again when scores change. Used to show a round's
     reveal first, then the standings. */
  var BEATS = {};
  HOB.roundBeat = 9000; // ms a round's reveal stays up before its standings (tests shorten it)
  function tvAfter(key, ms, redraw) {
    if (ms == null) ms = HOB.roundBeat;
    if (RUN && redraw) RUN.tvRedraw = redraw;
    if (!BEATS[key]) { BEATS[key] = _dn(); if (redraw) setTimeout(redraw, ms + 30); }
    return _dn() - BEATS[key] >= ms;
  }
  // The overall board between games. After the first game it starts from the standings before this game and
  // slides everyone to their new place; otherwise (and at the end) rows start hidden and appear from last place up.
  function tvOverallHTML(key) {
    var rows = BOARD.standings(PL, SC, {}), n = rows.length;
    if (NS.mode !== 'end') {
      var prev = BOARD.standings(PL, scoresBefore(NS.run, NS.key), {});
      if (BOARD.hasStandings(prev)) return tvReorderHTML(key, prev, rows, overallDelta(), sched);
    }
    if (!BEATS[key]) BEATS[key] = _dn();
    var hid, fresh = true;
    if (NS.mode === 'end' && (RV.on || RV.all)) hid = BOARD.hiddenCount(n, RV);
    else {
      var ms = _dn() - BEATS[key], shown = BOARD.autoShown(n, ms);
      hid = n - shown;
      if (shown < n) setTimeout(sched, 120);
      fresh = ms < BOARD.autoDuration(n) + 900;
    }
    // the row that just appeared slides in; once everyone is shown nothing animates on later redraws
    var just = fresh && hid < n && rows[hid] ? rows[hid].id : null;
    return tvBoardHTML(rows, { hidden: hid, just: just, delta: NS.mode !== 'end' ? overallDelta() : {} });
  }
  // +N on the overall board: this game's tickets, plus a Double or Safe bet on this game that paid out
  function overallDelta() {
    var delta = {}, g = (SC.games && SC.games[NS.run]) || {}, wg = wagerGains(NS.key);
    for (var id in g) if (g[id]) delta[id] = g[id];
    for (var w in wg) if (wg[w]) delta[w] = (delta[w] || 0) + wg[w];
    return delta;
  }
  // night/scores without the game that just ended (and any wager it settled)
  function scoresBefore(run, key) {
    var G = {}, src = SC.games || {}, R = SC.runs || {};
    for (var r in src) if (r !== run && !(R[r] && R[r].wager && R[r].wager.target === key)) G[r] = src[r];
    return { games: G, runs: R, adj: SC.adj || {} };
  }

  // this phone's player goes on Your rooms (start page), with the room's host code to spot a reused room code
  function recordMe() {
    if (isTV || PT || !window.HOBRooms) return;
    var me = PL.find(function (p) { return p.id === myId && !p.bot; });
    if (me) HOBRooms.remember(ROOM, { pid: myId, name: me.name, fp: HPIN });
  }

  /* ---------- players ---------- */
  function newDeviceId() {
    myId = 'p' + Math.random().toString(36).slice(2, 10) + _dn().toString(36);
    try { localStorage.setItem('mp-id', myId); sessionStorage.removeItem('hob-me-' + ROOM); } catch (e) { }
  }
  function joinPlayer(name) {
    // this device may still hold the id of a guest-list entry it gave back (Leave, the host, a reset):
    // typing a new name must not overwrite that entry, so take a fresh id first
    if (ROSTER.some(function (p) { return p.id === myId; })) newDeviceId();
    return db.doc('players/' + myId).set({ name: name, joinedAt: now() });
  }
  // On the guest list = added in the booth (addedAt). Anyone else typed their own name in on a phone.
  function onList(p) { return !!(p && p.addedAt); }
  /* Leaving (a guest's own "Not you?" on the phone, or the host releasing a claim): a guest-list
     name goes back on the list with its tickets kept, so the right person can tap it again. A name
     typed in on a phone is removed with its photo. The phone then starts over with a fresh id. */
  function releaseClaim(id) { return db.doc('players/' + id).update({ expected: true, joinedAt: null }); }
  function dropPlayer(id) {
    return db.doc('players/' + id).delete().then(function () { return PH[id] ? db.doc('photos/' + id).delete() : null; });
  }
  function leaveRoom() {
    var me = PL.find(function (p) { return p.id === myId; }); if (!me) return;
    (onList(me) ? releaseClaim(me.id) : dropPlayer(me.id)).then(function () {
      newDeviceId(); try { localStorage.removeItem('mp-name'); } catch (e) { }
      location.reload();
    }, function () { flash('Could not leave. Check your connection and try again.'); });
  }
  /* Host fix for a guest who typed their name in instead of tapping it on the list: the typed-in
     player becomes the guest-list entry. Tickets add up, a booth photo moves over if the entry has
     none, and moved/{old id} tells the guest's phone to carry on as the list entry. */
  function mergeInto(fromId, toId) {
    var from = PL.find(function (p) { return p.id === fromId; }), to = ROSTER.find(function (p) { return p.id === toId; });
    if (!from || !to) { flash('That guest is no longer on the list.'); return; }
    var G = {}, adj = Object.assign({}, SC.adj || {}), g = SC.games || {};
    for (var r in g) {
      var m = Object.assign({}, g[r] || {});
      if (m[fromId]) { m[toId] = (m[toId] || 0) + m[fromId]; }
      delete m[fromId]; G[r] = m;
    }
    if (adj[fromId]) adj[toId] = (adj[toId] || 0) + adj[fromId];
    delete adj[fromId];
    SC = Object.assign({}, SC, { games: G, adj: adj }); writeScores();
    var pf = PH[fromId], pt = PH[toId];
    enq(function () { return db.doc('moved/' + fromId).set({ to: toId, at: now() }); });
    if (pf && (!pt || (pf.kind === 'booth' && pt.kind !== 'booth'))) enq(function () { return db.doc('photos/' + toId).set(pf); });
    if (pf) enq(function () { return db.doc('photos/' + fromId).delete(); });
    enq(function () { return db.doc('players/' + toId).update({ expected: null, joinedAt: from.joinedAt || now() }); });
    enq(function () { return db.doc('players/' + fromId).delete(); });
    flash(from.name + ' is now ' + to.name + ' from the guest list.');
    sched();
  }
  // Guests on the host's guest list (booth.html) are players marked expected until they claim
  // their name on a phone. Claiming makes this device use that player's id, then reloads.
  function claimGuest(id) {
    return db.doc('players/' + id).get().then(function (s) {
      var d = s.exists ? s.data() : null;
      if (!d || !d.expected) { flash('Someone already took that name. Ask the host.'); return; }
      return db.doc('players/' + id).update({ expected: null, joinedAt: now() }).then(function () {
        try { localStorage.setItem('mp-id', id); localStorage.setItem('mp-name', d.name || ''); sessionStorage.removeItem('hob-me-' + ROOM); } catch (e) { }
        location.reload();
        return true;
      });
    }).catch(function () { flash('Could not join. Check your connection and try again.'); });
  }
  function removePlayer(id) { enq(function () { return dropPlayer(id); }); }
  function addBots(n) {
    var names = shuffle(['Mina', 'Joon', 'Haru', 'Priya', 'Dev', 'Noor', 'Tess', 'Kofi', 'Lena', 'Omar', 'Yuki', 'Ravi', 'Ines', 'Theo', 'Zara', 'Milo', 'Anya', 'Bruno', 'Cleo', 'Dax']), base = _dn();
    enq(function () {
      var p = Promise.resolve();
      for (var i = 0; i < n; i++) (function (i) {
        p = p.then(function () { return db.doc('players/bot-' + base + '-' + i).set({ name: names[i % names.length] + (i >= names.length ? ' ' + (Math.floor(i / names.length) + 1) : ''), bot: true, mem: +(0.3 + Math.random() * 0.55).toFixed(2), joinedAt: base + i }); });
      })(i);
      return p;
    });
  }
  function clearBots() {
    var bots = PL.filter(function (p) { return p.bot; });
    enq(function () { var p = Promise.resolve(); bots.forEach(function (b) { p = p.then(function () { return db.doc('players/' + b.id).delete(); }); }); return p; });
  }

  /* ---------- running a game ---------- */
  function syncRun() {
    var it = NS.mode === 'play' && NS.run ? itemByKey(NS.key) : null;
    var want = it && it.type === 'game' && NS.phase === 'running' && HOB.games[it.game] ? NS.run : null;
    if (RUN && RUN.run !== want) destroyRun();
    if (want && !RUN) mountRun(it);
  }
  function mountRun(it) {
    var reg = HOB.games[it.game];
    var store = db.scope('games/' + NS.run);
    var pEl = document.createElement('div'), hEl = isHost ? document.createElement('div') : null, tEl = isTV ? document.createElement('div') : null;
    // on the TV the player container stays detached: the game may render into it, but nobody sees it
    if (tEl) $('#tv-game').replaceChildren(tEl); else $('#game-player').replaceChildren(pEl);
    $('#game-host').replaceChildren.apply($('#game-host'), hEl ? [hEl] : []);
    var run = NS.run, key = it.key, title = it.title || reg.name;
    RUN = { run: run, key: key, store: store, inst: null, settingsCbs: [], playerCbs: [], totalsCbs: [], timers: [], sjson: JSON.stringify(it.settings || {}) };
    var ctx = {
      code: ROOM, myId: myId, isHost: isHost, isTV: isTV, leads: leads, db: store, hostEl: hEl, playerEl: pEl, tvEl: tEl, currency: CURRENCY, run: run,
      now: now, esc: esc, flash: flash, enqueue: enq,
      setSettings: function (patch) { if (isHost) editPlan(function (p) { var x = p.items.find(function (i) { return i.key === key; }); if (x) { x.settings = Object.assign(x.settings || {}, patch); } }); },
      settings: function () { var cur = itemByKey(key); return settingsOf(cur || it); },
      onSettings: function (cb) { RUN && RUN.settingsCbs.push(cb); },
      players: function () { return PL; },
      onPlayers: function (cb) { RUN && RUN.playerCbs.push(cb); },
      totals: totals,
      face: face,
      gameScores: function () { return (SC.games && SC.games[run]) || {}; },
      tvStandings: tvGameBoard,
      tvAfter: tvAfter,
      standingsCard: gameStandingsCard,
      onTotals: function (cb) { RUN && RUN.totalsCbs.push(cb); },
      setScores: function (map) { if (isHost && NS.run === run) setGameScores(run, title, map, key); },
      finish: function () { if (isHost) endGame(); },
      nextGame: function () { return nextGameAfter(key); },
      setWager: function (w) { if (isHost && NS.run === run) setWager(run, w ? Object.assign({ game: it.game }, w) : null); },
      interval: function (fn, ms) { var t = setInterval(fn, ms); RUN && RUN.timers.push(t); return t; }
    };
    try { RUN.inst = reg.create(ctx) || {}; } catch (e) { console.error(e); flash('This game failed to start: ' + e.message); }
    sched();
  }
  function destroyRun() {
    if (!RUN) return;
    try { RUN.inst && RUN.inst.destroy && RUN.inst.destroy(); } catch (e) { console.error(e); }
    RUN.timers.forEach(clearInterval);
    RUN.store.destroy();
    $('#game-player').replaceChildren(); $('#game-host').replaceChildren(); $('#tv-game').replaceChildren();
    RUN = null;
  }

  /* ---------- player screens ---------- */
  var SCREENS = ['join', 'lobby', 'intro', 'between', 'story', 'end'];
  function showScreen(w) {
    SCREENS.forEach(function (s) { $('#pv-' + s).hidden = s !== w; });
    $('#game-player').hidden = w !== 'game';
  }
  // Join screen. Guests on the list pick their own player card (photo, name underneath); typing a
  // name is the quiet fallback for people not on the list, folded behind "Not on the list?".
  // With nobody on the list, the name field is the whole screen and its button is the main one.
  var joinOpen = false;
  function renderJoin() {
    var el = $('#pv-join');
    if (!el.dataset.built) {
      el.dataset.built = '1';
      el.innerHTML = '<div id="join-roster"></div>' +
        '<button type="button" class="join-more" id="join-more" aria-expanded="false" aria-controls="join-form" hidden>Not on the list? <u>Add your name</u></button>' +
        '<div class="card" id="join-form"><h2 id="join-h">Take a seat</h2><p id="join-p">Pick the name the group will see on the scoreboard.</p><label for="nm">Your name</label>' +
        '<div class="join-row"><input id="nm" type="text" maxlength="20" value="' + esc(myName) + '" autocomplete="off" autocapitalize="words"><button class="btn" id="joinbtn">Join the night</button></div></div>';
      var go = function () {
        var v = ($('#nm').value.trim() || 'Guest').slice(0, 20);
        try { localStorage.setItem('mp-name', v); } catch (e) { }
        $('#joinbtn').disabled = true;
        joinPlayer(v).catch(function () { $('#joinbtn').disabled = false; flash('Could not join. Check your connection and try again.'); });
      };
      $('#joinbtn').onclick = go;
      $('#nm').onkeydown = function (e) { if (e.key === 'Enter') go(); };
      $('#join-more').onclick = function () {
        joinOpen = !joinOpen; renderJoin();
        if (joinOpen) { try { $('#nm').focus(); $('#join-form').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { } }
      };
      $('#join-roster').addEventListener('click', function (e) {
        var b = e.target.closest('[data-claim]'), grid = $('#join-roster .claim');
        if (!b || b.disabled || (grid && grid.classList.contains('busy'))) return;
        b.disabled = true; b.classList.add('picked'); if (grid) grid.classList.add('busy');
        Promise.resolve(claimGuest(b.dataset.claim)).then(function (ok) {
          if (ok) return;
          b.disabled = false; b.classList.remove('picked'); if (grid) grid.classList.remove('busy');
        });
      });
    }
    var list = ROSTER.slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
    var html = list.length ? '<div class="card join-cards"><h2>Find your name</h2><p>Tap your card to join. Your photo goes up on the TV.</p><div class="claim">' +
      list.map(function (p) {
        return '<button type="button" class="pcard" data-claim="' + esc(p.id) + '" aria-label="Join as ' + esc(p.name) + '">' +
          '<span class="pc-pic">' + face(p, 'tile') + '<span class="pc-go">Joining</span></span><span class="pc-nm">' + esc(p.name) + '</span></button>';
      }).join('') + '</div></div>' : '';
    if ($('#join-roster').dataset.html !== html) { $('#join-roster').innerHTML = html; $('#join-roster').dataset.html = html; }
    var quiet = !!list.length, open = !quiet || joinOpen;
    $('#join-more').hidden = !quiet;
    $('#join-more').setAttribute('aria-expanded', String(quiet && joinOpen));
    $('#join-form').hidden = !open;
    $('#join-form').classList.toggle('quiet', quiet);
    $('#joinbtn').className = quiet ? 'btn ghost' : 'btn block';
    $('#joinbtn').textContent = quiet ? 'Join' : 'Join the night';
    $('#join-h').textContent = quiet ? 'Add your name' : 'Take a seat';
    $('#join-p').textContent = quiet ? 'Only if your card is not above. This is the name the group sees on the scoreboard.' : 'Pick the name the group will see on the scoreboard.';
  }
  function renderPlayer() {
    var me = PL.find(function (p) { return p.id === myId; });
    if (!me) { $('#pv-head').innerHTML = ''; $('#pv-head').dataset.html = ''; renderJoin(); showScreen('join'); return; }
    $('#pv-join').dataset.built = '';
    var leaving = leaveArm, pts = total(myId);
    var hh = '<div class="row pv-top"><b class="me-who">' + face(me) + esc(me.name) + '</b><span class="row" style="gap:6px"><span class="chip">' + pts + ' ' + CURRENCY + '</span>' +
      (leaving ? '' : '<button class="btn ghost sm" data-pact="leave" aria-label="Not you? Leave or pick a different name">Not you?</button>') + '</span></div>' +
      (leaving ? '<div class="card leave-card"><h2>Not ' + esc(me.name) + '?</h2><p>' +
        (onList(me) ? 'Leave and ' + esc(me.name) + ' goes back on the name list' + (pts ? ' with its ' + pts + ' ' + CURRENCY : '') + '. Then tap your own name.'
          : 'Leave and ' + esc(me.name) + ' is taken off the scoreboard' + (pts ? ', with its ' + pts + ' ' + CURRENCY : '') + '. Then tap your name on the list, or type it in again.') +
        '</p><div class="row"><button class="btn" data-pact="leave-go">Leave</button><button class="btn ghost" data-pact="leave-no">Stay</button></div></div>' : '');
    if ($('#pv-head').dataset.html !== hh) { $('#pv-head').innerHTML = hh; $('#pv-head').dataset.html = hh; }
    var which = 'lobby', it = curItem();
    if (NS.mode === 'end') which = 'end';
    else if (it && it.type === 'story') which = 'story';
    else if (it && it.type === 'game') which = NS.phase === 'intro' ? 'intro' : NS.phase === 'running' && RUN ? 'game' : 'between';
    if (which === 'lobby') {
      $('#pv-lobby').innerHTML = '<div class="card"><h2>You\'re in</h2><p>Waiting for the host to start the night. Keep this screen open.</p><div class="names faces">' + PL.map(function (p) { return '<span>' + face(p) + esc(p.name) + '</span>'; }).join('') + '</div></div>';
    } else if (which === 'intro') {
      var steps = NAR ? NAR.phoneSteps(it.game) : [], ih = '<div class="card nar-phone"><div class="h3" style="margin-top:0">How to play</div><h2>' + esc(it.title) + '</h2>' +
        (steps.length ? '<ol>' + steps.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol>' : '') +
        '<div class="h3">How you score</div>' + scoreTable(introFacts(it).rows, 'nar-score') + '<p class="hint">Watch the TV. The game starts soon.</p></div>';
      if ($('#pv-intro').dataset.html !== ih) { $('#pv-intro').innerHTML = ih; $('#pv-intro').dataset.html = ih; }
    } else if (which === 'between') {
      var map = (SC.games && SC.games[NS.run]) || {};
      var wg = wagerGains(it.key), wh = '';
      if (wg[myId] != null || Object.keys(wg).length) wh = '<div class="card"><div class="h3" style="margin-top:0">Double or Safe</div><div class="res"><span class="pts' + ((wg[myId] || 0) < 0 ? ' neg' : '') + '">' + ((wg[myId] || 0) > 0 ? '+' : '') + (wg[myId] || 0) + ' ' + CURRENCY + '</span><span>from your bet on ' + esc(it.title) + '</span></div></div>';
      $('#pv-between').innerHTML = wh + '<div class="card"><div class="h3" style="margin-top:0">' + (isChoice(it) ? 'Choice complete' : 'Game complete') + '</div><h2>' + esc(it.title) + '</h2>' + standingsHTML(map, 0, myId) + '</div><div class="card"><h2>Overall</h2>' + standingsHTML(null, 0, myId) + '</div>';
    } else if (which === 'story') {
      $('#pv-story').innerHTML = '<div class="card story"><div class="h3" style="margin-top:0">Interlude</div><h2>' + esc(it.title) + '</h2><p class="pre">' + esc(it.text || '') + '</p></div>';
    } else if (which === 'end') {
      $('#pv-end').innerHTML = guestKeepsakesHTML() + '<div class="card"><h2>Final standings</h2><p>' + CURRENCY + ' earned across the night.</p>' + standingsHTML(null, 0, myId) +
        '</div>';
    }
    showScreen(which);
  }

  /* ---------- host screens ---------- */
  function renderNight() {
    var it = curItem(), status = '', btns = '', its = items();
    var enabled = its.filter(function (x) { return x.enabled !== false; }).length;
    if (NS.mode === 'lobby') {
      status = 'Lobby';
      btns = '<button class="btn" data-act="start-night"' + (enabled ? '' : ' disabled') + '>Start the night</button>';
    } else if (NS.mode === 'end') {
      status = 'Night complete';
      var nP = PL.length, sh = Math.min(RV.shown || 0, nP);
      btns = '<div style="flex-basis:100%"><div class="h3" style="margin-top:0">Final reveal on the TV</div><p class="hint" style="margin:0 0 8px">' +
        (RV.on ? 'Revealed ' + sh + ' of ' + nP + '. ' + (sh >= nP ? 'Everyone is shown.' : 'Next up: place ' + (nP - sh) + ' from the top.') : 'The TV shows the final standings. Hide them all, then reveal one place at a time from last to first.') + '</p></div>' +
        '<button class="btn" data-act="rv-start">Hide all</button><button class="btn" data-act="rv-next"' + (!RV.on || sh >= nP ? ' disabled' : '') + '>Reveal next</button><button class="btn ghost" data-act="rv-end">Show all</button>' +
        '<button class="btn ghost" data-act="back-lobby">Back to lobby, keep players</button>' + keepsakesHTML();
    } else {
      var nk = nextKey(NS.key), nt = nk ? itemByKey(nk).title : null;
      var nextLabel = nk ? 'Next: ' + esc(nt) : 'End the night';
      if (it && it.type === 'game' && NS.phase === 'intro') {
        status = esc(it.title) + ' · narrated intro';
        btns = '<div class="nar-ctl" role="group" aria-label="Intro slides"><button class="btn ghost" data-act="intro-step" data-step="-1" title="Previous slide (←)">◀ Previous</button><button class="btn ghost" data-act="intro-step" data-step="0" title="Replay this slide (R)">↻ Replay slide</button><button class="btn ghost" data-act="intro-step" data-step="1" title="Next slide (→)">Next ▶</button><button class="btn ghost" data-act="intro-step" data-step="end" title="Skip to the summary (End)">Skip to summary</button></div>' +
          '<button class="btn" data-act="intro-start">Start the game</button><button class="btn ghost" data-act="intro-replay">Replay intro</button><button class="btn ghost" data-act="next">Skip game. ' + nextLabel + '</button>';
        var ls = introLines(it);
        btns += '<details class="nar-lines"' + (narOpen ? ' open' : '') + '><summary>Intro lines · play from any line</summary><ol>' + ls.map(function (L, i) {
          return '<li><button class="btn ghost sm" data-act="intro-from" data-i="' + i + '" aria-label="Play from line ' + (i + 1) + '">▶</button><span>' + esc(L.text) + '</span></li>';
        }).join('') + '</ol><p class="hint">The TV plays the intro. Recordings, voice and a preview of every line (admin passcode): <a href="narrator.html?room=' + encodeURIComponent(ROOM) + '" target="_blank" rel="noopener">narrator page</a>.</p></details>';
      } else if (it && it.type === 'game' && NS.phase === 'running') {
        status = esc(it.title) + ' · in progress';
        btns = '<button class="btn ghost" data-act="end-game">End this ' + (isChoice(it) ? 'choice' : 'game') + ' now</button><button class="btn ghost" data-act="next">Skip. ' + nextLabel + '</button>';
      } else {
        status = it ? esc(it.title) + (it.type === 'story' ? ' · story card' : ' · finished') : 'Between items';
        btns = '<button class="btn" data-act="next">' + nextLabel + '</button>';
      }
    }
    var list = its.map(function (i) {
      var cur = NS.mode === 'play' && NS.key === i.key;
      return '<li><div><div class="who">' + esc(i.title) + '<span class="tag">' + tagOf(i) + '</span>' + (i.enabled === false ? '<span class="tag">OFF</span>' : '') + (cur ? '<span class="tag">NOW</span>' : '') + '</div></div><div class="adj">' + (cur ? '' : jumpBtn(i)) + '</div></li>';
    }).join('');
    var lead = leads(), lh = '<div class="leadline' + (lead ? '' : ' other') + '">' + (lead ? '<span>Timers run on this screen.</span>' :
      '<span>Timers run on the other host screen' + (LEASE && LEASE.dev ? ' (' + esc(LEASE.dev) + ')' : '') + '.</span><button class="btn ghost sm" data-act="take-lead">Run timers here</button>') + '</div>';
    $('#h-night').innerHTML = '<div class="timerhead"><span class="lab">' + status + '</span></div>' + lh + '<div class="stat" style="margin:8px 0 14px"><div><b>' + PL.length + '</b> <span>at the table</span></div><div><b>' + enabled + '</b> <span>items on tonight</span></div></div><div class="row">' + btns + '</div>' +
      recoveryHTML(it) +
      (its.length ? '<div class="h3">Lineup. Tap Run now to change course.</div><ul class="plist">' + list + '</ul>' : '');
    $('#game-host').hidden = !(RUN && isHost && NS.phase === 'running');
  }

  /* Keepsakes (core/export.js): the final standings poster and player cards as JPEG, PDF or print. */
  function keepsakesHTML() {
    if (!window.HOBExport) return '';
    return '<div style="flex-basis:100%"><div class="h3">Keepsakes</div><p class="hint" style="margin:0 0 8px">Save the final standings and a player card for each guest as images or a PDF, or print them. On an iPhone or iPad, Save image goes to Photos. Single cards are on the Players tab.</p></div>' +
      '<button class="btn" data-ex="standings">Final standings</button><button class="btn" data-ex="cards">All player cards</button>';
  }
  // Guest phone at the end of the night: their own card (three styles, picked on the sheet) and the shared poster.
  function guestKeepsakesHTML() {
    if (!window.HOBExport) return '';
    var mine = myId && PL.some(function (p) { return p.id === myId; });
    return '<div class="card keep"><h2>Keepsakes</h2><p class="hint" style="margin:0 0 10px">Save your player card (with or without your rank) or just your photo, and the final standings as an image or a PDF.</p><div class="row">' +
      (mine ? '<button class="btn" data-ex="card" data-id="' + esc(myId) + '">My player card</button>' : '') +
      '<button class="btn' + (mine ? ' ghost' : '') + '" data-ex="standings">Final standings</button></div></div>';
  }
  function exportData() {
    return { rows: BOARD.standings(PL, SC, {}), photo: function (id) { var ph = PH[id]; return ph && ph.url; }, room: ROOM, currency: CURRENCY };
  }
  function onExportClick(e) {
    var b = e.target.closest('[data-ex]'); if (!b || !window.HOBExport || b.closest('#export')) return;
    HOBExport.open(b.dataset.ex, exportData(), b.dataset.id);
  }

  function fieldHTML(it, f, v) {
    var id = 'f-' + it.key + '-' + f.key;
    if (f.type === 'textarea') return '<div class="wide"><label for="' + id + '">' + esc(f.label) + '</label><textarea id="' + id + '" data-item="' + esc(it.key) + '" data-field="' + esc(f.key) + '" data-type="textarea"' + (f.placeholder ? ' placeholder="' + esc(f.placeholder) + '"' : '') + '>' + esc(v) + '</textarea>' + (f.hint ? '<p class="hint">' + esc(f.hint) + '</p>' : '') + '</div>';
    if (f.type === 'select') return '<div class="wide"><label for="' + id + '">' + esc(f.label) + '</label><select id="' + id + '" data-item="' + esc(it.key) + '" data-field="' + esc(f.key) + '" data-type="select">' +
      (f.options || []).map(function (o) { return '<option value="' + esc(o.v) + '"' + (String(v) === String(o.v) ? ' selected' : '') + '>' + esc(o.label) + '</option>'; }).join('') + '</select>' + (f.hint ? '<p class="hint">' + esc(f.hint) + '</p>' : '') + '</div>';
    // players: tap guests (guest list and joined) to pick up to f.max; saved as comma-separated ids
    if (f.type === 'players') {
      var picked = String(v || '').split(',').filter(Boolean), all = PL.concat(ROSTER).filter(function (p) { return !p.bot || picked.indexOf(p.id) >= 0; });
      all.sort(function (a, b) { return String(a.name || '').localeCompare(String(b.name || '')); });
      return '<div class="wide"><label>' + esc(f.label) + (f.max ? ' <span class="hint">(' + picked.filter(function (id) { return all.some(function (p) { return p.id === id; }); }).length + ' of ' + f.max + ')</span>' : '') + '</label><div class="row" style="margin-top:6px">' +
        (all.map(function (p) { var on = picked.indexOf(p.id) >= 0; return '<button class="btn sm' + (on ? '' : ' ghost') + '" data-act="pick-player" data-item="' + esc(it.key) + '" data-field="' + esc(f.key) + '" data-id="' + esc(p.id) + '" data-max="' + (f.max || 0) + '" aria-pressed="' + on + '">' + (on ? '★ ' : '') + esc(p.name || 'Guest') + '</button>'; }).join('') || '<span class="hint">Add guests on the guest list first.</span>') +
        '</div>' + (f.hint ? '<p class="hint">' + esc(f.hint) + '</p>' : '') + '</div>';
    }
    if (f.type === 'checkbox') return '<label class="check wide"><input type="checkbox" id="' + id + '" data-item="' + esc(it.key) + '" data-field="' + esc(f.key) + '"' + (v ? ' checked' : '') + '> ' + esc(f.label) + '</label>';
    var pre = (f.presets || []).map(function (n) { return '<button class="btn sm' + (+v === n ? '' : ' ghost') + '" data-act="preset" data-item="' + esc(it.key) + '" data-field="' + esc(f.key) + '" data-v="' + n + '">' + n + '</button>'; }).join('');
    return '<div class="' + (f.type === 'text' ? 'wide' : '') + '"><label for="' + id + '">' + esc(f.label) + '</label><input id="' + id + '" type="' + (f.type === 'number' ? 'number' : 'text') + '"' + (f.min != null ? ' min="' + f.min + '"' : '') + (f.max != null ? ' max="' + f.max + '"' : '') + ' value="' + esc(v) + '" data-item="' + esc(it.key) + '" data-field="' + esc(f.key) + '" data-type="' + f.type + '">' + (pre ? '<div class="row" style="margin-top:6px">' + pre + '</div>' : '') + '</div>';
  }
  function renderLineup() {
    var el = $('#sub-lineup'), ae = document.activeElement;
    if (ae && el.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return;
    var its = items(), n = its.length;
    var html = '<div class="card"><h2>Tonight\'s lineup</h2><p>Order, switch on or off, and set up each item. Changes apply to the next run, and live to a game already running.</p>';
    html += its.map(function (it, i) {
      var off = it.enabled === false, reg = HOB.games[it.game], body = '';
      if (it.type === 'game') {
        var vals = settingsOf(it);
        body = reg && reg.settings ? '<details data-key="' + esc(it.key) + '"' + (OPEN.has(it.key) ? ' open' : '') + '><summary>Settings</summary><div class="fields" style="margin-top:10px">' + reg.settings.map(function (f) { return fieldHTML(it, f, vals[f.key]); }).join('') + '</div></details>' : '';
        if (!reg) body = '<p class="hint">This game is not installed in this build.</p>';
      } else {
        body = '<textarea id="t-' + esc(it.key) + '" data-item="' + esc(it.key) + '" data-field="text" data-core="1" placeholder="What the room reads on screen">' + esc(it.text || '') + '</textarea>';
      }
      return '<div class="itm' + (off ? ' off' : '') + '"><div class="head"><input type="text" maxlength="40" value="' + esc(it.title) + '" data-item="' + esc(it.key) + '" data-field="title" data-core="1" aria-label="Title"><span class="tag">' + tagOf(it) + '</span></div>' +
        '<div class="row" style="margin-top:8px"><label class="check" style="margin:0"><input type="checkbox" data-act="toggle" data-key="' + esc(it.key) + '"' + (off ? '' : ' checked') + '> On tonight</label>' +
        (it.type === 'game' && NAR && NAR.has(it.game) ? '<label class="check" style="margin:0"><input type="checkbox" data-act="toggle-intro" data-key="' + esc(it.key) + '"' + (it.intro === false ? '' : ' checked') + '> Narrated intro</label>' : '') + '<span style="flex:1"></span>' +
        '<button class="btn ghost sm" data-act="up" data-key="' + esc(it.key) + '"' + (i === 0 ? ' disabled' : '') + ' aria-label="Move up">↑</button><button class="btn ghost sm" data-act="down" data-key="' + esc(it.key) + '"' + (i === n - 1 ? ' disabled' : '') + ' aria-label="Move down">↓</button><button class="btn ghost sm" data-act="del" data-key="' + esc(it.key) + '" aria-label="Remove">✕</button></div>' + body + '</div>';
    }).join('') || '<p class="hint">Nothing in the lineup yet.</p>';
    var opts = Object.keys(HOB.games).filter(function (id) { return !HOB.games[id].interlude; }).map(function (id) { return '<option value="' + esc(id) + '">' + esc(HOB.games[id].name) + '</option>'; }).join('');
    html += '<div class="row" style="margin-top:12px"><select id="add-game" aria-label="Game to add">' + opts + '</select><button class="btn sm" data-act="add-game">Add game</button><button class="btn sm ghost" data-act="add-story">Add story card</button>' +
      (HOB.games.choice ? '<button class="btn sm ghost" data-act="add-choice">Add choice interlude</button>' : '') + '</div><p class="hint">A choice interlude goes between games: every guest secretly picks one of two options and the TV reveals the split. Move it into place with the arrows.</p></div>';
    el.innerHTML = html;
  }

  function renderPlayers() {
    var ul = $('#pl-list'); if (!ul) return;
    var on = function (act, id) { return ARM && ARM.id === act + '|' + id && _dn() < ARM.until; };
    var guests = ROSTER.slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
    var html = standingsList(null).map(function (p) {
      var fix = '';
      if (!p.bot && onList(p)) {
        fix = '<button class="btn sm' + (on('release', p.id) ? '' : ' ghost') + '" data-act="release" data-key="' + esc(p.id) + '" data-confirm="1">' + (on('release', p.id) ? 'Tap again: put back on the list' : 'Put back on the list') + '</button>';
      } else if (!p.bot && guests.length) {
        fix = '<select data-merge="' + esc(p.id) + '" aria-label="Guest-list name for ' + esc(p.name) + '"><option value="">Same person as…</option>' +
          guests.map(function (g) { return '<option value="' + esc(g.id) + '">' + esc(g.name) + '</option>'; }).join('') + '</select>' +
          '<button class="btn sm' + (on('merge', p.id) ? '' : ' ghost') + '" data-act="merge" data-key="' + esc(p.id) + '" data-confirm="1">' + (on('merge', p.id) ? 'Tap again: merge' : 'Merge') + '</button>';
      }
      return '<li><div class="who-row">' + face(p) + '<div><div class="who">' + esc(p.name) + (p.bot ? '<span class="tag">BOT</span>' : onList(p) ? '' : '<span class="tag">TYPED IN</span>') + '</div><div class="meta">' + p.pts + ' ' + CURRENCY + '</div></div></div><div class="adj">' +
        [-5, -1, 1, 5].map(function (d) { return '<button class="btn ghost sm" data-act="adj" data-id="' + esc(p.id) + '" data-d="' + d + '" aria-label="' + (d < 0 ? 'Minus ' + (-d) : 'Plus ' + d) + '">' + (d < 0 ? '−' + (-d) : '+' + d) + '</button>'; }).join('') +
        (window.HOBExport ? '<button class="btn ghost sm" data-ex="card" data-id="' + esc(p.id) + '" aria-label="Player card for ' + esc(p.name) + '">Card</button>' : '') +
        '<button class="btn sm' + (on('rm', p.id) ? '' : ' ghost') + '" data-act="rm" data-key="' + esc(p.id) + '" data-confirm="1" aria-label="Remove player">' + (on('rm', p.id) ? 'Tap again: remove' : '✕') + '</button></div>' +
        (fix ? '<div class="row pl-fix">' + fix + '</div>' : '') + '</li>';
    }).join('') || '<li><span class="hint">Nobody has joined yet. Add test bots to rehearse.</span></li>';
    if (guests.length) html += '<li class="pl-waiting"><div><div class="h3" style="margin-top:0">Still on the guest list</div><div class="meta">' + guests.map(function (g) { return esc(g.name); }).join(', ') + '</div></div></li>';
    if (ul.dataset.html === html) return;
    // keep a half-picked merge name across redraws
    var keep = {}; ul.querySelectorAll('select[data-merge]').forEach(function (x) { keep[x.dataset.merge] = x.value; });
    ul.innerHTML = html; ul.dataset.html = html;
    ul.querySelectorAll('select[data-merge]').forEach(function (x) { if (keep[x.dataset.merge]) x.value = keep[x.dataset.merge]; });
  }
  function buildPlayersTab() {
    $('#sub-players').innerHTML = '<div class="card"><h2>Players</h2><div class="row" style="margin-bottom:8px"><input id="botn" type="number" min="1" max="20" value="12" style="width:84px" aria-label="Number of test bots"><button class="btn ghost sm" data-act="addbots">Add test bots</button><button class="btn ghost sm" data-act="clearbots">Remove bots</button></div><p class="hint">Bots take part in games so you can rehearse scoring with a full table.</p><p class="hint">Someone on the wrong name? <b>Put back on the list</b> frees a guest-list name so the right person can tap it. A guest who typed their name in instead of tapping it shows as TYPED IN: pick their name under <b>Same person as</b> and merge, and their phone and tickets move over. Guests can also tap <b>Not you?</b> on their own phone.</p>' +
      (window.HOBExport ? '<div class="row" style="margin-bottom:8px"><button class="btn ghost sm" data-ex="standings">Standings image or PDF</button><button class="btn ghost sm" data-ex="cards">All player cards</button></div>' : '') + '<ul class="plist" id="pl-list"></ul><div class="row" style="margin-top:14px"><button class="btn ghost sm" data-act="reset-night" id="resetbtn">Reset the night and all scores</button></div></div>' +
      '<div class="card"><h2>Get ready for the party</h2><p>Use this after a practice run. It keeps the lineup, game settings, questions, guest list, photos and host code. It clears all scores and game progress, puts every guest-list name back to not joined so guests can tap it on their own phone, and removes test bots and anyone who joined without being on the guest list.</p><div class="row"><button class="btn sm" data-act="party-reset" id="partybtn">Get ready for the party</button></div></div><div class="card danger" id="danger"></div>';
    renderDanger();
  }

  /* ---------- invites ---------- */
  function joinUrl() { return location.origin + location.pathname + '?room=' + ROOM; }
  function tvUrl() { return joinUrl() + '&tv=1'; }
  function hostUrl() { return joinUrl() + '&host=' + (HPIN || ''); }
  function qrDataUrl(size, url) { var qr = qrcode(0, 'M'); qr.addData(url || joinUrl()); qr.make(); return qr.createDataURL(size, 2); }
  var pinShown = false;
  function hostCard() {
    if (!HPIN) return '<div class="card"><h2>Host from another device</h2><p class="hint">Setting up the host code…</p></div>';
    var img = ''; if (pinShown) try { img = qrDataUrl(5, hostUrl()); } catch (e) { }
    return '<div class="card" id="host-access"><h2>Host from another device</h2><p>Run the night from your phone while the iPad shows the TV, or from both. On the other device, open the start page, tap <b>Host an existing room</b> and enter room <b>' + esc(ROOM) + '</b> with this host code. Or scan the QR code with that device.</p>' +
      (pinShown ? '<div class="invite"><div class="qr">' + (img ? '<img src="' + img + '" alt="QR code to host this room">' : '') + '</div><div><div class="h3" style="margin-top:0">Host code</div><div class="code" id="host-pin">' + esc(HPIN) + '</div><div class="row"><button class="btn sm" data-act="copy-host">Copy host link</button><button class="btn sm ghost" data-act="show-pin">Hide</button></div></div></div>' :
        '<div class="row"><button class="btn sm" data-act="show-pin">Show host code</button></div>') +
      '<p class="hint">Keep the code off the TV: anyone with it can run the night. Every host screen can use every button. One of them keeps the game timers. The Run tab says which one, and another screen takes over on its own if that one locks or closes.</p></div>';
  }
  function renderInvite() {
    var img = ''; try { img = qrDataUrl(6); } catch (e) { }
    $('#sub-invite').innerHTML = '<div class="card"><h2>Invite players</h2><div class="invite"><div class="qr">' + (img ? '<img src="' + img + '" alt="QR code to join">' : '') + '</div><div><div class="h3" style="margin-top:0">Room code</div><div class="code">' + esc(ROOM) + '</div><p class="hint" style="word-break:break-all">' + esc(joinUrl()) + '</p><div class="row"><button class="btn sm" data-act="copy">Copy link</button><button class="btn sm ghost" data-act="present">Show QR on screen</button><a class="btn sm ghost" href="' + esc(tvUrl()) + '" target="_blank" rel="noopener">Open TV screen</a></div></div></div><p class="hint">Open the TV screen link on the computer connected to the TV once. It follows the whole night on its own: the lobby, each game, standings after every round, the overall leaderboard after every game, and the final reveal (run it from the Run tab when the night ends).</p></div>' + hostCard() +
      '<div class="card"><h2>Guest list and photo booth</h2><p>Load the guest list with a default photo each, then take everyone\'s photo as they arrive. Guests on the list tap their name to join.</p><div class="row"><a class="btn sm" href="booth.html?room=' + encodeURIComponent(ROOM) + '" target="_blank" rel="noopener">Open the photo booth</a></div></div>' +
      '<div class="card"><h2>Live leaderboard (optional)</h2><p>The TV screen already shows the standings. This page shows only the live leaderboard, for a second screen.</p><div class="row"><a class="btn sm ghost" href="leaderboard.html?room=' + encodeURIComponent(ROOM) + '" target="_blank" rel="noopener">Open leaderboard only</a></div></div>';
  }
  function copyText(url, ok) {
    (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { flash(ok); }, function () { flash('Copy this link: ' + url); });
  }
  function copyLink() { copyText(joinUrl(), 'Link copied.'); }
  function showBig() { try { $('#bigqr').src = qrDataUrl(12); } catch (e) { } $('#bigcode').textContent = ROOM; $('#big').hidden = false; }

  /* ---------- host actions (delegated) ---------- */
  function onHostClick(e) {
    var b = e.target.closest('[data-act]'); if (!b || b.closest('#game-host')) return; // game buttons belong to the game
    var a = b.dataset.act, key = b.dataset.key;
    if (b.dataset.confirm) { if (!armed(b)) { arm(b); return; } ARM = null; sched(); }
    if (a === 'start-night') startNight();
    else if (a === 'next') next();
    else if (a === 'rv-start' || a === 'rv-next' || a === 'rv-end') {
      var rv = a === 'rv-start' ? { on: true, shown: 0 } : a === 'rv-next' ? { on: true, shown: Math.min(PL.length, (RV.shown || 0) + 1) } : { on: false, shown: 0, all: true };
      RV = rv; enq(function () { return db.doc('night/reveal').set(rv); }); sched();
    }
    else if (a === 'end-game') endGame();
    else if (a === 'intro-start') introStart();
    else if (a === 'intro-replay') introPlay(0);
    else if (a === 'intro-step') introPlay(0, b.dataset.step === 'end' ? 'end' : +b.dataset.step);
    else if (a === 'intro-from') introPlay(+b.dataset.i || 0);
    else if (a === 'back-lobby') backToLobby();
    else if (a === 'back') back();
    else if (a === 'restart') restart();
    else if (a === 'jump') goTo(key);
    else if (a === 'up' || a === 'down') editPlan(function (p) { var i = p.items.findIndex(function (x) { return x.key === key; }), j = a === 'up' ? i - 1 : i + 1; if (i < 0 || j < 0 || j >= p.items.length) return; var t = p.items[i]; p.items[i] = p.items[j]; p.items[j] = t; });
    else if (a === 'del') editPlan(function (p) { p.items = p.items.filter(function (x) { return x.key !== key; }); });
    else if (a === 'add-game') { var gid = $('#add-game') && $('#add-game').value; if (gid && HOB.games[gid]) editPlan(function (p) { p.items.push({ key: 'k' + rid(), type: 'game', game: gid, enabled: true, title: HOB.games[gid].name }); }); }
    else if (a === 'add-choice' && HOB.games.choice) editPlan(function (p) {
      // a new interlude gets a dilemma the lineup does not use yet
      var used = p.items.filter(function (x) { return x.game === 'choice'; }).map(function (x) { return (x.settings || {}).dilemma || 'share'; });
      var ord = (window.HOBChoice && HOBChoice.ORDER) || ['share'], d = ord.find(function (k) { return used.indexOf(k) < 0; }) || ord[0];
      var name = window.HOBChoice ? HOBChoice.DILEMMAS[d].name : 'Choice';
      p.items.push({ key: 'k' + rid(), type: 'game', game: 'choice', enabled: true, title: name, settings: { dilemma: d } });
    });
    else if (a === 'add-story') editPlan(function (p) { p.items.push({ key: 'k' + rid(), type: 'story', enabled: true, title: 'Interlude', text: 'Write what the room reads here.' }); });
    else if (a === 'preset') editPlan(function (p) { var it = p.items.find(function (x) { return x.key === b.dataset.item; }); if (it) { it.settings = it.settings || {}; it.settings[b.dataset.field] = +b.dataset.v; } });
    else if (a === 'pick-player') editPlan(function (p) {
      var it = p.items.find(function (x) { return x.key === b.dataset.item; }); if (!it) return;
      it.settings = it.settings || {};
      var f = b.dataset.field, id = b.dataset.id, max = +b.dataset.max || 0, cur = String(it.settings[f] || '').split(',').filter(Boolean);
      if (cur.indexOf(id) >= 0) cur = cur.filter(function (x) { return x !== id; });
      else { cur.push(id); if (max && cur.length > max) cur = cur.slice(cur.length - max); }
      it.settings[f] = cur.join(',');
    });
    else if (a === 'adj') adjust(b.dataset.id, +b.dataset.d);
    else if (a === 'rm') removePlayer(key);
    else if (a === 'release') enq(function () { return releaseClaim(key); });
    else if (a === 'merge') { var sel = document.querySelector('select[data-merge="' + key + '"]'); if (sel && sel.value) mergeInto(key, sel.value); else flash('Pick their name from the guest list first.'); }
    else if (a === 'addbots') addBots(Math.min(20, Math.max(1, parseInt($('#botn').value, 10) || 12)));
    else if (a === 'clearbots') clearBots();
    else if (a === 'copy') copyLink();
    else if (a === 'take-lead') { beat(true); flash('This screen runs the timers now.'); sched(); }
    else if (a === 'copy-host') copyText(hostUrl(), 'Host link copied.');
    else if (a === 'show-pin') { pinShown = !pinShown; renderInvite(); }
    else if (a === 'present') showBig();
    else if (a === 'del-open') { DEL = DEL === b.dataset.what ? null : b.dataset.what; renderDanger(); }
    else if (a === 'del-cancel') { DEL = null; renderDanger(); }
    else if (a === 'del-go') runDelete();
    else if (a === 'party-reset') {
      if (_dn() < resetArm) { resetArm = 0; b.textContent = 'Get ready for the party'; partyReset(); }
      else { resetArm = _dn() + 3500; b.textContent = 'Tap again to confirm'; setTimeout(function () { if (resetArm && _dn() >= resetArm - 100) { resetArm = 0; b.textContent = 'Get ready for the party'; } }, 3600); }
    }
    else if (a === 'reset-night') {
      if (_dn() < resetArm) { resetArm = 0; b.textContent = 'Reset the night and all scores'; resetNight(); }
      else { resetArm = _dn() + 3500; b.textContent = 'Tap again to confirm'; setTimeout(function () { if (resetArm && _dn() >= resetArm - 100) { resetArm = 0; b.textContent = 'Reset the night and all scores'; } }, 3600); }
    }
  }
  function onLineupChange(e) {
    var t = e.target;
    if (t.dataset.act === 'toggle-intro') { editPlan(function (p) { var it = p.items.find(function (x) { return x.key === t.dataset.key; }); if (it) it.intro = t.checked; }); return; }
    if (t.dataset.act === 'toggle') { editPlan(function (p) { var it = p.items.find(function (x) { return x.key === t.dataset.key; }); if (it) it.enabled = t.checked; }); return; }
    if (!t.dataset.item || !t.dataset.field) return;
    editPlan(function (p) {
      var it = p.items.find(function (x) { return x.key === t.dataset.item; }); if (!it) return;
      if (t.dataset.core) { it[t.dataset.field] = t.value; if (t.dataset.field === 'title' && !t.value.trim()) it.title = 'Untitled'; return; }
      var v;
      if (t.type === 'checkbox') v = t.checked;
      else if (t.dataset.type === 'number') { v = parseInt(t.value, 10); if (!isFinite(v)) return; if (t.min !== '') v = Math.max(+t.min, v); if (t.max !== '') v = Math.min(+t.max, v); }
      else v = t.value;
      // a choice interlude still named after its dilemma follows it to the new one
      if (isChoice(it) && t.dataset.field === 'dilemma' && window.HOBChoice) {
        var D = HOBChoice.DILEMMAS, was = D[(it.settings || {}).dilemma || 'share'];
        if (D[v] && (!it.title || (was && it.title === was.name) || it.title === 'Choice')) it.title = D[v].name;
      }
      it.settings = it.settings || {}; it.settings[t.dataset.field] = v;
    });
  }

  /* ---------- TV screen (?room=CODE&tv=1) ----------
     Read-only. The shell draws the lobby, results between games, story cards and the end.
     While a game runs, the game draws into ctx.tvEl (see docs/ADDING-A-GAME.md). */
  function tvHead(kicker, title) {
    return '<div class="tv-head"><div><div class="tv-kicker">The House of Bing · Room ' + esc(ROOM) + (kicker ? ' · ' + kicker : '') + '</div><div class="tv-title">' + title + '</div></div></div>';
  }
  function tvStandingsHTML(map, limit) {
    var st = standingsList(map), list = limit ? st.slice(0, limit) : st, rank = 0, prev = null;
    var li = list.map(function (p, i) {
      if (p.pts !== prev) { rank = i + 1; prev = p.pts; }
      return '<li class="' + (rank <= 3 ? 'podium p' + rank : '') + '"><span class="n">' + rank + '</span><span class="nm">' + who(p) + '</span><span></span><span class="v">' + p.pts + '</span></li>';
    }).join('');
    var more = limit && st.length > limit ? '<li class="more"><span></span><span class="nm">+ ' + (st.length - limit) + ' more</span><span></span><span></span></li>' : '';
    return '<ul class="tv-lb">' + (li || '<li><span></span><span class="nm">No players yet</span><span></span><span></span></li>') + more + '</ul>';
  }
  HOB.tvStandingsHTML = function (map, limit) { return tvStandingsHTML(map, limit); };
  function renderTV() {
    var it = curItem(), el = $('#tv-shell'), h = '';
    var inGame = !!(it && it.type === 'game' && NS.phase === 'running' && RUN);
    $('#tv-game').hidden = !inGame; el.hidden = inGame;
    if (inGame) return;
    if (!gotState) h = tvHead('', 'Connecting…');
    else if (NS.mode === 'end') {
      h = tvHead('The night is over · ' + CURRENCY + ' earned across the night', 'Final standings') + tvOverallHTML('end');
    } else if (it && it.type === 'game' && NS.phase === 'intro' && NAR) {
      h = tvIntroHTML(it);
    } else if (it && it.type === 'story') {
      h = tvHead('Interlude', esc(it.title)) + '<div class="tv-story pre">' + esc(it.text || '') + '</div>';
    } else if (it && it.type === 'game') {
      var gn = gameNumber(it);
      var wn = Object.keys(wagerGains(it.key)).length ? ' · Double or Safe paid out' : '';
      h = tvHead((gn ? 'After ' + gn.replace('Game', 'game') + ' · ' : isChoice(it) ? 'After the choice · ' : '') + esc(it.title) + ' complete' + wn, 'Overall standings') + tvOverallHTML('between:' + NS.run);
    } else {
      var img = ''; try { img = qrDataUrl(10); } catch (e) { }
      h = tvHead('', 'Scan to join') + '<div class="tv-lobby"><div class="tv-qr">' + (img ? '<img src="' + img + '" alt="QR code to join">' : '') + '<div class="tv-code">' + esc(ROOM) + '</div><div class="tv-url">' + esc(joinUrl().replace(/^https?:\/\//, '')) + '</div></div>' +
        '<div class="tv-side"><div class="tv-sub">' + PL.length + ' at the table' + (ROSTER.length ? ' · ' + ROSTER.length + ' on the way' : '') + '</div><div class="tv-faces">' +
        (PL.concat(ROSTER).map(function (p) { return '<span class="tv-guest' + (p.expected ? ' away' : '') + '">' + face(p, 'tile') + '<b>' + esc(p.name) + '</b></span>'; }).join('') || '<em>Waiting for players</em>') + '</div></div></div>';
    }
    if (el._h !== h) {
      // explainer: a new slide swipes the old picture out to the left while the background stays
      var old = el.querySelector('.nar.xp'), oldScene = old && old.querySelector('.xp-stage>.xp-scene:not(.xp-leaving)');
      el.innerHTML = h; el._h = h; fitFaces();
      var nu = el.querySelector('.nar.xp');
      if (old && nu && oldScene && (old.dataset.line !== nu.dataset.line || old.dataset.k !== nu.dataset.k)) {
        nu.classList.add('xp-swap'); oldScene.classList.add('xp-leaving');
        nu.querySelector('.xp-stage').appendChild(oldScene);
        setTimeout(function () { if (oldScene.parentNode) oldScene.parentNode.removeChild(oldScene); }, 400);
      }
    }
  }
  /* TV lobby: first size the QR code so its card (code and link included) fits the height left
     under the title, then pick the column count that gives the biggest 3:4 tiles while every guest
     (photo plus name) still fits in the space beside it. */
  function fitFaces() {
    var lobby = document.querySelector('#tv-shell .tv-lobby'), qr = lobby && lobby.querySelector('.tv-qr img');
    if (qr) {
      qr.style.width = qr.style.height = '';
      var card = qr.parentNode, extra = card.offsetHeight - qr.offsetHeight;
      var q = Math.floor(Math.min(innerHeight * 0.52, lobby.clientHeight - extra, lobby.clientWidth * 0.45));
      qr.style.width = qr.style.height = Math.max(80, q) + 'px';
    }
    var box = document.querySelector('#tv-shell .tv-faces');
    if (!box || !box.querySelector('.tv-guest')) return;
    var n = box.children.length, W = box.clientWidth, H = box.clientHeight, cs = getComputedStyle(box);
    var gx = parseFloat(cs.columnGap) || 0, gy = parseFloat(cs.rowGap) || 0, g0 = box.children[0];
    var lab = g0.querySelector('b').offsetHeight + (parseFloat(getComputedStyle(g0).rowGap) || 0);
    var best = 0, cols = 1;
    for (var c = 1; c <= n; c++) {
      var r = Math.ceil(n / c), w = Math.min((W - (c - 1) * gx) / c, ((H - (r - 1) * gy) / r - lab) * 3 / 4);
      if (w > best) { best = w; cols = c; }
    }
    best = Math.max(24, Math.min(best, innerHeight * 0.4));
    box.style.gridTemplateColumns = 'repeat(' + cols + ',' + Math.floor(best) + 'px)';
  }
  window.addEventListener('resize', function () { if (isTV) fitFaces(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (isTV) fitFaces(); });

  /* ---------- render loop ---------- */
  var raf = 0;
  function sched() { if (raf) return; raf = requestAnimationFrame(function () { raf = 0; render(); }); }
  function render() {
    if (isTV) { renderTV(); return; }
    if (isHost) {
      document.querySelectorAll('#subtabs button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.sub === sub)); });
      ['run', 'lineup', 'players', 'invite'].forEach(function (s) { $('#sub-' + s).hidden = s !== sub; });
      if (sub === 'run') renderNight(); else if (sub === 'lineup') renderLineup(); else if (sub === 'players') renderPlayers();
      else $('#game-host').hidden = true;
      if (sub === 'run') $('#game-host').hidden = !(RUN && NS.phase === 'running');
    }
    if (!isHost || tab === 'play') renderPlayer();
  }
  function setTab(t) {
    tab = t;
    document.querySelectorAll('#tabs button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.tab === t)); });
    $('#hv').hidden = t !== 'host'; $('#pv').hidden = t !== 'play'; sched();
  }

  /* ---------- landing: your rooms ---------- */
  /* Rooms this person hosted or joined (HOBRooms): on this device, plus every device once signed in
     with Google. Each room is checked once: a room that is gone (deleted, or its code now belongs to
     a new room) leaves the list. Hosted rooms open the host screen or can be deleted for good. */
  var MR = { stat: {}, arm: null, msg: '', busy: false };
  function renderMyRooms() {
    var el = $('#my-rooms'); if (!el || !window.HOBRooms) return;
    var R = window.HOBRooms, rows = R.list(), u = R.user();
    if (!R.ready()) { el.innerHTML = '<p class="hint">Loading your rooms…</p>'; return; }
    rows.forEach(function (e) { if (!MR.stat[e.code]) checkMyRoom(e); });
    rows = rows.filter(function (e) { return MR.stat[e.code] !== 'gone'; });
    var day = function (t) { try { return t ? new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : ''; } catch (x) { return ''; } };
    var html = rows.length ? rows.map(function (e) {
      var c = esc(e.code), what = [e.host ? 'Hosted' : '', e.pid ? 'Played as ' + esc(e.name || 'a guest') : '', day(e.at)].filter(Boolean).join(' · ');
      var acts = MR.arm === e.code
        ? '<p class="hint mr-warn">Delete room ' + c + ' and everything in it (guests, photos, scores, games)? This cannot be undone.</p>' +
          '<button class="btn sm" data-mr="del-go">Delete forever</button><button class="btn sm ghost" data-mr="del-no">Cancel</button>'
        : (e.host ? '<button class="btn sm" data-mr="host">Host</button>' : '') +
          (e.pid ? '<button class="btn sm' + (e.host ? ' ghost' : '') + '" data-mr="open">' + (e.host ? 'Play' : 'Open') + '</button>' : '') +
          (e.host ? '<button class="btn sm ghost" data-mr="del">Delete</button>' : '<button class="btn sm ghost" data-mr="drop">Remove</button>');
      return '<div class="myroom" data-code="' + c + '"><div class="mr-main"><b class="mr-code">' + c + '</b><span class="hint">' + what + '</span></div><div class="row mr-acts">' + acts + '</div></div>';
    }).join('') : '<p class="hint">Rooms you host or join show up here.</p>';
    if (R.canSignIn()) html += u
      ? '<p class="hint mr-who">Signed in as ' + esc(u.name || u.email || 'you') + (u.name && u.email ? ' (' + esc(u.email) + ')' : '') + '. This list shows on any device you sign in on. <button class="linkbtn" data-mr="signout">Sign out</button></p>'
      : '<p class="hint mr-who">Sign in to see these rooms on any device. Optional: nobody needs an account to play.</p><button class="btn block ghost" data-mr="signin"' + (MR.busy ? ' disabled' : '') + '>Sign in with Google</button>';
    html += '<p class="hint" id="mr-msg" role="status">' + esc(MR.msg) + '</p>';
    if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
  }
  function checkMyRoom(e) {
    MR.stat[e.code] = 'checking';
    var want = typeof e.host === 'string' ? e.host : e.fp;
    var done = function (st) {
      MR.stat[e.code] = st;
      if (st === 'gone') { window.HOBRooms.forget(e.code); MR.msg = 'Room ' + e.code + ' no longer exists, so it left your list.'; }
      renderMyRooms();
    };
    fb.hostPin(e.code).then(function (real) {
      if (real) {
        if (want && cleanPin(want) !== cleanPin(real)) return done('gone');
        if (e.host === true) window.HOBRooms.remember(e.code, { host: String(real) });
        return done('ok');
      }
      return fb.roomExists(e.code).then(function (x) { done(x && !want ? 'ok' : 'gone'); });
    }).catch(function () { MR.stat[e.code] = 'ok'; renderMyRooms(); });
  }
  function onMyRoomsClick(ev) {
    var b = ev.target.closest('[data-mr]'); if (!b) return;
    var a = b.dataset.mr, row = b.closest('[data-code]'), code = row && row.dataset.code, R = window.HOBRooms;
    var e = code && R.list().find(function (x) { return x.code === code; });
    var say = function (m) { MR.msg = m; renderMyRooms(); };
    if (a === 'signin') {
      MR.busy = true; say('');
      R.signIn().then(function () { MR.busy = false; renderMyRooms(); }, function (er) {
        MR.busy = false; var c = (er && er.code) || '';
        say(/popup-closed|cancelled-popup/.test(c) ? '' :
          /popup-blocked/.test(c) ? 'The sign-in window was blocked. Allow pop-ups for this site and try again.' :
          /unauthorized-domain/.test(c) ? 'Sign-in is not set up for this web address yet (Firebase: Authentication, Settings, Authorized domains).' :
          /operation-not-allowed/.test(c) ? 'Google sign-in is not turned on yet (Firebase: Authentication, Sign-in method).' :
          'Could not sign in' + (c ? ' (' + c + ')' : '') + '. Try again.');
      });
      return;
    }
    if (a === 'signout') { R.signOut().then(function () { say('Signed out. Rooms from this device stay listed here.'); }); return; }
    if (!e) return;
    if (a === 'host') {
      b.disabled = true;
      fb.hostPin(code).then(function (real) {
        if (typeof e.host === 'string' && real && cleanPin(real) !== cleanPin(e.host)) { MR.stat[code] = 'gone'; R.forget(code); say('Room ' + code + ' now belongs to someone else, so it left your list.'); return; }
        try { localStorage.setItem('mp-host-' + code, '1'); } catch (x) { }
        location.href = '?room=' + code;
      }, function () { b.disabled = false; say('Could not reach the game. Try again.'); });
    } else if (a === 'open') {
      // this device may have played as someone else: open the room as the player this list remembers
      try {
        if (e.pid && e.pid !== localStorage.getItem('mp-id')) sessionStorage.setItem('hob-me-' + code, e.pid);
        else sessionStorage.removeItem('hob-me-' + code);
      } catch (x) { }
      location.href = '?room=' + code;
    } else if (a === 'del') { MR.arm = code; say(''); }
    else if (a === 'del-no') { MR.arm = null; say(''); }
    else if (a === 'drop') { R.forget(code); say('Room ' + code + ' is off your list. The room itself is untouched.'); }
    else if (a === 'del-go') {
      b.disabled = true;
      fb.hostPin(code).then(function (real) {
        if (typeof e.host === 'string' && real && cleanPin(real) !== cleanPin(e.host)) { MR.arm = null; R.forget(code); say('Room ' + code + ' now belongs to someone else, so it was not deleted and left your list.'); return; }
        return fb.deleteRoom(code).then(function () { MR.arm = null; R.forget(code); say('Room ' + code + ' is deleted.'); });
      }).catch(function (er) { MR.arm = null; say('Could not delete: ' + ((er && (er.message || er.code)) || er)); });
    }
  }

  /* ---------- landing ---------- */
  function showLanding() {
    $('#role').textContent = ''; $('#landing').hidden = false;
    try { var fl = sessionStorage.getItem('hob-flash'); if (fl) { sessionStorage.removeItem('hob-flash'); setTimeout(function () { flash(fl); }, 50); } } catch (e) { }
    var CH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    $('#host-new').onclick = function () {
      $('#host-new').disabled = true;
      var tries = 0;
      (function pick() {
        var code = ''; for (var i = 0; i < 4; i++) code += CH[Math.floor(Math.random() * CH.length)];
        tries++;
        fb.roomExists(code).catch(function () { return false; }).then(function (taken) {
          if (taken && tries < 8) return pick();
          try { localStorage.setItem('mp-host-' + code, '1'); } catch (e) { }
          location.href = '?room=' + code;
        });
      })();
    };
    var hostOld = function () {
      var c = $('#hj-code').value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6), pin = cleanPin($('#hj-pin').value), m = $('#hj-msg');
      if (!c || !pin) { m.textContent = 'Enter the room code and the host code.'; return; }
      $('#hj-btn').disabled = true; m.textContent = 'Checking…';
      fb.hostPin(c).then(function (real) {
        if (real && cleanPin(real) === pin) {
          try { localStorage.setItem('mp-host-' + c, '1'); } catch (e) { }
          location.href = '?room=' + c; return;
        }
        $('#hj-btn').disabled = false;
        m.textContent = real ? 'That host code does not match room ' + c + '.' : 'No room ' + c + ' with a host code. Check the room code.';
      }, function () { $('#hj-btn').disabled = false; m.textContent = 'Could not reach the game. Try again.'; });
    };
    $('#my-rooms').addEventListener('click', onMyRoomsClick);
    if (window.HOBRooms) HOBRooms.onChange(function () { renderMyRooms(); }); else $('#my-rooms-card').hidden = true;
    renderMyRooms();
    // delete an old room: room code + host code, then a second press after seeing what is in it
    var drCode = '', drStep = function (on) { $('#dr-go').hidden = !on; $('#dr-cancel').hidden = !on; $('#dr-check').hidden = on; $('#dr-code').disabled = on; $('#dr-pin').disabled = on; if (!on) drCode = ''; };
    var drCheck = function () {
      if (!(window.HOBAdmin && HOBAdmin.unlocked())) return;
      var c = $('#dr-code').value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6), pin = cleanPin($('#dr-pin').value), m = $('#dr-msg');
      if (!c) { m.textContent = 'Enter the room code.'; return; }
      $('#dr-check').disabled = true; m.textContent = 'Checking…';
      fb.roomSummary(c).then(function (r) {
        $('#dr-check').disabled = false;
        if (!r) { m.textContent = 'No room ' + c + '. Check the room code.'; return; }
        if (r.pin && cleanPin(r.pin) !== pin) { m.textContent = pin ? 'That host code does not match room ' + c + '.' : 'Enter the host code for room ' + c + '.'; return; }
        var pl = function (n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); };
        m.textContent = 'Room ' + c + ': ' + pl(r.guests, 'guest') + (r.bots ? ', ' + pl(r.bots, 'bot') : '') + ', ' + pl(r.photos, 'photo') + ', ' + pl(r.games, 'game') + ' played' + (r.pin ? '' : ', no host code') + '. Delete all of it? This cannot be undone.';
        drCode = c; $('#dr-go').textContent = 'Delete room ' + c + ' forever'; drStep(true);
      }, function () { $('#dr-check').disabled = false; m.textContent = 'Could not reach the game. Try again.'; });
    };
    $('#dr-check').onclick = drCheck;
    $('#dr-pin').onkeydown = function (e) { if (e.key === 'Enter') drCheck(); };
    $('#dr-cancel').onclick = function () { drStep(false); $('#dr-msg').textContent = ''; };
    $('#dr-go').onclick = function () {
      var c = drCode; if (!c || !(window.HOBAdmin && HOBAdmin.unlocked())) return;
      $('#dr-go').disabled = true; $('#dr-msg').textContent = 'Deleting…';
      fb.deleteRoom(c).then(function () {
        try { localStorage.removeItem('mp-host-' + c); } catch (e) { }
        if (window.HOBRooms) HOBRooms.forget(c);
        $('#dr-go').disabled = false; drStep(false); $('#dr-code').value = ''; $('#dr-pin').value = '';
        $('#dr-msg').textContent = 'Room ' + c + ' is deleted.';
      }, function (e) { $('#dr-go').disabled = false; $('#dr-msg').textContent = 'Could not delete: ' + ((e && (e.message || e.code)) || e); });
    };
    // site-wide admin passcode (core/admin.js): shows Setup and Delete an old room on this device
    var AD = window.HOBAdmin, adMode = '', adShow = function () {
      var on = !!(AD && AD.unlocked());
      document.querySelectorAll('#landing .admin-only').forEach(function (e) { e.hidden = !on; });
      $('#adm-open').hidden = on; if (on && adMode !== 'change') $('#adm-card').hidden = true;
    };
    var adOpen = function (mode) {
      var c = $('#adm-card');
      if (!c.hidden && adMode === mode) { c.hidden = true; adMode = ''; return; }
      adMode = mode; c.hidden = false; $('#adm-title').textContent = mode === 'change' ? 'Change admin passcode' : 'Admin';
      AD.mount($('#adm-body'), mode, function (what) {
        adMode = ''; c.hidden = true; adShow();
        flash(what === 'set' ? 'Admin passcode set. Admin tools are unlocked on this device.' : what === 'changed' ? 'Admin passcode changed. Other devices need the new one.' : 'Admin tools unlocked on this device.');
      });
    };
    $('#adm-open').onclick = function () { if (AD) adOpen('auto'); };
    $('#adm-change').onclick = function () { if (AD) adOpen('change'); };
    $('#adm-lock').onclick = function () { if (AD) AD.lock(); drStep(false); $('#dr-msg').textContent = ''; adMode = ''; $('#adm-card').hidden = true; adShow(); };
    if (AD) AD.load().then(adShow); else adShow();
    $('#hj-btn').onclick = hostOld;
    $('#hj-pin').onkeydown = function (e) { if (e.key === 'Enter') hostOld(); };
    var join = function () { var c = $('#join-code').value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); if (c) location.href = '?room=' + c; };
    $('#join-btn').onclick = join;
    $('#join-code').onkeydown = function (e) { if (e.key === 'Enter') join(); };
  }

  /* ---------- boot ---------- */
  window.addEventListener('load', function () {
    var params = new URLSearchParams(location.search), cfg = window.FIREBASE_CONFIG;
    if (!cfg || !cfg.databaseURL || /YOUR/.test(cfg.databaseURL) || !window.firebase) {
      $('#msg').innerHTML = '<div class="flash">Firebase is not set up yet. Fill in firebase-config.js (see the README).</div>';
      $('#role').textContent = 'setup needed'; return;
    }
    fb = window.storeInit(cfg);
    if (window.HOBRooms) HOBRooms.init();
    if (!ROOM) { showLanding(); return; }
    db = fb.room(ROOM);
    fb.onOffset(function (o) { OFFSET = o; });
    isTV = params.get('tv') === '1';
    if (isTV) {
      // the TV takes no seat and never hosts
      myId = 'tv';
      document.documentElement.classList.add('tvmode');
      $('#tv').hidden = false;
      var wake = function () { try { navigator.wakeLock && navigator.wakeLock.request('screen').catch(function () { }); } catch (e) { } };
      wake(); document.addEventListener('visibilitychange', function () { if (!document.hidden) wake(); });
      $('#tv').addEventListener('click', function () {
        // the first tap turns the sound on: unlock speech and Web Audio inside the tap, then replay the slide with sound
        var muted = !!document.querySelector('.nar-unmute'); // (the browser counts the tap as activation before click fires)
        if (NAR) NAR.unlock(); if (window.HOBExplainer) HOBExplainer.unlock();
        if (muted && tvIntroOn() && !TVN.done) { tvIntroGo(TVN.i); return; }
        sched(); setTimeout(sched, 300); if (window.top !== window) return; /* framed (playtest.html) */ try { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); } catch (e) { } });
    } else try {
      myId = localStorage.getItem('mp-id');
      if (!myId) { myId = 'p' + Math.random().toString(36).slice(2, 10) + _dn().toString(36); localStorage.setItem('mp-id', myId); }
      myName = localStorage.getItem('mp-name') || '';
      // opened from Your rooms on a device that played as someone else here: be that player in this room, this tab only
      var asMe = sessionStorage.getItem('hob-me-' + ROOM); if (asMe) { myId = asMe; myName = ''; }
      if (PT && /^[\w-]{1,40}$/.test(params.get('me') || '')) { myId = params.get('me'); myName = ''; }
    } catch (e) { myId = 'p' + Math.random().toString(36).slice(2, 12); }
    if (!isTV) {
      try { isHost = localStorage.getItem('mp-host-' + ROOM) === '1'; } catch (e) { }
      if (PT && params.get('guest') === '1') isHost = false;
      var want = params.get('host');
      if (want && !isHost && !(PT && params.get('guest') === '1')) {
        // a host link (?host=CODE) or a fresh room (?host=1 before any host code exists): check, then reload clean
        $('#role').textContent = 'checking host code';
        var bare = location.pathname + '?room=' + ROOM;
        fb.hostPin(ROOM).then(function (real) {
          var ok = real ? cleanPin(real) === cleanPin(want) : want === '1';
          if (ok) try { localStorage.setItem('mp-host-' + ROOM, '1'); } catch (e) { }
          else try { sessionStorage.setItem('hob-flash', 'That host code does not match this room. You joined as a guest.'); } catch (e) { }
          location.replace(bare);
        }, function () { location.replace(bare); });
        return;
      }
      if (want) history.replaceState(null, '', location.pathname + '?room=' + ROOM);
      try { var fl = sessionStorage.getItem('hob-flash'); if (fl) { sessionStorage.removeItem('hob-flash'); setTimeout(function () { flash(fl); }, 50); } } catch (e) { }
    }
    if (isHost) {
      try { TAB = sessionStorage.getItem('hob-tab'); if (!TAB) { TAB = 't' + rid(); sessionStorage.setItem('hob-tab', TAB); } } catch (e) { TAB = 't' + rid(); }
    }
    $('#role').textContent = (PT ? 'playtest · ' : '') + (isHost ? 'host · ' : 'room ') + ROOM;

    document.querySelectorAll('#tabs button').forEach(function (b) { b.onclick = function () { setTab(b.dataset.tab); }; });
    $('#subtabs').addEventListener('click', function (e) { var b = e.target.closest('[data-sub]'); if (b) { sub = b.dataset.sub; sched(); } });
    $('#big').addEventListener('click', function () { $('#big').hidden = true; });
    document.addEventListener('click', onExportClick);
    if (isTV) {
      // a keyboard or presentation clicker on the TV steps through the intro on this screen
      document.addEventListener('keydown', function (e) {
        if (!tvIntroOn()) return;
        var st = introKeyStep(e); if (st === null) return;
        e.preventDefault(); if (NAR) NAR.unlock(); if (window.HOBExplainer) HOBExplainer.unlock();
        tvIntroGo(st === 'end' ? Infinity : (TVN.done ? introLines(curItem()).length : TVN.i) + st);
      });
    }
    else if (isHost) {
      document.addEventListener('keydown', function (e) {
        if (NS.phase !== 'intro' || tab !== 'host') return;
        var st = introKeyStep(e); if (st === null) return;
        e.preventDefault(); introPlay(0, st);
      });
      buildPlayersTab(); renderInvite();
      $('#hv').addEventListener('click', onHostClick);
      $('#sub-lineup').addEventListener('change', onLineupChange);
      $('#h-night').addEventListener('toggle', function (e) { if (e.target.classList && e.target.classList.contains('nar-lines')) narOpen = e.target.open; }, true);
      $('#sub-lineup').addEventListener('toggle', function (e) { var d = e.target; if (d.tagName === 'DETAILS') { if (d.open) OPEN.add(d.dataset.key); else OPEN.delete(d.dataset.key); } }, true);
      $('#tabs').hidden = false; setTab('host');
      try { navigator.wakeLock && navigator.wakeLock.request('screen').catch(function () { }); } catch (e) { }
    } else setTab('play');

    var err = function (e) { flash('Lost connection to the game (' + ((e && e.code) || 'error') + ').'); };
    var slow = setTimeout(function () { if (!gotState) flash('Still trying to reach the game…'); }, 10000);
    if (isHost) {
      db.doc('host').onSnapshot(function (s) {
        var d = (s.exists && s.data()) || {};
        if (!d.pin) { if (HPIN) { roomGone('Room ' + ROOM + ' was deleted.'); return; } enq(function () { return db.doc('host/pin').set(newPin()); }); return; }
        if (d.pin !== HPIN) { HPIN = String(d.pin); renderInvite(); }
        if (window.HOBRooms && !PT) HOBRooms.remember(ROOM, { host: HPIN, fp: HPIN });
        LEASE = d.lease || null;
        if (!gotHost) { gotHost = true; beat(); }
        var l = leads(); if (l !== leadWas) { leadWas = l; sched(); }
      }, err);
      beat(); setInterval(function () { beat(); }, 4000);
      document.addEventListener('visibilitychange', function () { if (!document.hidden) beat(); });
    } else {
      // guests and the TV: once the room has a host code, losing it means the host deleted the room
      var hadPin = false;
      db.doc('host/pin').onSnapshot(function (s) { if (s.exists) { hadPin = true; HPIN = String(s.data()); recordMe(); } else if (hadPin) roomGone('Room ' + ROOM + ' was deleted by the host.'); });
    }
    db.doc('night/state').onSnapshot(function (s) { gotState = true; clearTimeout(slow); NS = s.exists ? s.data() : { mode: 'lobby' }; syncRun(); tvIntroSync(); sched(); }, err);
    db.doc('night/reveal').onSnapshot(function (s) { RV = s.exists && s.data() ? s.data() : { on: false, shown: 0 }; sched(); }, err);
    db.doc('night/plan').onSnapshot(function (s) {
      PLAN = s.exists ? s.data() : null;
      if (RUN) {
        var it = itemByKey(RUN.key), j = JSON.stringify((it && it.settings) || {});
        if (j !== RUN.sjson) { RUN.sjson = j; RUN.settingsCbs.forEach(function (cb) { try { cb(settingsOf(it)); } catch (e) { console.error(e); } }); }
      }
      syncRun(); sched();
    }, err);
    db.doc('night/scores').onSnapshot(function (s) {
      SC = Object.assign({ games: {}, runs: {}, adj: {} }, s.exists ? s.data() : {});
      if (RUN) RUN.totalsCbs.forEach(function (cb) { try { cb(totals()); } catch (e) { console.error(e); } });
      if (RUN && RUN.tvRedraw) try { RUN.tvRedraw(); } catch (e) { console.error(e); }
      sched();
    }, err);
    db.collection('photos').onSnapshot(function (s) {
      PH = {}; s.docs.forEach(function (d) { PH[d.id] = d.data(); });
      if (RUN) RUN.playerCbs.forEach(function (cb) { try { cb(PL); } catch (e) { console.error(e); } });
      sched();
    }, err);
    if (!isTV) {
      // the guest's own "Not you?" in the phone header (lobby and every game screen)
      $('#pv-head').addEventListener('click', function (e) {
        var b = e.target.closest('[data-pact]'); if (!b) return;
        var a = b.dataset.pact;
        if (a === 'leave') leaveArm = true; else if (a === 'leave-no') leaveArm = false;
        else if (a === 'leave-go') { b.disabled = true; leaveRoom(); return; }
        sched();
      });
      // the host merged this phone's typed-in name into a guest-list entry: carry on as that entry
      db.doc('moved/' + myId).onSnapshot(function (s) {
        var d = s.exists && s.data(); if (!d || !d.to || d.to === myId) return;
        try { localStorage.setItem('mp-id', d.to); localStorage.removeItem('mp-name'); sessionStorage.removeItem('hob-me-' + ROOM); } catch (e) { }
        location.reload();
      }, err);
    }
    db.collection('players').onSnapshot(function (s) {
      var all = s.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); });
      // guests still expected (on the guest list, not yet joined) stay out of games and scores
      PL = all.filter(function (p) { return !p.expected; }); ROSTER = all.filter(function (p) { return p.expected; });
      recordMe();
      if (RUN) RUN.playerCbs.forEach(function (cb) { try { cb(PL); } catch (e) { console.error(e); } });
      sched();
    }, err);
  });
})();
