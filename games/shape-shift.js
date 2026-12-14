/* Shape Shift. Spatial skill game for The House of Bing.
   A run of quick puzzles on every phone, the same seeded puzzles in the same order for everyone.
   Turned: which of four shapes is the first one, only rotated? (The other three are mirror images.)
   Stack: how many blocks are in the pile? (Nothing floats, so hidden blocks hold up the ones you see.)
   Right answers score, wrong ones cost points and lock you out for a second.
   Runs on the sprint engine in games/skill-kit.js. */
(function () {
  'use strict';
  var DEFAULTS = { rounds: 2, sec: 45, practiceSec: 15, placements: '5,4,3', topHalf: 2, participation: 1, right: 10, wrong: 5 };
  var S = typeof window !== 'undefined' && window.HOB && window.HOB.skill ? window.HOB.skill : require('./skill-kit.js');

  /* ----- shapes: cells as [x, y] ----- */
  function norm(cells) {
    var mx = Math.min.apply(null, cells.map(function (c) { return c[0]; })), my = Math.min.apply(null, cells.map(function (c) { return c[1]; }));
    return cells.map(function (c) { return [c[0] - mx, c[1] - my]; }).sort(function (a, b) { return a[1] - b[1] || a[0] - b[0]; });
  }
  function key(cells) { return norm(cells).map(function (c) { return c.join(','); }).join(';'); }
  function rot(cells, k) { var c = cells; for (var i = 0; i < (k % 4); i++) c = c.map(function (p) { return [-p[1], p[0]]; }); return norm(c); }
  function mirror(cells) { return norm(cells.map(function (p) { return [-p[0], p[1]]; })); }
  function rotKeys(cells) { var k = {}; for (var i = 0; i < 4; i++) k[key(rot(cells, i))] = i; return k; }
  function grow(r, n) {
    var cells = [[0, 0]], has = { '0,0': 1 };
    while (cells.length < n) {
      var c = cells[Math.floor(r() * cells.length)], d = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(r() * 4)], nx = c[0] + d[0], ny = c[1] + d[1];
      if (!has[nx + ',' + ny]) { has[nx + ',' + ny] = 1; cells.push([nx, ny]); }
    }
    return norm(cells);
  }
  function chiral(cells) { return rotKeys(cells)[key(mirror(cells))] == null; }

  /* Turned: the shape, then four options. Exactly one is the shape rotated; the others are its
     mirror image at different turns (or, for a shape that looks the same turned, other shapes). */
  function turned(r, n) {
    var shape; for (var t = 0; t < 60; t++) { shape = grow(r, n); if (chiral(shape)) break; }
    var same = rotKeys(shape), right = rot(shape, 1 + Math.floor(r() * 3)), opts = [right], seen = {};
    seen[key(right)] = 1;
    var m = mirror(shape);
    for (var k = 0; k < 4 && opts.length < 4; k++) { var o = rot(m, (k + Math.floor(r() * 4)) % 4); if (!seen[key(o)] && same[key(o)] == null) { seen[key(o)] = 1; opts.push(o); } }
    for (var g = 0; opts.length < 4 && g < 200; g++) { var x = rot(grow(r, n), Math.floor(r() * 4)); if (!seen[key(x)] && same[key(x)] == null) { seen[key(x)] = 1; opts.push(x); } }
    var order = [0, 1, 2, 3]; for (var i = 3; i > 0; i--) { var j = Math.floor(r() * (i + 1)), tt = order[i]; order[i] = order[j]; order[j] = tt; }
    return { type: 'turned', shape: shape, opts: order.map(function (i) { return opts[i]; }), answer: order.indexOf(0) };
  }
  function sameShape(a, b) { return rotKeys(a)[key(b)] != null; }

  /* Stack: heights on a g x g floor, never taller toward the viewer, so every column's top shows. */
  function stack(r, g, maxH) {
    var h, total;
    do {
      h = []; total = 0;
      for (var x = 0; x < g; x++) {
        h.push([]);
        for (var y = 0; y < g; y++) {
          var cap = Math.min(x ? h[x - 1][y] : maxH, y ? h[x][y - 1] : maxH);
          var v = x === 0 && y === 0 ? maxH - Math.floor(r() * 2) : cap - Math.floor(r() * 3);
          if (v < 0) v = 0;
          if (v > cap) v = cap;
          h[x].push(v); total += v;
        }
      }
    } while (total < g + 3);
    var opts = [total], d = [-2, -1, 1, 2, 3].sort(function () { return r() - 0.5; });
    for (var i = 0; opts.length < 4; i++) { var v2 = total + d[i]; if (v2 > 0 && opts.indexOf(v2) < 0) opts.push(v2); }
    opts.sort(function (a, b) { return a - b; });
    return { type: 'stack', h: h, total: total, opts: opts, answer: opts.indexOf(total) };
  }
  function countStack(h) { return h.reduce(function (a, row) { return a + row.reduce(function (b, v) { return b + v; }, 0); }, 0); }

  /* Puzzle number i of a round. Rounds go Turned, Stack, Turned (bigger), Stack (bigger). */
  function puzzle(seed, i, kind) {
    var r = S.rng(S.mix(seed, i + 101)), lvl = Math.min(3, Math.floor(i / 6));
    if (kind === 'stack') return stack(r, 3, 3 + (lvl > 1 ? 1 : 0));
    if (kind === 'stack2') return stack(r, 4, 3 + (lvl > 0 ? 1 : 0));
    if (kind === 'turned2') return turned(r, 7 + (lvl > 1 ? 1 : 0));
    return turned(r, 5 + (lvl > 1 ? 1 : 0));
  }
  function points(st, c) { c = c || DEFAULTS; return Math.max(0, (st.h || 0) * c.right - (st.m || 0) * c.wrong); }
  function summary(st) { return (st.h || 0) + ' right · ' + (st.m || 0) + ' wrong'; }

  if (typeof module !== 'undefined') module.exports = { DEFAULTS: DEFAULTS, puzzle: puzzle, turned: turned, stack: stack, sameShape: sameShape, mirror: mirror, rot: rot, chiral: chiral, countStack: countStack, points: points, key: key };
  if (typeof window === 'undefined' || !window.HOB || !window.HOB.skill) return;
  var cfgNow = DEFAULTS;

  /* ----- drawing (SVG) ----- */
  function shapeSVG(cells, cls) {
    var w = 1 + Math.max.apply(null, cells.map(function (c) { return c[0]; })), h = 1 + Math.max.apply(null, cells.map(function (c) { return c[1]; })), m = Math.max(w, h, 3);
    var ox = (m - w) / 2, oy = (m - h) / 2;
    return '<svg class="sk-shape ' + (cls || '') + '" viewBox="-0.2 -0.2 ' + (m + 0.4) + ' ' + (m + 0.4) + '" aria-hidden="true">' + cells.map(function (c) {
      return '<rect x="' + (c[0] + ox + 0.04) + '" y="' + (c[1] + oy + 0.04) + '" width=".92" height=".92"/>';
    }).join('') + '</svg>';
  }
  function stackSVG(h) {
    var g = h.length, a = 0.866, b = 0.5, c = 1, polys = [];
    function P(X, Y, Z) { return ((X - Y) * a).toFixed(3) + ',' + ((X + Y) * b - Z * c).toFixed(3); }
    var cubes = [];
    for (var x = 0; x < g; x++) for (var y = 0; y < g; y++) for (var z = 0; z < h[x][y]; z++) cubes.push([x, y, z]);
    cubes.sort(function (p, q) { return (p[0] + p[1]) - (q[0] + q[1]) || p[2] - q[2]; });
    cubes.forEach(function (q) {
      var x = q[0], y = q[1], z = q[2];
      polys.push('<polygon class="t" points="' + [P(x, y, z + 1), P(x + 1, y, z + 1), P(x + 1, y + 1, z + 1), P(x, y + 1, z + 1)].join(' ') + '"/>');
      polys.push('<polygon class="r" points="' + [P(x + 1, y, z), P(x + 1, y + 1, z), P(x + 1, y + 1, z + 1), P(x + 1, y, z + 1)].join(' ') + '"/>');
      polys.push('<polygon class="l" points="' + [P(x, y + 1, z), P(x + 1, y + 1, z), P(x + 1, y + 1, z + 1), P(x, y + 1, z + 1)].join(' ') + '"/>');
    });
    var maxH = Math.max.apply(null, h.map(function (r) { return Math.max.apply(null, r); }));
    var floor = '<polygon class="f" points="' + [P(0, 0, 0), P(g, 0, 0), P(g, g, 0), P(0, g, 0)].join(' ') + '"/>';
    var minX = -g * a - 0.2, w = 2 * g * a + 0.4, minY = -maxH - 0.2, hh = g * 2 * b + maxH + 0.4;
    return '<svg class="sk-stack" viewBox="' + minX.toFixed(2) + ' ' + minY.toFixed(2) + ' ' + w.toFixed(2) + ' ' + hh.toFixed(2) + '" aria-hidden="true">' + floor + polys.join('') + '</svg>';
  }
  function questionHTML(q) {
    if (q.type === 'stack') return '<div class="sk-q"><div class="sk-ask">How many blocks?</div>' + stackSVG(q.h) + '</div>' +
      '<div class="sk-opts">' + q.opts.map(function (v, i) { return '<button type="button" class="sk-opt num" data-i="' + i + '">' + v + '</button>'; }).join('') + '</div>';
    return '<div class="sk-q"><div class="sk-ask">Same shape, only turned?</div>' + shapeSVG(q.shape, 'ref') + '</div>' +
      '<div class="sk-opts">' + q.opts.map(function (o, i) { return '<button type="button" class="sk-opt" data-i="' + i + '" aria-label="Option ' + (i + 1) + '">' + shapeSVG(o) + '</button>'; }).join('') + '</div>';
  }

  function arena(stage, o) {
    var i = 0, q = null, st = { h: 0, m: 0 }, lockUntil = 0, dead = false, tm = 0;
    stage.classList.add('sk-spatial');
    function show() { q = puzzle(o.seed, i, o.kind); stage.innerHTML = questionHTML(q) + '<div class="sk-jam" hidden>Wrong! Locked</div>'; }
    function down(e) {
      var b = e.target.closest('.sk-opt'); if (!b || dead) return;
      e.preventDefault();
      if (performance.now() < lockUntil) return;
      var pick = +b.dataset.i;
      if (pick === q.answer) {
        st.h++; b.classList.add('right'); i++;
        clearTimeout(tm); tm = setTimeout(function () { if (!dead) show(); }, 160);
        lockUntil = performance.now() + 160;
      } else {
        st.m++; b.classList.add('wrong');
        var right = stage.querySelector('.sk-opt[data-i="' + q.answer + '"]'); if (right) right.classList.add('right');
        var jam = stage.querySelector('.sk-jam'); if (jam) jam.hidden = false;
        lockUntil = performance.now() + 1100; i++;
        clearTimeout(tm); tm = setTimeout(function () { if (!dead) show(); }, 1100);
      }
      o.onChange();
    }
    return {
      start: function () { show(); stage.addEventListener('pointerdown', down); },
      stats: function () { return { s: points(st, cfgNow), h: st.h, m: st.m }; },
      stop: function () { dead = true; clearTimeout(tm); stage.removeEventListener('pointerdown', down); return this.stats(); }
    };
  }

  window.HOB_SHAPES = { shapeSVG: shapeSVG, stackSVG: stackSVG, puzzle: puzzle };
  S.sprint({
    id: 'shape-shift',
    name: 'Shape Shift',
    blurb: 'Quick spatial puzzles on every phone: spot the turned shape, count the blocks.',
    defaults: DEFAULTS,
    settings: [
      { key: 'rounds', label: 'Rounds (Turned, Stack, then bigger versions)', type: 'number', min: 1, max: 8, presets: [2, 4] },
      { key: 'sec', label: 'Seconds per round', type: 'number', min: 15, max: 120, presets: [45, 60] },
      { key: 'practiceSec', label: 'Practice seconds (0 = no practice)', type: 'number', min: 0, max: 60 },
      { key: 'placements', label: 'Tickets for 1st, 2nd, 3rd…', type: 'text', hint: 'Comma separated, e.g. 5,4,3' },
      { key: 'topHalf', label: 'Tickets for the rest of the top half', type: 'number', min: 0, max: 20 },
      { key: 'participation', label: 'Tickets for everyone else', type: 'number', min: 0, max: 10 },
      { key: 'right', label: 'Points per right answer', type: 'number', min: 1, max: 50 },
      { key: 'wrong', label: 'Points lost per wrong answer', type: 'number', min: 0, max: 50 }
    ],
    kinds: {
      turned: { label: 'Turned', how: 'Find the shape that is the same, only rotated. The others are mirror images.', tv: 'Spot the turned shape' },
      stack: { label: 'Stack', how: 'Count every block. Nothing floats, so count the hidden ones too.', tv: 'Count the blocks' },
      turned2: { label: 'Turned, bigger', how: 'Same as before, with bigger shapes.', tv: 'Spot the turned shape' },
      stack2: { label: 'Stack, bigger', how: 'Count every block, hidden ones too, on a bigger floor.', tv: 'Count the blocks' }
    },
    order: ['turned', 'stack', 'turned2', 'stack2'],
    arena: arena,
    emptyStats: function () { return { s: 0, h: 0, m: 0 }; },
    score: function (s) { return s.s || 0; },
    summary: summary,
    hud: function (s) { return s.h + ' right'; },
    bot: function (kind, frac, r, dur) { var n = Math.round((0.25 + r() * 0.35) * dur * frac), m = Math.round(n * (0.1 + r() * 0.25)), st = { h: n - m, m: m }; st.s = points(st, cfgNow); return st; },
    intro: 'Quick puzzles on your phone. Find the shape that is only turned, not flipped, or count the blocks in a pile. Right answers score; wrong ones cost points and lock you out for a second.',
    lede: 'Quick puzzles on every phone. Spot the shape that is only turned, not flipped. Count every block in the pile, even the hidden ones. Wrong answers cost points.',
    hostHelp: 'Everyone answers the same puzzles in the same order on their phone. The TV shows a live race, then results and standings.',
    tvDemo: function (kd) {
      var q = puzzle(7, 0, kd && /stack/.test(kd.label.toLowerCase()) ? 'stack' : 'turned');
      return '<div class="sk-tvq">' + questionHTML(q).replace(/<button[^>]*>/g, '<div class="sk-opt">').replace(/<\/button>/g, '</div>') + '</div>';
    },
    configure: function (s) { cfgNow = { right: +s.right || DEFAULTS.right, wrong: s.wrong == null ? DEFAULTS.wrong : +s.wrong }; }
  });
})();
