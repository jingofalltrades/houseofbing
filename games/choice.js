/* Choice interludes. A lineup item between games where every guest privately picks one of two
   options, Devil's Plan style: help the room or help yourself, amplify or hedge. Phones get two big
   buttons, a countdown and a lock-in; the TV shows the options, who has locked in, then reveals the
   split face by face and the tickets each choice paid. Tickets go through ctx.setScores like any
   game, so Back, Replay, the party reset and the delete tools treat an interlude like a game.
   Double or Safe pays out after the next game: it leaves a wager (ctx.setWager) that the shell
   settles when that game ends, and settles again if that game is replayed.
   Losses only happen when the host allows them per interlude, are 1 to 3 tickets, and never take a
   guest below zero. Pure logic (DILEMMAS, resolve, settleDouble, rules) loads in node for tests. */
(function () {
  'use strict';
  var DEFAULTS = { dilemma: 'share', seconds: 30, reward: 3, losses: false, risk: 1, threshold: 50 };

  function int(v, d, lo, hi) { v = parseInt(v, 10); return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function plus(n) { return n > 0 ? '+' + n : n < 0 ? '−' + (-n) : '0'; }
  function tk(n) { return n + ' ticket' + (n === 1 ? '' : 's'); }

  /* Settings as numbers. risk is 0 unless the host allowed losses. */
  function cfg(s) {
    s = s || {};
    return {
      dilemma: DILEMMAS[s.dilemma] ? s.dilemma : 'share',
      seconds: int(s.seconds, 30, 5, 180), reward: int(s.reward, 3, 1, 10),
      risk: s.losses ? int(s.risk, 1, 1, 3) : 0, threshold: int(s.threshold, 50, 10, 100)
    };
  }
  function needShare(c, n) { return Math.max(1, Math.ceil(n * c.threshold / 100)); }
  function jackpotMax(n) { return Math.max(1, Math.floor(n / 4)); }
  function cap(c) { return c.reward * 3; }

  /* The dilemmas. Each has two options (a first, b second; b is what a guest who never locks in gets),
     a theme line for the TV, the payout rows shown on the TV and phones, and resolve(), which turns
     everyone's picks into tickets. x carries what some dilemmas need: pairs, last place, the House's pick. */
  var DILEMMAS = {
    share: {
      name: 'Share or Keep', theme: 'The room or yourself',
      a: { k: 'share', label: 'Share', line: 'Back the whole room' }, b: { k: 'keep', label: 'Keep', line: 'Look after yourself' },
      rules: function (c, n) {
        var r = [['At least ' + c.threshold + '% share: everyone', plus(c.reward)], ['…and each keeper gets', '+1 more'], ['Too few share: each keeper', '+1']];
        r.push(['Too few share: each sharer', c.risk ? plus(-c.risk) : '0']);
        return r;
      },
      resolve: function (ids, P, c) {
        var sh = ids.filter(function (id) { return P[id] === 'share'; }), n = ids.length, need = needShare(c, n), ok = sh.length >= need, pts = {};
        ids.forEach(function (id) { pts[id] = ok ? c.reward + (P[id] === 'keep' ? 1 : 0) : (P[id] === 'keep' ? 1 : -c.risk); });
        return { pts: pts, win: ok ? 'a' : 'b', verdict: ok ? 'The room shares' : 'Too few shared',
          sub: sh.length + ' of ' + n + ' shared, ' + need + ' needed. ' + (ok ? 'Everyone earns ' + tk(c.reward) + ', and keepers one more.' : 'Keepers earn 1 ticket. Sharers ' + (c.risk ? 'lose ' + tk(c.risk) + '.' : 'get nothing.')) };
      }
    },
    double: {
      name: 'Double or Safe', theme: 'Amplify or hedge', later: true,
      a: { k: 'double', label: 'Double', line: 'Bet on your next game' }, b: { k: 'safe', label: 'Play safe', line: 'Insure against a bad one' },
      rules: function (c) {
        return [['Double, top half next game', 'its tickets again, up to ' + plus(cap(c))], ['Double, bottom half', c.risk ? plus(-c.risk) : '0'],
          ['Safe, bottom half next game', plus(c.reward)], ['Safe, top half', '0']];
      },
      resolve: function (ids, P, c, x) {
        var d = ids.filter(function (id) { return P[id] === 'double'; }).length;
        return { pts: {}, win: null, verdict: d * 2 > ids.length ? 'The room is doubling' : d ? 'The room plays it safe' : 'Nobody doubled',
          sub: d + ' doubled, ' + (ids.length - d) + ' played safe. ' + (x && x.targetTitle ? 'It pays out when ' + x.targetTitle + ' ends.' : 'No game comes after this one, so nothing pays out.') };
      }
    },
    jackpot: {
      name: 'Jackpot or Split', theme: 'Greed or the sure thing',
      a: { k: 'jackpot', label: 'Jackpot', line: 'Big win if few dare' }, b: { k: 'split', label: 'Split', line: 'A small sure thing' },
      rules: function (c, n) {
        return [['Split', '+1'], ['Jackpot, if a quarter of the room or fewer take it', plus(c.reward * 2)], ['Jackpot, if more take it', c.risk ? plus(-c.risk) : '0']];
      },
      resolve: function (ids, P, c) {
        var j = ids.filter(function (id) { return P[id] === 'jackpot'; }), max = jackpotMax(ids.length), ok = j.length > 0 && j.length <= max, pts = {};
        ids.forEach(function (id) { pts[id] = P[id] === 'jackpot' ? (ok ? c.reward * 2 : -c.risk) : 1; });
        return { pts: pts, win: ok ? 'a' : 'b', verdict: !j.length ? 'Nobody dared' : ok ? 'The jackpot pays' : 'Too greedy',
          sub: j.length + ' went for the jackpot, ' + max + ' at most could win it. ' + (ok ? 'Each earns ' + tk(c.reward * 2) + '.' : j.length ? 'The jackpot is gone.' : '') + ' Splitters earn 1 ticket.' };
      }
    },
    pot: {
      name: 'Chip In or Pocket', theme: 'The pot or your pocket',
      a: { k: 'chip', label: 'Chip in', line: 'Grow the shared pot' }, b: { k: 'pocket', label: 'Pocket', line: 'Take one ticket now' },
      rules: function (c) { return [['Pocket', '+1'], ['Each chip-in adds to the pot', plus(c.reward)], ['The pot, split evenly', 'everyone']]; },
      resolve: function (ids, P, c) {
        var ch = ids.filter(function (id) { return P[id] === 'chip'; }).length, pot = ch * c.reward, each = ids.length ? Math.floor(pot / ids.length) : 0, pts = {};
        ids.forEach(function (id) { pts[id] = each + (P[id] === 'pocket' ? 1 : 0); });
        return { pts: pts, win: ch * 2 >= ids.length ? 'a' : 'b', verdict: 'The pot holds ' + pot, pot: pot, each: each,
          sub: ch + ' of ' + ids.length + ' chipped in. Everyone gets ' + tk(each) + ' from the pot' + (pot % Math.max(1, ids.length) ? ', the House keeps the rest' : '') + '. Pocketers earn 1 more.' };
      }
    },
    pair: {
      name: 'Split or Steal', theme: 'Trust your partner', pairs: true,
      a: { k: 'split', label: 'Split', line: 'Both split, both win' }, b: { k: 'steal', label: 'Steal', line: 'Take it all, if they trust you' },
      dflt: 'a',
      rules: function (c) { return [['Both split', plus(c.reward) + ' each'], ['One steals', plus(c.reward * 2) + ' to the thief'], ['Both steal', c.risk ? plus(-c.risk) + ' each' : '0']]; },
      resolve: function (ids, P, c, x) {
        var pts = {}, pairs = (x && x.pairs) || [], house = (x && x.house) || 'split', both = 0, stole = 0, war = 0;
        pairs.forEach(function (pr) {
          var a = pr[0], b = pr[1], pa = P[a] || 'split', pb = b === 'house' ? house : P[b] || 'split', ra, rb;
          if (pa === 'split' && pb === 'split') { ra = rb = c.reward; both++; }
          else if (pa === 'steal' && pb === 'steal') { ra = rb = -c.risk; war++; }
          else { ra = pa === 'steal' ? c.reward * 2 : 0; rb = pb === 'steal' ? c.reward * 2 : 0; stole++; }
          if (a !== 'house') pts[a] = ra; if (b !== 'house') pts[b] = rb;
        });
        ids.forEach(function (id) { if (pts[id] == null) pts[id] = 0; });
        return { pts: pts, win: both >= stole + war ? 'a' : 'b', verdict: both + ' split · ' + stole + ' stolen · ' + war + ' standoff' + (war === 1 ? '' : 's'),
          sub: pairs.length + ' pairs. Both split: ' + tk(c.reward) + ' each. One steals: ' + tk(c.reward * 2) + ' to the thief.' };
      }
    },
    lifeline: {
      name: 'Lifeline or Bounty', theme: 'Lift the last or cash in',
      a: { k: 'life', label: 'Lifeline', line: 'One ticket to last place' }, b: { k: 'bounty', label: 'Bounty', line: 'Cash in, if few others do' },
      rules: function (c) { return [['Each lifeline, to every guest in last place', '+1'], ['Bounty, if under half the room takes it', plus(c.reward)], ['Bounty, if half or more take it', c.risk ? plus(-c.risk) : '0']]; },
      resolve: function (ids, P, c, x) {
        var last = ((x && x.last) || []).filter(function (id) { return ids.indexOf(id) >= 0; }), lives = ids.filter(function (id) { return P[id] === 'life'; }).length;
        var bo = ids.length - lives, ok = bo * 2 < ids.length, pts = {};
        ids.forEach(function (id) { pts[id] = (P[id] === 'bounty' ? (ok ? c.reward : -c.risk) : 0) + (last.indexOf(id) >= 0 ? lives : 0); });
        return { pts: pts, win: ok ? 'a' : 'b', verdict: ok ? 'The bounty pays' : 'Too many bounty hunters', last: last,
          sub: lives + ' lifeline' + (lives === 1 ? '' : 's') + ' for last place. ' + bo + ' took the bounty: ' + (ok ? 'each earns ' + tk(c.reward) + '.' : (c.risk ? 'each loses ' + tk(c.risk) + '.' : 'nobody gets it.')) };
      }
    }
  };
  var ORDER = ['share', 'double', 'jackpot', 'pot', 'pair', 'lifeline'];

  function opts(d) { var D = DILEMMAS[d]; return [D.a, D.b]; }
  function dflt(d) { var D = DILEMMAS[d]; return D.dflt === 'a' ? D.a.k : D.b.k; }
  function sideOf(d, k) { return DILEMMAS[d].a.k === k ? 'a' : 'b'; }
  // a loss never takes a guest below zero: have = { id: tickets before this interlude }
  function clampLoss(pts, have) {
    var o = {};
    for (var id in pts) o[id] = (pts[id] < 0 ? -Math.min(-pts[id], Math.max(0, (have && have[id]) || 0)) : pts[id]) || 0; // || 0: no -0
    return o;
  }
  /* Everyone's picks (missing ones get the default) and the result. */
  function resolve(d, ids, picks, c, x) {
    var D = DILEMMAS[d], P = {};
    ids.forEach(function (id) { var k = picks && picks[id]; P[id] = k === D.a.k || k === D.b.k ? k : dflt(d); });
    var r = D.resolve(ids, P, c, x || {});
    r.pts = clampLoss(r.pts, x && x.have);
    r.picks = P;
    r.groups = { a: ids.filter(function (id) { return P[id] === D.a.k; }), b: ids.filter(function (id) { return P[id] === D.b.k; }) };
    return r;
  }
  /* Pairs for Split or Steal: shuffled, the odd one out plays the House. */
  function makePairs(ids) {
    var s = shuffle(ids.slice()), out = [];
    for (var i = 0; i < s.length; i += 2) out.push([s[i], s[i + 1] || 'house']);
    return out;
  }
  /* Everyone tied for last place: totals = { id: tickets }. */
  function lastPlace(ids, totals) {
    if (!ids.length) return [];
    var lo = Math.min.apply(null, ids.map(function (id) { return (totals && totals[id]) || 0; }));
    return ids.filter(function (id) { return ((totals && totals[id]) || 0) === lo; });
  }
  /* Double or Safe, once the next game has ended. gamePts = { id: tickets from that game }.
     Top half = place at or above half the table (ties share the better place). */
  function settleDouble(w, gamePts, ids, have) {
    var c = w.c || cfg({}), picks = w.picks || {}, n = ids.length, pts = {};
    var sorted = ids.slice().sort(function (a, b) { return ((gamePts[b] || 0) - (gamePts[a] || 0)); });
    var rank = {}, r = 0, prev = null;
    sorted.forEach(function (id, i) { var v = gamePts[id] || 0; if (v !== prev) { r = i + 1; prev = v; } rank[id] = r; });
    ids.forEach(function (id) {
      var top = rank[id] <= Math.ceil(n / 2), dbl = picks[id] === 'double';
      pts[id] = dbl ? (top ? Math.min(gamePts[id] || 0, cap(c)) : -c.risk) : (top ? 0 : c.reward);
    });
    return clampLoss(pts, have);
  }
  // seconds the TV takes to reveal n choices (phones wait this long before showing the result)
  function revealSec(n, pairs) {
    var step = Math.min(0.45, Math.max(0.16, 5.5 / Math.max(1, n)));
    var faces = 2.6 + (pairs ? Math.ceil(n / 2) * Math.min(0.7, Math.max(0.3, 6 / Math.max(1, n / 2))) + 1 : n * step);
    return { step: step, faces: faces, total: faces + 3 };
  }

  var API = { DEFAULTS: DEFAULTS, DILEMMAS: DILEMMAS, ORDER: ORDER, cfg: cfg, resolve: resolve, settleDouble: settleDouble, makePairs: makePairs, lastPlace: lastPlace, clampLoss: clampLoss, needShare: needShare, jackpotMax: jackpotMax, opts: opts, dflt: dflt, revealSec: revealSec };
  if (typeof module !== 'undefined') module.exports = API;
  if (typeof window === 'undefined') return;
  window.HOBChoice = API;
  if (!window.HOB) return;

  window.HOB.register({
    id: 'choice',
    name: 'Choice',
    interlude: true,
    narrateAll: { dilemma: 'all' }, // narrator.html lists every dilemma's line so each can be recorded
    blurb: 'Between games: everyone secretly picks one of two options. The TV reveals the split.',
    minPlayers: 2,
    defaults: DEFAULTS,
    settings: [
      { key: 'dilemma', label: 'Dilemma', type: 'select', options: ORDER.map(function (k) { return { v: k, label: DILEMMAS[k].name + ' (' + DILEMMAS[k].theme.toLowerCase() + ')' }; }),
        hint: 'Double or Safe pays out when the next game in the lineup ends.' },
      { key: 'seconds', label: 'Seconds to choose', type: 'number', min: 5, max: 180, presets: [20, 30, 45] },
      { key: 'reward', label: 'Tickets at stake', type: 'number', min: 1, max: 10, presets: [2, 3, 5] },
      { key: 'threshold', label: 'Share or Keep: percent who must share', type: 'number', min: 10, max: 100, presets: [50, 75] },
      { key: 'losses', label: 'Tickets can be lost (never below zero)', type: 'checkbox' },
      { key: 'risk', label: 'Tickets lost, when losses are on', type: 'number', min: 1, max: 3, presets: [1, 2] }
    ],
    // Double or Safe: the shell calls this when the target game ends (and again if it is replayed)
    settle: function (w, gamePts, players, have) { return settleDouble(w, gamePts || {}, players.map(function (p) { return p.id; }), have); },
    create: function (ctx) {
      var K = window.HOB.kit, db = ctx.db, esc = ctx.esc, now = ctx.now, myId = ctx.myId, cur = ctx.currency || 'tickets';
      var S = { phase: 'ready' }, PK = {}, RES = null, SEL = null, busy = false, autoAt = 0, tvHTML = '', phoneT = 0;
      var players = function () { return ctx.players(); };
      var ids = function () { return players().map(function (p) { return p.id; }); };
      var person = function (id) { return players().find(function (p) { return p.id === id; }) || { id: id, name: id === 'house' ? 'The House' : 'Someone' }; };
      var nameOf = function (id) { return person(id).name; };
      var dil = function () { return S.dilemma && DILEMMAS[S.dilemma] ? S.dilemma : cfg(ctx.settings()).dilemma; };
      var conf = function () { return S.c || cfg(ctx.settings()); };
      function setState(st) { S = st; return db.doc('state').set(st); }
      function guard(f) { if (busy) return; busy = true; Promise.resolve().then(f).catch(function (e) { ctx.flash('Something failed: ' + ((e && e.message) || e)); }).then(function () { busy = false; }); }
      function face(id, cls) { if (id === 'house') return '<span class="portrait ' + (cls || 'tile') + ' back ci-house"><b>H</b></span>'; return ctx.face(person(id), cls || 'tile'); }

      /* ----- host flow ----- */
      function open() {
        guard(function () {
          var c = cfg(ctx.settings()), d = c.dilemma, D = DILEMMAS[d], pl = players(), all = ids();
          if (pl.length < 2) { ctx.flash('A choice needs at least 2 players.'); return; }
          var st = { phase: 'choose', dilemma: d, c: c, dur: c.seconds, endsAt: now() + c.seconds * 1000, n: pl.length };
          if (D.pairs) st.pairs = makePairs(all);
          if (d === 'lifeline') st.last = lastPlace(all, ctx.totals());
          if (D.later) { var ng = ctx.nextGame ? ctx.nextGame() : null; if (ng) { st.target = ng.key; st.targetTitle = ng.title; } }
          autoAt = 0;
          return db.doc('picks').delete().then(function () { return db.doc('result').delete(); }).then(function () { return setState(st); }).then(function () {
            var p = Promise.resolve();
            pl.filter(function (x) { return x.bot; }).forEach(function (b) {
              var k = Math.random() < 0.5 ? D.a.k : D.b.k;
              p = p.then(function () { return db.doc('picks/' + b.id).set(k); });
            });
            return p;
          });
        });
      }
      function reveal() {
        if (S.phase !== 'choose') return;
        guard(function () {
          return db.collection('picks').get().then(function (snap) {
            var picks = {}; snap.docs.forEach(function (d) { picks[d.id] = d.data(); });
            var d = S.dilemma, c = S.c || cfg(ctx.settings()), all = ids();
            // pairs were drawn when the choice opened: anyone who joined since plays the House
            var pairs = (S.pairs || []).map(function (pr) { return pr.slice(); }), seen = {};
            pairs.forEach(function (pr) { seen[pr[0]] = seen[pr[1]] = true; });
            all.forEach(function (id) { if (DILEMMAS[d].pairs && !seen[id]) pairs.push([id, 'house']); });
            var mine = ctx.gameScores(), tot = ctx.totals(), have = {};
            all.forEach(function (id) { have[id] = (tot[id] || 0) - (mine[id] || 0); });
            var x = { pairs: pairs, last: S.last || [], have: have, house: Math.random() < 0.5 ? 'split' : 'steal', targetTitle: S.targetTitle };
            var r = resolve(d, all, picks, c, x);
            var res = { dilemma: d, picks: r.picks, groups: r.groups, pts: r.pts, verdict: r.verdict, sub: r.sub, win: r.win || '', pairs: DILEMMAS[d].pairs ? pairs : null, house: DILEMMAS[d].pairs ? x.house : null, last: r.last || null, target: S.target || null, targetTitle: S.targetTitle || null };
            return db.doc('result').set(res).then(function () {
              if (DILEMMAS[d].later) { ctx.setScores({}); if (ctx.setWager) ctx.setWager(S.target ? { target: S.target, targetTitle: S.targetTitle, picks: r.picks, c: c } : null); }
              else ctx.setScores(r.pts);
              return setState(Object.assign({}, S, { phase: 'reveal', at: now(), endsAt: 0, n: all.length }));
            });
          });
        });
      }
      function extend() { ctx.enqueue(function () { return setState(Object.assign({}, S, { endsAt: Math.max(S.endsAt || 0, now()) + 15000, dur: (S.dur || 0) + 15 })); }); }
      function replayReveal() { ctx.enqueue(function () { return setState(Object.assign({}, S, { at: now() })); }); }

      /* ----- shared pieces ----- */
      function optCard(o, side, c, n, opt) {
        opt = opt || {};
        return '<div class="ci-opt ci-' + side + (opt.sel ? ' sel' : '') + '"' + (opt.btn ? ' role="button" tabindex="0" data-pick="' + esc(o.k) + '"' : '') + '><b>' + esc(o.label) + '</b><span>' + esc(o.line) + '</span></div>';
      }
      function rulesHTML(d, c, n, cls) {
        return '<table class="nar-score ' + (cls || '') + '">' + DILEMMAS[d].rules(c, n).map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td></tr>'; }).join('') + '</table>';
      }
      function contextLine(d) {
        if (d === 'double') return S.targetTitle ? 'Pays out after the next game: <b>' + esc(S.targetTitle) + '</b>.' : (S.phase === 'ready' && ctx.nextGame && ctx.nextGame() ? 'Pays out after the next game: <b>' + esc(ctx.nextGame().title) + '</b>.' : 'No game comes after this one, so nothing would pay out.');
        if (d === 'lifeline') { var L = S.last || (S.phase === 'ready' ? lastPlace(ids(), ctx.totals()) : []); return L.length ? 'Last place right now: <b>' + esc(L.map(nameOf).join(', ')) + '</b>.' : ''; }
        if (d === 'share') return 'At least <b>' + needShare(conf(), (S.n || players().length)) + ' of ' + (S.n || players().length) + '</b> must share.';
        if (d === 'jackpot') return 'At most <b>' + jackpotMax(S.n || players().length) + '</b> can take the jackpot and win it.';
        if (d === 'pair') return 'You are paired at random. An odd one out plays the House.';
        return '';
      }
      function partnerOf(id) {
        var pr = (S.pairs || []).find(function (p) { return p[0] === id || p[1] === id; });
        return pr ? (pr[0] === id ? pr[1] : pr[0]) : 'house';
      }
      function revealDone() { return S.phase === 'reveal' && now() - (S.at || 0) >= revealSec(S.n || players().length, DILEMMAS[dil()].pairs).total * 1000; }

      /* ----- host panel ----- */
      function renderHost() {
        var el = ctx.hostEl; if (!el) return;
        var d = dil(), D = DILEMMAS[d], c = conf(), n = players().length, locked = Object.keys(PK).length, h = '<div class="card">';
        h += S.phase === 'choose' ? K.timerHTML(esc(D.name)) : '<div class="timerhead"><span class="lab">' + esc(D.name) + ' · ' + esc(D.theme) + '</span></div>';
        h += '<div class="stat" style="margin:8px 0 14px"><div><b>' + (S.phase === 'ready' ? n : locked) + '</b> <span>' + (S.phase === 'ready' ? 'at the table' : 'of ' + n + ' locked in') + '</span></div>' +
          (c.risk ? '<div><b>' + c.risk + '</b> <span>ticket' + (c.risk === 1 ? '' : 's') + ' can be lost</span></div>' : '<div><b>0</b> <span>tickets can be lost</span></div>') + '</div><div class="row">';
        if (S.phase === 'ready') h += '<button class="btn" data-act="open">Open the choice</button>';
        if (S.phase === 'choose') h += '<button class="btn" data-act="reveal">Reveal now</button><button class="btn ghost" data-act="more">+15 sec</button>';
        if (S.phase === 'reveal') h += '<button class="btn" data-act="finish">Finish. Show the standings</button><button class="btn ghost" data-act="again">Play the reveal again</button>';
        h += '</div><p class="hint" style="margin-top:12px">' + contextLine(d) + ' Nobody sees a pick until the reveal. Guests who never lock in get <b>' + esc((D.dflt === 'a' ? D.a : D.b).label) + '</b>.</p>' + rulesHTML(d, c, n) + '</div>';
        if (S.phase === 'reveal' && RES) h += '<div class="card"><h2>' + esc(RES.verdict) + '</h2><p>' + esc(RES.sub) + '</p></div>';
        el.innerHTML = h;
      }

      /* ----- phone ----- */
      function renderPlayer() {
        var el = ctx.playerEl, d = dil(), D = DILEMMAS[d], c = conf(), n = players().length, h = '';
        var head = '<div class="h3" style="margin-top:0">Choice · ' + esc(D.theme) + '</div><h2>' + esc(D.name) + '</h2>';
        var ctxl = contextLine(d), extra = '';
        if (D.pairs && S.phase === 'choose') { var pt = partnerOf(myId); extra = '<div class="ci-partner">' + face(pt, 'mini') + '<span>Your partner: <b>' + esc(nameOf(pt)) + '</b></span></div>'; }
        if (S.phase === 'ready') {
          h = '<div class="card ci-phone">' + head + '<div class="ci-opts">' + optCard(D.a, 'a') + optCard(D.b, 'b') + '</div>' + (ctxl ? '<p>' + ctxl + '</p>' : '') + rulesHTML(d, c, n) + '<p class="hint">Choices open soon. Watch the TV.</p></div>';
        } else if (S.phase === 'choose') {
          var mine = PK[myId];
          if (mine) {
            var o = mine === D.a.k ? D.a : D.b, side = mine === D.a.k ? 'a' : 'b';
            h = '<div class="card ci-phone">' + K.timerHTML('Locked in') + head + extra + '<div class="ci-locked ci-' + side + '"><small>Your choice</small><b>' + esc(o.label) + '</b></div><p class="hint">Waiting for the others: ' + Object.keys(PK).length + ' of ' + n + ' locked in. Keep it to yourself until the reveal.</p></div>';
          } else {
            var sel = SEL === D.a.k || SEL === D.b.k ? SEL : null, so = sel ? (sel === D.a.k ? D.a : D.b) : null;
            h = '<div class="card ci-phone">' + K.timerHTML('Make your choice') + head + extra + '<div class="ci-opts">' + optCard(D.a, 'a', c, n, { btn: true, sel: sel === D.a.k }) + optCard(D.b, 'b', c, n, { btn: true, sel: sel === D.b.k }) + '</div>' +
              '<button class="btn block ci-lock" data-lock="1"' + (sel ? '' : ' disabled') + '>' + (so ? 'Lock in ' + esc(so.label) : 'Tap a choice, then lock it in') + '</button>' +
              (ctxl ? '<p>' + ctxl + '</p>' : '') + rulesHTML(d, c, n) + '<p class="hint">No lock-in by the end of the clock counts as ' + esc((D.dflt === 'a' ? D.a : D.b).label) + '.</p></div>';
          }
        } else if (S.phase === 'reveal') {
          var my = RES && RES.picks ? RES.picks[myId] : PK[myId], mo = my === D.a.k ? D.a : my === D.b.k ? D.b : null;
          if (!RES || !revealDone()) {
            h = '<div class="card ci-phone">' + head + (mo ? '<div class="ci-locked ci-' + (my === D.a.k ? 'a' : 'b') + '"><small>Your choice</small><b>' + esc(mo.label) + '</b></div>' : '') + '<p class="ci-watch">Watch the TV for the reveal.</p></div>';
            clearTimeout(phoneT); phoneT = setTimeout(L.render, Math.max(300, (S.at || 0) + revealSec(S.n || n, D.pairs).total * 1000 - now() + 50));
          } else {
            var got = RES.pts && RES.pts[myId] != null ? RES.pts[myId] : 0, ga = (RES.groups && RES.groups.a) || [], gb = (RES.groups && RES.groups.b) || [];
            var res = D.later ? '<div class="res"><span>' + (RES.targetTitle ? 'Pays out when <b>' + esc(RES.targetTitle) + '</b> ends.' : 'No game after this one, so nothing pays out.') + '</span></div>'
              : '<div class="res"><span class="pts' + (got < 0 ? ' neg' : got ? '' : ' zero') + '">' + plus(got) + ' ' + esc(cur) + '</span><span>' + esc(pairLine(myId)) + '</span></div>';
            h = '<div class="card ci-phone">' + head + '<h2 class="ci-verdict">' + esc(RES.verdict) + '</h2><p>' + esc(RES.sub) + '</p>' +
              (mo ? '<div class="ci-locked ci-' + (my === D.a.k ? 'a' : 'b') + '"><small>You chose</small><b>' + esc(mo.label) + '</b></div>' : '') + res +
              '<div class="ci-split"><span class="ci-a">' + esc(D.a.label) + ' <b>' + ga.length + '</b></span><span class="ci-b">' + esc(D.b.label) + ' <b>' + gb.length + '</b></span></div></div>';
          }
        }
        el.innerHTML = h;
      }
      function pairLine(id) {
        if (!RES || !RES.pairs) return '';
        var pr = RES.pairs.find(function (p) { return p[0] === id || p[1] === id; }); if (!pr) return '';
        var other = pr[0] === id ? pr[1] : pr[0], ok = other === 'house' ? RES.house : RES.picks[other];
        return nameOf(other) + ' chose ' + (ok === 'steal' ? 'Steal' : 'Split') + '.';
      }

      /* ----- TV ----- */
      function tvFaces(list, cls, delay, step) {
        return list.map(function (id, i) {
          var p = person(id), g = RES && RES.pts ? RES.pts[id] : null;
          return '<span class="ci-face ' + (cls || '') + '" style="--d:' + (delay + i * step).toFixed(2) + '"><span class="ci-pic">' + face(id) +
            (g != null && !(DILEMMAS[dil()].later) ? '<i class="ci-gain' + (g < 0 ? ' neg' : g ? '' : ' zero') + '">' + plus(g) + '</i>' : '') + '</span><b>' + esc(p.name) + '</b></span>';
        }).join('');
      }
      /* The biggest 3:4 face (height of the photo, in vh) that fits n faces in a w x h vh box, name line included. */
      function faceSize(n, w, h) {
        for (var s = 20; s > 5; s -= 0.5) { var fw = s * 0.75, per = Math.max(1, Math.floor((w + 1.4) / (fw + 1.4))), rows = Math.ceil(Math.max(1, n) / per); if (rows * (s + 3.4) - 1.4 <= h) return s; }
        return 5;
      }
      // Split or Steal: columns and face size so every pair fits the 147 x 56 vh stage (16:9)
      function pairLayout(np) {
        var best = { cols: 1, fs: 5 };
        for (var c = 1; c <= 6; c++) {
          var rows = Math.ceil(Math.max(1, np) / c), cw = (147 - (c - 1) * 2.2) / c;
          var fs = Math.min(20, (56 - (rows - 1) * 1.6) / rows - 6.5, (cw - 9) / 1.5);
          if (fs > best.fs) best = { cols: c, fs: Math.floor(fs * 2) / 2 };
        }
        return best;
      }
      function renderTV() {
        var el = ctx.tvEl; if (!el) return;
        var d = dil(), D = DILEMMAS[d], c = conf(), pl = players(), n = pl.length, h;
        var kick = 'Choice · ' + D.theme;
        if (S.phase === 'reveal' && RES) h = tvReveal(d, D);
        else {
          var timed = S.phase === 'choose', locked = Object.keys(PK).length;
          h = K.tvHead(esc(kick), esc(D.name), timed) +
            '<div class="ci-tv-opts"><div class="ci-opt ci-a"><b>' + esc(D.a.label) + '</b><span>' + esc(D.a.line) + '</span></div><div class="ci-or">or</div><div class="ci-opt ci-b"><b>' + esc(D.b.label) + '</b><span>' + esc(D.b.line) + '</span></div></div>' +
            '<div class="ci-tv-mid"><div class="ci-tv-rules">' + rulesHTML(d, c, n, 'ci-rules') + (contextLine(d) ? '<p class="tv-note">' + contextLine(d) + '</p>' : '') + '</div>' +
            '<div class="ci-tv-who"><div class="tv-sub">' + (timed ? locked + ' of ' + n + ' locked in' : 'Choices open on your phone soon') + '</div><div class="ci-tv-faces" style="--fs:' + faceSize(n, 86, 46) + 'vh">' +
            pl.map(function (p) { var ok = !!PK[p.id]; return '<span class="ci-face' + (timed ? ok ? ' in' : ' wait' : '') + '"><span class="ci-pic">' + face(p.id) + (timed && ok ? '<i class="ci-lockmark">✓</i>' : '') + '</span><b>' + esc(p.name) + '</b></span>'; }).join('') + '</div></div></div>';
        }
        if (h !== tvHTML) { el.innerHTML = h; tvHTML = h; }
      }
      function tvReveal(d, D) {
        var n = (RES.picks ? Object.keys(RES.picks).length : 0) || players().length, T = revealSec(n, D.pairs), done = revealDone();
        var ga = (RES.groups && RES.groups.a) || [], gb = (RES.groups && RES.groups.b) || [], body;
        if (D.pairs && RES.pairs) {
          var ps = Math.min(0.7, Math.max(0.3, 6 / Math.max(1, RES.pairs.length)));
          var pl2 = pairLayout(RES.pairs.length);
          body = '<div class="ci-pairs" style="--cols:' + pl2.cols + ';--fs:' + pl2.fs + 'vh">' + RES.pairs.map(function (pr, i) {
            var pk = function (id) { return id === 'house' ? RES.house : RES.picks[id]; };
            var one = function (id) {
              var k = pk(id), g = id === 'house' ? null : RES.pts[id];
              return '<span class="ci-face ci-pf"><span class="ci-pic">' + face(id) + '<i class="ci-tag ci-' + (k === 'steal' ? 'b' : 'a') + '">' + (k === 'steal' ? 'Steal' : 'Split') + '</i>' +
                (g != null ? '<i class="ci-gain' + (g < 0 ? ' neg' : g ? '' : ' zero') + '">' + plus(g) + '</i>' : '') + '</span><b>' + esc(nameOf(id)) + '</b></span>';
            };
            return '<div class="ci-pair" style="--d:' + (2.6 + i * ps).toFixed(2) + '">' + one(pr[0]) + '<span class="ci-vs">vs</span>' + one(pr[1]) + '</div>';
          }).join('') + '</div>';
        } else {
          // faces land in their column in a shuffled order, alternating sides, so the count stays in doubt
          var order = [], ia = 0, ib = 0, A = ga.slice(), B = gb.slice();
          while (ia < A.length || ib < B.length) { if (ia < A.length) order.push(['a', A[ia++]]); if (ib < B.length) order.push(['b', B[ib++]]); }
          var at = {}; order.forEach(function (x, i) { at[x[1]] = 2.6 + i * T.step; });
          var col = function (side, list, o) {
            return '<div class="ci-col ci-' + side + (RES.win === side ? ' win' : '') + '"><div class="ci-col-h"><b>' + esc(o.label) + '</b><span class="ci-count" style="--d:' + T.faces.toFixed(2) + '">' + list.length + '</span></div><div class="ci-col-faces" style="--n:' + list.length + '">' +
              list.map(function (id) { return tvFaces([id], 'drop', at[id], 0); }).join('') + '</div></div>';
          };
          body = '<div class="ci-cols" style="--fs:' + faceSize(Math.max(ga.length, gb.length), 70, 41) + 'vh">' + col('a', ga, D.a) + col('b', gb, D.b) + '</div>';
        }
        return '<div class="ci-reveal' + (done ? ' settled' : '') + '" style="--t:' + T.faces.toFixed(2) + '">' +
          '<div class="ci-suspense"><span>The choices are in</span></div>' +
          K.tvHead('Choice · ' + esc(D.theme), esc(D.name), false) + body +
          '<div class="ci-verdict-bar" style="--d:' + (T.faces + 0.8).toFixed(2) + '"><b>' + esc(RES.verdict) + '</b><span>' + esc(RES.sub) + '</span></div></div>';
      }

      var L = K.loop(ctx, function () { return S; }, function () { renderHost(); renderPlayer(); }, function (st) { if (st.phase === 'choose') reveal(); }, renderTV);
      // host: reveal shortly after the last guest locks in
      ctx.interval(function () {
        if (!(ctx.leads ? ctx.leads() : ctx.isHost) || S.phase !== 'choose') return;
        var all = ids(); if (!all.length || !all.every(function (id) { return PK[id]; })) { autoAt = 0; return; }
        if (!autoAt) autoAt = now() + 1500; else if (now() >= autoAt) { autoAt = 0; reveal(); }
      }, 300);
      ctx.playerEl.addEventListener('click', function (e) {
        if (S.phase !== 'choose' || PK[myId]) return;
        var b = e.target.closest('[data-pick]');
        if (b) { SEL = b.dataset.pick; L.render(); return; }
        var l = e.target.closest('[data-lock]');
        if (l && SEL && K.timeLeft(S, now) > 0) {
          var k = SEL; PK[myId] = k; L.render();
          db.doc('picks/' + myId).set(k).catch(function () { delete PK[myId]; L.render(); ctx.flash('Your choice did not save. Tap Lock in again.'); });
        }
      });
      if (ctx.hostEl) ctx.hostEl.addEventListener('click', function (e) {
        var b = e.target.closest('[data-act]'); if (!b) return; var a = b.dataset.act;
        if (a === 'open') open(); else if (a === 'reveal') reveal(); else if (a === 'more') extend(); else if (a === 'again') replayReveal(); else if (a === 'finish') ctx.finish();
      });

      db.doc('state').onSnapshot(function (s) {
        var was = S.phase; S = s.exists ? s.data() : { phase: 'ready' };
        if (S.phase !== 'choose' && was === 'choose') SEL = null;
        if (S.c) S.c = cfg(Object.assign({}, S.c, { losses: !!S.c.risk }));
        L.render(); if (ctx.tvEl && S.phase === 'reveal') setTimeout(L.render, Math.max(0, (S.at || 0) + revealSec(S.n || players().length, DILEMMAS[dil()].pairs).total * 1000 - now() + 60));
      });
      db.collection('picks').onSnapshot(function (s) { var m = {}; s.docs.forEach(function (d) { if (d.data()) m[d.id] = d.data(); }); if (PK[myId] && !m[myId] && S.phase === 'choose') m[myId] = PK[myId]; PK = m; L.render(); });
      db.doc('result').onSnapshot(function (s) { RES = s.exists ? s.data() : null; if (RES) { RES.picks = RES.picks || {}; RES.pts = RES.pts || {}; RES.groups = RES.groups || {}; } L.render(); });
      ctx.onPlayers(function () { L.render(); });
      ctx.onSettings(function () { L.render(); });
      L.render();
      return { destroy: function () { L.stop(); clearTimeout(phoneT); } };
    }
  });
})();
