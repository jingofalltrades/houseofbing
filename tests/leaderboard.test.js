// Unit tests for the leaderboard's pure logic. Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const { standings, hiddenCount } = require('../leaderboard.js');

const players = [{ id: 'a', name: 'Ana' }, { id: 'b', name: 'Ben' }, { id: 'c', name: 'Cy' }, { id: 'd', name: 'Dee', bot: true }];

test('totals add every game run plus host adjustments', () => {
  const sc = {
    games: { r1: { a: 10, b: 6 }, r2: { a: 2, c: 8 } },
    runs: { r1: { title: 'Memory Poker' }, r2: { title: 'Memory Poker' } },
    adj: { b: 5 }
  };
  const s = standings(players, sc);
  const by = Object.fromEntries(s.map(r => [r.id, r]));
  assert.strictEqual(by.a.total, 12);
  assert.strictEqual(by.b.total, 11);
  assert.deepStrictEqual(by.a.byGame, [{ title: 'Memory Poker', pts: 12 }]);
  assert.deepStrictEqual(by.b.byGame, [{ title: 'Memory Poker', pts: 6 }, { title: 'Host bonus', pts: 5 }]);
});

test('ties share the better place and bots can be hidden', () => {
  const sc = { games: { r1: { a: 5, b: 5, d: 9 } }, runs: { r1: { title: 'X' } } };
  assert.deepStrictEqual(standings(players, sc).map(r => [r.name, r.rank]), [['Dee', 1], ['Ana', 2], ['Ben', 2], ['Cy', 4]]);
  assert.deepStrictEqual(standings(players, sc, { hideBots: true }).map(r => r.rank), [1, 1, 3]);
});

test('copes with empty or missing scores', () => {
  assert.deepStrictEqual(standings(players, undefined).map(r => r.total), [0, 0, 0, 0]);
  assert.deepStrictEqual(standings([], {}), []);
});

test('final reveal hides from the top', () => {
  assert.strictEqual(hiddenCount(6, { on: true, shown: 2 }), 4);
  assert.strictEqual(hiddenCount(6, { on: true, shown: 9 }), 0);
  assert.strictEqual(hiddenCount(6, { on: false, shown: 0 }), 0);
});
