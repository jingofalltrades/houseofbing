/* The animated explainer scenes shown on the TV under each narrator line.
   A line in narration/scripts.js names its scene with  scene: '<name>'.  Each scene here is a
   function (f, k) that returns the HTML for the stage:
     f  the game's facts: the numbers from tonight's settings (the same ones {name} fills in).
     k  drawing helpers from core/explainer.js: k.card('9H'), k.back('C'), k.flip('9H', 'C'),
        k.pips(n), k.face(player), k.players (two guests for the example), k.esc(text).
   Anything with  style="--d:N"  starts its animation N steps (0.15 s each) after the line begins.
   The 'title' scene is shared by every game and lives in core/explainer.js. */
(function () {
  var S = {};

  /* ---------- Memory Poker ----------
     One worked example runs through the whole explainer: the same eight cards and three shared cards.
     The best pick is C + F (the two nines) for three of a kind. */
  var MP = { grid: ['KH', '7S', '9H', '2C', 'QH', '9D', '5H', 'JS'], shared: ['KS', '9C', '4H'], best: [2, 5] };
  var LET = 'ABCDEFGH';
  function grid(k, fn) { return '<div class="xp-grid">' + MP.grid.map(fn).join('') + '</div>'; }
  function shared(k, d) { return '<div class="xp-row xp-shared" style="--d:' + d + '"><span class="xp-tag">Shared cards</span>' + MP.shared.map(function (c, i) { return k.card(c, { d: d + i, cls: 'drop' }); }).join('') + '</div>'; }

  S['memory-poker'] = {
    premise: function (f, k) {
      return '<div class="xp-versus">' +
        '<div class="xp-word struck" style="--d:1">Luck<i style="--d:5"></i></div>' +
        '<div class="xp-bigcard" style="--d:3">' + k.back('?', { d: 3 }) + '</div>' +
        '<div class="xp-word lit" style="--d:7">Memory</div></div>';
    },
    deal: function (f, k) {
      return '<div class="xp-split">' + grid(k, function (c, i) { return k.card(c, { d: i, cls: 'deal' }); }) +
        '<div class="xp-clock" style="--d:9"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44"/><circle class="run" cx="50" cy="50" r="44" pathLength="100"/></svg><b>' + f.memorizeSec + '</b><span>seconds</span></div></div>' +
        '<div class="xp-note" style="--d:10">' + f.cards + ' cards, face up. Remember them all.</div>';
    },
    hidden: function (f, k) {
      return shared(k, 9) + grid(k, function (c, i) { return k.flip(c, LET[i], { d: 2 + i * 0.6 }); });
    },
    pick: function (f, k) {
      var p = k.players[0];
      return '<div class="xp-example" style="--d:0"><span class="xp-tag red">Example</span>' + k.face(p) + '<b>' + k.esc(p.name) + '</b></div>' +
        grid(k, function (c, i) { var on = MP.best.indexOf(i) >= 0; return k.back(LET[i], { cls: on ? 'chosen' : 'idle', d: on ? 4 + MP.best.indexOf(i) * 2 : 0 }); }) +
        '<div class="xp-row xp-hand" style="--d:8">' + MP.shared.map(function (c) { return k.card(c, { cls: 'still' }); }).join('') +
        MP.best.map(function (i, j) { return k.flip(MP.grid[i], LET[i], { d: 9 + j * 2, cls: 'reveal rise' }); }).join('') +
        '<span class="xp-result" style="--d:14">Three of a kind</span></div>';
    },
    hands: function (f, k) {
      var names = ['High card', 'One pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];
      var keys = ['high', 'pair', 'twoPair', 'trips', 'straight', 'flush', 'fullHouse', 'quads', 'straightFlush'];
      var hot = { pair: 1, flush: 1, straightFlush: 1 }, max = 1;
      keys.forEach(function (x) { max = Math.max(max, f[x] || 0); });
      return '<div class="xp-ladder">' + keys.map(function (x, i) {
        var v = f[x] || 0;
        return '<div class="xp-rung' + (hot[x] ? ' hot' : '') + '" style="--d:' + i + ';--w:' + Math.max(1.5, v / max * 100) + '%"><span>' + names[i] + '</span><i></i><b>' + (v > 0 ? '+' : '') + v + '</b></div>';
      }).reverse().join('') + '</div>';
    },
    first: function (f, k) {
      var a = k.players[0], b = k.players[1];
      function hand(p, picks, name, pts, bonus, d) {
        return '<div class="xp-player' + (bonus ? ' win' : '') + '" style="--d:' + d + '">' + (bonus ? '<span class="xp-crown" style="--d:' + (d + 6) + '">Best hand</span>' : '') + k.face(p) + '<b>' + k.esc(p.name) + '</b>' +
          '<div class="xp-mini">' + picks.map(function (i) { return k.card(MP.grid[i], { cls: 'still' }); }).join('') + '</div><em>' + name + '</em>' +
          '<div class="xp-earn">' + k.pips(pts, { d: d + 2 }) + (bonus ? k.pips(bonus, { d: d + 8, cls: 'bonus' }) : '') + '</div>' +
          '<strong>+' + (pts + bonus) + '</strong></div>';
      }
      return '<div class="xp-row xp-shared small" style="--d:0"><span class="xp-tag">Shared</span>' + MP.shared.map(function (c) { return k.card(c, { cls: 'still' }); }).join('') + '</div>' +
        '<div class="xp-duel">' + hand(a, [0, 2], 'Two pair', f.twoPair, 0, 1) + '<span class="xp-vs" style="--d:4">vs</span>' + hand(b, MP.best, 'Three of a kind', f.trips, f.first, 3) + '</div>';
    },
    perfect: function (f, k) {
      return '<div class="xp-split">' + grid(k, function (c, i) { var on = MP.best.indexOf(i) >= 0; return k.card(c, { l: LET[i], cls: on ? 'best' : 'dim', d: on ? 3 : 0 }); }) +
        '<div class="xp-stamp" style="--d:6"><span>Best possible pick</span><b>+' + f.perfect + '</b><small>C + F · three of a kind</small></div></div>';
    },
    rounds: function (f, k) {
      var n = Math.max(1, Math.min(10, f.rounds)), dots = '';
      for (var i = 0; i < n; i++) dots += '<div class="xp-node" style="--d:' + (2 + i * 2) + '"><i></i><b>Round ' + (i + 1) + '</b><small>' + f.cards + ' new cards</small></div>';
      return '<div class="xp-timeline" style="--n:' + n + '"><div class="xp-line" style="--d:1"></div>' + dots + '</div>';
    },
    begin: function (f, k) {
      return '<div class="xp-fan">' + MP.grid.slice(0, 5).map(function (c, i) { return k.card(c, { d: i, cls: 'fan', style: '--r:' + ((i - 2) * 9) + 'deg;--x:' + ((i - 2) * 7) + 'vh' }); }).join('') + '</div>' +
        '<div class="xp-go" style="--d:6">Begin</div>';
    }
  };

  if (typeof window !== 'undefined') window.HOB_SCENES = S;
  if (typeof module !== 'undefined') module.exports = S;
})();
