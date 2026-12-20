// Standard playing cards (core/cards.js): pip layouts, aces, court cards, corner indices, and the explainer using them.
const test = require('node:test'), assert = require('node:assert');
const C = require('../core/cards.js'), X = require('../core/explainer.js'), N = require('../core/narrator.js');
const count = (s, re) => (s.match(re) || []).length;

test('2 to 10 carry that many pips, half of them turned upside down below the middle', () => {
  for (let n = 2; n <= 10; n++) {
    const code = (n === 10 ? 'T' : String(n)) + 'D', svg = C.svg(code);
    assert.equal(C.SPOTS[n].length, n);
    assert.equal(count(svg, /scale\(0\.440\)/g), n, code + ' pips');
    const below = C.SPOTS[n].filter(p => p[1] > 176).length;
    assert.equal(count(svg, /rotate\(180 [\d.]+ [\d.]+\) translate[^"]*scale\(0\.440\)/g), below, code + ' upside-down pips');
    // no two pips overlap (44 wide)
    C.SPOTS[n].forEach((a, i) => C.SPOTS[n].forEach((b, j) => { if (i < j) assert.ok(Math.abs(a[0] - b[0]) >= 44 || Math.abs(a[1] - b[1]) >= 44, code + ' pips ' + i + ' and ' + j + ' overlap'); }));
  }
});

test('aces have one big pip, court cards a framed figure, every card two corner indices', () => {
  assert.equal(count(C.svg('AS'), /scale\(0\.440\)/g), 0);
  assert.match(C.svg('AS'), /scale\(1\.320\)/);
  assert.match(C.svg('AH'), /scale\(1\.120\)/);
  ['J', 'Q', 'K'].forEach(r => {
    const svg = C.svg(r + 'C');
    assert.match(svg, /<rect x="50" y="34"/, r + ' frame');
    assert.equal(count(svg, /<circle cx="125" cy="95" r="17"/g), 2, r + ' two heads');
  });
  'A23456789TJQK'.split('').forEach(r => {
    const svg = C.svg(r + 'S');
    assert.equal(count(svg, /class="cd-ix"/g), 2, r + ' corner indices');
    assert.match(svg, new RegExp('>' + (r === 'T' ? '10' : r) + '</text>'));
  });
  assert.match(C.svg('QH'), /aria-label="Queen of hearts"/);
  assert.match(C.svg('TD'), /aria-label="10 of diamonds"/);
  assert.equal(C.svg('1X'), '');
  assert.equal(C.svg(''), '');
});

test('the intro explainer draws standard cards when the game is set to Standard', () => {
  const s = { cardStyle: 'standard' }, f = N.facts('memory-poker', s, 8), L = N.lines('memory-poker', s, 8).find(l => l.id === 'cards');
  const std = X.html('memory-poker', L, f, { cardStyle: 'standard' }), plain = X.html('memory-poker', L, f, {});
  assert.equal(count(std, /class="xc std/g), 8);
  assert.equal(count(plain, /class="xc std/g), 0);
  assert.equal(count(plain, /<svg class="cd"/g), 0);
  const hidden = X.html('memory-poker', N.lines('memory-poker', s, 8).find(l => l.id === 'hidden'), f, { cardStyle: 'standard' });
  assert.ok(count(hidden, /class="xc std[^"]*f-front/g) >= 8, 'flip cards use the standard face');
});

test('Memory Poker defaults to the simple design', () => {
  assert.equal(require('../games/memory-poker.js').DEFAULTS.cardStyle, 'standard');
});
