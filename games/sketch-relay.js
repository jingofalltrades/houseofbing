/* Sketch Relay. Game module for The House of Bing.
   Drawing telephone in chains. A few players in each chain (`books`, default 2) start a book with
   a prompt and draw it; each book passes down the chain, alternating guess and draw, so every
   player works on one or two books. The screen plays every book back. Fewer books than players
   keeps the playback short (15 guests = 6 books, 20 guests = 8). */
(function () {
  'use strict';
  var DEFAULTS = {
    rounds: 1, chainSize: 5, books: 2, drawSec: 90, guessSec: 25, participation: 1, favorite: 3, match: 1,
    prompts: 'A cat running for mayor\nDinosaur at a birthday party\nA very nervous ghost\nGrandma on a skateboard\nThe world\'s worst haircut\nA shark at a job interview\nKaraoke gone wrong\nA wedding on the moon\nA penguin stuck in traffic\nA pizza that is too hot\nA snowman on vacation\nA dog doing taxes\nBreakdancing robot\nA cake that fights back\nA cow in a hot air balloon\nAn octopus doing the dishes\nA tiny horse with a big hat\nA superhero who is afraid of birds\nA very fancy hot dog\nA banana slipping on a person\nA giraffe at the dentist\nA disco ball falling in love\nA vampire at the beach\nA chicken crossing a very busy road'
  };
  var BOT_GUESSES = ['a sad potato', 'grandpa', 'a boat?', 'birthday chaos', 'two cats fighting', 'spaghetti monster', 'the moon', 'a dancing tree', 'my landlord', 'a very large egg'];

  /* Split ids into chains of about `size`, as evenly as possible. */
  function makeChains(ids, size) {
    var n = ids.length; if (n < 2) return [ids.slice()];
    var k = Math.max(1, Math.round(n / Math.max(2, size)));
    while (k > 1 && Math.floor(n / k) < 2) k--;
    var chains = []; for (var i = 0; i < k; i++) chains.push([]);
    ids.forEach(function (id, i) { chains[i % k].push(id); });
    return chains;
  }
  /* Books per chain: `per` (missing = one per player, as plans made before the setting). */
  function perOf(len, per) { return Math.max(1, Math.min(len, per > 0 ? per : len)); }
  /* Steps a book takes. It ends on a guess, except a lone book in an odd chain, which visits
     everyone and ends on a drawing. With two or more books, starts spread around the chain
     make sure everyone still gets a turn. */
  function stepsFor(len, per) {
    if (perOf(len, per) === 1 && len > 1) return len;
    return len % 2 === 0 ? len : Math.max(2, len - 1);
  }
  /* Chain positions that start a book, spread evenly. */
  function ownerIdx(len, per) { var b = perOf(len, per), out = []; for (var j = 0; j < b; j++) out.push(Math.floor(j * len / b)); return out; }
  function ownersOf(ch, per) { return ownerIdx(ch.length, per).map(function (i) { return ch[i]; }); }
  function kindAt(s) { return s % 2 === 0 ? 'draw' : 'guess'; }
  /* Which book (by owner id) a player works on at step s. Null if no book is with them. */
  function bookFor(chains, pid, s, per) {
    for (var c = 0; c < chains.length; c++) {
      var ch = chains[c], i = ch.indexOf(pid), L = ch.length;
      if (i < 0) continue;
      if (s >= stepsFor(L, per)) return null;
      var o = (i - s + L * 10) % L;
      return ownerIdx(L, per).indexOf(o) >= 0 ? ch[o] : null;
    }
    return null;
  }
  /* Is there a later step with a book for this player? */
  function hasLater(chains, pid, s, per) { for (var t = s + 1; t < maxSteps(chains, per); t++) if (bookFor(chains, pid, t, per)) return true; return false; }
  function maxSteps(chains, per) { return chains.reduce(function (m, ch) { return Math.max(m, stepsFor(ch.length, per)); }, 0); }
  /* entries: {owner_s: {by, kind, data}}, votes: {voter: {c0: entryKey}}, matched: {owner: true} */
  function scoreRound(chains, entries, votes, matched, c) {
    var pts = {}, chainOf = {};
    chains.forEach(function (ch, ci) { ch.forEach(function (id) { pts[id] = 0; chainOf[id] = ci; }); });
    var did = {};
    Object.keys(entries || {}).forEach(function (k) { var e = entries[k]; if (e && e.by && e.data) did[e.by] = true; });
    Object.keys(did).forEach(function (id) { if (pts[id] != null) pts[id] += c.participation; });
    chains.forEach(function (ch, ci) {
      var tally = {};
      Object.keys(votes || {}).forEach(function (v) { var k = votes[v] && votes[v]['c' + ci]; if (k && entries[k] && entries[k].by !== v) tally[k] = (tally[k] || 0) + 1; });
      var top = 0; Object.keys(tally).forEach(function (k) { top = Math.max(top, tally[k]); });
      if (top > 0) Object.keys(tally).forEach(function (k) { if (tally[k] === top && pts[entries[k].by] != null) pts[entries[k].by] += c.favorite; });
      ch.forEach(function (owner) { if (matched && matched[owner]) ch.forEach(function (id) { pts[id] += c.match; }); });
    });
    return pts;
  }

  if (typeof module !== 'undefined') module.exports = { makeChains: makeChains, stepsFor: stepsFor, bookFor: bookFor, ownersOf: ownersOf, hasLater: hasLater, maxSteps: maxSteps, scoreRound: scoreRound, DEFAULTS: DEFAULTS };
  if (typeof window === 'undefined' || !window.HOB) return;

  window.HOB.register({
    id: 'sketch-relay',
    name: 'Sketch Relay',
    blurb: 'Drawing telephone in chains of five, two books per chain. Watch the prompts fall apart on the big screen.',
    minPlayers: 2,
    defaults: DEFAULTS,
    settings: [
      { key: 'rounds', label: 'Rounds', type: 'number', min: 1, max: 5, presets: [1, 2] },
      { key: 'chainSize', label: 'Players per chain', type: 'number', min: 2, max: 10, presets: [4, 5, 6] },
      { key: 'books', label: 'Books per chain (each book is one playback on the TV)', type: 'number', min: 1, max: 10, presets: [1, 2, 3] },
      { key: 'drawSec', label: 'Draw seconds', type: 'number', min: 10, max: 180, presets: [60, 90] },
      { key: 'guessSec', label: 'Guess seconds', type: 'number', min: 5, max: 90 },
      { key: 'participation', label: 'Tickets for taking part', type: 'number', min: 0, max: 10 },
      { key: 'favorite', label: 'Tickets for the favorite step in each chain', type: 'number', min: 0, max: 20 },
      { key: 'match', label: 'Tickets to the whole chain per book that ends on its prompt', type: 'number', min: 0, max: 10 },
      { key: 'prompts', label: 'Prompts, one per line', type: 'textarea' }
    ],
    create: function (ctx) {
      var K = window.HOB.kit, db = ctx.db, esc = ctx.esc, now = ctx.now, isHost = ctx.isHost, myId = ctx.myId, cur = ctx.currency || 'tickets';
      var S = { phase: 'intro', round: 0 }, PLAN = null, PREV = null, ENTRIES = {}, MINE = {}, VOTES = {}, MATCH = {}, RES = null, RD = { rounds: {} };
      var pad = null, padKey = '', busy = false, draft = '', usedPrompts = {};

      function cfg() {
        var s = ctx.settings(), pr = K.lines(s.prompts);
        return { rounds: K.int(s.rounds, 1, 1, 5), chainSize: K.int(s.chainSize, 5, 2, 10), books: K.int(s.books, 2, 1, 10), drawSec: K.int(s.drawSec, 90, 10, 180), guessSec: K.int(s.guessSec, 25, 5, 90), participation: K.int(s.participation, 1, 0, 10), favorite: K.int(s.favorite, 3, 0, 20), match: K.int(s.match, 1, 0, 10), prompts: pr.length ? pr : K.lines(DEFAULTS.prompts) };
      }
      var players = function () { return ctx.players(); };
      var nameOf = function (id) { var p = players().find(function (x) { return x.id === id; }); return p ? p.name : 'Someone'; };
      function setState(st) { S = st; return db.doc('state').set(st); }
      function guard(f) { if (busy) return; busy = true; Promise.resolve().then(f).catch(function (e) { ctx.flash('Something failed: ' + ((e && e.message) || e)); }).then(function () { busy = false; }); }
      function chains() { return (PLAN && PLAN.chains || []).map(function (c) { return (c || []).filter(Boolean); }); }
      function per() { return PLAN && PLAN.per > 0 ? PLAN.per : 0; }
      function books() { var out = []; chains().forEach(function (ch, ci) { ownersOf(ch, per()).forEach(function (o) { out.push({ owner: o, chain: ci }); }); }); return out; }
      function steps(ci) { return stepsFor((chains()[ci] || []).length, per()); }
      function stepTimer(s) { var c = cfg(); return kindAt(s) === 'draw' ? c.drawSec : c.guessSec; }
      function kindAt(s) { return s % 2 === 0 ? 'draw' : 'guess'; }

      /* ----- host flow ----- */
      function startRound() {
        guard(function () {
          var c = cfg(), pl = players(); if (pl.length < 2) { ctx.flash('Sketch Relay needs at least 2 players.'); return; }
          var round = (S.round || 0) + 1, ch = makeChains(K.shuffle(pl.map(function (p) { return p.id; })), c.chainSize);
          var pool = K.shuffle(c.prompts.filter(function (p) { return !usedPrompts[p]; })); if (pool.length < pl.length) pool = pool.concat(K.shuffle(c.prompts.slice()));
          var prompts = {}, owners = [];
          ch.forEach(function (c2) { owners = owners.concat(ownersOf(c2, c.books)); });
          owners.forEach(function (id, i) { prompts[id] = pool[i % pool.length]; usedPrompts[prompts[id]] = true; });
          PLAN = { round: round, chains: ch, prompts: prompts, per: c.books };
          return db.doc('plan').set(PLAN).then(function () { return goStep(round, 0); });
        });
      }
      function goStep(round, s) {
        var sec = stepTimer(s);
        return setState({ phase: 'step', round: round, step: s, total: maxSteps(chains(), per()), dur: sec, endsAt: now() + sec * 1000 }).then(function () { return botsAct(round, s); });
      }
      function botsAct(round, s) {
        var p = Promise.resolve(), ch = chains();
        players().filter(function (x) { return x.bot; }).forEach(function (b) {
          var owner = bookFor(ch, b.id, s, per()); if (!owner) return;
          var e = kindAt(s) === 'draw' ? { by: b.id, kind: 'draw', data: K.scribble() } : { by: b.id, kind: 'guess', data: K.pick(BOT_GUESSES) };
          p = p.then(function () { return db.doc('entries/r' + round + '/' + owner + '_' + s).set(e); });
        });
        return p;
      }
      function nextStep() {
        guard(function () {
          if (S.phase !== 'step') return;
          if (S.step + 1 < maxSteps(chains(), per())) return goStep(S.round, S.step + 1);
          return setState({ phase: 'playback', round: S.round, book: 0, dur: 0, endsAt: 0 }).then(function () {
            var p = Promise.resolve(), ch = chains(), all = books();
            players().filter(function (x) { return x.bot; }).forEach(function (b) {
              var ci = ch.findIndex(function (c) { return c.indexOf(b.id) >= 0; }), mine = all.filter(function (x) { return x.chain === ci && x.owner !== b.id; });
              if (!mine.length) return; var bk = K.pick(mine), st = Math.floor(Math.random() * steps(ci));
              var v = {}; v['c' + ci] = bk.owner + '_' + st;
              p = p.then(function () { return db.doc('votes/r' + S.round + '/' + b.id).set(v); });
            });
            return p;
          });
        });
      }
      function showBook(i) { var n = books().length; guard(function () { return setState(Object.assign({}, S, { book: Math.max(0, Math.min(n - 1, i)) })); }); }
      function toggleMatch(owner) { var m = Object.assign({}, MATCH); if (m[owner]) delete m[owner]; else m[owner] = true; MATCH = m; ctx.enqueue(function () { return db.doc('matched/r' + S.round).set(m); }); L.render(); }
      function score() {
        guard(function () {
          var round = S.round;
          return Promise.all([db.collection('votes/r' + round).get(), db.doc('matched/r' + round).get()]).then(function (a) {
            var votes = {}; a[0].docs.forEach(function (d) { votes[d.id] = d.data(); });
            var pts = scoreRound(chains(), ENTRIES, votes, a[1].data() || {}, cfg());
            var rounds = Object.assign({}, RD.rounds || {}); rounds[round] = pts; RD = { rounds: rounds };
            return db.doc('result').set({ round: round, pts: pts, votes: votes }).then(function () { return db.doc('rounds').set({ rounds: rounds }); }).then(function () {
              ctx.setScores(K.sumRounds(rounds));
              return setState({ phase: 'scored', round: round, dur: 0, endsAt: 0 });
            });
          });
        });
      }
      function extend() { ctx.enqueue(function () { return setState(Object.assign({}, S, { endsAt: Math.max(S.endsAt || 0, now()) + 15000, dur: (S.dur || 0) + 15 })); }); }
      function onExpire(st) { if (st.phase === 'step') nextStep(); }

      /* ----- rendering ----- */
      function entryHTML(e) {
        if (!e || !e.data) return '<div class="hint">(nothing came through)</div>';
        return e.kind === 'draw' ? '<img src="' + esc(e.data) + '" alt="Drawing">' : '<div class="g">' + esc(e.data) + '</div>';
      }
      function bookHTML(owner, ci, voteMode) {
        var n = steps(ci), mineVote = VOTES[myId] && VOTES[myId]['c' + ci];
        var h = '<div class="chain"><div class="step"><div class="by"><span>Prompt for ' + esc(nameOf(owner)) + '</span></div><div class="g">' + esc((PLAN.prompts || {})[owner] || '') + '</div></div>';
        for (var s = 0; s < n; s++) {
          var k = owner + '_' + s, e = ENTRIES[k], heart = '';
          if (voteMode && e && e.data && e.by !== myId) heart = '<button class="heart' + (mineVote === k ? ' on' : '') + '" data-heart="' + esc(k) + '" data-c="' + ci + '">♥ favorite</button>';
          h += '<div class="step"><div class="by"><span>' + (s % 2 === 0 ? 'Drawn' : 'Guessed') + ' by ' + esc(e ? nameOf(e.by) : '…') + '</span>' + heart + '</div>' + entryHTML(e) + '</div>';
        }
        return h + '</div>';
      }
      function renderHost() {
        var el = ctx.hostEl; if (!el) return;
        var c = cfg(), ph = S.phase, last = S.round >= c.rounds, all = books(), h = '<div class="card">';
        var titles = { intro: 'Sketch Relay', step: S.step != null ? (kindAt(S.step) === 'draw' ? 'Draw' : 'Guess') + ' · step ' + (S.step + 1) + ' of ' + (S.total || 0) : '', playback: 'Playback', scored: 'Round scored' };
        h += ph === 'step' ? K.timerHTML(titles.step) : '<div class="timerhead"><span class="lab">' + titles[ph] + '</span></div>';
        h += '<div class="stat" style="margin:8px 0 14px"><div><b>' + (S.round || 0) + '</b> <span>of ' + c.rounds + ' rounds</span></div>';
        if (ph === 'step') { var got = Object.keys(ENTRIES).filter(function (k) { return +k.split('_').pop() === S.step && ENTRIES[k] && ENTRIES[k].data; }).length; h += '<div><b>' + got + '</b> <span>in this step</span></div>'; }
        if (PLAN) h += '<div><b>' + chains().length + '</b> <span>chains</span></div>';
        h += '</div><div class="row">';
        if (ph === 'intro') h += '<button class="btn" data-act="start">Start round 1</button>';
        if (ph === 'step') h += '<button class="btn" data-act="step-next">Next step now</button><button class="btn ghost" data-act="more">+15 sec</button>';
        if (ph === 'playback') h += '<button class="btn ghost" data-act="prev"' + (S.book > 0 ? '' : ' disabled') + '>Previous book</button>' + (S.book < all.length - 1 ? '<button class="btn" data-act="nextbook">Next book</button>' : '<button class="btn" data-act="score">Score the round</button>');
        if (ph === 'scored') h += last ? '<button class="btn" data-act="finish">Finish game</button><button class="btn ghost" data-act="start">Play another round</button>' : '<button class="btn" data-act="start">Start round ' + (S.round + 1) + '</button><button class="btn ghost" data-act="finish">Finish game</button>';
        h += '</div>';
        if (ph === 'intro') h += '<p class="hint" style="margin-top:12px">Players are split into chains of about ' + c.chainSize + ', with ' + c.books + ' book' + (c.books === 1 ? '' : 's') + ' per chain. A few players draw a prompt, then each book passes along the chain: guess, draw, guess. Afterwards this screen plays every book back (about ' + Math.max(1, Math.round(Math.max(players().length, 2) / c.chainSize)) * Math.min(c.books, c.chainSize) + ' books with this many players). Put it on the TV.</p>';
        if (PLAN && ph === 'step') h += '<div class="h3">Chains</div>' + chains().map(function (ch, i) { return '<p class="hint">Chain ' + (i + 1) + ': ' + esc(ch.map(nameOf).join(' → ')) + '</p>'; }).join('');
        h += '</div>';
        if (ph === 'playback' && all[S.book]) {
          var bk = all[S.book];
          h += '<div class="card"><div class="h3" style="margin-top:0">Book ' + (S.book + 1) + ' of ' + all.length + ' · chain ' + (bk.chain + 1) + '</div>' + bookHTML(bk.owner, bk.chain, false) +
            '<div class="row" style="margin-top:12px"><button class="btn sm' + (MATCH[bk.owner] ? '' : ' ghost') + '" data-act="match" data-id="' + esc(bk.owner) + '">' + (MATCH[bk.owner] ? 'Matched the prompt ✓' : 'Book ends on its prompt?') + '</button>' + '</div></div>';
        }
        if (ph === 'scored' && RES && RES.round === S.round) {
          var rows = players().map(function (p) { return { n: p.name, v: RES.pts[p.id] || 0 }; }).sort(function (a, b) { return b.v - a.v; });
          h += '<div class="card"><h2>Round ' + RES.round + ' tickets</h2><ul class="lb">' + rows.map(function (r, i) { return '<li><span class="n">' + (i + 1) + '</span><span class="nm">' + esc(r.n) + '</span><span class="v">+' + r.v + '</span></li>'; }).join('') + '</ul></div>';
        }
        el.innerHTML = h;
      }
      function renderPlayer() {
        var el = ctx.playerEl, ph = S.phase, h = '';
        if (ph === 'step' && PLAN && PLAN.round === S.round) {
          var owner = bookFor(chains(), myId, S.step, per()), kind = kindAt(S.step), key = 'r' + S.round + 's' + S.step;
          if (!owner) {
            padKey = ''; if (pad) { pad.destroy(); pad = null; }
            el.innerHTML = '<div class="card">' + K.timerHTML('Waiting') + (hasLater(chains(), myId, S.step, per()) ? '<p>No book is with you this step. One is on its way, so stay close.</p>' : '<p>You are done for this round. Watch the others sweat.</p>') + '</div>'; return;
          }
          var src = S.step === 0 ? { kind: 'guess', data: (PLAN.prompts || {})[owner] } : PREV;
          var srcKey = S.step === 0 ? 'prompt' : (PREV ? 'p1' : 'p0');
          if (padKey === key + srcKey && el.firstChild) {
            var sb = el.querySelector('[data-send]'); if (sb) sb.textContent = MINE[key] ? 'Saved. Tap to update' : 'Send guess';
            return;
          }
          padKey = key + srcKey; if (pad) { pad.destroy(); pad = null; }
          var head = S.step === 0 ? '<div class="role"><div class="h3">Draw this</div><b>' + esc(src.data || '') + '</b></div>' :
            (kind === 'draw' ? '<div class="role"><div class="h3">Draw this</div><b>' + esc(src && src.data ? src.data : 'Anything you like') + '</b></div>' :
              '<div class="h3" style="margin-top:0">What is this?</div><div class="chain"><div class="step">' + entryHTML(src) + '</div></div>');
          if (kind === 'draw') {
            el.innerHTML = '<div class="card">' + K.timerHTML('Draw') + head + '<div id="sr-pad"></div><p class="hint" style="text-align:center">Saves as you go. No words allowed.</p></div>';
            var round = S.round, step = S.step;
            pad = K.pad(el.querySelector('#sr-pad'), function (url) { db.doc('entries/r' + round + '/' + owner + '_' + step).set(url ? { by: myId, kind: 'draw', data: url } : null).catch(function () { ctx.flash('Your drawing did not save. Draw another line.'); }); });
          } else {
            el.innerHTML = '<div class="card">' + K.timerHTML('Guess') + head + '<label for="sr-in" style="margin-top:12px">Your guess</label><input id="sr-in" type="text" maxlength="50" autocomplete="off"><div style="margin-top:10px"><button class="btn block" data-send data-owner="' + esc(owner) + '">' + (MINE[key] ? 'Saved. Tap to update' : 'Send guess') + '</button></div></div>';
            var inp = el.querySelector('#sr-in'); inp.value = draft = '';
            inp.addEventListener('input', function () { draft = inp.value; });
            inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') sendGuess(owner); });
          }
          return;
        }
        padKey = ''; if (pad) { pad.destroy(); pad = null; }
        if (ph === 'intro') h = '<div class="card"><h2>Sketch Relay</h2><p>A few players get a prompt to draw. Each drawing goes to the next person, who guesses what it is. Their guess goes to the next person to draw, and so on down your chain. You will work on one or two books. Then the big screen plays it all back. Tap your favorite moment in each chain.</p></div>';
        else if (ph === 'playback' && PLAN) {
          var all = books(), bk = all[S.book];
          h = '<div class="card"><div class="h3" style="margin-top:0">Book ' + (S.book + 1) + ' of ' + all.length + '</div><p>Tap ♥ on your favorite step. One favorite per chain.</p>' + (bk ? bookHTML(bk.owner, bk.chain, true) : '') + '</div>';
        } else if (ph === 'scored') h = '<div class="card"><h2>Round scored</h2><div class="res"><span class="pts">+' + ((RES && RES.pts && RES.pts[myId]) || 0) + ' ' + esc(cur) + '</span></div></div>' +
          (ctx.standingsCard && RES ? ctx.standingsCard({ label: 'Standings after round ' + S.round, gain: RES.pts || {} }) : '');
        else h = '<div class="card"><h2>Hang on</h2></div>';
        el.innerHTML = h;
      }
      function sendGuess(owner) {
        if (S.phase !== 'step' || K.timeLeft(S, now) <= 0) return;
        var v = (draft || '').trim().slice(0, 50); if (!v) { ctx.flash('Type a guess first.'); return; }
        var key = 'r' + S.round + 's' + S.step;
        db.doc('entries/r' + S.round + '/' + owner + '_' + S.step).set({ by: myId, kind: 'guess', data: v }).then(function () { MINE[key] = true; var b = ctx.playerEl.querySelector('[data-send]'); if (b) b.textContent = 'Saved. Tap to update'; }, function () { ctx.flash('Your guess did not save. Tap again.'); });
      }

      /* ----- TV screen (read-only) ----- */
      function renderTV() {
        var el = ctx.tvEl; if (!el) return;
        var c = cfg(), ph = S.phase, kick = 'Sketch Relay' + (S.round ? ' · Round ' + S.round + ' of ' + c.rounds : ''), h = '';
        if (ph === 'step' && PLAN) {
          var got = {}; Object.keys(ENTRIES).forEach(function (k) { if (+k.split('_').pop() === S.step && ENTRIES[k] && ENTRIES[k].data) got[ENTRIES[k].by] = true; });
          h = K.tvHead(kick + ' · Step ' + (S.step + 1) + ' of ' + (S.total || 0), kindAt(S.step) === 'draw' ? 'Draw on your phone' : 'Guess the drawing on your phone', true) +
            chains().map(function (ch, i) { return '<div class="tv-sub" style="margin-top:2vh">Chain ' + (i + 1) + '</div><div class="tv-names">' + ch.map(function (id) { return '<span' + (got[id] ? ' class="ok"' : (bookFor(chains(), id, S.step, per()) ? '' : ' class="idle"')) + '>' + esc(nameOf(id)) + (got[id] ? ' ✓' : '') + '</span>'; }).join('') + '</div>'; }).join('');
        } else if (ph === 'playback' && PLAN) {
          var all = books(), bk = all[S.book];
          if (bk) {
            var n = steps(bk.chain), cells = '<div class="st prompt"><div class="by">Prompt</div><div class="g">' + esc(PLAN.prompts[bk.owner] || '') + '</div></div>';
            for (var s = 0; s < n; s++) {
              var e = ENTRIES[bk.owner + '_' + s];
              cells += '<div class="st"><div class="by">' + esc(e ? nameOf(e.by) : '…') + '</div>' + (e && e.data ? (e.kind === 'draw' ? '<img src="' + esc(e.data) + '" alt="">' : '<div class="g">' + esc(e.data) + '</div>') : '<div class="g">…</div>') + '</div>';
            }
            h = K.tvHead(kick + ' · Book ' + (S.book + 1) + ' of ' + all.length + ' · Chain ' + (bk.chain + 1), esc(nameOf(bk.owner)) + '\'s book' + (MATCH[bk.owner] ? ' ✓ made it' : ''), false) +
              '<div class="tv-book" style="--steps:' + (n + 1) + '">' + cells + '</div><p class="tv-note">Tap ♥ on your phone for your favorite moment in each chain.</p>';
          }
        } else if (ph === 'scored' && RES && RES.round === S.round) {
          h = ctx.tvStandings ? K.tvHead(kick, 'Standings after this round', false) + ctx.tvStandings({ gain: RES.pts }) :
            K.tvHead(kick, 'Round tickets', false) + '<ul class="tv-lb">' + players().map(function (p) { return { n: p.name, v: RES.pts[p.id] || 0 }; }).sort(function (a, b) { return b.v - a.v; }).map(function (r, i) { return '<li><span class="n">' + (i + 1) + '</span><span class="nm">' + esc(r.n) + '</span><span></span><span class="v">+' + r.v + '</span></li>'; }).join('') + '</ul>';
        } else h = K.tvHead(kick, 'Sketch Relay', false) + '<p class="tv-lede">A few of you draw a prompt. Each book passes down your chain: the next person guesses it, the next draws that guess, and so on. Then we watch every book fall apart up here.</p>';
        el.innerHTML = h;
      }

      var L = K.loop(ctx, function () { return S; }, function () { renderHost(); renderPlayer(); }, onExpire, renderTV);
      ctx.playerEl.addEventListener('click', function (e) {
        var s = e.target.closest('[data-send]'); if (s) { sendGuess(s.dataset.owner); return; }
        var h = e.target.closest('[data-heart]'); if (!h || S.phase !== 'playback') return;
        var v = Object.assign({}, VOTES[myId] || {}); v['c' + h.dataset.c] = h.dataset.heart; VOTES[myId] = v; L.render();
        db.doc('votes/r' + S.round + '/' + myId).set(v).catch(function () { ctx.flash('Your favorite did not save. Tap again.'); });
      });
      if (ctx.hostEl) ctx.hostEl.addEventListener('click', function (e) {
        var b = e.target.closest('[data-act]'); if (!b) return; var a = b.dataset.act;
        if (a === 'start') startRound(); else if (a === 'step-next') nextStep(); else if (a === 'more') extend();
        else if (a === 'prev') showBook(S.book - 1); else if (a === 'nextbook') showBook(S.book + 1);
        else if (a === 'match') toggleMatch(b.dataset.id); else if (a === 'score') score(); else if (a === 'finish') ctx.finish();
      });

      /* ----- data ----- */
      var subR = null, subPrev = '';
      function watchRound(r) {
        if (subR === r) return; subR = r; ENTRIES = {}; VOTES = {}; MATCH = {}; MINE = {};
        db.collection('entries/r' + r).onSnapshot(function (s) {
          if (subR !== r) return; var m = {}; s.docs.forEach(function (d) { if (d.data()) m[d.id] = d.data(); }); ENTRIES = m;
          if (isHost || ctx.tvEl || S.phase !== 'step') L.render();
        });
        db.collection('votes/r' + r).onSnapshot(function (s) { if (subR !== r) return; var v = {}; s.docs.forEach(function (d) { v[d.id] = d.data(); }); VOTES = v; if (S.phase === 'playback') L.render(); });
        db.doc('matched/r' + r).onSnapshot(function (s) { if (subR !== r) return; MATCH = (s.exists && s.data()) || {}; L.render(); });
      }
      function watchPrev() {
        // the entry this player builds on in the current step
        if (S.phase !== 'step' || !PLAN || PLAN.round !== S.round || !S.step) { subPrev = ''; PREV = null; return; }
        var owner = bookFor(chains(), myId, S.step, per()); if (!owner) return;
        var k = 'entries/r' + S.round + '/' + owner + '_' + (S.step - 1); if (subPrev === k) return;
        subPrev = k; PREV = null;
        db.doc(k).onSnapshot(function (s) { if (subPrev !== k) return; var had = !!PREV; PREV = s.exists ? s.data() : null; if (!had && PREV) L.render(); });
      }
      db.doc('state').onSnapshot(function (s) { S = s.exists ? s.data() : { phase: 'intro', round: 0 }; if (S.round) watchRound(S.round); watchPrev(); L.render(); });
      db.doc('plan').onSnapshot(function (s) { PLAN = s.exists ? s.data() : null; if (PLAN) { PLAN.chains = (PLAN.chains || []).map(function (c) { return (c || []).filter(Boolean); }); PLAN.prompts = PLAN.prompts || {}; } watchPrev(); L.render(); });
      db.doc('result').onSnapshot(function (s) { RES = s.exists ? s.data() : null; if (RES) RES.pts = RES.pts || {}; L.render(); });
      db.doc('rounds').onSnapshot(function (s) { RD = s.exists ? Object.assign({ rounds: {} }, s.data()) : { rounds: {} }; if (!RD.rounds) RD.rounds = {}; });
      ctx.onPlayers(function () { L.render(); });
      ctx.onSettings(function () { L.render(); });
      L.render();
      return { destroy: function () { L.stop(); if (pad) pad.destroy(); } };
    }
  });
})();
