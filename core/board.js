/* The ranked board: Devil's Plan-style banners with a portrait, rank, name and tickets.
   One look for every standings view on a big screen: the TV's round and game standings
   (core/shell.js on ?tv=1) and leaderboard.html. Pure logic is also used by the unit tests.
   HOBBoard.standings / gameRows build rows; HOBBoard.html(rows, opts) draws them. */
(function () {
  'use strict';

  // scores: { games: { runId: { playerId: pts } }, runs: { runId: { title } }, adj: { playerId: pts } }
  // Returns ranked rows. Ties share the better place (1, 2, 2, 4). Rows carry a per-game breakdown,
  // with runs of the same title added together and host adjustments shown as "Host bonus".
  function standings(players, scores, opts) {
    opts = opts || {};
    var G = (scores && scores.games) || {}, R = (scores && scores.runs) || {}, A = (scores && scores.adj) || {};
    var order = Object.keys(G).sort(); // run ids start with a base-36 timestamp, so this is play order
    var rows = (players || []).filter(function (p) { return !(opts.hideBots && p.bot); }).map(function (p) {
      var by = [], idx = {}, total = 0;
      order.forEach(function (run) {
        var v = Number((G[run] || {})[p.id]) || 0, t = (R[run] && R[run].title) || 'Game';
        total += v;
        if (!(t in idx)) { idx[t] = by.length; by.push({ title: t, pts: 0 }); }
        by[idx[t]].pts += v;
      });
      var adj = Number(A[p.id]) || 0;
      if (adj) by.push({ title: 'Host bonus', pts: adj });
      total += adj;
      return { id: p.id, name: p.name || 'Guest', bot: !!p.bot, total: total, byGame: by.filter(function (b) { return b.pts; }) };
    });
    return rank(rows);
  }
  // Rows for one game: pts is { playerId: tickets from this game }. detail: { playerId: 'text under the name' }.
  function gameRows(players, pts, detail) {
    pts = pts || {}; detail = detail || {};
    return rank((players || []).map(function (p) {
      return { id: p.id, name: p.name || 'Guest', bot: !!p.bot, total: Number(pts[p.id]) || 0, byGame: [], tags: detail[p.id] ? [].concat(detail[p.id]) : [] };
    }));
  }
  function rank(rows) {
    rows.sort(function (a, b) { return b.total - a.total || String(a.name).localeCompare(String(b.name)); });
    var r = 0, prev = null;
    rows.forEach(function (x, i) { if (x.total !== prev) { r = i + 1; prev = x.total; } x.rank = r; });
    return rows;
  }
  // How many rows from the top are still hidden during a final reveal.
  function hiddenCount(n, reveal) { return reveal && reveal.on ? Math.max(0, n - (reveal.shown || 0)) : 0; }

  /* The board animating in on its own: every row starts hidden, then rows are revealed from last
     place up. The bottom of the table goes quickly; the top three get a beat each.
     Returns how many rows are showing ms after the screen appeared. */
  function autoShown(n, ms) {
    if (n <= 0) return 0;
    var lead = 700, top = Math.min(3, n), rest = n - top, step = rest ? Math.max(180, Math.min(450, 3200 / rest)) : 0, slow = 1100;
    var t = ms - lead;
    if (t < 0) return 0;
    if (t < rest * step) return Math.floor(t / step) + 1;
    t -= rest * step;
    return Math.min(n, rest + Math.floor(t / slow) + 1);
  }
  // Total time autoShown takes to show every row.
  function autoDuration(n) { var ms = 0; while (autoShown(n, ms) < n && ms < 60000) ms += 50; return ms; }

  function ord(n) { var t = n % 100, u = n % 10; return t > 10 && t < 14 ? 'th' : u === 1 ? 'st' : u === 2 ? 'nd' : u === 3 ? 'rd' : 'th'; }
  // one column up to 8 guests, two after that; rows split evenly so everyone fits on one screen
  function layout(n) { var cols = n > 8 ? 2 : 1; return { cols: cols, rows: Math.max(1, Math.ceil(n / cols)) }; }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  /* rows: from standings() or gameRows(). opts:
       hidden: how many rows from the top are hidden (reveal), just: id of the row that just appeared,
       delta: { id: +N } badge beside the name (hidden while that row is hidden), bump: { id: true } highlight,
       face: function (row) -> portrait HTML, currency: label after each total, empty: text when there are no rows. */
  function html(rows, opts) {
    opts = opts || {};
    var n = rows.length, hid = opts.hidden || 0, lay = layout(n), cur = esc(opts.currency || ''), D = opts.delta || {}, B = opts.bump || {};
    var li = rows.map(function (r, i) {
      var hidden = i < hid, cls = [], d = D[r.id];
      if (!hidden && r.rank <= 3) cls.push('p' + r.rank);
      if (hidden) cls.push('hidden');
      if (!hidden && B[r.id]) cls.push('bump');
      if (!hidden && opts.just === r.id) cls.push('just');
      var tags = (r.tags || r.byGame.map(function (g) { return g.title + ' ' + g.pts; })).map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('');
      var badge = !hidden && d ? '<span class="delta' + (d < 0 ? ' neg' : '') + '">' + (d > 0 ? '+' : '') + d + '</span>' : '';
      var face = hidden ? '<span class="portrait back"><b>?</b></span>' : (opts.face ? opts.face(r) : '');
      return '<li class="' + cls.join(' ') + '" data-id="' + esc(r.id) + '"><span class="rk">' + (hidden ? '?' : r.rank + '<small>' + ord(r.rank) + '</small>') + '</span>' +
        '<span class="frame">' + face + '</span>' +
        '<div class="who"><div class="nm">' + (hidden ? '? ? ?' : esc(r.name) + badge) + '</div><div class="games">' + (hidden ? '<span>hidden</span>' : tags) + '</div></div>' +
        '<div class="tot">' + (hidden ? '000' : r.total) + (cur ? '<span class="cur">' + cur + '</span>' : '') + '</div></li>';
    }).join('');
    if (!n) li = '<li class="empty" style="display:block">' + esc(opts.empty || 'Nobody has joined yet.') + '</li>';
    return '<ol class="board" style="--cols:' + lay.cols + ';--rows:' + lay.rows + '">' + li + '</ol>';
  }

  var api = { standings: standings, gameRows: gameRows, hiddenCount: hiddenCount, autoShown: autoShown, autoDuration: autoDuration, ord: ord, layout: layout, html: html };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.HOBBoard = api;
})();
