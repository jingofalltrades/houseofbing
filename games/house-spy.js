/* House Spy. Game module for The House of Bing.
   Everyone draws a secret word, except a few House Spies who only know the category.
   The room studies the drawings, then votes. Catch the spies or they escape with tickets. */
(function () {
  'use strict';
  var DEFAULTS = {
    rounds: 3, spies: 0, drawSec: 30, discussSec: 60, voteSec: 30,
    voteSpy: 2, escape: 5, guessBonus: 2, participation: 1,
    words: 'Food: cupcake, taco, pineapple, sushi, popcorn, spaghetti\nAnimals: penguin, giraffe, octopus, snail, flamingo, kangaroo\nParty: balloon, piñata, disco ball, birthday cake, karaoke, confetti\nPlaces: beach, volcano, airport, bowling alley, haunted house, igloo\nThings: umbrella, toilet, rocket, guitar, toaster, roller skate'
  };

  function parseWords(t) {
    var out = [];
    String(t || '').split(/\r?\n/).forEach(function (line) {
      var m = line.split(':'); if (m.length < 2) return;
      var cat = m[0].trim(), words = m.slice(1).join(':').split(',').map(function (w) { return w.trim(); }).filter(Boolean);
      if (cat && words.length) out.push({ cat: cat, words: words });
    });
    return out.length ? out : parseWords(DEFAULTS.words);
  }
  function autoSpies(n) { return Math.max(1, Math.min(4, Math.round(n / 7))); }

  /* votes: {voterId: targetId}. Returns caught ids, tally and points per player. */
  function scoreRound(players, spies, votes, guessed, c) {
    var tally = {}, isSpy = {}, pts = {};
    spies.forEach(function (id) { isSpy[id] = true; });
    players.forEach(function (p) { tally[p.id] = 0; });
    Object.keys(votes || {}).forEach(function (v) { var t = votes[v]; if (tally[t] != null && t !== v) tally[t]++; });
    var order = players.map(function (p) { return p.id; }).filter(function (id) { return tally[id] > 0; })
      .sort(function (a, b) { return tally[b] - tally[a]; });
    var cut = spies.length, caught = order.slice(0, cut);
    if (order.length > cut && cut > 0) {
      var edge = tally[order[cut - 1]];
      for (var i = cut; i < order.length && tally[order[i]] === edge; i++) caught.push(order[i]);
    }
    var caughtSet = {}; caught.forEach(function (id) { caughtSet[id] = true; });
    players.forEach(function (p) {
      var id = p.id, s = 0;
      if (isSpy[id]) {
        if (!caughtSet[id]) s += c.escape;
        else if (guessed && guessed[id]) s += c.guessBonus;
      } else {
        s += c.participation;
        if (votes && votes[id] && isSpy[votes[id]]) s += c.voteSpy;
      }
      pts[id] = s;
    });
    var escaped = spies.filter(function (id) { return !caughtSet[id]; });
    return { tally: tally, caught: caught, escaped: escaped, pts: pts };
  }

  if (typeof module !== 'undefined') module.exports = { scoreRound: scoreRound, parseWords: parseWords, autoSpies: autoSpies, DEFAULTS: DEFAULTS };
  if (typeof window === 'undefined' || !window.HOB) return;

  window.HOB.register({
    id: 'house-spy',
    name: 'House Spy',
    blurb: 'Everyone draws the secret word. The spies only know the category. Vote them out.',
    minPlayers: 4,
    defaults: DEFAULTS,
    settings: [
      { key: 'rounds', label: 'Rounds', type: 'number', min: 1, max: 10, presets: [2, 3] },
      { key: 'spies', label: 'Spies per round (0 = about one per 7 players)', type: 'number', min: 0, max: 6 },
      { key: 'drawSec', label: 'Draw seconds', type: 'number', min: 5, max: 120, presets: [20, 30] },
      { key: 'discussSec', label: 'Talk seconds', type: 'number', min: 10, max: 300 },
      { key: 'voteSec', label: 'Vote seconds', type: 'number', min: 5, max: 120 },
      { key: 'voteSpy', label: 'Tickets per vote on a real spy', type: 'number', min: 0, max: 20 },
      { key: 'escape', label: 'Tickets for a spy who escapes', type: 'number', min: 0, max: 30 },
      { key: 'guessBonus', label: 'Tickets for a caught spy who guesses the word', type: 'number', min: 0, max: 20 },
      { key: 'participation', label: 'Tickets for everyone else', type: 'number', min: 0, max: 10 },
      { key: 'words', label: 'Words, one category per line', type: 'textarea', hint: 'Format: Category: word, word, word' }
    ],
    create: function (ctx) {
      var K = window.HOB.kit, db = ctx.db, esc = ctx.esc, now = ctx.now, isHost = ctx.isHost, myId = ctx.myId, cur = ctx.currency || 'tickets';
      var S = { phase: 'intro', round: 0 }, SECRET = null, DRAWS = {}, VOTES = {}, RES = null, RD = { rounds: {} }, used = {};
      var pad = null, padKey = '', busy = false;

      function cfg() {
        var s = ctx.settings();
        return {
          rounds: K.int(s.rounds, 3, 1, 10), spies: K.int(s.spies, 0, 0, 6), drawSec: K.int(s.drawSec, 30, 5, 120), discussSec: K.int(s.discussSec, 60, 10, 300), voteSec: K.int(s.voteSec, 30, 5, 120),
          voteSpy: K.int(s.voteSpy, 2, 0, 20), escape: K.int(s.escape, 5, 0, 30), guessBonus: K.int(s.guessBonus, 2, 0, 20), participation: K.int(s.participation, 1, 0, 10), words: parseWords(s.words)
        };
      }
      var players = function () { return ctx.players(); };
      var nameOf = function (id) { var p = players().find(function (x) { return x.id === id; }); return p ? p.name : 'Someone'; };
      function setState(st) { S = st; return db.doc('state').set(st); }
      function guard(f) { if (busy) return; busy = true; Promise.resolve().then(f).catch(function (e) { ctx.flash('Something failed: ' + ((e && e.message) || e)); }).then(function () { busy = false; }); }

      /* ----- host flow ----- */
      function startRound() {
        guard(function () {
          var c = cfg(), pl = players(); if (pl.length < 3) { ctx.flash('House Spy needs at least 3 players.'); return; }
          var round = (S.round || 0) + 1, cat = K.pick(c.words), pool = cat.words.filter(function (w) { return !used[w]; });
          var word = K.pick(pool.length ? pool : cat.words); used[word] = true;
          var n = Math.min(pl.length - 2, c.spies || autoSpies(pl.length));
          var spies = K.shuffle(pl.map(function (p) { return p.id; })).slice(0, Math.max(1, n));
          SECRET = { round: round, word: word, cat: cat.cat, spies: spies };
          return db.doc('secret').set(SECRET).then(function () {
            return setState({ phase: 'draw', round: round, dur: c.drawSec, endsAt: now() + c.drawSec * 1000 });
          }).then(function () {
            var p = Promise.resolve();
            pl.filter(function (x) { return x.bot; }).forEach(function (b) { p = p.then(function () { return db.doc('draws/r' + round + '/' + b.id).set(K.scribble()); }); });
            return p;
          });
        });
      }
      function goDiscuss() { var c = cfg(); guard(function () { return setState({ phase: 'discuss', round: S.round, dur: c.discussSec, endsAt: now() + c.discussSec * 1000 }); }); }
      function goVote() {
        var c = cfg();
        guard(function () {
          return setState({ phase: 'vote', round: S.round, dur: c.voteSec, endsAt: now() + c.voteSec * 1000 }).then(function () {
            var pl = players(), p = Promise.resolve();
            pl.filter(function (x) { return x.bot; }).forEach(function (b) {
              var opts = pl.filter(function (x) { return x.id !== b.id; }), t = K.pick(opts);
              if (SECRET && Math.random() < 0.35) { var sp = SECRET.spies.filter(function (id) { return id !== b.id; }); if (sp.length) t = { id: K.pick(sp) }; }
              p = p.then(function () { return db.doc('votes/r' + S.round + '/' + b.id).set(t.id); });
            });
            return p;
          });
        });
      }
      function reveal(guessed) {
        guard(function () {
          return db.collection('votes/r' + S.round).get().then(function (snap) {
            var votes = {}; snap.docs.forEach(function (d) { votes[d.id] = d.data(); });
            var sec = SECRET || {}, r = scoreRound(players(), sec.spies || [], votes, guessed || {}, cfg());
            var res = { round: S.round, word: sec.word, cat: sec.cat, spies: sec.spies || [], tally: r.tally, caught: r.caught, escaped: r.escaped, pts: r.pts, votes: votes, guessed: guessed || {} };
            var rounds = Object.assign({}, RD.rounds || {}); rounds[S.round] = r.pts; RD = { rounds: rounds };
            return db.doc('result').set(res).then(function () { return db.doc('rounds').set({ rounds: rounds }); }).then(function () {
              ctx.setScores(K.sumRounds(rounds));
              if (S.phase !== 'reveal') return setState({ phase: 'reveal', round: S.round, dur: 0, endsAt: 0 });
            });
          });
        });
      }
      function toggleGuess(id) { if (!RES) return; var g = Object.assign({}, RES.guessed || {}); if (g[id]) delete g[id]; else g[id] = true; reveal(g); }
      function extend() { ctx.enqueue(function () { return setState(Object.assign({}, S, { endsAt: Math.max(S.endsAt || 0, now()) + 15000, dur: (S.dur || 0) + 15 })); }); }
      function onExpire(st) { if (st.phase === 'draw') goDiscuss(); else if (st.phase === 'discuss') goVote(); else if (st.phase === 'vote') reveal(); }

      /* ----- shared pieces ----- */
      function gridHTML(opts) {
        opts = opts || {};
        var pl = players();
        return '<div class="dgrid">' + pl.map(function (p) {
          var extra = '', cls = '';
          if (opts.tally) extra = '<b>' + (opts.tally[p.id] || 0) + '</b>';
          if (opts.spies && opts.spies.indexOf(p.id) >= 0) { cls = 'hit'; extra = (extra ? extra + ' ' : '') + '<span class="tag">SPY</span>'; }
          if (opts.sel && opts.sel === p.id) cls += ' sel';
          var fig = K.figure(esc, p.name, DRAWS[p.id], extra, cls);
          return opts.vote && p.id !== myId ? '<button class="fig" data-vote="' + esc(p.id) + '" aria-label="Vote for ' + esc(p.name) + '">' + fig + '</button>' : fig;
        }).join('') + '</div>';
      }
      function roleHTML() {
        if (!SECRET || SECRET.round !== S.round) return '';
        var spy = (SECRET.spies || []).indexOf(myId) >= 0;
        return spy ? '<div class="role spy"><div class="h3">You are a House Spy</div><b>Category: ' + esc(SECRET.cat) + '</b><div class="hint" style="color:#fff">Draw something that fits so nobody suspects you.</div></div>'
          : '<div class="role"><div class="h3">The secret word</div><b>' + esc(SECRET.word) + '</b></div>';
      }

      /* ----- host render: this is the screen to put on the TV ----- */
      function renderHost() {
        var el = ctx.hostEl; if (!el) return;
        var c = cfg(), ph = S.phase, last = S.round >= c.rounds, h = '<div class="card">';
        var titles = { intro: 'House Spy', draw: 'Draw the word', discuss: 'Find the spies', vote: 'Vote', reveal: 'Reveal' };
        h += ph === 'draw' || ph === 'discuss' || ph === 'vote' ? K.timerHTML(titles[ph]) : '<div class="timerhead"><span class="lab">' + titles[ph] + '</span></div>';
        h += '<div class="stat" style="margin:8px 0 14px"><div><b>' + (S.round || 0) + '</b> <span>of ' + c.rounds + ' rounds</span></div>';
        if (ph === 'draw') h += '<div><b>' + Object.keys(DRAWS).length + '</b> <span>drawings in</span></div>';
        if (ph === 'vote') h += '<div><b>' + Object.keys(VOTES).length + '</b> <span>votes in</span></div>';
        h += '</div><div class="row">';
        if (ph === 'intro') h += '<button class="btn" data-act="start">Start round 1</button>';
        if (ph === 'draw') h += '<button class="btn" data-act="discuss">Show drawings now</button><button class="btn ghost" data-act="more">+15 sec</button>';
        if (ph === 'discuss') h += '<button class="btn" data-act="vote">Open voting now</button><button class="btn ghost" data-act="more">+15 sec</button>';
        if (ph === 'vote') h += '<button class="btn" data-act="reveal">Reveal now</button><button class="btn ghost" data-act="more">+15 sec</button>';
        if (ph === 'reveal') h += last ? '<button class="btn" data-act="finish">Finish game</button><button class="btn ghost" data-act="start">Play another round</button>' : '<button class="btn" data-act="start">Start round ' + (S.round + 1) + '</button><button class="btn ghost" data-act="finish">Finish game</button>';
        h += '</div>';
        if (ph === 'intro') h += '<p class="hint" style="margin-top:12px">Everyone draws the secret word on their phone. A few House Spies only see the category. Then the drawings go up here, the room talks, and everyone votes. Put this screen on the TV.</p>';
        if (ph === 'draw' && SECRET) h += '<p class="hint" style="margin-top:12px">Host only: the word is <b>' + esc(SECRET.word) + '</b>, spies are ' + esc((SECRET.spies || []).map(nameOf).join(', ')) + '. Keep this off the TV until the reveal.</p>';
        h += '</div>';
        if (ph === 'discuss' || ph === 'vote') h += '<div class="card"><h2>Category: ' + esc(SECRET ? SECRET.cat : '') + '</h2><p>' + (SECRET ? SECRET.spies.length : 0) + ' spies are hiding in here.</p>' + gridHTML() + '</div>';
        if (ph === 'reveal' && RES && RES.round === S.round) {
          h += '<div class="card"><div class="h3" style="margin-top:0">The word was</div><div class="big-q">' + esc(RES.word) + '</div>' +
            '<p>Spies: ' + esc(RES.spies.map(nameOf).join(', ')) + '. ' + (RES.escaped.length ? esc(RES.escaped.map(nameOf).join(', ')) + ' escaped, and the House gains ' + (RES.escaped.length * 10) + ' tickets.' : 'Every spy was caught.') + '</p>';
          var caughtSpies = RES.caught.filter(function (id) { return RES.spies.indexOf(id) >= 0; });
          if (caughtSpies.length) h += '<div class="h3">Caught spies get one guess at the word</div><div class="row">' + caughtSpies.map(function (id) { var on = RES.guessed && RES.guessed[id]; return '<button class="btn sm' + (on ? '' : ' ghost') + '" data-act="guess" data-id="' + esc(id) + '">' + esc(nameOf(id)) + (on ? ' guessed it ✓' : ' guessed it?') + '</button>'; }).join('') + '</div>';
          h += '<div class="h3">Votes</div>' + gridHTML({ tally: RES.tally, spies: RES.spies }) + '</div>';
        }
        el.innerHTML = h;
      }

      /* ----- player render ----- */
      function renderPlayer() {
        var el = ctx.playerEl, ph = S.phase, key = ph + ':' + S.round;
        if (ph === 'draw') {
          if (padKey === key && el.querySelector('.pad')) return; // keep the canvas alive while drawing
          padKey = key; if (pad) pad.destroy();
          el.innerHTML = '<div class="card">' + K.timerHTML('Draw it') + roleHTML() + '<div id="hs-pad"></div><p class="hint" style="text-align:center">Your drawing saves as you go. No letters or numbers.</p></div>';
          var round = S.round;
          pad = K.pad(el.querySelector('#hs-pad'), function (url) { db.doc('draws/r' + round + '/' + myId).set(url || null).catch(function () { ctx.flash('Your drawing did not save. Draw another line.'); }); });
          return;
        }
        padKey = ''; if (pad) { pad.destroy(); pad = null; }
        var h = '';
        if (ph === 'intro') h = '<div class="card"><h2>House Spy</h2><p>You get a secret word to draw. A few players are House Spies: they only get the category and have to fake it. After the drawings go up, talk it over and vote for who you think is a spy.</p></div>';
        else if (ph === 'discuss') h = '<div class="card">' + K.timerHTML('Talk it over') + roleHTML() + gridHTML() + '</div>';
        else if (ph === 'vote') {
          var mine = VOTES[myId];
          h = '<div class="card">' + K.timerHTML('Tap a spy') + roleHTML() + '<p>' + (mine ? 'You voted for ' + esc(nameOf(mine)) + '. Tap another drawing to change.' : 'Tap the drawing of someone you think is a spy.') + '</p>' + gridHTML({ vote: true, sel: mine }) + '</div>';
        } else if (ph === 'reveal') {
          if (!RES || RES.round !== S.round) h = '<div class="card"><h2>Counting votes</h2></div>';
          else {
            var spy = RES.spies.indexOf(myId) >= 0, got = RES.pts[myId] || 0;
            h = '<div class="card"><div class="h3" style="margin-top:0">Round ' + RES.round + '</div><h2>The word was ' + esc(RES.word) + '</h2><p>Spies: ' + esc(RES.spies.map(nameOf).join(', ')) + '</p>' +
              '<div class="res"><span class="pts">+' + got + ' ' + esc(cur) + '</span><span>' + (spy ? (RES.escaped.indexOf(myId) >= 0 ? 'You escaped.' : 'You were caught.') : (RES.votes[myId] && RES.spies.indexOf(RES.votes[myId]) >= 0 ? 'You spotted a spy.' : 'You missed.')) + '</span></div></div>' +
              (ctx.standingsCard ? ctx.standingsCard({ label: 'Standings after round ' + RES.round, gain: RES.pts }) : '') +
              '<div class="card"><h2>Votes</h2>' + gridHTML({ tally: RES.tally, spies: RES.spies }) + '</div>';
          }
        }
        el.innerHTML = h;
      }

      /* ----- TV screen (read-only) ----- */
      function renderTV() {
        var el = ctx.tvEl; if (!el) return;
        var c = cfg(), ph = S.phase, pl = players(), kick = 'House Spy' + (S.round ? ' · Round ' + S.round + ' of ' + c.rounds : ''), h = '';
        var items = function (opts) {
          return pl.map(function (p) {
            var it = { name: p.name, img: opts.img ? DRAWS[p.id] : '', extra: '', cls: '' };
            if (!opts.img && DRAWS[p.id]) { it.cls = 'done'; it.extra = '<b>✓</b>'; }
            if (opts.tally) it.extra = '<b>' + (opts.tally[p.id] || 0) + '</b>';
            if (opts.spies && opts.spies.indexOf(p.id) >= 0) { it.cls = 'hit'; it.extra += ' <span class="tag">SPY</span>'; }
            return it;
          });
        };
        if (ph === 'draw') h = K.tvHead(kick, 'Draw the secret word on your phone', true) + '<p class="tv-note">Spies only know the category. ' + Object.keys(DRAWS).length + ' of ' + pl.length + ' have started drawing.</p><div class="tv-names" style="margin-top:3vh">' +
          pl.map(function (p) { return '<span' + (DRAWS[p.id] ? ' class="ok"' : '') + '>' + esc(p.name) + (DRAWS[p.id] ? ' ✓' : '') + '</span>'; }).join('') + '</div>';
        else if (ph === 'discuss') h = K.tvHead(kick, 'Category: ' + esc(SECRET ? SECRET.cat : '') + ' · find the ' + (SECRET ? SECRET.spies.length : '') + ' spies', true) + K.tvGrid(esc, items({ img: true }));
        else if (ph === 'vote') h = K.tvHead(kick + ' · ' + Object.keys(VOTES).length + ' of ' + pl.length + ' voted', 'Vote for a spy on your phone', true) + K.tvGrid(esc, items({ img: true }));
        else if (ph === 'reveal' && RES && RES.round === S.round) {
          h = K.tvHead(kick, 'The word was <span class="tv-word">' + esc(RES.word) + '</span>', false) +
            '<p class="tv-note">Spies: <b>' + esc(RES.spies.map(nameOf).join(', ')) + '</b>. ' + (RES.escaped.length ? esc(RES.escaped.map(nameOf).join(', ')) + ' escaped. The House gains ' + RES.escaped.length * 10 + ' tickets.' : 'Every spy was caught.') + '</p>' +
            K.tvGrid(esc, items({ img: true, tally: RES.tally, spies: RES.spies }));
          h = K.tvRoundStandings(ctx, 'spy:' + ctx.run + ':' + RES.round, kick, RES.pts, L.render) || h;
        } else h = K.tvHead(kick, 'House Spy', false) + '<p class="tv-lede">Everyone gets a secret word to draw, except the House Spies, who only know the category. When the drawings go up, talk it over and vote out the spies.</p>';
        el.innerHTML = h;
      }

      var L = K.loop(ctx, function () { return S; }, function () { renderHost(); renderPlayer(); }, onExpire, renderTV);
      ctx.playerEl.addEventListener('click', function (e) {
        var b = e.target.closest('[data-vote]'); if (!b || S.phase !== 'vote' || K.timeLeft(S, now) <= 0) return;
        VOTES[myId] = b.dataset.vote; L.render();
        db.doc('votes/r' + S.round + '/' + myId).set(b.dataset.vote).catch(function () { ctx.flash('Your vote did not save. Tap again.'); });
      });
      if (ctx.hostEl) ctx.hostEl.addEventListener('click', function (e) {
        var b = e.target.closest('[data-act]'); if (!b) return; var a = b.dataset.act;
        if (a === 'start') startRound(); else if (a === 'discuss') goDiscuss(); else if (a === 'vote') goVote(); else if (a === 'reveal') reveal();
        else if (a === 'more') extend(); else if (a === 'finish') ctx.finish(); else if (a === 'guess') toggleGuess(b.dataset.id);
      });

      /* ----- data ----- */
      var subR = null;
      function watchRound(r) {
        if (subR === r) return; subR = r; DRAWS = {}; VOTES = {};
        db.collection('draws/r' + r).onSnapshot(function (s) { if (subR !== r) return; DRAWS = {}; s.docs.forEach(function (d) { if (d.data()) DRAWS[d.id] = d.data(); }); if (S.phase !== 'draw' || isHost || ctx.tvEl) L.render(); });
        db.collection('votes/r' + r).onSnapshot(function (s) { if (subR !== r) return; var v = {}; s.docs.forEach(function (d) { v[d.id] = d.data(); }); VOTES = v; L.render(); });
      }
      db.doc('state').onSnapshot(function (s) { S = s.exists ? s.data() : { phase: 'intro', round: 0 }; if (S.round) watchRound(S.round); L.render(); });
      db.doc('secret').onSnapshot(function (s) { SECRET = s.exists ? s.data() : null; if (SECRET) SECRET.spies = SECRET.spies || []; padKey = ''; L.render(); });
      db.doc('result').onSnapshot(function (s) { RES = s.exists ? s.data() : null; if (RES) { RES.spies = RES.spies || []; RES.caught = RES.caught || []; RES.escaped = RES.escaped || []; RES.tally = RES.tally || {}; RES.pts = RES.pts || {}; RES.votes = RES.votes || {}; } L.render(); });
      db.doc('rounds').onSnapshot(function (s) { RD = s.exists ? Object.assign({ rounds: {} }, s.data()) : { rounds: {} }; if (!RD.rounds) RD.rounds = {}; });
      ctx.onPlayers(function () { L.render(); });
      ctx.onSettings(function () { L.render(); });
      L.render();
      return { destroy: function () { L.stop(); if (pad) pad.destroy(); } };
    }
  });
})();
