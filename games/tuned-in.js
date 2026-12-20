/* Tuned In. Game module for The House of Bing.
   A spectrum guessing game. Each round one guest is the psychic: their phone shows where a hidden
   target sits on a spectrum (Cold to Hot, Overrated to Underrated) and they give a short clue.
   Everyone else turns a dial on their phone. The TV reveals the target and every guess. Closer
   guesses earn more tickets; the psychic is paid on where the room's average guess lands.
   Some spectrums are about the birthday pair; on those a birthday person is the psychic. */
(function () {
  'use strict';
  var DEFAULTS = {
    birthday: '', rounds: 6, bdayRounds: 2, clueSec: 60, guessSec: 30,
    bull: 4, near: 3, close: 2, participation: 1,
    spectra: [
      'Overrated | Underrated', 'Cold | Hot', 'Useless | Useful', 'Normal | Weird', 'Bad movie | Great movie',
      'Smells bad | Smells good', 'Unhealthy | Healthy', 'Forgettable | Unforgettable', 'Cheap | Expensive',
      'Casual | Formal', 'Boring hobby | Exciting hobby', 'Mild | Spicy', 'Villain | Hero', 'Underpaid job | Overpaid job',
      'Bad pizza topping | Great pizza topping', 'Sad song | Happy song', 'Low effort | High effort', 'Quiet | Loud',
      'Fad | Classic', 'Basic | Fancy', 'Worst superpower | Best superpower', 'Harmless | Dangerous',
      'Bad gift | Great gift', 'Snack | Meal', 'Easy to spell | Hard to spell', 'Introvert activity | Extrovert activity',
      'Guilty pleasure | Proud pleasure', 'Bad first date | Great first date', 'Rarely said | Said all the time', 'Kid thing | Adult thing'
    ].join('\n'),
    bdayCards: [
      'Something {A} would never eat | Something {A} eats all the time',
      '{B} would hate it | {B} would love it',
      'Least {A} hobby | Most {A} hobby',
      'Least likely to make {B} cry | Most likely to make {B} cry',
      'Worst gift for {A} and {B} | Best gift for {A} and {B}',
      'Would bore {A} and {B} | Would thrill {A} and {B}'
    ].join('\n')
  };
  /* Half widths of the scoring zones around the target, on a 0 to 100 dial. */
  var ZONES = { bull: 4, near: 11, close: 18 };
  var BOT_CLUES = ['Grandma', 'Tuesday', 'Socks', 'Karaoke', 'A cactus', 'Soup', 'Fireworks', 'Pigeons', 'Taxes', 'Glitter'];

  function int(v, d, lo, hi) { v = parseInt(v, 10); return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; }
  function cfg(s) {
    s = s || {};
    var c = {
      rounds: int(s.rounds, 6, 1, 30), bdayRounds: int(s.bdayRounds, 2, 0, 30), clueSec: int(s.clueSec, 60, 10, 300), guessSec: int(s.guessSec, 30, 5, 180),
      participation: int(s.participation, 1, 0, 20)
    };
    // closer always pays at least as much as farther, and never less than taking part
    c.close = Math.max(c.participation, int(s.close, 2, 0, 20));
    c.near = Math.max(c.close, int(s.near, 3, 0, 20));
    c.bull = Math.max(c.near, int(s.bull, 4, 0, 30));
    return c;
  }
  /* "Left | Right" lines. Birthday lines may name {A} and {B}. */
  function parseCards(t, fallback) {
    var out = [];
    String(t || '').split(/\r?\n/).forEach(function (line) {
      var i = line.indexOf('|'); if (i < 0) return;
      var l = line.slice(0, i).trim(), r = line.slice(i + 1).trim();
      if (l && r) out.push({ l: l, r: r });
    });
    return out.length || fallback == null ? out : parseCards(fallback);
  }
  /* {A} and {B} become the birthday people's names: one picked fills both, none reads "the birthday pair". */
  function fillNames(text, names) {
    var a = names[0] || 'the birthday pair', b = names[1] || names[0] || 'the birthday pair';
    var out = String(text).replace(/\{A\}/g, a).replace(/\{B\}/g, b);
    if (a === b) out = out.replace(new RegExp(esc(a) + ' and ' + esc(a), 'g'), a);
    return out.charAt(0).toUpperCase() + out.slice(1);
    function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  }
  /* The rounds' spectrums: birthday cards spread through the first `rounds`, generic ones around them,
     then generic ones for any extra rounds. rand() returns [0, 1). */
  function buildDeck(c, generic, bday, names, rand) {
    function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rand() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
    var g = shuffle(generic), b = shuffle(bday), nb = Math.min(c.bdayRounds, b.length, c.rounds), at = {}, deck = [], gi = 0, bi = 0;
    for (var k = 0; k < nb; k++) at[Math.min(c.rounds - 1, Math.floor((k + 1) * c.rounds / (nb + 1)))] = true;
    // collisions (many birthday rounds in few rounds) fill the next free slot
    var want = nb - Object.keys(at).length;
    for (var i = c.rounds - 1; want > 0 && i >= 0; i--) if (!at[i]) { at[i] = true; want--; }
    var total = c.rounds + 10;
    for (var n = 0; n < total; n++) {
      if (at[n] && bi < b.length) { var x = b[bi++]; deck.push({ l: fillNames(x.l, names), r: fillNames(x.r, names), b: 1 }); }
      else if (g.length) { var y = g[gi++ % g.length]; deck.push({ l: y.l, r: y.r, b: 0 }); }
      else if (b.length) { var z = b[bi++ % b.length]; deck.push({ l: fillNames(z.l, names), r: fillNames(z.r, names), b: 1 }); }
    }
    return deck;
  }
  function ticketsFor(d, c) { return d <= ZONES.bull ? c.bull : d <= ZONES.near ? c.near : d <= ZONES.close ? c.close : c.participation; }
  /* guesses: {playerId: 0..100}. The psychic never guesses. Guessers earn by distance; the psychic
     earns what the room's average guess earns (at least participation). Players with no guess get 0. */
  function scoreRound(players, psychic, target, guesses, c) {
    var pts = {}, dist = {}, sum = 0, n = 0;
    players.forEach(function (p) { pts[p.id] = 0; });
    Object.keys(guesses || {}).forEach(function (id) {
      var g = Number(guesses[id]);
      if (id === psychic || pts[id] == null || !isFinite(g)) return;
      g = Math.max(0, Math.min(100, g));
      dist[id] = Math.round(Math.abs(g - target) * 10) / 10;
      pts[id] = ticketsFor(dist[id], c); sum += g; n++;
    });
    var avg = n ? Math.round(sum / n * 10) / 10 : null;
    if (pts[psychic] != null) pts[psychic] = avg == null ? c.participation : Math.max(c.participation, ticketsFor(Math.abs(avg - target), c));
    return { pts: pts, dist: dist, avg: avg };
  }
  /* The psychic order: humans first (shuffled), bots last. */
  function psychicOrder(players, rand) {
    var h = [], b = [];
    players.forEach(function (p) { (p.bot ? b : h).push(p.id); });
    function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rand() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
    return shuffle(h).concat(shuffle(b));
  }
  function birthdayIds(setting, players) {
    var ids = String(setting || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
    return ids.filter(function (id, i) { return ids.indexOf(id) === i && (!players || players.some(function (p) { return p.id === id; })); });
  }

  /* ---------- the dial (phones and TV) ----------
     A half circle, left end = 0, right end = 100. o: {needle, target, marks: [values], avg, cls} */
  var CX = 100, CY = 100, R = 90;
  function pt(v, r) { var a = Math.PI * (1 - Math.max(0, Math.min(100, v)) / 100); return [CX + r * Math.cos(a), CY - r * Math.sin(a)]; }
  function f1(n) { return Math.round(n * 10) / 10; }
  function wedge(a, b, cls) {
    a = Math.max(0, a); b = Math.min(100, b); if (b <= a) return '';
    var p = pt(a, R), q = pt(b, R);
    return '<path class="' + cls + '" d="M' + CX + ' ' + CY + 'L' + f1(p[0]) + ' ' + f1(p[1]) + 'A' + R + ' ' + R + ' 0 0 1 ' + f1(q[0]) + ' ' + f1(q[1]) + 'Z"/>';
  }
  function needle(v, cls, len) { var p = pt(v, len || R - 8); return '<line class="' + cls + '" x1="' + CX + '" y1="' + CY + '" x2="' + f1(p[0]) + '" y2="' + f1(p[1]) + '"/>'; }
  function dialSVG(o) {
    var h = '<svg class="wl-dial ' + (o.cls || '') + '" viewBox="0 0 200 106" role="img" aria-label="' + (o.label || 'Spectrum dial') + '">';
    h += wedge(0, 100, 'wl-face');
    if (o.target != null) {
      var t = o.target;
      // o.since: ms since this reveal first drew, so a redraw carries the opening animation on instead of restarting it
      h += '<g class="wl-bands"' + (o.since != null ? ' style="animation-delay:-' + Math.max(0, Math.round(o.since)) + 'ms"' : '') + '>' + wedge(t - ZONES.close, t + ZONES.close, 'wl-b3') + wedge(t - ZONES.near, t + ZONES.near, 'wl-b2') + wedge(t - ZONES.bull, t + ZONES.bull, 'wl-b1') + '</g>';
    }
    for (var k = 1; k < 10; k++) { var a = pt(k * 10, R), b = pt(k * 10, R - (k === 5 ? 9 : 5)); h += '<line class="wl-tick" x1="' + f1(a[0]) + '" y1="' + f1(a[1]) + '" x2="' + f1(b[0]) + '" y2="' + f1(b[1]) + '"/>'; }
    (o.marks || []).forEach(function (v) { var p = pt(v, R - 3); h += '<circle class="wl-mark" cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="3"/>'; });
    if (o.avg != null) h += needle(o.avg, 'wl-avg', R - 2);
    if (o.needle != null) h += needle(o.needle, 'wl-needle');
    h += '<circle class="wl-hub" cx="' + CX + '" cy="' + CY + '" r="6"/></svg>';
    return h;
  }
  function valueAt(svg, x, y) {
    var r = svg.getBoundingClientRect(), sx = (x - r.left) / r.width * 200, sy = (y - r.top) / r.height * 106;
    var a = Math.atan2(CY - sy, sx - CX);
    if (sy > CY) a = sx < CX ? Math.PI : 0; // below the hub: snap to the nearer end
    return Math.round(Math.max(0, Math.min(100, (1 - a / Math.PI) * 100)));
  }

  var api = { DEFAULTS: DEFAULTS, ZONES: ZONES, cfg: cfg, parseCards: parseCards, fillNames: fillNames, buildDeck: buildDeck, ticketsFor: ticketsFor, scoreRound: scoreRound, psychicOrder: psychicOrder, birthdayIds: birthdayIds, dialSVG: dialSVG };
  if (typeof module !== 'undefined') module.exports = api;
  if (typeof window === 'undefined') return;
  window.HOBTuned = api;
  if (!window.HOB) return;

  window.HOB.register({
    id: 'tuned-in',
    name: 'Tuned In',
    blurb: 'One guest sees a hidden spot on a spectrum and gives a clue. Everyone else turns the dial.',
    minPlayers: 3,
    defaults: DEFAULTS,
    settings: [
      { key: 'birthday', label: 'The birthday people', type: 'players', max: 2, hint: 'Tap the two of you. Your names fill {A} and {B} in the birthday spectrums, and on those rounds one of you gives the clue.' },
      { key: 'bdayCards', label: 'Birthday spectrums, one per line', type: 'textarea', hint: 'Format: Left end | Right end. {A} and {B} become the birthday people\'s names.' },
      { key: 'bdayRounds', label: 'Birthday rounds', type: 'number', min: 0, max: 30, presets: [0, 2, 3] },
      { key: 'spectra', label: 'Other spectrums, one per line', type: 'textarea', hint: 'Format: Left end | Right end.' },
      { key: 'rounds', label: 'Rounds', type: 'number', min: 1, max: 30, presets: [4, 6, 8] },
      { key: 'clueSec', label: 'Clue seconds', type: 'number', min: 10, max: 300 },
      { key: 'guessSec', label: 'Guess seconds', type: 'number', min: 5, max: 180 },
      { key: 'bull', label: 'Tickets for a bullseye', type: 'number', min: 0, max: 30 },
      { key: 'near', label: 'Tickets for close', type: 'number', min: 0, max: 20 },
      { key: 'close', label: 'Tickets for nearby', type: 'number', min: 0, max: 20 },
      { key: 'participation', label: 'Tickets for any other guess', type: 'number', min: 0, max: 20 }
    ],
    create: function (ctx) {
      var K = window.HOB.kit, db = ctx.db, esc = ctx.esc, now = ctx.now, isHost = ctx.isHost, myId = ctx.myId, cur = ctx.currency || 'tickets';
      var S = { phase: 'intro', round: 0 }, GUESS = {}, CLUE = null, TARGET = null, RES = null, RD = { rounds: {} }, busy = false, draft = '', mine = null, sendT = 0;

      var C = function () { return cfg(ctx.settings()); };
      var players = function () { return ctx.players(); };
      var bdays = function () { return birthdayIds(ctx.settings().birthday, players()); };
      var nameOf = function (id) { var p = players().find(function (x) { return x.id === id; }); return p ? p.name : 'Someone'; };
      var who = function (id) { return ctx.face ? ctx.face(id) : ''; };
      var guessers = function () { return players().filter(function (p) { return p.id !== S.psychic; }); };
      var inCount = function () { return Object.keys(GUESS).filter(function (id) { return id !== S.psychic && players().some(function (p) { return p.id === id; }); }).length; };
      function setState(st) { S = st; return db.doc('state').set(st); }
      function guard(f) { if (busy) return; busy = true; Promise.resolve().then(f).catch(function (e) { ctx.flash('Something failed: ' + ((e && e.message) || e)); }).then(function () { busy = false; }); }
      function card() { return S.card || { l: '', r: '' }; }
      function amPsychic() { return S.psychic === myId; }

      /* ----- host flow ----- */
      function nextPsychic(st, isBday, skip) {
        // birthday rounds: the birthday people take turns; otherwise walk the order, skipping anyone gone
        var b = bdays(), here = function (id) { return players().some(function (p) { return p.id === id; }) && (skip || []).indexOf(id) < 0; };
        if (isBday && b.length) {
          var cand = b.filter(here);
          if (cand.length) { var bi = st.bi || 0; return { id: cand[bi % cand.length], pi: st.pi || 0, bi: bi + 1 }; }
        }
        var order = (st.order || []).slice(), pi = st.pi || 0;
        for (var tries = 0; tries < 2; tries++) {
          while (pi < order.length) { var id = order[pi++]; if (here(id)) return { id: id, pi: pi, bi: st.bi || 0, order: order }; }
          order = order.concat(psychicOrder(players(), Math.random)); // everyone has had a turn: go round again
        }
        return null;
      }
      function deck() {
        var s = ctx.settings(), c = C(), names = bdays().map(nameOf);
        return buildDeck(c, parseCards(s.spectra, DEFAULTS.spectra), parseCards(s.bdayCards, null), names, Math.random);
      }
      function beginRound(round, prev, skip) {
        var c = C();
        return db.doc('deck').get().then(function (d) {
          var dk = d.exists ? (d.data() || []).filter(Boolean) : null;
          var p = Promise.resolve();
          if (!dk || !dk.length || round === 1 && !prev.keep) { dk = deck(); p = db.doc('deck').set(dk); }
          var cd = dk[(round - 1) % dk.length] || { l: 'Cold', r: 'Hot', b: 0 };
          var base = round === 1 && !prev.keep ? { order: psychicOrder(players(), Math.random), pi: 0, bi: 0 } : prev;
          var ps = nextPsychic(base, !!cd.b, skip);
          if (!ps) { ctx.flash('Nobody is here to be the psychic.'); return; }
          var target = 6 + Math.floor(Math.random() * 89);
          var st = { phase: 'clue', round: round, psychic: ps.id, card: { l: cd.l, r: cd.r, b: cd.b ? 1 : 0 }, order: ps.order || base.order || [], pi: ps.pi, bi: ps.bi, skipped: skip || [], dur: c.clueSec, endsAt: now() + c.clueSec * 1000 };
          return p.then(function () { return db.doc('target/r' + round).set(target); })
            .then(function () { return db.doc('clue/r' + round).delete(); })
            .then(function () { return setState(st); })
            .then(function () {
              var bot = players().find(function (x) { return x.id === ps.id && x.bot; });
              if (bot) return db.doc('clue/r' + round).set({ by: bot.id, text: K.pick(BOT_CLUES) });
            });
        });
      }
      function startRound() { guard(function () { return beginRound((S.round || 0) + 1, S, []); }); }
      function skipPsychic() {
        if (S.phase !== 'clue') return;
        guard(function () { return beginRound(S.round, Object.assign({ keep: true }, S), (S.skipped || []).concat([S.psychic])); });
      }
      function goGuess(text) {
        // a bot psychic's clue lands while the round is still being set up: try again once that is done
        if (busy) { setTimeout(function () { if (S.phase === 'clue' && CLUE && CLUE.text && CLUE.by === S.psychic) goGuess(String(CLUE.text).slice(0, 40)); }, 300); return; }
        guard(function () {
          var c = C(), round = S.round;
          return setState(Object.assign({}, S, { phase: 'guess', clue: text, dur: c.guessSec, endsAt: now() + c.guessSec * 1000 })).then(function () {
            return db.doc('target/r' + round).get().then(function (t) {
              var tg = Number(t.data()), p = Promise.resolve();
              guessers().filter(function (x) { return x.bot; }).forEach(function (bt) {
                var g = Math.round(Math.max(0, Math.min(100, tg + (Math.random() + Math.random() + Math.random() - 1.5) * 30)));
                p = p.then(function () { return db.doc('guess/r' + round + '/' + bt.id).set(g); });
              });
              return p;
            });
          });
        });
      }
      function reveal() {
        guard(function () {
          var round = S.round, c = C();
          return Promise.all([db.collection('guess/r' + round).get(), db.doc('target/r' + round).get()]).then(function (a) {
            var g = {}; a[0].docs.forEach(function (d) { if (isFinite(Number(d.data()))) g[d.id] = Number(d.data()); });
            var target = Number(a[1].data());
            var sc = scoreRound(players(), S.psychic, target, g, c);
            var res = { round: round, psychic: S.psychic, card: S.card, clue: S.clue || '', target: target, guesses: g, dist: sc.dist, pts: sc.pts, avg: sc.avg == null ? -1 : sc.avg };
            var rounds = Object.assign({}, RD.rounds || {}); rounds[round] = sc.pts; RD = { rounds: rounds };
            return db.doc('result').set(res).then(function () { return db.doc('rounds').set({ rounds: rounds }); }).then(function () {
              ctx.setScores(K.sumRounds(rounds));
              return setState(Object.assign({}, S, { phase: 'reveal', dur: 0, endsAt: 0 }));
            });
          });
        });
      }
      function extend() { ctx.enqueue(function () { return setState(Object.assign({}, S, { endsAt: Math.max(S.endsAt || 0, now()) + 15000, dur: (S.dur || 0) + 15 })); }); }
      function onExpire(st) { if (st.phase === 'clue') skipPsychic(); else if (st.phase === 'guess') reveal(); }

      /* ----- shared pieces ----- */
      function ends(cls) { var cd = card(); return '<div class="wl-ends ' + (cls || '') + '"><span>◀ ' + esc(cd.l) + '</span><span>' + esc(cd.r) + ' ▶</span></div>'; }
      function kicker() { var c = C(); return 'Tuned In' + (S.round ? ' · Round ' + S.round + ' of ' + Math.max(c.rounds, S.round) : ''); }
      function bdayTag() { return card().b ? '<div class="wl-tag">★ Birthday spectrum</div>' : ''; }
      function resValid() { return RES && RES.round === S.round && S.phase === 'reveal'; }
      function resRows(limit) {
        var ids = Object.keys(RES.dist || {}).sort(function (a, b) { return RES.dist[a] - RES.dist[b]; });
        var rows = ids.map(function (id) { return '<li>' + who(id) + '<span class="nm-t">' + esc(nameOf(id)) + '</span><span class="wl-off">' + Math.round(RES.dist[id]) + ' off</span><b>+' + (RES.pts[id] || 0) + '</b></li>'; });
        if (limit && rows.length > limit) rows = rows.slice(0, limit).concat(['<li class="more">+' + (rows.length - limit) + ' more</li>']);
        return '<ol class="wl-res">' + (rows.join('') || '<li class="more">Nobody guessed.</li>') + '</ol>';
      }
      function legend() { var c = C(); return '<div class="wl-legend"><span class="z1">Bullseye +' + c.bull + '</span><span class="z2">Close +' + c.near + '</span><span class="z3">Nearby +' + c.close + '</span><span>Other +' + c.participation + '</span><span class="za">Room average</span></div>'; }
      function avgOf() { return RES && RES.avg >= 0 ? RES.avg : null; }

      /* ----- host panel ----- */
      function renderHost() {
        var el = ctx.hostEl; if (!el) return;
        var c = C(), ph = S.phase, last = S.round >= c.rounds, titles = { intro: 'Tuned In', clue: 'The psychic is thinking', guess: 'Turn the dial', reveal: 'Reveal' };
        var h = '<div class="card">' + (ph === 'clue' || ph === 'guess' ? K.timerHTML(titles[ph]) : '<div class="timerhead"><span class="lab">' + titles[ph] + '</span></div>');
        h += '<div class="stat" style="margin:8px 0 14px"><div><b>' + (S.round || 0) + '</b> <span>of ' + c.rounds + ' rounds</span></div>';
        if (ph === 'guess') h += '<div><b>' + inCount() + '</b> <span>of ' + guessers().length + ' guesses in</span></div>';
        h += '</div><div class="row">';
        if (ph === 'intro') h += '<button class="btn" data-act="start">Start round 1</button>';
        if (ph === 'clue') h += '<button class="btn ghost" data-act="skip">Skip ' + esc(nameOf(S.psychic)) + '</button><button class="btn ghost" data-act="more">+15 sec</button>';
        if (ph === 'guess') h += '<button class="btn" data-act="reveal">Reveal now</button><button class="btn ghost" data-act="more">+15 sec</button>';
        if (ph === 'reveal') h += last ? '<button class="btn" data-act="finish">Finish game</button><button class="btn ghost" data-act="start">One more round</button>' : '<button class="btn" data-act="start">Start round ' + (S.round + 1) + '</button><button class="btn ghost" data-act="finish">Finish game</button>';
        h += '</div>';
        if (ph === 'intro') h += '<p class="hint" style="margin-top:12px">' + (bdays().length ? 'Birthday people: <b>' + esc(bdays().map(nameOf).join(' and ')) + '</b>. They give the clue on the ' + c.bdayRounds + ' birthday ' + (c.bdayRounds === 1 ? 'round' : 'rounds') + '.' : '<b>No birthday people picked.</b> Pick the two of you in the Lineup tab (Tuned In settings), or birthday spectrums read "the birthday pair" and any guest gives the clue.') + ' Edit the spectrums there too.</p>';
        h += '</div>';
        if (ph === 'clue' || ph === 'guess') h += '<div class="card">' + bdayTag() + '<p><b>' + esc(nameOf(S.psychic)) + '</b> is the psychic.</p>' + (ph === 'guess' ? '<div class="big-q">“' + esc(S.clue || '') + '”</div>' : '') + dialSVG({}) + ends() + '</div>';
        if (ph === 'reveal' && resValid()) h += '<div class="card">' + bdayTag() + '<div class="big-q">“' + esc(RES.clue) + '”</div>' + dialSVG({ target: RES.target, marks: Object.keys(RES.guesses || {}).map(function (k) { return RES.guesses[k]; }), avg: avgOf() }) + ends() + '<p>' + esc(nameOf(RES.psychic)) + ' (psychic) +' + (RES.pts[RES.psychic] || 0) + '</p>' + resRows() + '</div>';
        el.innerHTML = h;
      }

      /* ----- phones ----- */
      function sendGuess(v) {
        mine = v; clearTimeout(sendT);
        sendT = setTimeout(function () {
          if (S.phase !== 'guess' || K.timeLeft(S, now) <= 0 || amPsychic()) return;
          db.doc('guess/r' + S.round + '/' + myId).set(v).then(function () { var s = ctx.playerEl.querySelector('[data-wl-saved]'); if (s) s.textContent = 'Saved at ' + v + '. Drag again to change it.'; }, function () { ctx.flash('Your guess did not save. Move the dial again.'); });
        }, 200);
      }
      function setNeedle(v) {
        var svg = ctx.playerEl.querySelector('.wl-dial.mine'); if (!svg) return;
        var ln = svg.querySelector('.wl-needle'), p = pt(v, R - 8);
        if (!ln) { svg.insertAdjacentHTML('beforeend', needle(v, 'wl-needle')); ln = svg.querySelector('.wl-needle'); }
        ln.setAttribute('x2', f1(p[0])); ln.setAttribute('y2', f1(p[1]));
        var hub = svg.querySelector('.wl-hub'); if (hub) svg.appendChild(hub);
      }
      function bindDial() {
        var svg = ctx.playerEl.querySelector('.wl-dial.mine'); if (!svg) return;
        var drag = false;
        var move = function (e) { if (!drag) return; e.preventDefault(); var v = valueAt(svg, e.clientX, e.clientY); mine = v; setNeedle(v); };
        svg.addEventListener('pointerdown', function (e) { e.preventDefault(); drag = true; try { svg.setPointerCapture(e.pointerId); } catch (x) {} move(e); });
        svg.addEventListener('pointermove', move);
        var up = function () { if (!drag) return; drag = false; if (mine != null) sendGuess(mine); };
        svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
        ['touchstart', 'touchmove'].forEach(function (ev) { svg.addEventListener(ev, function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false }); });
      }
      function renderPlayer() {
        var el = ctx.playerEl, ph = S.phase, h = '', c = C();
        if (ph === 'clue' && amPsychic()) {
          var key = 'c' + S.round + ':' + S.psychic;
          if (el.dataset.k === key) return;
          if (TARGET == null) { el.dataset.k = ''; el.innerHTML = '<div class="card"><h2>You are the psychic</h2><p>Loading your target…</p></div>'; return; }
          el.dataset.k = key;
          el.innerHTML = '<div class="card">' + bdayTag() + K.timerHTML('You are the psychic') + '<p>Only you can see the target. Give a clue that sits right where it is on this spectrum.</p>' + dialSVG({ target: TARGET, cls: 'psy' }) + ends() +
            '<label for="wl-in" style="margin-top:12px">Your clue</label><input id="wl-in" type="text" maxlength="40" autocomplete="off" value="' + esc(draft) + '"><div style="margin-top:10px"><button class="btn block" data-wl-clue>Send clue</button></div><p class="hint">One word or a few. No numbers, and don\'t just repeat an end of the spectrum.</p></div>';
          var inp = el.querySelector('#wl-in');
          inp.addEventListener('input', function () { draft = inp.value; });
          inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') sendClue(); });
          return;
        }
        if (ph === 'guess' && !amPsychic()) {
          var gk = 'g' + S.round;
          if (el.dataset.k === gk) { var cnt = el.querySelector('[data-wl-count]'); if (cnt) cnt.textContent = inCount() + ' of ' + guessers().length + ' guesses in'; return; }
          el.dataset.k = gk;
          if (mine == null && GUESS[myId] != null) mine = GUESS[myId];
          el.innerHTML = '<div class="card">' + bdayTag() + K.timerHTML('Turn the dial') + '<p>' + esc(nameOf(S.psychic)) + '\'s clue</p><div class="big-q">“' + esc(S.clue || '') + '”</div>' +
            dialSVG({ needle: mine, cls: 'mine', label: 'Drag to set your guess' }) + ends() +
            '<div class="row wl-nudge"><button class="btn ghost sm" data-wl-nudge="-1" aria-label="Nudge left">◀</button><span data-wl-saved>' + (mine == null ? 'Drag the dial to where you think the target is.' : 'Saved at ' + mine + '. Drag again to change it.') + '</span><button class="btn ghost sm" data-wl-nudge="1" aria-label="Nudge right">▶</button></div><p class="hint" data-wl-count>' + inCount() + ' of ' + guessers().length + ' guesses in</p></div>';
          bindDial();
          return;
        }
        el.dataset.k = '';
        if (ph === 'intro') h = '<div class="card"><h2>Tuned In</h2><p>Each round one guest is the psychic. Their phone shows where a hidden target sits on a spectrum, and they give a short clue. Everyone else turns the dial on their phone. The closer you land, the more ' + esc(cur) + ' you earn. The psychic is paid on where the room\'s average guess lands.</p></div>';
        else if (ph === 'clue') h = '<div class="card">' + bdayTag() + K.timerHTML(esc(nameOf(S.psychic)) + ' is the psychic') + '<p>They can see the target. Wait for their clue.</p>' + dialSVG({}) + ends() + '</div>';
        else if (ph === 'guess') h = '<div class="card">' + bdayTag() + K.timerHTML('They are turning the dial') + '<p>Your clue</p><div class="big-q">“' + esc(S.clue || '') + '”</div>' + dialSVG({ target: TARGET, marks: Object.keys(GUESS).filter(function (k) { return k !== myId; }).map(function (k) { return GUESS[k]; }) }) + ends() + '<p class="hint">' + inCount() + ' of ' + guessers().length + ' guesses in. Keep a straight face.</p></div>';
        else if (ph === 'reveal') {
          if (!resValid()) h = '<div class="card"><h2>Finding the target</h2></div>';
          else {
            var psy = RES.psychic === myId, d = RES.dist[myId];
            var line = psy ? (avgOf() == null ? 'Nobody guessed.' : 'The room\'s average landed ' + Math.round(Math.abs(avgOf() - RES.target)) + ' off.') : d == null ? 'No guess this round.' : d <= ZONES.bull ? 'Bullseye.' : 'You were ' + Math.round(d) + ' off.';
            h = '<div class="card"><div class="res"><span class="pts">+' + (RES.pts[myId] || 0) + ' ' + esc(cur) + '</span><span>' + line + '</span></div><div class="big-q">“' + esc(RES.clue) + '”</div>' +
              dialSVG({ target: RES.target, needle: psy ? null : RES.guesses[myId], avg: avgOf() }) + ends() + legend() + '</div>' +
              (ctx.standingsCard ? ctx.standingsCard({ label: 'Standings after round ' + RES.round, gain: RES.pts }) : '');
          }
        }
        el.innerHTML = h;
      }
      function sendClue() {
        if (S.phase !== 'clue' || !amPsychic()) return;
        var v = (draft || '').trim().slice(0, 40);
        if (!v) { ctx.flash('Type a clue first.'); return; }
        if (/\d/.test(v)) { ctx.flash('No numbers in the clue.'); return; }
        var cd = card(); if (K.norm(v) === K.norm(cd.l) || K.norm(v) === K.norm(cd.r)) { ctx.flash('That just repeats an end of the spectrum. Try another clue.'); return; }
        db.doc('clue/r' + S.round).set({ by: myId, text: v }).catch(function () { ctx.flash('Your clue did not save. Tap again.'); });
      }

      /* ----- TV (read-only) ----- */
      var SHOWN = {};
      function renderTV() {
        var el = ctx.tvEl; if (!el) return;
        var ph = S.phase, h = '';
        if (ph === 'clue') h = K.tvHead(kicker(), esc(nameOf(S.psychic)) + ' is the psychic', true) + '<div class="wl-tv">' + bdayTag() + '<div class="wl-psy">' + who(S.psychic) + '<span>Thinking of a clue…</span></div>' + dialSVG({ cls: 'tv' }) + ends('tv') + '</div>';
        else if (ph === 'guess') h = K.tvHead(kicker(), 'Turn the dial on your phone', true) + '<div class="wl-tv">' + bdayTag() + '<div class="tv-q wl-clue">“' + esc(S.clue || '') + '”<small>' + esc(nameOf(S.psychic)) + '\'s clue</small></div>' + dialSVG({ cls: 'tv' }) + ends('tv') + '<p class="tv-note">' + inCount() + ' of ' + guessers().length + ' guesses in.</p></div>';
        else if (ph === 'reveal' && resValid()) {
          var rk = ctx.run + ':' + RES.round; if (!SHOWN[rk]) SHOWN[rk] = Date.now();
          h = K.tvHead(kicker(), 'The target', false) + '<div class="wl-tv wl-split"><div>' + bdayTag() + '<div class="tv-q wl-clue">“' + esc(RES.clue) + '”<small>' + esc(nameOf(RES.psychic)) + ' (psychic) +' + (RES.pts[RES.psychic] || 0) + (avgOf() != null ? ' · room average ' + Math.round(Math.abs(avgOf() - RES.target)) + ' off' : '') + '</small></div>' +
            dialSVG({ cls: 'tv reveal', since: Date.now() - SHOWN[rk], target: RES.target, marks: Object.keys(RES.guesses || {}).map(function (k) { return RES.guesses[k]; }), avg: avgOf() }) + ends('tv') + legend() + '</div>' + resRows(12) + '</div>';
          h = K.tvRoundStandings(ctx, 'tuned:' + ctx.run + ':' + RES.round, kicker(), RES.pts, L.render) || h;
        } else if (ph === 'reveal') h = K.tvHead(kicker(), 'Finding the target…', false);
        else h = K.tvHead(kicker(), 'Tuned In', false) + '<div class="wl-tv">' + dialSVG({ cls: 'tv', target: 62, needle: 58 }) + '<p class="tv-lede">Each round one guest is the psychic. Only they see where the target hides on a spectrum, and they give a clue. Everyone else turns the dial on their phone. Closer earns more. The psychic is paid on the room\'s average guess.</p></div>';
        el.innerHTML = h;
      }

      var L = K.loop(ctx, function () { return S; }, function () { renderHost(); renderPlayer(); }, onExpire, renderTV);
      ctx.playerEl.addEventListener('click', function (e) {
        if (e.target.closest('[data-wl-clue]')) { sendClue(); return; }
        var n = e.target.closest('[data-wl-nudge]');
        if (n && S.phase === 'guess' && !amPsychic()) { var v = Math.max(0, Math.min(100, (mine == null ? 50 : mine) + Number(n.dataset.wlNudge))); setNeedle(v); sendGuess(v); }
      });
      if (ctx.hostEl) ctx.hostEl.addEventListener('click', function (e) {
        var b = e.target.closest('[data-act]'); if (!b) return; var a = b.dataset.act;
        if (a === 'start') startRound(); else if (a === 'skip') skipPsychic(); else if (a === 'reveal') reveal();
        else if (a === 'more') extend(); else if (a === 'finish') ctx.finish();
      });

      /* ----- data ----- */
      var subR = null;
      function watchRound(r) {
        if (subR === r) return; subR = r; GUESS = {}; CLUE = null; TARGET = null; mine = null; draft = '';
        db.collection('guess/r' + r).onSnapshot(function (s) { if (subR !== r) return; var g = {}; s.docs.forEach(function (d) { var v = Number(d.data()); if (isFinite(v)) g[d.id] = v; }); GUESS = g; L.render(); });
        // the psychic's phone, and later everyone's reveal, read the target; guessers never draw it before the reveal
        db.doc('target/r' + r).onSnapshot(function (s) { if (subR !== r) return; var v = s.exists ? Number(s.data()) : null; TARGET = isFinite(v) ? v : null; if (ctx.playerEl.dataset.k && ctx.playerEl.dataset.k.charAt(0) === 'c') ctx.playerEl.dataset.k = ''; L.render(); });
        if (isHost) db.doc('clue/r' + r).onSnapshot(function (s) {
          if (subR !== r) return; CLUE = s.exists ? s.data() : null;
          if (CLUE && CLUE.text && S.phase === 'clue' && S.round === r && CLUE.by === S.psychic && ctx.leads()) goGuess(String(CLUE.text).slice(0, 40));
        });
      }
      var lastPsy = null;
      db.doc('state').onSnapshot(function (s) {
        S = s.exists ? s.data() : { phase: 'intro', round: 0 };
        if (S.round) watchRound(S.round);
        if (S.psychic !== lastPsy) { lastPsy = S.psychic; draft = ''; ctx.playerEl.dataset.k = ''; }
        // a skipped psychic's late clue may already be waiting when the host takes over
        if (isHost && S.phase === 'clue' && CLUE && CLUE.text && CLUE.by === S.psychic && ctx.leads()) goGuess(String(CLUE.text).slice(0, 40));
        L.render();
      });
      db.doc('result').onSnapshot(function (s) { RES = s.exists ? s.data() : null; if (RES) { RES.guesses = RES.guesses || {}; RES.dist = RES.dist || {}; RES.pts = RES.pts || {}; RES.card = RES.card || {}; } L.render(); });
      db.doc('rounds').onSnapshot(function (s) { RD = s.exists ? Object.assign({ rounds: {} }, s.data()) : { rounds: {} }; if (!RD.rounds) RD.rounds = {}; });
      ctx.onPlayers(function () { L.render(); });
      ctx.onSettings(function () { L.render(); });
      L.render();
      return { destroy: function () { L.stop(); clearTimeout(sendT); } };
    }
  });
})();
