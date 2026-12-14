/* Playing cards drawn as SVG, for the "Standard" card design (games with a cardStyle setting).
   HOBCards.svg('5D') draws a whole face: rank and suit in two corners (the bottom one turned around),
   pips laid out the traditional way for 2 to 10, one big pip for an ace, and a framed, two-headed
   court figure for J, Q and K. Original shapes only, no artwork from real decks.
   Suits and corner text use currentColor, so the card's red/black class colors them.
   Codes are rank + suit: 23456789TJQKA + SHDC. Works in the browser (window.HOBCards) and in node. */
(function () {
  'use strict';
  var W = 250, H = 350, CX = 125, CY = 175;
  /* suit outlines in a 100 x 100 box */
  var SUIT = {
    D: '<path d="M50 0Q69 28 90 50Q69 72 50 100Q31 72 10 50Q31 28 50 0Z"/>',
    H: '<path d="M50 96C24 74 3 56 3 32C3 14 16 3 30 3C40 3 47 9 50 18C53 9 60 3 70 3C84 3 97 14 97 32C97 56 76 74 50 96Z"/>',
    S: '<path d="M50 2C24 28 4 44 4 62C4 77 15 86 28 86C37 86 44 81 47 75C46 87 41 94 31 99L69 99C59 94 54 87 53 75C56 81 63 86 72 86C85 86 96 77 96 62C96 44 76 28 50 2Z"/>',
    C: '<circle cx="50" cy="25" r="22"/><circle cx="25" cy="59" r="22"/><circle cx="75" cy="59" r="22"/><circle cx="50" cy="52" r="12"/><path d="M46 56C46 80 40 92 30 99L70 99C60 92 54 80 54 56Z"/>'
  };
  var NAME = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' }, RNAME = { A: 'Ace', K: 'King', Q: 'Queen', J: 'Jack', T: '10' };

  /* traditional pip spots for 2 to 10: columns L C R, rows from the top. Pips below the middle are turned upside down. */
  var L = 74, C = 125, R = 176, T = 74, B = 276, M = 175, Q1 = T + (B - T) / 3, Q2 = T + 2 * (B - T) / 3;
  var SPOTS = {
    2: [[C, T], [C, B]],
    3: [[C, T], [C, M], [C, B]],
    4: [[L, T], [R, T], [L, B], [R, B]],
    5: [[L, T], [R, T], [C, M], [L, B], [R, B]],
    6: [[L, T], [R, T], [L, M], [R, M], [L, B], [R, B]],
    7: [[L, T], [R, T], [C, (T + M) / 2], [L, M], [R, M], [L, B], [R, B]],
    8: [[L, T], [R, T], [C, (T + M) / 2], [L, M], [R, M], [C, (M + B) / 2], [L, B], [R, B]],
    9: [[L, T], [R, T], [L, Q1], [R, Q1], [C, M], [L, Q2], [R, Q2], [L, B], [R, B]],
    10: [[L, T], [R, T], [C, (T + Q1) / 2], [L, Q1], [R, Q1], [L, Q2], [R, Q2], [C, (Q2 + B) / 2], [L, B], [R, B]]
  };

  function pip(s, x, y, size, flip) {
    var k = size / 100, t = 'translate(' + (x - size / 2).toFixed(1) + ' ' + (y - size / 2).toFixed(1) + ') scale(' + k.toFixed(3) + ')';
    if (flip) t = 'rotate(180 ' + x.toFixed(1) + ' ' + y.toFixed(1) + ') ' + t;
    return '<g transform="' + t + '">' + SUIT[s] + '</g>';
  }
  function label(r) { return r === 'T' ? '10' : r; }

  /* rank over a small suit, in the top-left corner; the same group turned 180 degrees fills the bottom right */
  function index(r, s) {
    var big = r === 'T';
    var g = '<text x="27" y="66" text-anchor="middle" font-size="64"' + (big ? ' textLength="44" lengthAdjust="spacingAndGlyphs"' : '') + '>' + label(r) + '</text>' + pip(s, 27, 92, 30);
    return '<g class="cd-ix">' + g + '</g><g class="cd-ix" transform="rotate(180 ' + CX + ' ' + CY + ')">' + g + '</g>';
  }

  /* court cards: a frame and a figure drawn twice, head up and head down, like a real deck */
  var ROBE = { S: ['#0F1923', '#FF4655'], C: ['#0F1923', '#E0B252'], H: ['#D7283C', '#0F1923'], D: ['#D7283C', '#E0B252'] };
  function hat(r) {
    if (r === 'K') return '<path d="M98 86L98 62L108 74L117 56L125 72L133 56L142 74L152 62L152 86Z" fill="#E0B252" stroke="#0F1923" stroke-width="2.5"/><circle cx="125" cy="80" r="4" fill="#FF4655"/>';
    if (r === 'Q') return '<path d="M101 86Q101 66 112 64Q118 74 125 60Q132 74 138 64Q149 66 149 86Z" fill="#E0B252" stroke="#0F1923" stroke-width="2.5"/><circle cx="125" cy="70" r="4.5" fill="#FF4655"/><circle cx="112" cy="72" r="2.6" fill="#ECE8E1"/><circle cx="138" cy="72" r="2.6" fill="#ECE8E1"/>';
    return '<path d="M98 88Q100 64 125 64Q150 64 152 88Z" fill="#FF4655" stroke="#0F1923" stroke-width="2.5"/><path d="M146 72Q160 52 170 56Q158 64 152 80Z" fill="#E0B252" stroke="#0F1923" stroke-width="2"/>';
  }
  function court(r, s) {
    var c = ROBE[s], half =
      // shoulders and robe down to the middle line, with a band and the suit on the chest
      '<path d="M76 175L82 128Q86 112 104 108L146 108Q164 112 168 128L174 175Z" fill="' + c[0] + '"/>' +
      '<path d="M112 108L125 136L138 108Z" fill="#ECE8E1"/>' +
      '<path d="M82 150L168 150L170 162L80 162Z" fill="' + c[1] + '"/>' +
      // head, face line and hat
      '<circle cx="125" cy="95" r="17" fill="#F2D3B3" stroke="#0F1923" stroke-width="2.5"/>' +
      '<path d="M118 99Q125 104 132 99" fill="none" stroke="#0F1923" stroke-width="2"/>' +
      (r === 'K' ? '<path d="M113 104Q125 122 137 104Q133 112 125 113Q117 112 113 104Z" fill="#0F1923"/>' : '') +
      hat(r) +
      // the held item: sceptre for a king, flower for a queen, a short blade for a jack
      (r === 'K' ? '<path d="M90 172L90 118" stroke="#E0B252" stroke-width="5"/><circle cx="90" cy="114" r="6" fill="#E0B252" stroke="#0F1923" stroke-width="2"/>'
        : r === 'Q' ? '<path d="M92 172L92 126" stroke="#2C7A4B" stroke-width="3"/><circle cx="92" cy="122" r="7" fill="#FF4655" stroke="#0F1923" stroke-width="2"/>'
        : '<path d="M160 172L160 122" stroke="#B8C2CC" stroke-width="5"/><path d="M152 128L168 128" stroke="#E0B252" stroke-width="4"/>') +
      pip(s, 125, 138, 20);
    return '<rect x="50" y="34" width="150" height="282" fill="#F7F3EC" stroke="currentColor" stroke-width="3"/>' +
      '<g transform="translate(125 175) scale(1.14) translate(-125 -175)">' + half + '<g transform="rotate(180 ' + CX + ' ' + CY + ')">' + half + '</g></g>' +
      '<path d="M52 175L198 175" stroke="#0F1923" stroke-width="2.5"/>' +
      // the frame's own suit marks, as on a real court card
      pip(s, 66, 52, 22) + pip(s, 184, 298, 22, true);
  }

  function svg(code) {
    var r = String(code || '')[0], s = String(code || '')[1];
    if (!SUIT[s] || '23456789TJQKA'.indexOf(r) < 0) return '';
    var body = '';
    if (r === 'A') body = pip(s, CX, CY, s === 'S' ? 132 : 112);
    else if (r === 'J' || r === 'Q' || r === 'K') body = court(r, s);
    else SPOTS[r === 'T' ? 10 : +r].forEach(function (p) { body += pip(s, p[0], p[1], 44, p[1] > M + 1); });
    return '<svg class="cd" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + (RNAME[r] || r) + ' of ' + NAME[s] + '" fill="currentColor" xmlns="http://www.w3.org/2000/svg">' +
      body + index(r, s) + '</svg>';
  }

  var api = { svg: svg, SPOTS: SPOTS };
  if (typeof window !== 'undefined') window.HOBCards = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
