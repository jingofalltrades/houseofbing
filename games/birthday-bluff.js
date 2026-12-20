/* Birthday Bluff. Game module for The House of Bing.
   The screen asks a question about the hosts. Guests write fake answers, then everyone
   tries to pick the real one. Fool people to earn tickets; find the truth to earn more. */
(function () {
  'use strict';
  var DEFAULTS = {
    birthday: '', rounds: 5, writeSec: 45, voteSec: 30, shown: 7, truth: 2, fooled: 1, laugh: 2,
    questions: 'What was the first concert the birthday pair went to together? | Replace with the real answer\nWhat food would they never order again? | Replace with the real answer\nWhat did they argue about on their first trip? | Replace with the real answer\nWhat was the name of their first pet? | Replace with the real answer\nWhat is the strangest gift either of them ever received? | Replace with the real answer'
  };
  var BOT_FAKES = ['A haunted ukulele', 'Nickelback, twice', 'Cold soup', 'Whether ducks have knees', 'Sir Fluffington III', 'A single grape', 'Karaoke at a funeral', 'A ferret named Kevin', 'Pineapple pizza', 'The correct way to fold a towel', 'A lifetime supply of socks', 'Mamma Mia, the musical'];

  function parseQuestions(t) {
    var out = [];
    String(t || '').split(/\r?\n/).forEach(function (line) {
      var i = line.indexOf('|'); if (i < 0) return;
      var q = line.slice(0, i).trim(), a = line.slice(i + 1).trim();
      if (q && a) out.push({ q: q, a: a });
    });
    return out.length ? out : parseQuestions(DEFAULTS.questions);
  }
  function norm(s) { return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function tooClose(fake, real) { var f = norm(fake), r = norm(real); return !f || f === r || (r.length > 3 && (f.indexOf(r) >= 0 || r.indexOf(f) >= 0) && Math.abs(f.length - r.length) <= 3); }

  /* fakes: {playerId: text}. seen: {playerId: times shown}. Returns options (shuffled) with authors, and the real option id. */
  function buildOptions(real, fakes, seen, shown, shuffle) {
    var groups = {}, order = [];
    Object.keys(fakes || {}).forEach(function (pid) {
      var t = String(fakes[pid] || '').trim(); if (!t || tooClose(t, real)) return;
      var k = norm(t);
      if (!groups[k]) { groups[k] = { text: t, authors: [] }; order.push(k); }
      groups[k].authors.push(pid);
    });
    var list = order.map(function (k) { return groups[k]; });
    shuffle(list);
    list.sort(function (a, b) {
      var sa = Math.min.apply(null, a.authors.map(function (p) { return (seen && seen[p]) || 0; }));
      var sb = Math.min.apply(null, b.authors.map(function (p) { return (seen && seen[p]) || 0; }));
      return sa - sb;
    });
    var opts = list.slice(0, Math.max(1, shown)).map(function (g) { return { text: g.text, authors: g.authors }; });
    opts.push({ text: real, authors: [], real: true });
    shuffle(opts);
    var realId = null;
    opts.forEach(function (o, i) { o.id = 'o' + i; if (o.real) realId = o.id; delete o.real; });
    return { options: opts, realId: realId };
  }
  /* The birthday people from the setting (comma-separated ids), only those playing tonight. */
  function birthdayIds(setting, players) {
    var ids = String(setting || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
    return ids.filter(function (id, i) { return ids.indexOf(id) === i && (!players || players.some(function (p) { return p.id === id; })); });
  }
  /* bdays: birthday people. They know the answers, so their votes and fakes never count. */
  function scoreRound(players, options, realId, votes, laughId, c, bdays) {
    var pts = {}, byId = {}, skip = bdays || [];
    players.forEach(function (p) { pts[p.id] = 0; });
    options.forEach(function (o) { byId[o.id] = o; });
    Object.keys(votes || {}).forEach(function (v) {
      var o = byId[votes[v]]; if (!o || pts[v] == null || skip.indexOf(v) >= 0) return;
      if (o.id === realId) pts[v] += c.truth;
      else if ((o.authors || []).indexOf(v) < 0) (o.authors || []).forEach(function (a) { if (pts[a] != null) pts[a] += c.fooled; });
    });
    if (laughId && byId[laughId]) (byId[laughId].authors || []).forEach(function (a) { if (pts[a] != null) pts[a] += c.laugh; });
    return pts;
  }

  if (typeof module !== 'undefined') module.exports = { birthdayIds: birthdayIds, parseQuestions: parseQuestions, tooClose: tooClose, buildOptions: buildOptions, scoreRound: scoreRound, DEFAULTS: DEFAULTS };
  if (typeof window === 'undefined' || !window.HOB) return;

  window.HOB.register({
    id: 'birthday-bluff',
    name: 'Birthday Bluff',
    blurb: 'Write fake answers about the birthday pair, then spot the real one.',
    minPlayers: 3,
    defaults: DEFAULTS,
    settings: [
      { key: 'birthday', label: 'The birthday people', type: 'players', max: 2, hint: 'Tap the two of you. You see the real answer on your phone, skip writing and voting, and pick the best laugh. Nobody picked: everyone plays as a guest.' },
      { key: 'questions', label: 'Questions, one per line', type: 'textarea', hint: 'Format: Question | Real answer. The two of you answer these before the party.' },
      { key: 'rounds', label: 'Questions to play', type: 'number', min: 1, max: 20, presets: [3, 5] },
      { key: 'writeSec', label: 'Write seconds', type: 'number', min: 10, max: 180 },
      { key: 'voteSec', label: 'Vote seconds', type: 'number', min: 5, max: 120 },
      { key: 'shown', label: 'Fake answers shown each round', type: 'number', min: 2, max: 12 },
      { key: 'truth', label: 'Tickets for picking the real answer', type: 'number', min: 0, max: 20 },
      { key: 'fooled', label: 'Tickets per guest your fake fools', type: 'number', min: 0, max: 20 },
      { key: 'laugh', label: 'Tickets for the best laugh pick', type: 'number', min: 0, max: 20 }
    ],
    create: function (ctx) {
      var K = window.HOB.kit, db = ctx.db, esc = ctx.esc, now = ctx.now, isHost = ctx.isHost, myId = ctx.myId, cur = ctx.currency || 'tickets';
      var S = { phase: 'intro', round: 0 }, FAKES = {}, VOTES = {}, OPTS = null, RES = null, RD = { rounds: {} }, SEEN = {}, busy = false, draft = '';

      function cfg() {
        var s = ctx.settings(), qs = parseQuestions(s.questions);
        return { qs: qs, rounds: Math.min(qs.length, K.int(s.rounds, 5, 1, 20)), writeSec: K.int(s.writeSec, 45, 10, 180), voteSec: K.int(s.voteSec, 30, 5, 120), shown: K.int(s.shown, 7, 2, 12), truth: K.int(s.truth, 2, 0, 20), fooled: K.int(s.fooled, 1, 0, 20), laugh: K.int(s.laugh, 2, 0, 20) };
      }
      var players = function () { return ctx.players(); };
      var bdays = function () { return birthdayIds(ctx.settings().birthday, players()); };
      var isBday = function (id) { return bdays().indexOf(id) >= 0; };
      var guests = function () { var b = bdays(); return players().filter(function (p) { return b.indexOf(p.id) < 0; }); };
      function pairName() { var b = bdays().map(nameOf); return b.length === 2 ? b[0] + ' and ' + b[1] : b.length === 1 ? b[0] : 'the birthday pair'; }
      function only(m) { var o = {}, b = bdays(); Object.keys(m || {}).forEach(function (k) { if (b.indexOf(k) < 0) o[k] = m[k]; }); return o; }
      var nameOf = function (id) { var p = players().find(function (x) { return x.id === id; }); return p ? p.name : 'Someone'; };
      function setState(st) { S = st; return db.doc('state').set(st); }
      function guard(f) { if (busy) return; busy = true; Promise.resolve().then(f).catch(function (e) { ctx.flash('Something failed: ' + ((e && e.message) || e)); }).then(function () { busy = false; }); }
      function curQ() { var c = cfg(); return c.qs[(S.round - 1) % c.qs.length] || { q: '', a: '' }; }

      /* ----- host flow ----- */
      function startRound() {
        guard(function () {
          var c = cfg(), round = (S.round || 0) + 1, q = c.qs[(round - 1) % c.qs.length];
          return setState({ phase: 'write', round: round, q: q.q, dur: c.writeSec, endsAt: now() + c.writeSec * 1000 }).then(function () {
            var p = Promise.resolve(), pool = K.shuffle(BOT_FAKES.slice());
            guests().filter(function (x) { return x.bot; }).forEach(function (b, i) { p = p.then(function () { return db.doc('fakes/r' + round + '/' + b.id).set(pool[i % pool.length]); }); });
            return p;
          });
        });
      }
      function goVote() {
        guard(function () {
          var c = cfg(), q = curQ(), round = S.round;
          return db.collection('fakes/r' + round).get().then(function (snap) {
            var fakes = {}; snap.docs.forEach(function (d) { if (!isBday(d.id)) fakes[d.id] = d.data(); });
            var b = buildOptions(q.a, fakes, SEEN, c.shown, K.shuffle);
            b.options.forEach(function (o) { (o.authors || []).forEach(function (a) { SEEN[a] = (SEEN[a] || 0) + 1; }); });
            return db.doc('seen').set(SEEN).then(function () { return db.doc('key/r' + round).set(b.realId); })
              .then(function () { return db.doc('options/r' + round).set(b.options.map(function (o) { return { id: o.id, text: o.text }; })); })
              .then(function () { return db.doc('authors/r' + round).set(b.options.reduce(function (m, o) { m[o.id] = o.authors || []; return m; }, {})); })
              .then(function () { return setState({ phase: 'vote', round: round, q: q.q, dur: c.voteSec, endsAt: now() + c.voteSec * 1000 }); })
              .then(function () {
                var p = Promise.resolve();
                guests().filter(function (x) { return x.bot; }).forEach(function (bt) {
                  var ok = b.options.filter(function (o) { return (o.authors || []).indexOf(bt.id) < 0; });
                  var pickO = Math.random() < 0.3 ? b.options.find(function (o) { return o.id === b.realId; }) : K.pick(ok);
                  p = p.then(function () { return db.doc('votes/r' + round + '/' + bt.id).set(pickO.id); });
                });
                return p;
              });
          });
        });
      }
      function reveal(laughId) {
        guard(function () {
          var round = S.round, c = cfg();
          return Promise.all([db.collection('votes/r' + round).get(), db.doc('key/r' + round).get(), db.doc('options/r' + round).get(), db.doc('authors/r' + round).get()]).then(function (a) {
            var votes = {}; a[0].docs.forEach(function (d) { if (!isBday(d.id)) votes[d.id] = d.data(); });
            var realId = a[1].data(), opts = (a[2].data() || []).filter(Boolean), auth = a[3].data() || {};
            var options = opts.map(function (o) { return { id: o.id, text: o.text, authors: auth[o.id] || [] }; });
            var pts = scoreRound(players(), options, realId, votes, laughId || null, c, bdays());
            var res = { round: round, q: S.q, answer: curQ().a, realId: realId, options: options, votes: votes, pts: pts, laugh: laughId || '' };
            var rounds = Object.assign({}, RD.rounds || {}); rounds[round] = pts; RD = { rounds: rounds };
            return db.doc('result').set(res).then(function () { return db.doc('rounds').set({ rounds: rounds }); }).then(function () {
              ctx.setScores(K.sumRounds(rounds));
              if (S.phase !== 'reveal') return setState({ phase: 'reveal', round: round, q: S.q, dur: 0, endsAt: 0 });
            });
          });
        });
      }
      function extend() { ctx.enqueue(function () { return setState(Object.assign({}, S, { endsAt: Math.max(S.endsAt || 0, now()) + 15000, dur: (S.dur || 0) + 15 })); }); }
      function onExpire(st) { if (st.phase === 'write') goVote(); else if (st.phase === 'vote') reveal(); }

      /* ----- rendering ----- */
      function optionsHTML(opts, mode) {
        var mineVote = VOTES[myId];
        return '<div class="opts">' + opts.map(function (o) {
          if (mode === 'reveal') {
            var voters = Object.keys(RES.votes || {}).filter(function (v) { return RES.votes[v] === o.id; }).map(nameOf);
            var real = o.id === RES.realId;
            return '<div class="opt' + (real ? ' real' : '') + '">' + esc(o.text) + (RES.laugh === o.id ? ' 😂' : '') + '<small>' + (real ? 'The real answer' : 'Written by ' + esc((o.authors || []).map(nameOf).join(', '))) + (voters.length ? ' · picked by ' + esc(voters.join(', ')) : ' · nobody picked it') + '</small>' + '</div>';
          }
          var own = mode === 'vote' && FAKES_MINE && norm(FAKES_MINE) === norm(o.text);
          return '<button class="opt' + (mineVote === o.id ? ' sel' : '') + '" data-opt="' + esc(o.id) + '"' + (own || mode === 'screen' ? ' disabled' : '') + '>' + esc(o.text) + (own ? '<small>Your answer</small>' : '') + '</button>';
        }).join('') + '</div>';
      }
      var FAKES_MINE = '';
      function renderHost() {
        var el = ctx.hostEl; if (!el) return;
        var c = cfg(), ph = S.phase, last = S.round >= c.rounds, titles = { intro: 'Birthday Bluff', write: 'Write a fake answer', vote: 'Find the real answer', reveal: 'Reveal' };
        var h = '<div class="card">' + (ph === 'write' || ph === 'vote' ? K.timerHTML(titles[ph]) : '<div class="timerhead"><span class="lab">' + titles[ph] + '</span></div>');
        h += '<div class="stat" style="margin:8px 0 14px"><div><b>' + (S.round || 0) + '</b> <span>of ' + c.rounds + ' questions</span></div>';
        if (ph === 'write') h += '<div><b>' + Object.keys(only(FAKES)).length + '</b> <span>of ' + guests().length + ' answers in</span></div>';
        if (ph === 'vote') h += '<div><b>' + Object.keys(only(VOTES)).length + '</b> <span>of ' + guests().length + ' votes in</span></div>';
        h += '</div><div class="row">';
        if (ph === 'intro') h += '<button class="btn" data-act="start">Ask question 1</button>';
        if (ph === 'write') h += '<button class="btn" data-act="vote">Show answers now</button><button class="btn ghost" data-act="more">+15 sec</button>';
        if (ph === 'vote') h += '<button class="btn" data-act="reveal">Reveal now</button><button class="btn ghost" data-act="more">+15 sec</button>';
        if (ph === 'reveal') h += last ? '<button class="btn" data-act="finish">Finish game</button><button class="btn ghost" data-act="start">One more question</button>' : '<button class="btn" data-act="start">Ask question ' + (S.round + 1) + '</button><button class="btn ghost" data-act="finish">Finish game</button>';
        h += '</div>';
        if (ph === 'intro') h += '<p class="hint" style="margin-top:12px">' + (bdays().length ? 'Birthday people: <b>' + esc(pairName()) + '</b>. Their phones show the real answer and let them pick the best laugh; they don\'t write or vote.' : '<b>No birthday people picked.</b> Pick the two of you in the Lineup tab (Birthday Bluff settings), or you play as guests.') + ' Edit the questions and real answers there too.</p>';
        h += '</div>';
        if (ph === 'write' || ph === 'vote') h += '<div class="card"><div class="big-q">' + esc(S.q || '') + '</div>' + (ph === 'vote' && OPTS ? optionsHTML(OPTS, 'screen') : '<p>Write a fake answer that sounds true.</p>') + '</div>';
        if (ph === 'reveal' && RES && RES.round === S.round) {
          h += '<div class="card"><div class="big-q">' + esc(RES.q || '') + '</div>' + optionsHTML(RES.options, 'reveal') +
            '<div class="h3">Best laugh (' + (bdays().length ? 'birthday or host' : 'host') + ' pick, +' + c.laugh + ')</div><div class="row">' + RES.options.filter(function (o) { return o.id !== RES.realId; }).map(function (o) { return '<button class="btn sm' + (RES.laugh === o.id ? '' : ' ghost') + '" data-act="laugh" data-id="' + esc(o.id) + '">' + esc(o.text.slice(0, 28)) + '</button>'; }).join('') + '</div></div>';
        }
        el.innerHTML = h;
      }
      /* A birthday person's phone: the real answer, the room's progress, and the best-laugh pick. */
      function renderBday() {
        var el = ctx.playerEl, ph = S.phase, q = curQ(), h = '', g = guests().length;
        el.dataset.k = '';
        var tag = '<div class="hint" style="margin-bottom:8px">★ Birthday person · keep a straight face</div>';
        if (ph === 'intro') h = '<div class="card">' + tag + '<h2>Birthday Bluff</h2><p>The guests write fake answers about you two, then try to find the real one. You see the real answer here. You don\'t write or vote this game. After each reveal, pick the fake that made you laugh most.</p></div>';
        else if (ph === 'write') h = '<div class="card">' + tag + K.timerHTML('Guests are faking it') + '<div class="big-q">' + esc(S.q || '') + '</div><div class="opts"><div class="opt real">' + esc(q.a) + '<small>The real answer</small></div></div><p class="hint">' + Object.keys(only(FAKES)).length + ' of ' + g + ' fakes in.</p></div>';
        else if (ph === 'vote') h = '<div class="card">' + tag + K.timerHTML('Guests are voting') + '<div class="big-q">' + esc(S.q || '') + '</div><div class="opts">' + (OPTS || []).map(function (o) { var real = norm(o.text) === norm(q.a); return '<div class="opt' + (real ? ' real' : '') + '">' + esc(o.text) + (real ? '<small>The real answer</small>' : '') + '</div>'; }).join('') + '</div><p class="hint">' + Object.keys(only(VOTES)).length + ' of ' + g + ' votes in.</p></div>';
        else if (ph === 'reveal') {
          if (!RES || RES.round !== S.round) h = '<div class="card">' + tag + '<h2>Counting votes</h2></div>';
          else h = '<div class="card">' + tag + '<div class="big-q">' + esc(RES.q || '') + '</div>' + optionsHTML(RES.options, 'reveal') + '</div>' +
            (cfg().laugh > 0 ? '<div class="card"><div class="h3">Best laugh (+' + cfg().laugh + ' ' + esc(cur) + ')</div><div class="row">' + RES.options.filter(function (o) { return o.id !== RES.realId; }).map(function (o) { return '<button class="btn sm' + (RES.laugh === o.id ? '' : ' ghost') + '" data-laugh="' + esc(o.id) + '">' + esc(o.text.slice(0, 28)) + '</button>'; }).join('') + '</div></div>' : '');
        }
        el.innerHTML = h;
      }
      function renderPlayer() {
        if (isBday(myId)) { renderBday(); return; }
        var el = ctx.playerEl, ph = S.phase, h = '';
        if (ph === 'write') {
          var key = 'w' + S.round;
          if (el.dataset.k === key) { var b = el.querySelector('[data-sent]'); if (b) b.textContent = FAKES_MINE ? 'Saved. Tap to update' : 'Send'; return; }
          el.dataset.k = key;
          el.innerHTML = '<div class="card">' + K.timerHTML('Fake it') + '<div class="big-q">' + esc(S.q || '') + '</div><label for="bb-in">Your fake answer</label><input id="bb-in" type="text" maxlength="60" autocomplete="off" value="' + esc(draft) + '"><div style="margin-top:10px"><button class="btn block" data-sent>' + (FAKES_MINE ? 'Saved. Tap to update' : 'Send') + '</button></div><p class="hint">Make it believable, or make it funny. You get a ticket for each person you fool.</p></div>';
          var inp = el.querySelector('#bb-in');
          inp.addEventListener('input', function () { draft = inp.value; });
          inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') send(); });
          return;
        }
        el.dataset.k = '';
        if (ph === 'intro') h = '<div class="card"><h2>Birthday Bluff</h2><p>A question about ' + esc(pairName()) + ' goes up. Write a fake answer that sounds real. Then everyone picks the answer they think is true. You earn tickets for finding the truth and for every guest your fake fools.</p></div>';
        else if (ph === 'vote') h = '<div class="card">' + K.timerHTML('Which one is true?') + '<div class="big-q">' + esc(S.q || '') + '</div>' + (OPTS ? optionsHTML(OPTS, 'vote') : '') + '</div>';
        else if (ph === 'reveal') {
          if (!RES || RES.round !== S.round) h = '<div class="card"><h2>Counting votes</h2></div>';
          else h = '<div class="card"><div class="res"><span class="pts">+' + (RES.pts[myId] || 0) + ' ' + esc(cur) + '</span><span>' + (RES.votes[myId] === RES.realId ? 'You found the truth.' : 'Not this time.') + '</span></div><div class="big-q">' + esc(RES.q || '') + '</div>' + optionsHTML(RES.options, 'reveal') + '</div>' +
            (ctx.standingsCard ? ctx.standingsCard({ label: 'Standings after question ' + RES.round, gain: RES.pts }) : '');
        }
        el.innerHTML = h;
      }
      function send() {
        if (S.phase !== 'write' || K.timeLeft(S, now) <= 0 || isBday(myId)) return;
        var v = (draft || '').trim().slice(0, 60);
        if (!v) { ctx.flash('Type an answer first.'); return; }
        if (tooClose(v, curQ().a)) { ctx.flash('Too close to the real answer. Try something else.'); return; }
        FAKES_MINE = v;
        db.doc('fakes/r' + S.round + '/' + myId).set(v).then(function () { L.render(); }, function () { ctx.flash('Your answer did not save. Tap again.'); });
      }

      /* ----- TV screen (read-only) ----- */
      function renderTV() {
        var el = ctx.tvEl; if (!el) return;
        var c = cfg(), ph = S.phase, kick = 'Birthday Bluff' + (S.round ? ' · Question ' + S.round + ' of ' + c.rounds : ''), h = '';
        if (ph === 'write') h = K.tvHead(kick, 'Write a fake answer on your phone', true) + '<div class="tv-q">' + esc(S.q || '') + '</div><p class="tv-note">' + Object.keys(only(FAKES)).length + ' of ' + guests().length + ' answers in.</p>';
        else if (ph === 'vote') h = K.tvHead(kick, 'Which one is true?', true) + '<div class="tv-q">' + esc(S.q || '') + '</div><div class="tv-opts">' + (OPTS || []).map(function (o) { return '<div class="tv-opt">' + esc(o.text) + '</div>'; }).join('') + '</div>';
        else if (ph === 'reveal' && RES && RES.round === S.round) {
          h = K.tvHead(kick, 'The truth', false) + '<div class="tv-q">' + esc(RES.q || '') + '</div><div class="tv-opts">' + RES.options.map(function (o) {
            var real = o.id === RES.realId, voters = Object.keys(RES.votes || {}).filter(function (v) { return RES.votes[v] === o.id; }).map(nameOf);
            return '<div class="tv-opt' + (real ? ' real' : '') + '">' + esc(o.text) + (RES.laugh === o.id ? ' 😂' : '') + '<small>' + (real ? 'The real answer' : 'by ' + esc((o.authors || []).map(nameOf).join(', '))) + ' · ' + (voters.length ? esc(voters.join(', ')) : 'nobody') + '</small></div>';
          }).join('') + '</div>';
          h = K.tvRoundStandings(ctx, 'bluff:' + ctx.run + ':' + RES.round, kick, RES.pts, L.render) || h;
        } else h = K.tvHead(kick, 'Birthday Bluff', false) + '<p class="tv-lede">A question about ' + esc(pairName()) + ' goes up. Write a fake answer that sounds real, then pick the answer you think is true. Tickets for finding the truth, and for every guest your fake fools.</p>';
        el.innerHTML = h;
      }

      var L = K.loop(ctx, function () { return S; }, function () { renderHost(); renderPlayer(); }, onExpire, renderTV);
      ctx.playerEl.addEventListener('click', function (e) {
        if (e.target.closest('[data-sent]')) { send(); return; }
        var lb = e.target.closest('[data-laugh]');
        if (lb) { if (S.phase === 'reveal' && isBday(myId)) db.doc('laugh/r' + S.round).set(RES && RES.laugh === lb.dataset.laugh ? '' : lb.dataset.laugh).catch(function () { ctx.flash('Your pick did not save. Tap again.'); }); return; }
        if (isBday(myId)) return;
        var b = e.target.closest('[data-opt]'); if (!b || b.disabled || S.phase !== 'vote' || K.timeLeft(S, now) <= 0) return;
        VOTES[myId] = b.dataset.opt; L.render();
        db.doc('votes/r' + S.round + '/' + myId).set(b.dataset.opt).catch(function () { ctx.flash('Your vote did not save. Tap again.'); });
      });
      if (ctx.hostEl) ctx.hostEl.addEventListener('click', function (e) {
        var b = e.target.closest('[data-act]'); if (!b) return; var a = b.dataset.act;
        if (a === 'start') startRound(); else if (a === 'vote') goVote(); else if (a === 'reveal') reveal(RES && RES.round === S.round ? RES.laugh : '');
        else if (a === 'more') extend(); else if (a === 'finish') ctx.finish();
        else if (a === 'laugh') reveal(RES && RES.laugh === b.dataset.id ? '' : b.dataset.id);
      });

      /* ----- data ----- */
      var subR = null;
      function watchRound(r) {
        if (subR === r) return; subR = r; FAKES = {}; VOTES = {}; OPTS = null; FAKES_MINE = ''; draft = '';
        db.doc('options/r' + r).onSnapshot(function (s) { if (subR !== r) return; OPTS = s.exists ? (s.data() || []).filter(Boolean) : null; L.render(); });
        db.collection('votes/r' + r).onSnapshot(function (s) { if (subR !== r) return; var v = {}; s.docs.forEach(function (d) { v[d.id] = d.data(); }); VOTES = v; L.render(); });
        db.doc('fakes/r' + r + '/' + myId).onSnapshot(function (s) { if (subR !== r) return; if (s.exists) FAKES_MINE = s.data() || ''; L.render(); });
        // the host screen applies a birthday person's best-laugh pick
        if (isHost) db.doc('laugh/r' + r).onSnapshot(function (s) {
          if (subR !== r || !s.exists || !ctx.leads()) return;
          var id = s.data() || '';
          if (S.phase === 'reveal' && S.round === r && RES && RES.round === r && (RES.laugh || '') !== id) reveal(id);
        });
        if (isHost || ctx.tvEl || isBday(myId)) db.collection('fakes/r' + r).onSnapshot(function (s) { if (subR !== r) return; var f = {}; s.docs.forEach(function (d) { f[d.id] = d.data(); }); FAKES = f; L.render(); });
      }
      db.doc('state').onSnapshot(function (s) { S = s.exists ? s.data() : { phase: 'intro', round: 0 }; if (S.round) watchRound(S.round); L.render(); });
      db.doc('result').onSnapshot(function (s) { RES = s.exists ? s.data() : null; if (RES) { RES.options = (RES.options || []).filter(Boolean); RES.options.forEach(function (o) { o.authors = o.authors || []; }); RES.votes = RES.votes || {}; RES.pts = RES.pts || {}; } L.render(); });
      db.doc('rounds').onSnapshot(function (s) { RD = s.exists ? Object.assign({ rounds: {} }, s.data()) : { rounds: {} }; if (!RD.rounds) RD.rounds = {}; });
      if (isHost) db.doc('seen').onSnapshot(function (s) { SEEN = (s.exists && s.data()) || {}; });
      ctx.onPlayers(function () { L.render(); });
      ctx.onSettings(function () { L.render(); });
      L.render();
      return { destroy: function () { L.stop(); } };
    }
  });
})();
