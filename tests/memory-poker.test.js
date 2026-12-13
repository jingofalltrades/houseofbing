var test = require('node:test'), assert = require('node:assert');
var mp = require('../games/memory-poker.js');
var C = { handPoints: mp.DEFAULTS.handPoints, placements: mp.DEFAULTS.placements, participation: mp.DEFAULTS.participation, perfect: mp.DEFAULTS.perfect, noPick: 0 };

test('a better hand type always beats a worse one, whatever the place', function () {
  for (var k = 1; k < 9; k++) {
    var worseTop = mp.ptsFor({ rank: 1, cls: k - 1 }, C), betterLast = mp.ptsFor({ rank: 20, cls: k }, C);
    assert.ok(betterLast > worseTop, 'class ' + k + ': ' + betterLast + ' vs ' + worseTop);
  }
});

test('old result rows without cls score by hand name', function () {
  assert.strictEqual(mp.ptsFor({ rank: 1, hand: 'One pair' }, C), mp.ptsFor({ rank: 1, cls: 1 }, C));
  assert.strictEqual(mp.ptsFor({ rank: 1, hand: 'Royal flush' }, C), mp.ptsFor({ rank: 1, cls: 8 }, C));
  assert.strictEqual(mp.ptsFor({ rank: null, hand: 'No pick' }, C), 0);
});

test('short hand point lists repeat the last value', function () {
  assert.deepStrictEqual(mp.parseHandPoints('1, 2, 3'), [1, 2, 3, 3, 3, 3, 3, 3, 3]);
  assert.strictEqual(mp.parseHandPoints('').length, 9);
});

test('computeRound stores the hand class and scores pair above high card', function () {
  var key = { round: 1, community: ['2S', '7H', '9D'], cards: ['2H', 'KC', '4S', '5C'] };
  var picks = { a: { round: 1, letters: ['A', 'B'] }, b: { round: 1, letters: ['C', 'D'] } };
  var res = mp.computeRound(key, picks, [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], C);
  var a = res.rows.find(function (r) { return r.id === 'a'; }), b = res.rows.find(function (r) { return r.id === 'b'; });
  assert.strictEqual(a.cls, 1); assert.strictEqual(b.cls, 0);
  assert.ok(a.pts > b.pts + 1);
});

test('standings share ranks on ties', function () {
  var st = mp.standings([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }], { a: 4, b: 9, c: 4 });
  assert.deepStrictEqual(st.map(function (p) { return p.id + p.rank; }), ['b1', 'a2', 'c2']);
});
