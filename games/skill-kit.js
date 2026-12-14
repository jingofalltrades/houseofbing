/* Shared engine for the skill games (Sharpshooter, Shape Shift, Quick Draw). Exposes HOB.skill.
   Load after games/party-kit.js and before the games that use it.

   Timing and fairness: every phone measures its own play with performance.now(). The host's
   synced clock (ctx.now) only says when a round starts and ends; scores never depend on how fast
   a phone's write reaches Firebase. A phone that sees the start late still gets its full time,
   up to GRACE ms past the round's end, and the host waits that long for the last results.

   Sprint games (Sharpshooter, Shape Shift): everyone plays the same seeded sequence at once for
   a fixed time on their own phone. The TV shows a live race, then the round's results and the
   game's standings. Tickets by place: placements (1st, 2nd, 3rd...), then the top half, then
   everyone else, so every player gets at least `participation` every round. */
(function () {
  'use strict';
  var GRACE = 5000, COUNT = 3500;

  /* Seeded random numbers (mulberry32), so every phone plays the same sequence. */
  function rng(seed) {
    var a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0; var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function mix(a, b) { return (Math.imul((a >>> 0) ^ 0x9E3779B9, 0x85EBCA6B) + Math.imul((b >>> 0) + 0x632BE5AB, 0xC2B2AE35)) >>> 0; }
  function nums(p, d) { var a = String(p == null ? '' : p).split(/[\s,]+/).filter(Boolean).map(Number).filter(isFinite); return a.length ? a : d; }

  /* entries: [{id, v}] where a bigger v is better (pass -ms for times). Missing players get
     participation. Ties share a place. Returns {pts, rank}. */
  function tierTickets(players, entries, c) {
    var pl = nums(c.placements, [5, 4, 3]), half = c.topHalf == null ? 2 : +c.topHalf, part = c.participation == null ? 1 : +c.participation;
    var list = entries.filter(function (e) { return e && isFinite(e.v); }).sort(function (a, b) { return b.v - a.v; });
    var pts = {}, rank = {}, n = players.length, cut = Math.ceil(n / 2), r = 0, prev = null;
    list.forEach(function (e, i) {
      if (e.v !== prev) { r = i + 1; prev = e.v; }
      rank[e.id] = r;
      pts[e.id] = Math.max(part, r <= pl.length ? pl[r - 1] : r <= cut ? half : part);
    });
    players.forEach(function (p) { if (pts[p.id] == null) pts[p.id] = part; });
    return { pts: pts, rank: rank };
  }

  var skill = { rng: rng, mix: mix, nums: nums, tierTickets: tierTickets, GRACE: GRACE, COUNT: COUNT };
  if (typeof module !== 'undefined') module.exports = skill;
  if (typeof window === 'undefined' || !window.HOB) return;
  var HOB = window.HOB;

  /* ----- phone play surface: full screen, no scrolling, no zoom, no text selection ----- */
  var openOverlays = 0;
  function blockGesture(e) { e.preventDefault(); }
  skill.overlay = function (cls) {
    var el = document.createElement('div');
    el.className = 'sk-over ' + (cls || '');
    document.body.appendChild(el);
    if (!openOverlays++) {
      document.documentElement.classList.add('sk-lock');
      // iOS Safari ignores user-scalable; these stop pinch and double-tap zoom while playing
      document.addEventListener('gesturestart', blockGesture, { passive: false });
      document.addEventListener('dblclick', blockGesture, { passive: false });
    }
    var gone = false;
    el.addEventListener('touchmove', blockGesture, { passive: false });
    el.addEventListener('contextmenu', blockGesture);
    return {
      el: el,
      close: function () {
        if (gone) return; gone = true; el.remove();
        if (!--openOverlays) {
          document.documentElement.classList.remove('sk-lock');
          document.removeEventListener('gesturestart', blockGesture);
          document.removeEventListener('dblclick', blockGesture);
        }
      }
    };
  };

  skill.name = function (ctx, p, extra) { return (ctx.face ? ctx.face(p.id) : '') + '<span class="nm-t">' + ctx.esc(p.name) + (extra || '') + '</span>'; };

  /* Results list for a round on the TV (top `limit`, with "+ N more"). rows: [{id, name, rank, text, pts}] */
  skill.tvResults = function (ctx, rows, limit, showPts) {
    var li = rows.slice(0, limit).map(function (r) {
      return '<li class="' + (r.rank === 1 ? 'p1' : '') + '"><span class="n">' + (r.rank || '–') + '</span><span class="nm">' + skill.name(ctx, r, '<span class="sub">' + ctx.esc(r.text || '') + '</span>') + '</span><span></span><span class="gain">' + (showPts ? '+' + (r.pts || 0) : '') + '</span></li>';
    }).join('');
    if (rows.length > limit) li += '<li class="more"><span></span><span class="nm">+ ' + (rows.length - limit) + ' more</span><span></span><span></span></li>';
    return '<ul class="tv-lb tv-round">' + li + '</ul>';
  };

  /* Live race on the TV: one bar per player, sorted by score. rows: [{id, name, v, text, done}] */
  skill.tvRace = function (ctx, rows) {
    var max = Math.max(1, rows.reduce(function (m, r) { return Math.max(m, r.v || 0); }, 0)), n = rows.length;
    var cols = n > 10 ? 2 : 1;
    return '<ol class="sk-race" style="--cols:' + cols + ';--rows:' + Math.max(1, Math.ceil(n / cols)) + '">' + rows.map(function (r, i) {
      return '<li class="' + (r.done ? 'done' : '') + (i === 0 && r.v > 0 ? ' lead' : '') + '"><span class="n">' + (i + 1) + '</span><span class="nm">' + skill.name(ctx, r, r.text ? '<span class="sub">' + ctx.esc(r.text) + '</span>' : '') + '</span>' +
        '<span class="bar"><i style="width:' + Math.round(Math.max(0, r.v || 0) / max * 100) + '%"></i></span><span class="v">' + Math.max(0, r.v || 0) + '</span></li>';
    }).join('') + '</ol>';
  };

  /* ----- sprint games ----- */
  /* def: {id, name, blurb, defaults, settings, kinds: {kind: {label, how}}, order: [kinds by round],
           arena(stage, opts) -> {start(), stop() -> stats, stats()}, score(stats) -> number (bigger wins),
           summary(stats) -> text, bot(kind, frac, r) -> stats, intro (phone text), lede (TV text)} */
  skill.sprint = function (def) {
    HOB.register({
      id: def.id, name: def.name, blurb: def.blurb, minPlayers: 1, defaults: def.defaults, settings: def.settings,
      create: function (ctx) { return sprintRun(def, ctx); }
    });
  };

  function sprintRun(def, ctx) {
    var K = HOB.kit, db = ctx.db, esc = ctx.esc, now = ctx.now, myId = ctx.myId, cur = ctx.currency || 'tickets';
    var S = { phase: 'intro', round: 0 }, LIVE = {}, RES = null, RD = { rounds: {} }, busy = false;
    var play = null; // this phone's run in progress: {key, ov, arena, raf, ...}
    var doneKeys = {}, mineFinal = {}, tvT = 0;

    function cfg() {
      var s = ctx.settings();
      if (def.configure) def.configure(s);
      var c = {
        rounds: K.int(s.rounds, def.defaults.rounds, 1, 10), sec: K.int(s.sec, def.defaults.sec, 10, 120), practiceSec: K.int(s.practiceSec, def.defaults.practiceSec, 0, 60),
        placements: s.placements, topHalf: K.int(s.topHalf, 2, 0, 20), participation: K.int(s.participation, 1, 0, 10)
      };
      return c;
    }
    function kindFor(r) { var o = def.order; return o[Math.max(0, (r || 1) - 1) % o.length]; }
    var players = function () { return ctx.players(); };
    function me() { return players().find(function (p) { return p.id === myId && !p.bot; }); }
    function setState(st) { S = st; return db.doc('state').set(st); }
    function guard(f) { if (busy) return; busy = true; Promise.resolve().then(f).catch(function (e) { ctx.flash('Something failed: ' + ((e && e.message) || e)); }).then(function () { busy = false; }); }
    function rid() { return Math.random().toString(36).slice(2, 7); }

    /* ----- host ----- */
    function begin(practice) {
      guard(function () {
        var c = cfg(), round = practice ? 0 : (S.practice || S.phase === 'intro' ? 1 : (S.round || 0) + 1);
        var dur = practice ? Math.max(5, c.practiceSec) : c.sec, startAt = now() + COUNT;
        return setState({ phase: 'play', round: round, practice: !!practice, kind: kindFor(round || 1), seed: (Math.random() * 2147483647) | 0, key: (practice ? 'p' : 'r' + round) + rid(), startAt: startAt, dur: dur, endsAt: startAt + dur * 1000 });
      });
    }
    function botStats(st, frac) {
      var out = {};
      players().filter(function (p) { return p.bot; }).forEach(function (b) {
        var r = rng(mix(st.seed, b.id.split('').reduce(function (a, ch) { return (Math.imul(a, 31) + ch.charCodeAt(0)) | 0; }, 7)));
        out[b.id] = def.bot(st.kind, frac, r, st.dur);
      });
      return out;
    }
    function writeBots(st, frac, done) {
      var bs = botStats(st, frac), p = Promise.resolve();
      Object.keys(bs).forEach(function (id) { var v = Object.assign({}, bs[id], done ? { done: true } : {}); p = p.then(function () { return db.doc('live/' + st.key + '/' + id).set(v); }); });
      return p;
    }
    // early: the host ended the round, so phones stop now and send what they have
    function collect(early) {
      var st = S;
      guard(function () { return writeBots(st, 1, true).then(function () { return setState(Object.assign({}, st, { phase: 'collect', early: !!early, endsAt: early ? now() + 3000 : Math.max(now(), st.endsAt) + GRACE })); }); });
    }
    function score() {
      guard(function () {
        var st = S;
        return db.collection('live/' + st.key).get().then(function (snap) {
          var stats = {}; snap.docs.forEach(function (d) { if (d.data()) stats[d.id] = d.data(); });
          var pl = players(), entries = pl.filter(function (p) { return stats[p.id]; }).map(function (p) { return { id: p.id, v: def.score(stats[p.id]) }; });
          var t = tierTickets(pl, entries, cfg()), res = { key: st.key, round: st.round, practice: !!st.practice, kind: st.kind, stats: stats, rank: t.rank, pts: st.practice ? {} : t.pts };
          var p = db.doc('result').set(res);
          if (!st.practice) {
            var rounds = Object.assign({}, RD.rounds || {}); rounds[st.round] = t.pts; RD = { rounds: rounds };
            p = p.then(function () { return db.doc('rounds').set({ rounds: rounds }); }).then(function () { ctx.setScores(K.sumRounds(rounds)); });
          }
          return p.then(function () { return setState(Object.assign({}, st, { phase: 'reveal', endsAt: 0, dur: 0 })); });
        });
      });
    }
    function onExpire(st) { if (st.phase === 'play') collect(); else if (st.phase === 'collect') score(); }

    /* ----- this phone's play ----- */
    function stopPlay(submit) {
      if (!play) return;
      var pl = play; play = null;
      cancelAnimationFrame(pl.raf); clearTimeout(pl.flush);
      var stats = pl.arena ? pl.arena.stop() : def.emptyStats();
      if (submit && !pl.local) {
        doneKeys[pl.key] = true; mineFinal[pl.key] = stats;
        db.doc('live/' + pl.key + '/' + myId).set(Object.assign({}, stats, { done: true })).catch(function () { ctx.flash('Your score did not send. Stay on this screen.'); });
      }
      pl.ov.close();
      L.render();
    }
    function startPlay(st) {
      var off = performance.now() - now(), t0 = st.startAt + off, late = performance.now() > t0 + 1200;
      var start = late ? performance.now() + 1500 : t0;
      var end = Math.min(start + st.dur * 1000, st.endsAt + GRACE - 600 + off);
      var ov = skill.overlay('sk-' + def.id);
      ov.el.innerHTML = '<div class="sk-hud"><span class="sk-k">' + esc(st.practice ? 'Practice' : 'Round ' + st.round) + ' · ' + esc(def.kinds[st.kind].label) + '</span><span class="sk-time">' + st.dur + '</span><span class="sk-score">0</span></div>' +
        '<div class="sk-stage"></div><div class="sk-count"><b></b><span>' + esc(def.kinds[st.kind].how) + '</span></div>';
      var stage = ov.el.querySelector('.sk-stage'), countEl = ov.el.querySelector('.sk-count'), timeEl = ov.el.querySelector('.sk-time'), scoreEl = ov.el.querySelector('.sk-score');
      var pl = play = { key: st.key, ov: ov, arena: null, raf: 0, flush: 0, last: 0 };
      function push() {
        if (!pl.arena || play !== pl) return;
        var s = pl.arena.stats(); scoreEl.textContent = def.hud ? def.hud(s) : def.score(s);
        var t = performance.now();
        if (t - pl.last > 900) { pl.last = t; db.doc('live/' + st.key + '/' + myId).set(s).catch(function () { }); }
        else if (!pl.flush) pl.flush = setTimeout(function () { pl.flush = 0; push(); }, 950 - (t - pl.last));
      }
      function frame() {
        if (play !== pl) return;
        var t = performance.now();
        if (t < start) { countEl.hidden = false; countEl.querySelector('b').textContent = Math.ceil((start - t) / 1000); }
        else if (!pl.arena) {
          countEl.hidden = true;
          pl.arena = def.arena(stage, { kind: st.kind, seed: st.seed, practice: st.practice, onChange: push, dur: st.dur });
          pl.arena.start();
        }
        if (pl.arena) {
          var left = Math.max(0, end - t);
          timeEl.textContent = Math.ceil(left / 1000); timeEl.classList.toggle('urgent', left <= 5000);
          if (left <= 0) { stopPlay(true); return; }
        }
        pl.raf = requestAnimationFrame(frame);
      }
      frame();
    }
    function syncPlay() {
      var st = S, mine = me();
      if (play && (st.phase === 'intro' || st.phase === 'reveal' || (st.phase === 'collect' && st.early) || play.key !== st.key)) stopPlay(st.phase !== 'intro' && play.key === st.key);
      if (!mine || ctx.tvEl || play || st.phase !== 'play' || doneKeys[st.key]) return;
      if (st.endsAt + GRACE - 1500 < now()) return; // too late to play this one
      doneKeys[st.key] = 'checking';
      db.doc('live/' + st.key + '/' + myId).get().then(function (d) {
        var v = d.exists ? d.data() : null;
        if (v && v.done) { doneKeys[st.key] = true; mineFinal[st.key] = v; L.render(); return; }
        doneKeys[st.key] = false;
        if (S.key === st.key && S.phase === 'play' && !play) startPlay(st);
      }).catch(function () { doneKeys[st.key] = false; });
    }

    /* ----- shared pieces ----- */
    function rows(stats) {
      return players().map(function (p) {
        var s = stats[p.id]; return { id: p.id, name: p.name, v: s ? def.score(s) : -1, text: s ? def.summary(s) : 'No score', done: s && s.done };
      }).sort(function (a, b) { return b.v - a.v; });
    }
    function resultRows() {
      if (!RES) return [];
      return rows(RES.stats || {}).map(function (r) { r.rank = (RES.rank || {})[r.id]; r.pts = (RES.pts || {})[r.id] || 0; return r; });
    }
    function scoringText() {
      var c = cfg(), pl = nums(c.placements, [5, 4, 3]);
      return 'Top ' + pl.length + ' get ' + pl.join(', ') + ' ' + cur + '. Top half get ' + Math.max(c.topHalf, c.participation) + ', everyone else ' + c.participation + '.';
    }

    /* ----- host panel ----- */
    function renderHost() {
      var el = ctx.hostEl; if (!el) return;
      var c = cfg(), ph = S.phase, last = !S.practice && S.round >= c.rounds, h = '<div class="card">';
      var title = ph === 'intro' ? def.name : (S.practice ? 'Practice' : 'Round ' + S.round + ' of ' + c.rounds) + ' · ' + def.kinds[S.kind].label;
      h += ph === 'play' || ph === 'collect' ? K.timerHTML(title) : '<div class="timerhead"><span class="lab">' + esc(title) + '</span></div>';
      var live = Object.keys(LIVE).length, done = Object.keys(LIVE).filter(function (id) { return LIVE[id] && LIVE[id].done; }).length;
      h += '<div class="stat" style="margin:8px 0 14px"><div><b>' + (S.round || 0) + '</b> <span>of ' + c.rounds + ' rounds</span></div>';
      if (ph === 'play' || ph === 'collect') h += '<div><b>' + live + '</b> <span>playing</span></div><div><b>' + done + '</b> <span>finished</span></div>';
      h += '</div><div class="row">';
      if (ph === 'intro') h += (c.practiceSec ? '<button class="btn" data-act="practice">Practice round (' + c.practiceSec + ' s)</button><button class="btn ghost" data-act="start">Skip practice, start round 1</button>' : '<button class="btn" data-act="start">Start round 1</button>');
      if (ph === 'play') h += '<button class="btn ghost" data-act="end">End the round now</button>';
      if (ph === 'collect') h += '<button class="btn" data-act="reveal">Show results now</button>';
      if (ph === 'reveal') {
        if (S.practice) h += '<button class="btn" data-act="start">Start round 1</button><button class="btn ghost" data-act="practice">Practice again</button>';
        else h += last ? '<button class="btn" data-act="finish">Finish game</button><button class="btn ghost" data-act="start">Play another round</button>' : '<button class="btn" data-act="start">Start round ' + (S.round + 1) + '</button><button class="btn ghost" data-act="finish">Finish game</button>';
      }
      h += '</div>';
      if (ph === 'intro') h += '<p class="hint" style="margin-top:12px">' + esc(def.hostHelp) + ' ' + esc(scoringText()) + ' The practice round pays nothing.</p>';
      if (ph === 'collect') h += '<p class="hint" style="margin-top:12px">Waiting a few seconds for slow phones to send their scores.</p>';
      h += '</div>';
      if ((ph === 'play' || ph === 'collect') && live) h += '<div class="card"><h2>Live</h2><ul class="lb">' + rows(LIVE).filter(function (r) { return r.v >= 0; }).map(function (r, i) { return '<li><span class="n">' + (i + 1) + '</span><span class="nm">' + skill.name(ctx, r, '<span class="sub">' + esc(r.text) + '</span>') + '</span><span class="v">' + r.v + '</span></li>'; }).join('') + '</ul></div>';
      if (ph === 'reveal' && RES && RES.key === S.key) h += '<div class="card"><h2>' + (S.practice ? 'Practice results' : 'Round results') + '</h2><ul class="lb">' + resultRows().map(function (r) { return '<li><span class="n">' + (r.rank || '–') + '</span><span class="nm">' + skill.name(ctx, r, '<span class="sub">' + esc(r.text) + '</span>') + '</span><span class="v">' + (S.practice ? '' : '+' + r.pts) + '</span></li>'; }).join('') + '</ul></div>';
      el.innerHTML = h;
    }

    /* ----- phone ----- */
    function renderPlayer() {
      var el = ctx.playerEl, ph = S.phase, h = '', kd = def.kinds[S.kind || def.order[0]];
      if (play) return; // the full-screen arena is up
      if (ph === 'intro') h = '<div class="card"><h2>' + esc(def.name) + '</h2><p>' + esc(def.intro) + '</p><p class="hint">Hold your phone upright. ' + (cfg().practiceSec ? 'A practice round comes first and pays nothing.' : '') + '</p></div>';
      else if (ph === 'play' || ph === 'collect') {
        var mine = mineFinal[S.key];
        h = '<div class="card">' + K.timerHTML(S.practice ? 'Practice' : 'Round ' + S.round) + '<h2>' + esc(kd.label) + '</h2>' +
          (mine ? '<div class="res"><span class="pts">' + esc(def.summary(mine)) + '</span></div><p>Done. Watch the TV while the others finish.</p>' : me() ? '<p>Get ready…</p>' : '<p>Watch the TV.</p>') + '</div>';
      } else if (ph === 'reveal') {
        if (!RES || RES.key !== S.key) h = '<div class="card"><h2>Counting</h2></div>';
        else {
          var rs = resultRows(), my = rs.find(function (r) { return r.id === myId; });
          h = '<div class="card"><div class="h3" style="margin-top:0">' + (S.practice ? 'Practice' : 'Round ' + S.round) + ' · ' + esc(kd.label) + '</div>' +
            (my ? '<div class="res">' + (S.practice ? '' : '<span class="pts">+' + my.pts + ' ' + esc(cur) + '</span>') + '<span>' + (my.rank ? '#' + my.rank + ' · ' : '') + esc(my.text) + '</span></div>' : '') +
            (S.practice ? '<p>That was practice. No ' + esc(cur) + ' yet.</p>' : '') + '</div>' +
            (!S.practice && ctx.standingsCard ? ctx.standingsCard({ label: 'Standings after round ' + S.round, gain: RES.pts }) : '') +
            '<div class="card"><h2>' + (S.practice ? 'Practice results' : 'This round') + '</h2><ul class="lb">' + rs.map(function (r) { return '<li' + (r.id === myId ? ' class="me"' : '') + '><span class="n">' + (r.rank || '–') + '</span><span class="nm">' + skill.name(ctx, r, '<span class="sub">' + esc(r.text) + '</span>') + '</span><span class="v">' + (S.practice ? '' : '+' + r.pts) + '</span></li>'; }).join('') + '</ul></div>';
        }
      }
      el.innerHTML = h;
    }

    /* ----- TV ----- */
    function renderTV() {
      var el = ctx.tvEl; if (!el) return;
      var c = cfg(), ph = S.phase, kd = def.kinds[S.kind || def.order[0]], kick = def.name + (S.practice ? ' · Practice' : S.round ? ' · Round ' + S.round + ' of ' + c.rounds : ''), h = '';
      if (ph === 'play' && now() < S.startAt) {
        h = K.tvHead(kick, esc(kd.label), false) + '<div class="sk-tvcount"><b>' + Math.ceil((S.startAt - now()) / 1000) + '</b><span>' + esc(kd.how) + '</span></div>';
        clearTimeout(tvT); tvT = setTimeout(L.render, 250);
      } else if (ph === 'play' || ph === 'collect') {
        h = K.tvHead(kick + ' · ' + esc(kd.label), ph === 'play' ? esc(kd.tv || 'Go!') : 'Time! Counting the scores', true) + skill.tvRace(ctx, rows(LIVE).map(function (r) { if (r.v < 0) { r.v = 0; r.text = '…'; } return r; }));
      } else if (ph === 'reveal' && RES && RES.key === S.key) {
        var rs = resultRows();
        h = K.tvHead(kick, S.practice ? 'Practice results · no ' + esc(cur) : esc(kd.label) + ' results', false) + skill.tvResults(ctx, rs, 6, !S.practice);
        if (!S.practice) h = K.tvRoundStandings(ctx, def.id + ':' + ctx.run + ':' + S.key, kick, RES.pts, L.render) || h;
      } else {
        h = K.tvHead(def.name, esc(def.name), false) + '<p class="tv-lede">' + esc(def.lede) + '</p><p class="tv-note">' + esc(scoringText()) + '</p>' + (def.tvDemo ? def.tvDemo(kd) : '');
      }
      el.innerHTML = h;
    }

    var L = K.loop(ctx, function () { return S; }, function () { syncPlay(); renderHost(); renderPlayer(); }, onExpire, renderTV);
    if (ctx.hostEl) ctx.hostEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]'); if (!b) return; var a = b.dataset.act;
      if (a === 'practice') begin(true); else if (a === 'start') begin(false); else if (a === 'end') collect(true); else if (a === 'reveal') score(); else if (a === 'finish') ctx.finish();
    });
    // bots play along on the host that runs the timers
    ctx.interval(function () {
      if (!(ctx.leads ? ctx.leads() : ctx.isHost) || S.phase !== 'play' || now() < S.startAt) return;
      if (!players().some(function (p) { return p.bot; })) return;
      writeBots(S, Math.min(1, (now() - S.startAt) / (S.dur * 1000)), false);
    }, 1500);

    var subK = null;
    function watch(key) {
      if (subK === key) return; subK = key; LIVE = {};
      db.collection('live/' + key).onSnapshot(function (s) {
        if (subK !== key) return; var v = {}; s.docs.forEach(function (d) { if (d.data()) v[d.id] = d.data(); }); LIVE = v;
        // everyone real has sent a final score: no need to wait out the grace period
        if (S.phase === 'collect' && (ctx.leads ? ctx.leads() : ctx.isHost) && players().every(function (p) { return LIVE[p.id] && LIVE[p.id].done; })) score();
        if (!play) L.render();
      });
    }
    db.doc('state').onSnapshot(function (s) { S = s.exists ? s.data() : { phase: 'intro', round: 0 }; if (S.key) watch(S.key); L.render(); });
    db.doc('result').onSnapshot(function (s) { RES = s.exists ? s.data() : null; if (RES) { RES.stats = RES.stats || {}; RES.pts = RES.pts || {}; RES.rank = RES.rank || {}; } L.render(); });
    db.doc('rounds').onSnapshot(function (s) { RD = s.exists ? Object.assign({ rounds: {} }, s.data()) : { rounds: {} }; if (!RD.rounds) RD.rounds = {}; });
    ctx.onPlayers(function () { L.render(); });
    ctx.onSettings(function () { L.render(); });
    L.render();
    return { destroy: function () { clearTimeout(tvT); stopPlay(false); L.stop(); } };
  }

  HOB.skill = skill;
})();
