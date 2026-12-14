/* Quick Draw. Reflex game for The House of Bing.
   Every phone says WAIT, then flashes BING! Tap as fast as you can. Fake words (BONG! BLING!)
   flash the same way: tap on one and that draw is a foul. Everyone plays the heat at once; your
   time is the average of your best draws. The two fastest meet in a final on the TV, first to
   win `to` draws.

   Fair timing: each phone times its own reaction, from the frame that showed BING to the tap's
   own timestamp (performance.now clock). Network delay never touches a reaction time; the synced
   clock only lines the draws up so the room plays together. Under 100 ms counts as a jump start. */
(function () {
  'use strict';
  var DEFAULTS = { draws: 5, practiceDraws: 2, to: 3, placements: '4,3,2', topHalf: 2, participation: 1, finalist: 2, champion: 5 };
  var PENALTY = 1000, MIN_MS = 100, WINDOW = 1500, READY = 1200, RESULT = 2200;
  var FAKES = ['BONG!', 'BLING!', 'BINGO?', 'BIN!', 'KING!', 'BRING!', 'BUNG!', 'BEING!'];
  var SK = typeof window !== 'undefined' && window.HOB && window.HOB.skill ? window.HOB.skill : require('./skill-kit.js');

  /* The draws of one heat or final, in ms from its start. Same for every phone with the same seed.
     [{i, ready, go, end, next, fakes: [{at, until, word}]}] */
  function schedule(seed, n, practice) {
    var r = SK.rng(SK.mix(seed, 77)), t = 0, out = [];
    for (var i = 0; i < n; i++) {
      var ready = t, waitFrom = t + READY, wait = 1600 + Math.floor(r() * 2600), go = waitFrom + wait, fakes = [];
      var nf = practice ? (i ? 1 : 0) : i === 0 ? 0 : (r() < 0.65 ? 1 : 0) + (i >= 2 && r() < 0.4 ? 1 : 0);
      var slots = [];
      for (var k = 0; k < nf; k++) slots.push(waitFrom + 400 + Math.floor(r() * Math.max(1, wait - 1400)));
      slots.sort(function (a, b) { return a - b; });
      slots.forEach(function (at) {
        var prev = fakes[fakes.length - 1];
        if (prev && at < prev.until + 500) return;
        fakes.push({ at: at, until: at + 550, word: FAKES[Math.floor(r() * FAKES.length)] });
      });
      var end = go + WINDOW, next = end + RESULT;
      out.push({ i: i, ready: ready, go: go, end: end, next: next, fakes: fakes });
      t = next;
    }
    return out;
  }
  /* Where a moment (ms from start) falls: {i, stage: 'ready'|'wait'|'fake'|'go'|'result'|'done', fake} */
  function stageAt(sch, t) {
    if (t < 0) return { i: -1, stage: 'before' };
    for (var k = 0; k < sch.length; k++) {
      var d = sch[k]; if (t >= d.next) continue;
      if (t < d.ready + READY) return { i: k, stage: 'ready' };
      if (t < d.go) { var f = d.fakes.find(function (x) { return t >= x.at && t < x.until; }); return f ? { i: k, stage: 'fake', fake: f.word } : { i: k, stage: 'wait' }; }
      if (t < d.end) return { i: k, stage: 'go' };
      return { i: k, stage: 'result' };
    }
    return { i: sch.length, stage: 'done' };
  }
  function valOf(x) { return x && typeof x.ms === 'number' ? x.ms : PENALTY; }
  /* Heat time: average of the best `keep` draws, fouls and misses counting PENALTY ms. */
  function heatTime(taps, n) {
    taps = taps || {}; var v = [];
    for (var i = 0; i < n; i++) v.push(taps['d' + i] ? valOf(taps['d' + i]) : PENALTY);
    var keep = Math.max(1, Math.ceil(n * 0.6));
    v.sort(function (a, b) { return a - b; });
    return Math.round(v.slice(0, keep).reduce(function (a, b) { return a + b; }, 0) / keep);
  }
  function fouls(taps) { var f = 0; for (var k in (taps || {})) if (taps[k] && taps[k].foul) f++; return f; }
  function best(taps) { var b = null; for (var k in (taps || {})) if (taps[k] && typeof taps[k].ms === 'number' && (b == null || taps[k].ms < b)) b = taps[k].ms; return b; }
  /* One draw of the final: who takes it. a, b = that draw's results. Returns 'a', 'b' or null. */
  function duelPoint(a, b) {
    var va = a && typeof a.ms === 'number', vb = b && typeof b.ms === 'number';
    if (va && vb) return a.ms < b.ms ? 'a' : b.ms < a.ms ? 'b' : null;
    return va ? 'a' : vb ? 'b' : null;
  }
  function duelScore(A, B, upto) {
    var s = { a: 0, b: 0, by: [] };
    for (var i = 0; i < upto; i++) { var w = duelPoint((A || {})['d' + i], (B || {})['d' + i]); s.by.push(w); if (w) s[w]++; }
    return s;
  }
  function heatTickets(players, taps, n, c) {
    var entries = players.filter(function (p) { return taps[p.id]; }).map(function (p) { return { id: p.id, v: -heatTime(taps[p.id], n) }; });
    return SK.tierTickets(players, entries, c);
  }

  if (typeof module !== 'undefined') module.exports = { DEFAULTS: DEFAULTS, PENALTY: PENALTY, MIN_MS: MIN_MS, schedule: schedule, stageAt: stageAt, heatTime: heatTime, duelPoint: duelPoint, duelScore: duelScore, heatTickets: heatTickets, fouls: fouls, best: best };
  if (typeof window === 'undefined' || !window.HOB || !window.HOB.skill) return;
  var HOB = window.HOB;

  HOB.register({
    id: 'quick-draw',
    name: 'Quick Draw',
    blurb: 'Wait for BING, then tap first. Fake words are fouls. The two fastest meet in a final.',
    minPlayers: 2,
    defaults: DEFAULTS,
    settings: [
      { key: 'draws', label: 'Draws in the heat', type: 'number', min: 3, max: 10, presets: [5, 7] },
      { key: 'practiceDraws', label: 'Practice draws (0 = no practice)', type: 'number', min: 0, max: 5 },
      { key: 'to', label: 'Final: first to this many wins', type: 'number', min: 1, max: 5, presets: [2, 3] },
      { key: 'placements', label: 'Heat tickets for 1st, 2nd, 3rd…', type: 'text', hint: 'Comma separated, e.g. 4,3,2' },
      { key: 'topHalf', label: 'Heat tickets for the rest of the top half', type: 'number', min: 0, max: 20 },
      { key: 'participation', label: 'Heat tickets for everyone else', type: 'number', min: 0, max: 10 },
      { key: 'finalist', label: 'Bonus for both finalists', type: 'number', min: 0, max: 20 },
      { key: 'champion', label: 'Bonus for the champion', type: 'number', min: 0, max: 30 }
    ],
    create: function (ctx) {
      var K = HOB.kit, db = ctx.db, esc = ctx.esc, now = ctx.now, myId = ctx.myId, cur = ctx.currency || 'tickets';
      var S = { phase: 'intro' }, TAPS = {}, RES = null, busy = false, play = null, botDone = {};

      function cfg() {
        var s = ctx.settings();
        return {
          draws: K.int(s.draws, 5, 3, 10), practiceDraws: K.int(s.practiceDraws, 2, 0, 5), to: K.int(s.to, 3, 1, 5), placements: s.placements,
          topHalf: K.int(s.topHalf, 2, 0, 20), participation: K.int(s.participation, 1, 0, 10), finalist: K.int(s.finalist, 2, 0, 20), champion: K.int(s.champion, 5, 0, 30)
        };
      }
      var players = function () { return ctx.players(); };
      var nameOf = function (id) { var p = players().find(function (x) { return x.id === id; }); return p ? p.name : 'Someone'; };
      var personOf = function (id) { return players().find(function (x) { return x.id === id; }) || { id: id, name: 'Someone' }; };
      function inThis(id) { return S.phase === 'final' ? (S.finalists || []).indexOf(id) >= 0 : S.phase === 'heat'; }
      function setState(st) { S = st; return db.doc('state').set(st); }
      function guard(f) { if (busy) return; busy = true; Promise.resolve().then(f).catch(function (e) { ctx.flash('Something failed: ' + ((e && e.message) || e)); }).then(function () { busy = false; }); }
      function sch() { return S.seed ? schedule(S.seed, S.n, S.practice) : []; }
      function rid() { return Math.random().toString(36).slice(2, 7); }

      /* ----- host ----- */
      function heat(practice) {
        guard(function () {
          var c = cfg(), n = practice ? Math.max(1, c.practiceDraws) : c.draws, seed = (Math.random() * 2147483647) | 0, startAt = now() + 4000, sc = schedule(seed, n, practice);
          return setState({ phase: 'heat', practice: !!practice, n: n, seed: seed, key: (practice ? 'p' : 'h') + rid(), startAt: startAt, endsAt: startAt + sc[n - 1].next + 1500, dur: Math.round((sc[n - 1].next + 1500) / 1000) });
        });
      }
      function scoreHeat() {
        guard(function () {
          var st = S;
          return db.collection('taps/' + st.key).get().then(function (snap) {
            var taps = {}; snap.docs.forEach(function (d) { if (d.data()) taps[d.id] = d.data(); });
            var pl = players(), t = heatTickets(pl, taps, st.n, cfg()), times = {};
            pl.forEach(function (p) { if (taps[p.id]) times[p.id] = heatTime(taps[p.id], st.n); });
            var order = Object.keys(times).sort(function (a, b) { return times[a] - times[b]; });
            var res = { key: st.key, practice: !!st.practice, n: st.n, taps: taps, times: times, rank: t.rank, pts: st.practice ? {} : t.pts, finalists: order.slice(0, 2) };
            var p = db.doc('result').set(res);
            if (!st.practice) p = p.then(function () { return db.doc('rounds').set({ rounds: { heat: t.pts } }); }).then(function () { ctx.setScores(t.pts); });
            return p.then(function () { return setState(Object.assign({}, st, { phase: 'heatres', endsAt: 0, dur: 0 })); });
          });
        });
      }
      function final() {
        guard(function () {
          var c = cfg(), f = (RES && RES.finalists) || [];
          if (f.length < 2) { ctx.flash('The final needs two players with a heat time.'); return; }
          var n = 2 * c.to + 1, seed = (Math.random() * 2147483647) | 0, startAt = now() + 6000, sc = schedule(seed, n, false);
          return setState({ phase: 'final', finalists: f.slice(0, 2), to: c.to, n: n, seed: seed, key: 'f' + rid(), startAt: startAt, endsAt: startAt + sc[n - 1].next + 1500, dur: Math.round((sc[n - 1].next + 1500) / 1000), heatKey: RES.key });
        });
      }
      function crown() {
        guard(function () {
          var st = S;
          return db.collection('taps/' + st.key).get().then(function (snap) {
            var taps = {}; snap.docs.forEach(function (d) { if (d.data()) taps[d.id] = d.data(); });
            var a = st.finalists[0], b = st.finalists[1], s = duelScore(taps[a], taps[b], st.n), c = cfg();
            var win = s.a > s.b ? a : s.b > s.a ? b : ((best(taps[a]) || 9999) <= (best(taps[b]) || 9999) ? a : b);
            return db.doc('rounds').get().then(function (d) {
              var rounds = (d.exists && d.data().rounds) || {}, fin = {};
              fin[a] = c.finalist; fin[b] = c.finalist; fin[win] += c.champion;
              rounds.final = fin;
              return db.doc('rounds').set({ rounds: rounds }).then(function () {
                ctx.setScores(K.sumRounds(rounds));
                return db.doc('champ').set({ key: st.key, winner: win, a: s.a, b: s.b, by: s.by, pts: fin, taps: taps });
              });
            }).then(function () { return setState(Object.assign({}, st, { phase: 'champ', endsAt: 0, dur: 0 })); });
          });
        });
      }
      function onExpire(st) { if (st.phase === 'heat') scoreHeat(); else if (st.phase === 'final') crown(); }
      // the final ends as soon as someone reaches `to`
      function checkFinal() {
        if (S.phase !== 'final' || !(ctx.leads ? ctx.leads() : ctx.isHost)) return;
        var a = S.finalists[0], b = S.finalists[1], s = duelScore(TAPS[a], TAPS[b], S.n), st = stageAt(sch(), now() - S.startAt);
        if ((s.a >= S.to || s.b >= S.to) && (st.stage === 'result' || st.stage === 'ready' || st.stage === 'done')) crown();
      }
      // bots tap at the end of each draw, on the screen that runs the timers
      function botTaps() {
        if (!(ctx.leads ? ctx.leads() : ctx.isHost) || (S.phase !== 'heat' && S.phase !== 'final')) return;
        var sc = sch(), t = now() - S.startAt, p = Promise.resolve();
        players().filter(function (x) { return x.bot && inThis(x.id); }).forEach(function (b) {
          sc.forEach(function (d) {
            var k = S.key + b.id + d.i; if (t < d.end || botDone[k]) return; botDone[k] = 1;
            var r = Math.random(), v = r < 0.08 ? { foul: 'fake' } : r < 0.12 ? { foul: 'early' } : { ms: 210 + Math.round(Math.random() * 230) };
            p = p.then(function () { return db.doc('taps/' + S.key + '/' + b.id + '/d' + d.i).set(v); });
          });
        });
        return p;
      }

      /* ----- this phone ----- */
      function stopPlay() { if (!play) return; var pl = play; play = null; cancelAnimationFrame(pl.raf); pl.ov.close(); L.render(); }
      function startPlay() {
        var st = S, sc = schedule(st.seed, st.n, st.practice), off = performance.now() - now(), mine = {}, goShown = {}, lastKey = '';
        var ov = SK.overlay('sk-qd');
        ov.el.innerHTML = '<div class="sk-hud"><span class="sk-k">' + esc(st.phase === 'final' ? 'Final' : st.practice ? 'Practice' : 'Heat') + '</span><span class="sk-draw"></span><span class="sk-score"></span></div><div class="qd-stage"><b></b><span></span></div>';
        var stageEl = ov.el.querySelector('.qd-stage'), big = stageEl.querySelector('b'), small = stageEl.querySelector('span'), drawEl = ov.el.querySelector('.sk-draw'), scoreEl = ov.el.querySelector('.sk-score');
        var pl = play = { key: st.key, ov: ov, raf: 0 };
        function local(t) { return t - off - st.startAt; } // ms from the start, on the host's clock
        function record(i, v) {
          if (mine['d' + i]) return; mine['d' + i] = v;
          db.doc('taps/' + st.key + '/' + myId + '/d' + i).set(v).catch(function () { ctx.flash('Your time did not send.'); });
        }
        function show(cls, b, s) { var k = cls + '|' + b + '|' + s; if (k === lastKey) return false; lastKey = k; stageEl.className = 'qd-stage ' + cls; big.textContent = b; small.textContent = s; return true; }
        function resText(v) { return !v ? 'Too slow' : v.foul === 'fake' ? 'Fake out! Foul' : v.foul ? 'Jumped the gun! Foul' : v.ms + ' ms'; }
        function frame() {
          if (play !== pl) return;
          var t = performance.now(), at = stageAt(sc, local(t)), d = sc[at.i], v = d ? mine['d' + d.i] : null;
          drawEl.textContent = at.i >= 0 && at.i < sc.length ? 'Draw ' + (at.i + 1) + ' of ' + sc.length : '';
          if (st.phase === 'final' && TAPS) { var a = st.finalists[0], bb = st.finalists[1], s = duelScore(a === myId ? Object.assign({}, TAPS[a], mine) : TAPS[a], bb === myId ? Object.assign({}, TAPS[bb], mine) : TAPS[bb], st.n); var meA = a === myId; scoreEl.textContent = (meA ? s.a : s.b) + ' – ' + (meA ? s.b : s.a); }
          else { var ok = Object.keys(mine).map(function (k) { return mine[k]; }).filter(function (x) { return typeof x.ms === 'number'; }); scoreEl.textContent = ok.length ? 'Best ' + Math.min.apply(null, ok.map(function (x) { return x.ms; })) + ' ms' : ''; }
          if (at.stage === 'before') show('ready', Math.ceil(-local(t) / 1000), 'Hands off the screen');
          else if (at.stage === 'done') { stopPlay(); return; }
          else if (v && at.stage !== 'result') show(v.foul ? 'foul' : 'hit', v.foul ? 'FOUL' : v.ms + ' ms', resText(v));
          else if (at.stage === 'ready') show('ready', 'READY', 'Hands off. Wait for BING!');
          else if (at.stage === 'wait') show('wait', 'WAIT…', '');
          else if (at.stage === 'fake') show('go', at.fake, '');
          else if (at.stage === 'go') { if (show('go', 'BING!', 'TAP!') && goShown[d.i] == null) goShown[d.i] = performance.now(); }
          else if (at.stage === 'result') { if (!v) record(d.i, { miss: 1 }); show(v && !v.foul ? 'hit' : 'foul', v && typeof v.ms === 'number' ? v.ms + ' ms' : v && v.foul ? 'FOUL' : 'TOO SLOW', resText(mine['d' + d.i])); }
          pl.raf = requestAnimationFrame(frame);
        }
        ov.el.addEventListener('pointerdown', function (e) {
          e.preventDefault();
          var ts = e.timeStamp > 1e12 || !e.timeStamp ? performance.now() : e.timeStamp;
          var at = stageAt(sc, local(ts)), d = sc[at.i]; if (!d || mine['d' + d.i]) return;
          if (at.stage === 'ready' || at.stage === 'wait') record(d.i, { foul: 'early' });
          else if (at.stage === 'fake') record(d.i, { foul: 'fake' });
          else if (at.stage === 'go') {
            if (goShown[d.i] == null) return; // BING not drawn on this phone yet
            var ms = Math.round(ts - goShown[d.i]);
            record(d.i, ms < MIN_MS ? { foul: 'early' } : { ms: ms });
          }
        });
        frame();
      }
      function syncPlay() {
        var running = (S.phase === 'heat' || S.phase === 'final') && players().some(function (p) { return p.id === myId && !p.bot; }) && inThis(myId) && !ctx.tvEl;
        if (play && (!running || play.key !== S.key)) stopPlay();
        if (running && !play && now() < S.endsAt - 2500) startPlay();
      }

      /* ----- shared ----- */
      function heatRows() {
        if (!RES) return [];
        return players().map(function (p) {
          var tp = RES.taps[p.id], t = RES.times[p.id], f = fouls(tp), b = best(tp);
          return { id: p.id, name: p.name, t: t == null ? 99999 : t, rank: RES.rank[p.id], pts: RES.pts[p.id] || 0, text: t == null ? 'No time' : 'Avg ' + t + ' ms' + (b != null ? ' · best ' + b : '') + (f ? ' · ' + f + ' foul' + (f > 1 ? 's' : '') : '') };
        }).sort(function (a, b) { return a.t - b.t; });
      }
      function drawRows(i) {
        return players().map(function (p) { var v = (TAPS[p.id] || {})['d' + i]; return { id: p.id, name: p.name, v: v }; }).filter(function (r) { return r.v && typeof r.v.ms === 'number'; })
          .sort(function (a, b) { return a.v.ms - b.v.ms; });
      }
      function scoringText() {
        var c = cfg(), pl = SK.nums(c.placements, [4, 3, 2]);
        return 'Heat: top ' + pl.length + ' get ' + pl.join(', ') + ' ' + cur + ', top half ' + Math.max(c.topHalf, c.participation) + ', everyone else ' + c.participation + '. Finalists +' + c.finalist + ', champion +' + c.champion + ' more.';
      }

      /* ----- host panel ----- */
      function renderHost() {
        var el = ctx.hostEl; if (!el) return;
        var c = cfg(), ph = S.phase, h = '<div class="card">';
        var title = { intro: 'Quick Draw', heat: S.practice ? 'Practice draws' : 'The heat', heatres: S.practice ? 'Practice results' : 'Heat results', final: 'The final', champ: 'Champion' }[ph];
        h += ph === 'heat' || ph === 'final' ? K.timerHTML(title) : '<div class="timerhead"><span class="lab">' + title + '</span></div>';
        h += '<div class="row" style="margin-top:10px">';
        if (ph === 'intro') h += c.practiceDraws ? '<button class="btn" data-act="practice">Practice (' + c.practiceDraws + ' draws)</button><button class="btn ghost" data-act="start">Skip practice, start the heat</button>' : '<button class="btn" data-act="start">Start the heat</button>';
        if (ph === 'heat') h += '<button class="btn ghost" data-act="end">End now</button>';
        if (ph === 'heatres') {
          if (S.practice) h += '<button class="btn" data-act="start">Start the heat</button><button class="btn ghost" data-act="practice">Practice again</button>';
          else if (RES && RES.finalists.length >= 2) h += '<button class="btn" data-act="final">Start the final: ' + esc(nameOf(RES.finalists[0])) + ' vs ' + esc(nameOf(RES.finalists[1])) + '</button><button class="btn ghost" data-act="finish">Finish without a final</button>';
          else h += '<button class="btn" data-act="finish">Finish game</button>';
        }
        if (ph === 'final') h += '<button class="btn ghost" data-act="crown">End the final now</button>';
        if (ph === 'champ') h += '<button class="btn" data-act="finish">Finish game</button>';
        h += '</div>';
        if (ph === 'intro') h += '<p class="hint" style="margin-top:12px">Everyone plays the heat on their phone at the same time: ' + c.draws + ' draws, scored on the average of their best ' + Math.ceil(c.draws * 0.6) + '. The two fastest play a final on the TV, first to ' + c.to + '. ' + esc(scoringText()) + '</p>';
        h += '</div>';
        if (ph === 'heatres' && RES && RES.key === S.key) h += '<div class="card"><h2>' + (S.practice ? 'Practice' : 'Heat') + '</h2><ul class="lb">' + heatRows().map(function (r) { return '<li><span class="n">' + (r.rank || '–') + '</span><span class="nm">' + SK.name(ctx, r, '<span class="sub">' + esc(r.text) + '</span>') + '</span><span class="v">' + (S.practice ? '' : '+' + r.pts) + '</span></li>'; }).join('') + '</ul></div>';
        el.innerHTML = h;
      }

      /* ----- phone ----- */
      function renderPlayer() {
        var el = ctx.playerEl, ph = S.phase, h = '';
        if (play) return;
        if (ph === 'intro') h = '<div class="card"><h2>Quick Draw</h2><p>Your phone says WAIT, then flashes BING! Tap as fast as you can. Fake words flash too: tap on one and that draw is a foul. Tapping early is a foul.</p><p class="hint">The two fastest play a final on the TV.' + (cfg().practiceDraws ? ' Practice draws come first.' : '') + '</p></div>';
        else if (ph === 'heat') h = '<div class="card"><h2>' + (S.practice ? 'Practice' : 'The heat') + '</h2><p>Done. Watch the TV.</p></div>';
        else if (ph === 'heatres') {
          if (!RES || RES.key !== S.key) h = '<div class="card"><h2>Timing…</h2></div>';
          else {
            var rows = heatRows(), my = rows.find(function (r) { return r.id === myId; });
            h = '<div class="card"><div class="h3" style="margin-top:0">' + (S.practice ? 'Practice' : 'Heat') + '</div>' + (my ? '<div class="res">' + (S.practice ? '' : '<span class="pts">+' + my.pts + ' ' + esc(cur) + '</span>') + '<span>' + (my.rank ? '#' + my.rank + ' · ' : '') + esc(my.text) + '</span></div>' : '') +
              (!S.practice && RES.finalists.length >= 2 ? '<p>Final: <b>' + esc(nameOf(RES.finalists[0])) + '</b> vs <b>' + esc(nameOf(RES.finalists[1])) + '</b>' + (RES.finalists.indexOf(myId) >= 0 ? '. That is you! Get ready.' : '') + '</p>' : '') + '</div>' +
              (!S.practice && ctx.standingsCard ? ctx.standingsCard({ label: 'Standings after the heat', gain: RES.pts }) : '') +
              '<div class="card"><h2>Times</h2><ul class="lb">' + rows.map(function (r) { return '<li' + (r.id === myId ? ' class="me"' : '') + '><span class="n">' + (r.rank || '–') + '</span><span class="nm">' + SK.name(ctx, r, '<span class="sub">' + esc(r.text) + '</span>') + '</span><span class="v">' + (S.practice ? '' : '+' + r.pts) + '</span></li>'; }).join('') + '</ul></div>';
          }
        } else if (ph === 'final') h = '<div class="card"><h2>The final</h2><p>' + esc(nameOf(S.finalists[0])) + ' vs ' + esc(nameOf(S.finalists[1])) + '. Watch the TV.</p></div>';
        else if (ph === 'champ' && CH) {
          h = '<div class="card"><div class="h3" style="margin-top:0">Champion</div><h2>' + esc(nameOf(CH.winner)) + '</h2><p>' + Math.max(CH.a, CH.b) + ' – ' + Math.min(CH.a, CH.b) + ' in the final.</p>' + (CH.pts[myId] ? '<div class="res"><span class="pts">+' + CH.pts[myId] + ' ' + esc(cur) + '</span></div>' : '') + '</div>' +
            (ctx.standingsCard ? ctx.standingsCard({ label: 'Quick Draw standings', gain: CH.pts }) : '');
        }
        el.innerHTML = h;
      }

      /* ----- TV ----- */
      var CH = null;
      function renderTV() {
        var el = ctx.tvEl; if (!el) return;
        var ph = S.phase, kick = 'Quick Draw', h = '';
        if (ph === 'heat') {
          var sc = sch(), at = stageAt(sc, now() - S.startAt), d = sc[at.i];
          kick += S.practice ? ' · Practice' : ' · The heat';
          if (at.stage === 'before') h = K.tvHead(kick, 'Phones up. Hands off the screen', false) + '<div class="sk-tvcount"><b>' + Math.ceil((S.startAt - now()) / 1000) + '</b><span>Wait for BING! Fake words are fouls.</span></div>';
          else if (at.stage === 'result' || (at.stage === 'ready' && at.i > 0)) {
            var i = at.stage === 'result' ? at.i : at.i - 1, rows = drawRows(i);
            h = K.tvHead(kick + ' · Draw ' + (i + 1) + ' of ' + sc.length, 'Fastest hands', false) + (rows.length ? SK.tvResults(ctx, rows.map(function (r, k) { return { id: r.id, name: r.name, rank: k + 1, text: r.v.ms + ' ms' }; }), 6, false) : '<p class="tv-lede">Nobody yet…</p>');
          } else h = K.tvHead(kick + (d ? ' · Draw ' + (d.i + 1) + ' of ' + sc.length : ''), 'Eyes on your phone', false) + '<div class="qd-tv ' + (at.stage === 'go' || at.stage === 'fake' ? 'go' : 'wait') + '"><b>' + (at.stage === 'go' ? 'BING!' : at.stage === 'fake' ? esc(at.fake) : 'WAIT…') + '</b></div>';
          tvAgain(120);
        } else if (ph === 'heatres' && RES && RES.key === S.key) {
          var hr = heatRows();
          h = K.tvHead(kick + (S.practice ? ' · Practice' : ' · Heat results'), S.practice ? 'Practice times · no ' + esc(cur) : (RES.finalists.length >= 2 ? 'Final: ' + esc(nameOf(RES.finalists[0])) + ' vs ' + esc(nameOf(RES.finalists[1])) : 'Heat results'), false) + SK.tvResults(ctx, hr, 6, !S.practice);
          if (!S.practice) h = K.tvRoundStandings(ctx, 'qd:' + ctx.run + ':' + S.key, kick + ' · After the heat', RES.pts, L.render) || h;
        } else if (ph === 'final') {
          var sc2 = sch(), at2 = stageAt(sc2, now() - S.startAt), a = S.finalists[0], b = S.finalists[1], s = duelScore(TAPS[a], TAPS[b], at2.stage === 'result' ? at2.i + 1 : Math.max(0, at2.i)), mid;
          if (at2.stage === 'before') mid = '<b>' + Math.ceil((S.startAt - now()) / 1000) + '</b><span>First to ' + S.to + '</span>';
          else if (at2.stage === 'result' || at2.stage === 'done') {
            var j = Math.min(at2.i, sc2.length - 1), w = duelPoint((TAPS[a] || {})['d' + j], (TAPS[b] || {})['d' + j]);
            mid = '<b class="sm">' + (w ? esc(nameOf(w === 'a' ? a : b)) : 'No point') + '</b><span>' + esc(tapText((TAPS[a] || {})['d' + j])) + ' · ' + esc(tapText((TAPS[b] || {})['d' + j])) + '</span>';
          } else if (at2.stage === 'go') mid = '<b class="go">BING!</b>';
          else if (at2.stage === 'fake') mid = '<b class="go">' + esc(at2.fake) + '</b>';
          else mid = '<b>WAIT…</b><span>Draw ' + (at2.i + 1) + '</span>';
          var side = function (id, n, cls) { var pips = ''; for (var k = 0; k < S.to; k++) pips += '<i' + (k < n ? ' class="on"' : '') + '></i>'; return '<div class="qd-side ' + cls + '">' + (ctx.face ? ctx.face(id) : '') + '<div class="qd-name">' + esc(nameOf(id)) + '</div><div class="qd-pips">' + pips + '</div></div>'; };
          h = K.tvHead(kick + ' · The final', 'First to ' + S.to + ' wins', false) + '<div class="qd-duel">' + side(a, s.a, 'l') + '<div class="qd-mid ' + (at2.stage === 'go' || at2.stage === 'fake' ? 'flash' : '') + '">' + mid + '</div>' + side(b, s.b, 'r') + '</div>';
          tvAgain(120);
        } else if (ph === 'champ' && CH && CH.key === S.key) {
          var hold = ctx.tvAfter('qd-champ:' + ctx.run, null, L.render);
          h = hold ? K.tvHead(kick + ' · Final standings', 'Quick Draw standings', false) + ctx.tvStandings({ gain: CH.pts }) :
            K.tvHead(kick + ' · Champion', 'Fastest hands in the House', false) + '<div class="qd-champ">' + (ctx.face ? ctx.face(CH.winner) : '') + '<div><div class="qd-name">' + esc(nameOf(CH.winner)) + '</div><p class="tv-note">Won the final ' + Math.max(CH.a, CH.b) + ' – ' + Math.min(CH.a, CH.b) + '.</p></div></div>';
        } else h = K.tvHead(kick, 'Quick Draw', false) + '<p class="tv-lede">Every phone says WAIT, then flashes BING! Tap first. Fake words flash too, and tapping on one is a foul. The two fastest meet in a final, right here.</p><p class="tv-note">' + esc(scoringText()) + '</p>';
        el.innerHTML = h;
      }
      var tvT = 0;
      function tvAgain(ms) { clearTimeout(tvT); tvT = setTimeout(L.render, ms); }
      function tapText(v) { return !v ? '…' : v.foul ? 'foul' : v.miss ? 'too slow' : v.ms + ' ms'; }

      var L = K.loop(ctx, function () { return S; }, function () { syncPlay(); renderHost(); renderPlayer(); }, onExpire, renderTV);
      ctx.interval(function () { botTaps(); checkFinal(); }, 300);
      if (ctx.hostEl) ctx.hostEl.addEventListener('click', function (e) {
        var b = e.target.closest('[data-act]'); if (!b) return; var a = b.dataset.act;
        if (a === 'practice') heat(true); else if (a === 'start') heat(false); else if (a === 'end') scoreHeat(); else if (a === 'final') final(); else if (a === 'crown') crown(); else if (a === 'finish') ctx.finish();
      });
      var subK = null;
      function watch(key) {
        if (subK === key) return; subK = key; TAPS = {};
        db.collection('taps/' + key).onSnapshot(function (s) { if (subK !== key) return; var v = {}; s.docs.forEach(function (d) { if (d.data()) v[d.id] = d.data(); }); TAPS = v; if (!play) L.render(); });
      }
      db.doc('state').onSnapshot(function (s) { S = s.exists ? s.data() : { phase: 'intro' }; if (S.finalists) S.finalists = S.finalists || []; if (S.key) watch(S.key); L.render(); });
      db.doc('result').onSnapshot(function (s) { RES = s.exists ? s.data() : null; if (RES) { RES.taps = RES.taps || {}; RES.times = RES.times || {}; RES.rank = RES.rank || {}; RES.pts = RES.pts || {}; RES.finalists = RES.finalists || []; } L.render(); });
      db.doc('champ').onSnapshot(function (s) { CH = s.exists ? s.data() : null; if (CH) { CH.pts = CH.pts || {}; } L.render(); });
      ctx.onPlayers(function () { L.render(); });
      ctx.onSettings(function () { L.render(); });
      L.render();
      return { destroy: function () { clearTimeout(tvT); stopPlay(); L.stop(); } };
    }
  });
})();
