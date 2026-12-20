/* Shared helpers for the party games (House Spy, Sketch Relay, Birthday Bluff).
   Load after core/shell.js and before the games that use it. Exposes HOB.kit. */
(function () {
  'use strict';
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function int(v, d, lo, hi) { v = parseInt(v, 10); return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; }
  function lines(t) { return String(t == null ? '' : t).split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean); }
  function norm(s) { return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function sumRounds(rounds) {
    var t = {}; rounds = rounds || {};
    for (var r in rounds) for (var id in (rounds[r] || {})) t[id] = (t[id] || 0) + rounds[r][id];
    return t;
  }

  var kit = { shuffle: shuffle, pick: pick, int: int, lines: lines, norm: norm, sumRounds: sumRounds };
  if (typeof module !== 'undefined') module.exports = kit;
  if (typeof window === 'undefined') return;

  kit.timerHTML = function (label) { return '<div class="timerhead"><span class="lab">' + label + '</span><span class="big" data-timer></span></div><div class="tbar"><i></i></div>'; };
  kit.timeLeft = function (S, now) { return S && S.endsAt ? Math.max(0, Math.ceil((S.endsAt - now()) / 1000)) : 0; };
  kit.tick = function (ctx, S) {
    var t = kit.timeLeft(S, ctx.now), dur = Math.max(1, (S && S.dur) || 1);
    [ctx.hostEl, ctx.playerEl, ctx.tvEl].forEach(function (root) {
      if (!root) return;
      root.querySelectorAll('[data-timer]').forEach(function (e) { e.textContent = t; e.classList.toggle('urgent', t > 0 && t <= 5); });
      root.querySelectorAll('.tbar i').forEach(function (i) { i.style.width = Math.min(100, t / dur * 100) + '%'; });
    });
  };

  /* A finger drawing pad. Calls onChange(dataUrl) shortly after each stroke. */
  var SIZE = 256;
  kit.pad = function (host, onChange, initial) {
    host.innerHTML = '<div class="pad"><canvas width="' + SIZE + '" height="' + SIZE + '" aria-label="Drawing pad"></canvas></div><div class="padbar"><button class="btn ghost sm" data-pad="undo">Undo</button><button class="btn ghost sm" data-pad="clear">Clear</button></div>';
    var cv = host.querySelector('canvas'), g = cv.getContext('2d'), strokes = [], cur = null, t = 0, dead = false;
    function paint() {
      g.fillStyle = '#fff'; g.fillRect(0, 0, SIZE, SIZE);
      g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#111'; g.lineWidth = 5;
      if (initial && !strokes.length && initial.img) g.drawImage(initial.img, 0, 0, SIZE, SIZE);
      strokes.forEach(function (s) {
        g.beginPath(); g.moveTo(s[0][0], s[0][1]);
        if (s.length === 1) g.lineTo(s[0][0] + 0.1, s[0][1] + 0.1);
        for (var i = 1; i < s.length; i++) g.lineTo(s[i][0], s[i][1]);
        g.stroke();
      });
    }
    function pos(e) { var r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * SIZE, (e.clientY - r.top) / r.height * SIZE]; }
    function save() { clearTimeout(t); t = setTimeout(function () { if (!dead) onChange(strokes.length ? cv.toDataURL('image/png') : ''); }, 250); }
    cv.addEventListener('pointerdown', function (e) { e.preventDefault(); cv.setPointerCapture(e.pointerId); cur = [pos(e)]; strokes.push(cur); paint(); });
    cv.addEventListener('pointermove', function (e) { if (!cur) return; e.preventDefault(); cur.push(pos(e)); paint(); });
    var up = function () { if (!cur) return; cur = null; save(); };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('pointerleave', up);
    // iPhone/iPad: a long press or double tap on the pad selects the whole card
    // (blue box, magnifier, copy menu) and breaks the stroke. Touches on the pad
    // only ever draw, and the page cannot select while a finger is on it.
    var padEl = host.querySelector('.pad'), root = document.documentElement;
    var stop = function (e) { if (e.cancelable) e.preventDefault(); };
    padEl.addEventListener('touchstart', function (e) { stop(e); root.classList.add('pad-drawing'); }, { passive: false });
    padEl.addEventListener('touchmove', stop, { passive: false });
    var lift = function () { root.classList.remove('pad-drawing'); };
    padEl.addEventListener('touchend', lift); padEl.addEventListener('touchcancel', lift);
    ['selectstart', 'contextmenu', 'dblclick', 'gesturestart'].forEach(function (ev) { padEl.addEventListener(ev, stop); });
    host.addEventListener('click', function (e) {
      var b = e.target.closest('[data-pad]'); if (!b) return;
      if (b.dataset.pad === 'undo') strokes.pop(); else strokes = [];
      paint(); save();
    });
    paint();
    return { destroy: function () { dead = true; clearTimeout(t); lift(); }, empty: function () { return !strokes.length; } };
  };

  /* Random squiggles for bots. */
  kit.scribble = function () {
    var cv = document.createElement('canvas'); cv.width = cv.height = 128;
    var g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#111'; g.lineWidth = 3; g.lineCap = 'round';
    var n = 2 + Math.floor(Math.random() * 3);
    for (var k = 0; k < n; k++) {
      g.beginPath(); var x = 20 + Math.random() * 88, y = 20 + Math.random() * 88; g.moveTo(x, y);
      for (var i = 0; i < 6; i++) { x = Math.min(120, Math.max(8, x + (Math.random() - 0.5) * 50)); y = Math.min(120, Math.max(8, y + (Math.random() - 0.5) * 50)); g.lineTo(x, y); }
      if (Math.random() < 0.5) { g.moveTo(64 + 22, 64); g.arc(64, 64, 22, 0, Math.PI * 2); }
      g.stroke();
    }
    return cv.toDataURL('image/png');
  };

  kit.figure = function (esc, name, img, extra, cls) {
    return '<figure class="' + (cls || '') + '">' + (img ? '<img src="' + esc(img) + '" alt="Drawing by ' + esc(name) + '">' : '<div class="blank">No drawing</div>') + '<figcaption><span>' + esc(name) + '</span>' + (extra || '') + '</figcaption></figure>';
  };

  /* Render loop plus a host timer that calls onExpire when a timed phase runs out. */
  kit.loop = function (ctx, getS, draw, onExpire, drawTV) {
    var raf = 0, dead = false, lastZero = false, fired = null;
    function render() { if (dead || raf) return; raf = requestAnimationFrame(function () { raf = 0; if (dead) return; if (ctx.tvEl) { if (drawTV) drawTV(); } else draw(); kit.tick(ctx, getS()); }); }
    // standings read the night's scores, so redraw when they change
    // (phones only on result screens, so a redraw never interrupts typing or drawing)
    if (ctx.onTotals) ctx.onTotals(function () { if (ctx.tvEl || /^(reveal|scored|final)$/.test(getS().phase)) render(); });
    ctx.interval(function () {
      var S = getS(); kit.tick(ctx, S);
      var z = !!(S.endsAt && kit.timeLeft(S, ctx.now) === 0);
      if (z !== lastZero) { lastZero = z; render(); }
      var tag = S.phase + ':' + S.round + ':' + (S.step || 0) + ':' + S.endsAt;
      if ((ctx.leads ? ctx.leads() : ctx.isHost) && S.endsAt && ctx.now() >= S.endsAt + 800 && fired !== tag) { fired = tag; onExpire(S); }
    }, 250);
    return { render: render, stop: function () { dead = true; } };
  };

  /* TV screen pieces (?tv=1). Classes live in styles.css under "TV screen" and "party games on the TV". */
  kit.tvHead = function (kicker, title, timed) {
    return '<div class="tv-head"><div><div class="tv-kicker">' + kicker + '</div><div class="tv-title">' + title + '</div></div>' +
      (timed ? '<div class="tv-clock"><span class="big" data-timer></span></div>' : '') + '</div>' + (timed ? '<div class="tbar tv-bar"><i></i></div>' : '');
  };
  /* Drawings sized so every player fits on one screen. items: [{name, img, extra, cls}] */
  kit.tvGrid = function (esc, items) {
    var n = Math.max(1, items.length), cols = n <= 4 ? n : n <= 8 ? 4 : n <= 12 ? 6 : n <= 21 ? 7 : 8, rows = Math.ceil(n / cols);
    return '<div class="tv-dgrid" style="--cols:' + cols + ';--rows:' + rows + '">' + items.map(function (it) {
      return '<figure class="' + (it.cls || '') + '">' + (it.img ? '<img src="' + esc(it.img) + '" alt="">' : '<div class="blank">…</div>') + '<figcaption><span>' + esc(it.name) + '</span>' + (it.extra || '') + '</figcaption></figure>';
    }).join('') + '</div>';
  };

  /* After a round's reveal has been up for a beat, the TV swaps it for this game's standings:
     every player's portrait, place and tickets from the game, with +N for the round.
     Returns the standings HTML once the beat has passed, else ''. key names the round. */
  kit.tvRoundStandings = function (ctx, key, title, gain, redraw, detail) {
    if (!ctx.tvStandings || !ctx.tvAfter(key, null, redraw)) return '';
    return kit.tvHead(title, 'Standings after this round', false) + ctx.tvStandings({ gain: gain || {}, detail: detail });
  };

  window.HOB.kit = kit;
})();
