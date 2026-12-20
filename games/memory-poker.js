/* Memory Poker. Game module for The House of Bing.
   Memorize a grid of cards, then pick two lettered card backs to add to the shared cards.
   Points = the hand you made (handPoints, by hand type) + a bonus for your place in the round (placements).
   The gaps between hand types are bigger than the place bonus, so a better hand type always scores more.
   Scoring is automatic and settings are host-adjustable. */
(function () {
  'use strict';
  var LET = 'ABCDEFGHIJKLMNOP', RANKS = '23456789TJQKA', SYM = { S: '♠', H: '♥', D: '♦', C: '♣' };
  var HAND = ['High card', 'One pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];
  var DEFAULTS = { cardCount: 8, memorizeSec: 20, pickSec: 30, rounds: 3, handPoints: '0,2,4,6,8,10,12,15,20', placements: '1', participation: 0, noPick: 0, perfect: 1, lettersEarly: false, cardStyle: 'standard' };

  /* ---------- poker and scoring (pure) ---------- */
  function parse(c) { return { r: RANKS.indexOf(c[0]) + 2, s: c[1] }; }
  function rk(r) { return r === 10 ? '10' : RANKS[r - 2]; }
  function ev(cs) {
    var r = cs.map(function (c) { return c.r; }).sort(function (a, b) { return b - a; });
    var flush = cs.every(function (c) { return c.s === cs[0].s; }), cnt = {};
    r.forEach(function (x) { cnt[x] = (cnt[x] || 0) + 1; });
    var g = Object.keys(cnt).map(function (k) { return [+k, cnt[k]]; }).sort(function (a, b) { return b[1] - a[1] || b[0] - a[0]; });
    var u = r.filter(function (x, i) { return r.indexOf(x) === i; }), sh = 0;
    if (u.length === 5) { if (u[0] - u[4] === 4) sh = u[0]; else if (u[0] === 14 && u[1] === 5) sh = 5; }
    if (sh && flush) return [8, sh];
    if (g[0][1] === 4) return [7, g[0][0], g[1][0]];
    if (g[0][1] === 3 && g[1][1] === 2) return [6, g[0][0], g[1][0]];
    if (flush) return [5].concat(r);
    if (sh) return [4, sh];
    if (g[0][1] === 3) return [3, g[0][0], g[1][0], g[2][0]];
    if (g[0][1] === 2 && g[1][1] === 2) return [2, g[0][0], g[1][0], g[2][0]];
    if (g[0][1] === 2) return [1, g[0][0], g[1][0], g[2][0], g[3][0]];
    return [0].concat(r);
  }
  function cmp(a, b) { for (var i = 0; i < Math.max(a.length, b.length); i++) { var d = (a[i] || 0) - (b[i] || 0); if (d) return d; } return 0; }
  function handName(sc) { return sc[0] === 8 && sc[1] === 14 ? 'Royal flush' : HAND[sc[0]]; }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function newDeck() { var d = []; for (var i = 0; i < RANKS.length; i++) for (var j = 0; j < 4; j++) d.push(RANKS[i] + 'SHDC'[j]); return shuffle(d); }
  function bestPossible(key) {
    var comm = key.community.map(parse), cs = key.cards.map(parse), best = null, letters = null, n = cs.length;
    for (var i = 0; i < n; i++) for (var j = i + 1; j < n; j++) {
      var s = ev(comm.concat([cs[i], cs[j]]));
      if (!best || cmp(s, best) > 0) { best = s; letters = [LET[i], LET[j]]; }
    }
    return { sc: best, letters: letters };
  }
  function parsePlacements(p) {
    var a = Array.isArray(p) ? p : String(p == null ? '' : p).split(/[\s,]+/).filter(Boolean).map(Number);
    a = a.filter(isFinite);
    return a.length ? a : DEFAULTS.placements.split(',').map(Number);
  }
  /* Points per hand type, High card .. Straight flush (9 values). Missing values repeat the last one. */
  function parseHandPoints(p) {
    var a = Array.isArray(p) ? p.map(Number) : String(p == null ? '' : p).split(/[\s,]+/).filter(Boolean).map(Number);
    a = a.filter(isFinite);
    if (!a.length) a = DEFAULTS.handPoints.split(',').map(Number);
    while (a.length < HAND.length) a.push(a[a.length - 1]);
    return a.slice(0, HAND.length);
  }
  function handClass(r) {
    if (r.cls != null) return +r.cls;
    var i = r.hand === 'Royal flush' ? 8 : HAND.indexOf(r.hand);
    return i < 0 ? null : i;
  }
  function ptsFor(r, c) {
    if (r.rank == null) return +c.noPick || 0;
    var pl = parsePlacements(c.placements), hp = parseHandPoints(c.handPoints), k = handClass(r);
    return (k == null ? 0 : hp[k]) + (r.rank <= pl.length ? pl[r.rank - 1] : (+c.participation || 0)) + (r.perfect ? (+c.perfect || 0) : 0);
  }
  /* Standings from a map of id -> points: [{id, name, pts, rank}], ties share a rank. */
  function standings(players, tot) {
    var st = players.map(function (p) { return { id: p.id, name: p.name || 'Player', pts: tot[p.id] || 0 }; })
      .sort(function (a, b) { return b.pts - a.pts || String(a.name).localeCompare(String(b.name)); });
    st.forEach(function (p, i) { p.rank = i && st[i - 1].pts === p.pts ? st[i - 1].rank : i + 1; });
    return st;
  }
  function computeRound(key, picks, players, c) {
    var comm = key.community.map(parse);
    var rows = players.map(function (p) {
      var pk = picks[p.id], sc = null, letters = null;
      if (pk && pk.round === key.round && Array.isArray(pk.letters) && pk.letters.length === 2 && pk.letters[0] !== pk.letters[1] &&
        pk.letters.every(function (l) { return LET.indexOf(l) >= 0 && LET.indexOf(l) < key.cards.length; })) {
        letters = pk.letters;
        sc = ev(comm.concat(letters.map(function (l) { return parse(key.cards[LET.indexOf(l)]); })));
      }
      return { id: p.id, name: p.name, letters: letters, sc: sc };
    });
    var best = bestPossible(key);
    var scored = rows.filter(function (r) { return r.sc; }).sort(function (a, b) { return cmp(b.sc, a.sc); });
    scored.forEach(function (r, i) { r.rank = i && cmp(scored[i - 1].sc, r.sc) === 0 ? scored[i - 1].rank : i + 1; });
    var out = rows.map(function (r) {
      var o = {
        id: r.id, name: r.name || 'Player', letters: r.letters || [], rank: r.sc ? r.rank : null, hand: r.sc ? handName(r.sc) : 'No pick', cls: r.sc ? r.sc[0] : null,
        perfect: !!(r.sc && cmp(r.sc, best.sc) === 0), hold: r.letters ? r.letters.map(function (l) { return key.cards[LET.indexOf(l)]; }) : []
      };
      o.pts = ptsFor(o, c); return o;
    });
    out.sort(function (a, b) { return (a.rank == null ? 999 : a.rank) - (b.rank == null ? 999 : b.rank) || String(a.name).localeCompare(String(b.name)); });
    return { round: key.round, community: key.community, cards: key.cards, best: { letters: best.letters, hand: handName(best.sc) }, rows: out };
  }
  function botPick(key, mem) {
    var comm = key.community.map(parse), known = [], n = key.cards.length, i;
    for (i = 0; i < n; i++) if (Math.random() < (mem || 0.5)) known.push(i);
    var bi = null, bs = null;
    for (var a = 0; a < known.length; a++) for (var b = a + 1; b < known.length; b++) {
      var s = ev(comm.concat([parse(key.cards[known[a]]), parse(key.cards[known[b]])]));
      if (!bs || cmp(s, bs) > 0) { bs = s; bi = [known[a], known[b]]; }
    }
    if (!bi) { var x = Math.floor(Math.random() * n), y; do { y = Math.floor(Math.random() * n); } while (y === x); bi = [x, y]; }
    return bi.map(function (i) { return LET[i]; });
  }

  if (typeof module !== 'undefined') module.exports = { ev: ev, cmp: cmp, handName: handName, computeRound: computeRound, ptsFor: ptsFor, parsePlacements: parsePlacements, parseHandPoints: parseHandPoints, standings: standings, bestPossible: bestPossible, botPick: botPick, newDeck: newDeck, DEFAULTS: DEFAULTS };
  if (typeof window === 'undefined' || !window.HOB) return;

  /* ---------- the game ---------- */
  window.HOB.register({
    id: 'memory-poker',
    name: 'Memory Poker',
    blurb: 'Memorize the grid, then pick the two hidden cards that make the best hand.',
    minPlayers: 2,
    defaults: DEFAULTS,
    settings: [
      { key: 'cardCount', label: 'Cards to remember', type: 'number', min: 4, max: 16, presets: [8, 12, 16] },
      { key: 'memorizeSec', label: 'Memorize seconds', type: 'number', min: 3, max: 120 },
      { key: 'pickSec', label: 'Pick seconds', type: 'number', min: 5, max: 180 },
      { key: 'rounds', label: 'Rounds', type: 'number', min: 1, max: 20 },
      { key: 'handPoints', label: 'Points by hand: high card, pair, two pair, trips, straight, flush, full house, quads, straight flush', type: 'text' },
      { key: 'placements', label: 'Bonus by place in the round (comma separated)', type: 'text' },
      { key: 'participation', label: 'Place bonus below that list', type: 'number', min: -99, max: 99 },
      { key: 'noPick', label: 'Points for no pick', type: 'number', min: -99, max: 99 },
      { key: 'perfect', label: 'Bonus for the best possible pair', type: 'number', min: -99, max: 99 },
      { key: 'lettersEarly', label: 'Show letters while memorizing', type: 'checkbox' },
      { key: 'cardStyle', label: 'Card design', type: 'select', options: [{ v: 'standard', label: 'Standard: pips and face cards' }, { v: 'simple', label: 'Simple: big rank and one suit' }], hint: 'Applies on the TV, phones and the intro.' }
    ],
    create: function (ctx) {
      var db = ctx.db, esc = ctx.esc, now = ctx.now, isHost = ctx.isHost, myId = ctx.myId, cur = ctx.currency || 'tickets';
      var S = { phase: 'lobby', round: 0 }, RES = null, RD = { rounds: {} }, PICKS = {}, KEY = null, LP = null;
      var adv = false, saving = false, dirty = false, lastZero = false, dead = false;

      function cfg() {
        var s = ctx.settings(), n = function (v, d, lo, hi) { v = parseInt(v, 10); return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
        return {
          cardCount: n(s.cardCount, 8, 4, 16), memorizeSec: n(s.memorizeSec, 20, 3, 120), pickSec: n(s.pickSec, 30, 5, 180), rounds: n(s.rounds, 3, 1, 20),
          handPoints: parseHandPoints(s.handPoints), placements: parsePlacements(s.placements), participation: +s.participation || 0, noPick: +s.noPick || 0, perfect: +s.perfect || 0, lettersEarly: !!s.lettersEarly, cardStyle: s.cardStyle === 'simple' ? 'simple' : 'standard'
        };
      }
      var timeLeft = function () { return S.endsAt ? Math.max(0, Math.ceil((S.endsAt - now()) / 1000)) : 0; };
      var fail = function (m, e) { ctx.flash(m + ((e && (e.message || e.code)) || e || '')); };

      function gameTotals() {
        var t = {}, R = RD.rounds || {};
        for (var r in R) for (var id in (R[r] || {})) t[id] = (t[id] || 0) + R[r][id];
        return t;
      }
      function pushScores() { ctx.setScores(gameTotals()); }

      /* ----- host actions ----- */
      function startRound() {
        if (adv) return; adv = true;
        var c = cfg(), d = newDeck(), n = c.cardCount, cards = d.slice(0, n), comm = d.slice(n, n + 3), round = (S.round || 0) + 1;
        return db.doc('key').set({ round: round, cards: cards, community: comm }).then(function () {
          KEY = { round: round, cards: cards, community: comm };
          return db.doc('state').set({ phase: 'memorize', round: round, n: cards.length, cards: cards, community: null, dur: c.memorizeSec, endsAt: now() + c.memorizeSec * 1000 });
        }).catch(function (e) { fail('Could not start: ', e); }).then(function () { adv = false; });
      }
      function goPick() {
        if (adv || !KEY) return; adv = true;
        var c = cfg();
        return db.doc('state').set({ phase: 'pick', round: KEY.round, n: KEY.cards.length, cards: null, community: KEY.community, dur: c.pickSec, endsAt: now() + c.pickSec * 1000 }).then(function () {
          var p = Promise.resolve();
          ctx.players().filter(function (x) { return x.bot; }).forEach(function (b) {
            p = p.then(function () { return db.doc('picks/' + b.id).set({ round: KEY.round, letters: botPick(KEY, b.mem), locked: true, at: now() }); });
          });
          return p;
        }).catch(function (e) { fail('Could not open picking: ', e); }).then(function () { adv = false; });
      }
      function goReveal() {
        if (adv || !KEY) return; adv = true;
        return db.collection('picks').get().then(function (snap) {
          var picks = {}; snap.docs.forEach(function (d) { picks[d.id] = d.data(); });
          var res = computeRound(KEY, picks, ctx.players(), cfg());
          var m = {}; res.rows.forEach(function (r) { m[r.id] = r.pts; });
          var rounds = Object.assign({}, RD.rounds || {}); rounds[KEY.round] = m; RD = { rounds: rounds };
          return db.doc('result').set(res).then(function () { return db.doc('rounds').set({ rounds: rounds }); }).then(function () {
            pushScores();
            return db.doc('state').set({ phase: 'reveal', round: KEY.round, n: KEY.cards.length, cards: KEY.cards, community: KEY.community, dur: 0, endsAt: 0 });
          });
        }).catch(function (e) { fail('Could not score: ', e); }).then(function () { adv = false; });
      }
      function rescore() {
        if (!RES || RES.round !== S.round) return;
        var c = cfg(), rows = RES.rows.map(function (r) { return Object.assign({}, r, { pts: ptsFor(r, c) }); });
        var m = {}; rows.forEach(function (r) { m[r.id] = r.pts; });
        var rounds = Object.assign({}, RD.rounds || {}); rounds[RES.round] = m; RD = { rounds: rounds };
        ctx.enqueue(function () {
          return db.doc('result').set(Object.assign({}, RES, { rows: rows })).then(function () { return db.doc('rounds').set({ rounds: rounds }); }).then(function () { pushScores(); ctx.flash('Round re-scored with the current settings.'); });
        });
      }
      function extend() { ctx.enqueue(function () { return db.doc('state').set(Object.assign({}, S, { endsAt: Math.max(S.endsAt || 0, now()) + 10000, dur: (S.dur || 0) + 10 })); }); }

      /* ----- player actions ----- */
      function getLP() { return LP && LP.round === S.round ? LP : { round: S.round, letters: [], locked: false }; }
      function savePick() {
        if (saving) { dirty = true; return; } saving = true;
        (function loop() {
          dirty = false; var p = getLP();
          return db.doc('picks/' + myId).set({ round: p.round, letters: p.letters, locked: p.locked, at: now() }).then(function () { if (dirty) return loop(); });
        })().catch(function () { ctx.flash('Your pick did not save. Tap again.'); }).then(function () { saving = false; });
      }
      function tapLetter(l) {
        if (S.phase !== 'pick' || timeLeft() <= 0) return;
        var p = getLP(); if (p.locked) return;
        var letters = p.letters.slice(), i = letters.indexOf(l);
        if (i >= 0) letters.splice(i, 1); else { if (letters.length >= 2) letters.shift(); letters.push(l); }
        LP = { round: S.round, letters: letters, locked: false }; render(); savePick();
      }
      function toggleLock() {
        if (S.phase !== 'pick' || timeLeft() <= 0) return;
        var p = getLP(); if (p.letters.length < 2) return;
        LP = { round: S.round, letters: p.letters, locked: !p.locked }; render(); savePick();
      }

      /* ----- rendering ----- */
      function faceHTML(code, letter, cls) {
        var c = parse(code), red = (c.s === 'H' || c.s === 'D') ? ' red' : '', lt = letter ? '<span class="lt">' + letter + '</span>' : '';
        if (cfg().cardStyle === 'standard' && window.HOBCards) return '<div class="pc std' + red + ' ' + (cls || '') + '">' + HOBCards.svg(code) + lt + '</div>';
        return '<div class="pc' + red + ' ' + (cls || '') + '"><span class="rk">' + rk(c.r) + '</span><span class="st">' + SYM[c.s] + '</span>' + (letter ? '<span class="lt">' + letter + '</span>' : '') + '</div>';
      }
      function timerHTML(label) { return '<div class="timerhead"><span class="lab">' + label + '</span><span class="big" data-timer></span></div><div class="tbar"><i></i></div>'; }

      function renderHost() {
        var el = ctx.hostEl; if (!el) return;
        var c = cfg(), ph = S.phase, pl = ctx.players();
        var names = { lobby: 'Ready', memorize: 'Memorize', pick: 'Pick two', reveal: 'Reveal' };
        var picked = pl.filter(function (p) { var k = PICKS[p.id]; return k && k.round === S.round && k.letters && k.letters.length === 2; });
        var locked = picked.filter(function (p) { return PICKS[p.id].locked; }).length;
        var last = S.round >= c.rounds, btns = '';
        if (ph === 'lobby') btns = '<button class="btn" data-act="start"' + (pl.length ? '' : ' disabled') + '>Start round ' + ((S.round || 0) + 1) + '</button>';
        if (ph === 'memorize') btns = '<button class="btn" data-act="skip">Skip to picking</button><button class="btn ghost" data-act="more">+10 sec</button>';
        if (ph === 'pick') btns = '<button class="btn" data-act="end">End picking now</button><button class="btn ghost" data-act="more">+10 sec</button>';
        if (ph === 'reveal') btns = (last ? '<button class="btn" data-act="finish">Finish game</button><button class="btn ghost" data-act="start">Play another round</button>' : '<button class="btn" data-act="start">Start round ' + (S.round + 1) + '</button><button class="btn ghost" data-act="finish">Finish game</button>') + '<button class="btn ghost" data-act="rescore">Re-score round</button>';
        var timed = ph === 'memorize' || ph === 'pick';
        var chips = '';
        if (ph === 'lobby' || ph === 'reveal') {
          chips = '<div class="row" style="margin-top:12px"><span class="hint">Cards next round</span>' + [8, 12, 16].map(function (n) { return '<button class="btn sm' + (c.cardCount === n ? '' : ' ghost') + '" data-act="cards" data-n="' + n + '">' + n + (n === 16 ? ' · sudden death' : '') + '</button>'; }).join('') + '</div>' +
            '<div class="row" style="margin-top:8px"><span class="hint">Card design</span>' + [['standard', 'Standard'], ['simple', 'Simple']].map(function (d) { return '<button class="btn sm' + (c.cardStyle === d[0] ? '' : ' ghost') + '" data-act="design" data-v="' + d[0] + '">' + d[1] + '</button>'; }).join('') + '</div>';
        }
        var h = '<div class="card"><div class="timerhead"><span class="lab">' + names[ph] + '</span>' + (timed ? '<span class="big" data-timer></span>' : '') + '</div>' + (timed ? '<div class="tbar"><i></i></div>' : '') +
          '<div class="stat" style="margin:8px 0 14px"><div><b>' + (S.round || 0) + '</b> <span>of ' + c.rounds + ' rounds</span></div>' + (ph === 'pick' ? '<div><b>' + picked.length + '</b> <span>picked, ' + locked + ' locked</span></div>' : '') + '</div><div class="row">' + btns + '</div>' + chips +
          (ph === 'lobby' ? '<p class="hint" style="margin-top:12px">Keep this page open during rounds. This device runs the timers.</p>' : '') + '</div>';
        if (ph === 'pick') {
          var missing = pl.filter(function (p) { var k = PICKS[p.id]; return !(k && k.round === S.round && k.letters && k.letters.length === 2); });
          if (missing.length) h += '<div class="card"><div class="h3" style="margin-top:0">Still picking</div><div class="names">' + missing.map(function (p) { return '<span>' + esc(p.name) + '</span>'; }).join('') + '</div></div>';
        }
        if (ph === 'reveal' && RES && RES.round === S.round) {
          h += '<div class="card"><h2>Round ' + RES.round + ' results</h2><p>Best available: ' + esc(RES.best.hand) + ' with ' + esc(RES.best.letters.join(' + ')) + '.</p><div class="scroll"><table><tr><th>#</th><th>Player</th><th>Picks</th><th>Hand</th><th>' + esc(cur) + '</th></tr>' +
            RES.rows.map(function (r) { return '<tr><td>' + (r.rank == null ? '–' : r.rank) + '</td><td>' + esc(r.name) + '</td><td>' + esc((r.letters || []).join(' ')) + '</td><td>' + esc(r.hand) + (r.perfect ? ' ★' : '') + '</td><td><b>+' + r.pts + '</b></td></tr>'; }).join('') + '</table></div></div>';
        }
        el.innerHTML = h;
      }

      function renderPlayer() {
        var el = ctx.playerEl, ph = S.phase, c = cfg(), h = '';
        if (ph === 'lobby') {
          h = '<div class="card"><h2>Memory Poker</h2><p>A grid of cards flashes up. Memorize as many as you can. Then the cards flip and get letters. Pick the two letters that, with the shared cards, make the best poker hand.</p><p class="hint">Round ' + ((S.round || 0) + 1) + ' of ' + c.rounds + ' is about to start.</p></div>';
        } else if (ph === 'memorize') {
          h = '<div class="card">' + timerHTML('Memorize') + '<div class="table"><div class="cards">' + (S.cards || []).map(function (cd, i) { return faceHTML(cd, c.lettersEarly ? LET[i] : ''); }).join('') + '</div></div><p class="hint" style="margin-top:10px">The cards flip over and get letters when time runs out.</p></div>';
        } else if (ph === 'pick') {
          var p = getLP(), done = timeLeft() <= 0;
          h = '<div class="card">' + timerHTML('Pick two') + '<div class="h3" style="margin-top:0">Shared cards</div><div class="table"><div class="comm">' + (S.community || []).map(function (cd) { return faceHTML(cd); }).join('') + '</div></div>' +
            '<div class="h3">Tap the two hidden cards to add</div><div class="table"><div class="cards">' + LET.slice(0, S.n || 16).split('').map(function (l) { var i = p.letters.indexOf(l); return '<button class="pc back' + (i >= 0 ? ' sel' : '') + '" data-l="' + l + '" aria-pressed="' + (i >= 0) + '" aria-label="Card ' + l + '">' + (i >= 0 ? '<span class="num">' + (i + 1) + '</span>' : '') + l + '</button>'; }).join('') + '</div></div>' +
            '<div class="picksum">' + (p.letters.length ? 'Your picks: ' + esc(p.letters.join('  +  ')) : 'No cards chosen yet') + '</div>' +
            '<button class="btn block' + (p.locked ? ' ghost' : '') + '" data-lock' + (p.letters.length < 2 || done ? ' disabled' : '') + '>' + (done ? 'Time is up' : p.locked ? 'Locked in. Tap to change' : 'Lock in my picks') + '</button></div>';
        } else if (ph === 'reveal') {
          if (!RES || RES.round !== S.round) h = '<div class="card"><h2>Scoring</h2><p>Hang on.</p></div>';
          else {
            var r = RES.rows.find(function (x) { return x.id === myId; }), mineL = r ? (r.letters || []) : [], bestL = RES.best.letters;
            h = '<div class="card"><div class="h3" style="margin-top:0">Round ' + RES.round + '</div>';
            if (r && r.rank != null) {
              h += '<div class="res"><span class="rank">#' + r.rank + '</span><span>of ' + RES.rows.filter(function (x) { return x.rank != null; }).length + ' · ' + esc(r.hand) + '</span><span class="pts">+' + r.pts + ' ' + esc(cur) + '</span></div>' +
                '<div class="hold">' + RES.community.map(function (cd) { return faceHTML(cd); }).join('') + (r.hold || []).map(function (cd) { return faceHTML(cd, '', 'mine'); }).join('') + '</div>' + (r.perfect ? '<p style="color:var(--good)">Best hand available. Bonus earned.</p>' : '');
            } else h += '<div class="res"><span class="rank">–</span><span>No pick locked</span><span class="pts">+' + (r ? r.pts : 0) + ' ' + esc(cur) + '</span></div>';
            h += '<p>Best available from the grid: ' + esc(RES.best.hand) + ' with ' + esc(bestL.join(' + ')) + '.</p><div class="h3">The grid</div><div class="table"><div class="cards">' +
              RES.cards.map(function (cd, i) { return faceHTML(cd, LET[i], (mineL.indexOf(LET[i]) >= 0 ? 'mine ' : '') + (bestL.indexOf(LET[i]) >= 0 ? 'best' : '') + (mineL.indexOf(LET[i]) < 0 && bestL.indexOf(LET[i]) < 0 ? ' dim' : '')); }).join('') + '</div></div>' +
              '<p class="hint" style="margin-top:8px">Red ring: your picks. Blue ring: the best pair.</p></div>';
            h += phoneStandings();
          }
        }
        el.innerHTML = h;
      }

      /* Where every player stands in this game after the latest round, plus their place tonight. */
      // the guest's photo (or drawn portrait) beside the name, when the shell provides faces
      function nameCell(p, extra) { return (ctx.face ? ctx.face(p.id) : '') + '<span class="nm-t">' + esc(p.name) + (extra || '') + '</span>'; }
      function phoneStandings() {
        var pl = ctx.players(), gt = gameTotals(), st = standings(pl, gt), nt = standings(pl, ctx.totals());
        var me = st.find(function (p) { return p.id === myId; }), meN = nt.find(function (p) { return p.id === myId; }), gain = {};
        if (RES) RES.rows.forEach(function (r) { gain[r.id] = r.pts; });
        var h = '<div class="card"><div class="h3" style="margin-top:0">Standings after round ' + S.round + '</div>';
        if (me) h += '<div class="res"><span class="rank">#' + me.rank + '</span><span>of ' + st.length + ' in Memory Poker · ' + me.pts + ' ' + esc(cur) + '</span></div>' +
          (meN && (meN.pts !== me.pts || meN.rank !== me.rank) ? '<p class="hint" style="margin:4px 0 10px">Tonight overall: #' + meN.rank + ' of ' + nt.length + ' with ' + meN.pts + ' ' + esc(cur) + '.</p>' : '');
        h += '<ul class="lb">' + st.map(function (p) {
          return '<li' + (p.id === myId ? ' class="me"' : '') + '><span class="n">' + p.rank + '</span><span class="nm">' + nameCell(p, gain[p.id] != null ? '<span class="sub">+' + gain[p.id] + ' this round</span>' : '') + '</span><span class="v">' + p.pts + '</span></li>';
        }).join('') + '</ul></div>';
        return h;
      }

      /* ----- TV screen (read-only; ctx.tvEl is only set on the TV) ----- */
      var tvCols = function (n) { return n <= 4 ? n : n <= 8 ? Math.ceil(n / 2) : n <= 12 ? 6 : 8; };
      function tvHead(title, timed) {
        var c = cfg();
        return '<div class="tv-head"><div><div class="tv-kicker">Memory Poker' + (S.round ? ' · Round ' + S.round + ' of ' + c.rounds : '') + '</div><div class="tv-title">' + title + '</div></div>' +
          (timed ? '<div class="tv-clock"><span class="big" data-timer></span></div>' : '') + '</div>' + (timed ? '<div class="tbar tv-bar"><i></i></div>' : '');
      }
      /* This round's best hands, with the tickets each earned (top 6, so the "+ N more" row still fits on screen). The full standings follow on their own screen. */
      function tvRound(limit) {
        var rows = (RES && RES.round === S.round ? RES.rows : []).slice().sort(function (a, b) { return b.pts - a.pts || (a.rank || 99) - (b.rank || 99); });
        var li = rows.slice(0, limit).map(function (r) {
          return '<li class="' + (r.rank === 1 ? 'p1' : '') + '"><span class="n">' + (r.rank || '–') + '</span><span class="nm">' + nameCell(r, '<span class="sub">' + esc(r.hand) + (r.perfect ? ' ★' : '') + '</span>') + '</span><span></span><span class="gain">+' + r.pts + '</span></li>';
        }).join('');
        if (rows.length > limit) li += '<li class="more"><span></span><span class="nm">+ ' + (rows.length - limit) + ' more</span><span></span><span></span></li>';
        return '<ul class="tv-lb tv-round">' + li + '</ul>';
      }
      function renderTV() {
        var el = ctx.tvEl; if (!el) return;
        var c = cfg(), ph = S.phase, n = S.n || (S.cards && S.cards.length) || c.cardCount, pl = ctx.players(), h = '';
        el.style.setProperty('--cols', tvCols(n));
        if (ph === 'memorize') {
          h = tvHead('Memorize the cards', true) + '<div class="tv-felt"><div class="tv-cards">' + (S.cards || []).map(function (cd, i) { return faceHTML(cd, c.lettersEarly ? LET[i] : ''); }).join('') + '</div></div><p class="tv-note">The cards flip over and get letters when time runs out.</p>';
        } else if (ph === 'pick') {
          var locked = pl.filter(function (p) { var k = PICKS[p.id]; return k && k.round === S.round && k.locked; }).length;
          h = tvHead('Pick two on your phone', true) + '<div class="tv-pick"><div><div class="tv-sub">Shared cards</div><div class="tv-felt"><div class="tv-comm">' + (S.community || []).map(function (cd) { return faceHTML(cd); }).join('') + '</div></div>' +
            '<div class="tv-count"><b>' + locked + '</b> of ' + pl.length + ' locked in</div></div>' +
            '<div><div class="tv-sub">Hidden cards</div><div class="tv-felt"><div class="tv-cards">' + LET.slice(0, n).split('').map(function (l) { return '<div class="pc back"><span>' + l + '</span></div>'; }).join('') + '</div></div></div></div>';
        } else if (ph === 'reveal') {
          if (!RES || RES.round !== S.round) h = tvHead('Scoring…', false);
          else {
            var bestL = RES.best.letters;
            h = tvHead('Round ' + RES.round + ' reveal', false) + '<div class="tv-reveal"><div>' +
              '<div class="tv-sub">Shared cards</div><div class="tv-felt"><div class="tv-comm">' + RES.community.map(function (cd) { return faceHTML(cd); }).join('') + '</div></div>' +
              '<div class="tv-sub">The grid</div><div class="tv-felt"><div class="tv-cards">' + RES.cards.map(function (cd, i) { return faceHTML(cd, LET[i], bestL.indexOf(LET[i]) >= 0 ? 'best' : 'dim'); }).join('') + '</div></div>' +
              '<p class="tv-note">Best available: <b>' + esc(RES.best.hand) + '</b> with ' + esc(bestL.join(' + ')) + ' (blue ring).</p></div>' +
              '<div><div class="tv-sub">This round</div>' + tvRound(6) + '</div></div>';
            // after the reveal has had its moment, the whole table's Memory Poker standings
            if (ctx.tvStandings && ctx.tvAfter('mp:' + ctx.run + ':' + RES.round, null, render)) {
              var gain = {}, det = {};
              RES.rows.forEach(function (r) { gain[r.id] = r.pts; det[r.id] = r.hand + (r.perfect ? ' ★' : ''); });
              h = tvHead('Standings after round ' + RES.round, false) + ctx.tvStandings({ pts: gameTotals(), gain: gain, detail: det });
            }
          }
        } else {
          h = tvHead('Memory Poker', false) + '<p class="tv-lede">Memorize the grid. Then the cards flip and get letters. Pick the two that make the best poker hand with the shared cards.</p><p class="tv-note">Round ' + ((S.round || 0) + 1) + ' of ' + c.rounds + ' is about to start.</p>';
        }
        el.innerHTML = h;
      }

      function tickUI() {
        var t = timeLeft(), dur = Math.max(1, S.dur || 1);
        [ctx.hostEl, ctx.playerEl, ctx.tvEl].forEach(function (root) {
          if (!root) return;
          root.querySelectorAll('[data-timer]').forEach(function (e) { e.textContent = t; e.classList.toggle('urgent', t > 0 && t <= 5); });
          root.querySelectorAll('.tbar i').forEach(function (i) { i.style.width = Math.min(100, t / dur * 100) + '%'; });
        });
      }
      var raf = 0;
      function render() {
        if (dead || raf) return;
        raf = requestAnimationFrame(function () { raf = 0; if (dead) return; if (ctx.tvEl) renderTV(); else { renderHost(); renderPlayer(); } tickUI(); });
      }

      ctx.playerEl.addEventListener('click', function (e) {
        var b = e.target.closest('[data-l]'); if (b) { tapLetter(b.dataset.l); return; }
        if (e.target.closest('[data-lock]')) toggleLock();
      });
      if (ctx.hostEl) ctx.hostEl.addEventListener('click', function (e) {
        var b = e.target.closest('[data-act]'); if (!b) return; var a = b.dataset.act;
        if (a === 'start') startRound(); else if (a === 'skip') goPick(); else if (a === 'end') goReveal(); else if (a === 'more') extend();
        else if (a === 'finish') ctx.finish(); else if (a === 'rescore') rescore();
        else if (a === 'cards') ctx.setSettings({ cardCount: +b.dataset.n });
        else if (a === 'design') ctx.setSettings({ cardStyle: b.dataset.v });
      });

      /* ----- data ----- */
      var err = function () { };
      db.doc('state').onSnapshot(function (s) { S = s.exists ? s.data() : { phase: 'lobby', round: 0 }; if (LP && LP.round !== S.round) LP = null; render(); }, err);
      db.doc('result').onSnapshot(function (s) { RES = s.exists ? s.data() : null; render(); }, err);
      db.doc('rounds').onSnapshot(function (s) { RD = s.exists ? Object.assign({ rounds: {} }, s.data()) : { rounds: {} }; if (!RD.rounds) RD.rounds = {}; render(); }, err);
      if (isHost || ctx.tvEl) {
        // the TV reads picks only to count who has locked in
        db.collection('picks').onSnapshot(function (s) { PICKS = {}; s.docs.forEach(function (d) { PICKS[d.id] = d.data(); }); render(); }, err);
      }
      if (isHost) {
        db.doc('key').onSnapshot(function (s) { KEY = s.exists ? s.data() : null; }, err);
      }
      db.doc('picks/' + myId).onSnapshot(function (s) {
        if (s.exists) { var d = s.data(); if (!LP || LP.round !== d.round) { if (d.round === S.round) LP = { round: d.round, letters: d.letters || [], locked: !!d.locked }; } }
        render();
      }, err);
      ctx.onSettings(function () { render(); });
      ctx.onPlayers(function () { render(); });
      if (ctx.onTotals) ctx.onTotals(function () { render(); });

      ctx.interval(function () {
        tickUI();
        var z = S.phase === 'pick' && timeLeft() === 0;
        if (z !== lastZero) { lastZero = z; render(); }
        if ((ctx.leads ? ctx.leads() : isHost) && S.endsAt && now() >= S.endsAt + 300) { if (S.phase === 'memorize') goPick(); else if (S.phase === 'pick') goReveal(); }
      }, 250);
      render();
      return { destroy: function () { dead = true; } };
    }
  });
})();
