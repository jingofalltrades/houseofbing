/* Sharpshooter. Skill game for The House of Bing: an aim trainer on every phone.
   Targets pop up; tap them fast and clean. Everyone gets the same seeded targets in the same
   order, so the race is fair. Drills by round: Gridshot (three targets at once), Flick (one small
   target that runs away if you are slow) and Don't Shoot the Cake (red targets, but leave the
   birthday cakes alone). Runs on the sprint engine in games/skill-kit.js. */
(function () {
  'use strict';
  var DEFAULTS = { rounds: 3, sec: 30, practiceSec: 10, placements: '5,4,3', topHalf: 2, participation: 1, hit: 10, miss: 3, cake: 15 };
  var COLS = 4, ROWS = 6;

  /* Points from a drill's counts. h = hits, m = missed taps, f = cakes shot, b = flick speed bonus. */
  function points(st, c) {
    c = c || DEFAULTS;
    return Math.max(0, (st.h || 0) * c.hit + (st.b || 0) - (st.m || 0) * c.miss - (st.f || 0) * c.cake);
  }
  function flickBonus(ms) { return Math.max(0, Math.min(10, Math.round((1000 - ms) / 60))); }
  function accuracy(st) { var t = (st.h || 0) + (st.m || 0) + (st.f || 0); return t ? Math.round((st.h || 0) / t * 100) : 0; }
  function summary(st) { return (st.h || 0) + ' hits · ' + accuracy(st) + '%' + (st.f ? ' · ' + st.f + ' cake' + (st.f > 1 ? 's' : '') : ''); }

  /* Spawn number i in a drill: which grid cell (first free one in a seeded order), where in it,
     and for the cake drill whether it is a cake. Same for every phone with the same seed. */
  function spawn(seed, i, busy, kind, S) {
    S = S || require('./skill-kit.js');
    var r = S.rng(S.mix(seed, i + 1)), cells = [];
    for (var k = 0; k < COLS * ROWS; k++) cells.push(k);
    for (var j = cells.length - 1; j > 0; j--) { var q = Math.floor(r() * (j + 1)), t = cells[j]; cells[j] = cells[q]; cells[q] = t; }
    var cell = cells.find(function (c) { return !busy[c]; });
    return { i: i, cell: cell, jx: r(), jy: r(), cake: kind === 'cake' && i > 2 && r() < 0.3 };
  }

  if (typeof module !== 'undefined') module.exports = { DEFAULTS: DEFAULTS, points: points, flickBonus: flickBonus, accuracy: accuracy, spawn: spawn, COLS: COLS, ROWS: ROWS };
  if (typeof window === 'undefined' || !window.HOB || !window.HOB.skill) return;
  var SK = window.HOB.skill, cfgNow = DEFAULTS;

  var KINDS = {
    grid: { label: 'Gridshot', how: 'Tap the targets. Three are up at a time.', tv: 'Tap every target' },
    flick: { label: 'Flick', how: 'One small target. Faster taps score more.', tv: 'Hit it before it moves' },
    cake: { label: 'Don\'t shoot the cake', how: 'Tap the red targets. Leave the cakes alone.', tv: 'Red targets only. Spare the cake' }
  };

  function arena(stage, o) {
    var kind = o.kind, live = [], next = 0, st = { h: 0, m: 0, f: 0, b: 0, x: 0 }, timers = [], dead = false, W = 0, H = 0, D = 0, t0 = 0;
    stage.classList.add('sk-aim');
    function geo() { var r = stage.getBoundingClientRect(); W = r.width; H = r.height; D = Math.min(W / COLS, H / ROWS) * (kind === 'flick' ? 0.62 : 0.8); }
    function busy() { var b = {}; live.forEach(function (t) { b[t.cell] = true; }); return b; }
    function add() {
      if (dead) return;
      var s = spawn(o.seed, next++, busy(), kind, SK), cw = W / COLS, ch = H / ROWS;
      if (s.cell == null) return;
      var x = (s.cell % COLS) * cw + cw / 2 + (s.jx - 0.5) * Math.max(0, cw - D) * 0.8, y = Math.floor(s.cell / COLS) * ch + ch / 2 + (s.jy - 0.5) * Math.max(0, ch - D) * 0.8;
      var el = document.createElement('i');
      el.className = 'sk-t' + (s.cake ? ' cake' : '');
      el.style.cssText = 'left:' + (x - D / 2) + 'px;top:' + (y - D / 2) + 'px;width:' + D + 'px;height:' + D + 'px';
      if (s.cake) el.innerHTML = '<svg viewBox="0 0 40 40" aria-hidden="true"><rect x="6" y="20" width="28" height="14" fill="#F5C451"/><rect x="6" y="20" width="28" height="4" fill="#ECE8E1"/><rect x="18.5" y="9" width="3" height="11" fill="#ECE8E1"/><path d="M20 3c3 3 2 6 0 6s-3-3 0-6z" fill="#FF4655"/></svg>';
      stage.appendChild(el);
      var t = { cell: s.cell, x: x, y: y, el: el, cake: s.cake, born: performance.now() };
      live.push(t);
      if (kind === 'flick') t.to = later(function () { if (live.indexOf(t) < 0) return; drop(t, 'gone'); st.x++; later(add, 120); }, 1100);
      if (t.cake) t.to = later(function () { if (live.indexOf(t) < 0) return; drop(t, 'gone'); add(); }, 1500);
    }
    function later(f, ms) { var id = setTimeout(f, ms); timers.push(id); return id; }
    function drop(t, cls) { live.splice(live.indexOf(t), 1); clearTimeout(t.to); t.el.classList.add(cls); setTimeout(function () { t.el.remove(); }, 200); }
    function fx(x, y, text, cls) {
      var e = document.createElement('b'); e.className = 'sk-fx ' + cls; e.textContent = text; e.style.left = x + 'px'; e.style.top = y + 'px';
      stage.appendChild(e); setTimeout(function () { e.remove(); }, 600);
    }
    function down(e) {
      e.preventDefault();
      if (dead) return;
      var r = stage.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, best = null, bd = 1e9;
      live.forEach(function (t) { var d = Math.hypot(t.x - x, t.y - y); if (d < bd) { bd = d; best = t; } });
      var c = cfgNow;
      if (best && bd <= D / 2 * 1.15) { // a little forgiveness for fingertips
        if (best.cake) { st.f++; drop(best, 'hit'); fx(x, y, '−' + c.cake + ' cake!', 'bad'); add(); }
        else {
          st.h++; var bonus = 0;
          if (kind === 'flick') { bonus = flickBonus(e.timeStamp - best.born); st.b += bonus; }
          drop(best, 'hit'); fx(best.x, best.y, '+' + (c.hit + bonus), 'good');
          if (kind === 'flick') later(add, 120); else add();
        }
      } else { st.m++; fx(x, y, '−' + c.miss, 'bad'); }
      o.onChange();
    }
    return {
      start: function () {
        geo(); t0 = performance.now();
        stage.addEventListener('pointerdown', down);
        if (kind === 'flick') add(); else { add(); add(); add(); }
      },
      stats: function () { return { s: points(st, cfgNow), h: st.h, m: st.m, f: st.f, b: st.b, x: st.x }; },
      stop: function () { dead = true; timers.forEach(clearTimeout); stage.removeEventListener('pointerdown', down); return this.stats(); }
    };
  }

  SK.sprint({
    id: 'sharpshooter',
    name: 'Sharpshooter',
    blurb: 'Aim trainer on every phone. Tap the targets fast and clean. Same targets for everyone.',
    defaults: DEFAULTS,
    settings: [
      { key: 'rounds', label: 'Rounds (Gridshot, Flick, Don\'t Shoot the Cake, then repeat)', type: 'number', min: 1, max: 10, presets: [2, 3] },
      { key: 'sec', label: 'Seconds per round', type: 'number', min: 10, max: 120, presets: [30, 45] },
      { key: 'practiceSec', label: 'Practice seconds (0 = no practice)', type: 'number', min: 0, max: 60 },
      { key: 'placements', label: 'Tickets for 1st, 2nd, 3rd…', type: 'text', hint: 'Comma separated, e.g. 5,4,3' },
      { key: 'topHalf', label: 'Tickets for the rest of the top half', type: 'number', min: 0, max: 20 },
      { key: 'participation', label: 'Tickets for everyone else', type: 'number', min: 0, max: 10 },
      { key: 'hit', label: 'Points per hit', type: 'number', min: 1, max: 50 },
      { key: 'miss', label: 'Points lost per missed tap', type: 'number', min: 0, max: 50 },
      { key: 'cake', label: 'Points lost per cake shot', type: 'number', min: 0, max: 100 }
    ],
    kinds: KINDS,
    order: ['grid', 'flick', 'cake'],
    arena: function (stage, o) { return arena(stage, o); },
    emptyStats: function () { return { s: 0, h: 0, m: 0, f: 0, b: 0, x: 0 }; },
    score: function (s) { return s.s || 0; },
    summary: summary,
    hud: function (s) { return s.s + ' pts'; },
    bot: function (kind, frac, r, dur) {
      var rate = 0.9 + r() * 1.6, h = Math.round(rate * dur * frac), m = Math.round(h * (0.05 + r() * 0.2)), f = kind === 'cake' ? Math.round(h * r() * 0.12) : 0, b = kind === 'flick' ? Math.round(h * (3 + r() * 5)) : 0;
      var st = { h: h, m: m, f: f, b: b, x: 0 }; st.s = points(st, cfgNow); return st;
    },
    intro: 'Targets pop up on your phone. Tap them as fast as you can, but every missed tap costs points. Everyone gets the same targets in the same order.',
    lede: 'Targets pop up on every phone. Tap them fast and clean. Missed taps cost points. Everyone gets the same targets, in the same order.',
    hostHelp: 'Each phone shows targets full screen for the round. The TV shows a live race, then results and standings.',
    tvDemo: function () { return '<div class="sk-demo"><i class="sk-t"></i><i class="sk-t"></i><i class="sk-t cake"></i></div>'; },
    configure: function (s) { cfgNow = { hit: +s.hit || DEFAULTS.hit, miss: s.miss == null ? DEFAULTS.miss : +s.miss, cake: s.cake == null ? DEFAULTS.cake : +s.cake }; }
  });
})();
