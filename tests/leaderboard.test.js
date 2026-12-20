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

test('reorder: moves count columns and rows from the new place back to the old one', () => {
  const B = require('../core/board.js');
  const pl = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }];
  const prev = B.gameRows(pl, { a: 5, b: 3, c: 1 });
  const rows = B.gameRows(pl, { a: 5, b: 3, c: 9 });
  assert.deepStrictEqual(rows.map(r => r.id), ['c', 'a', 'b']);
  assert.deepStrictEqual(B.moves(prev, rows), { c: [0, 2, 2], a: [0, -1, -1], b: [0, -1, -1] });
  // ten guests: two columns of five, so moving from the bottom of column 2 to the top of column 1
  const ten = 'abcdefghij'.split('').map(id => ({ id, name: id }));
  const p10 = B.gameRows(ten, { a: 10, b: 9, c: 8, d: 7, e: 6, f: 5, g: 4, h: 3, i: 2, j: 1 });
  const r10 = B.gameRows(ten, { a: 10, b: 9, c: 8, d: 7, e: 6, f: 5, g: 4, h: 3, i: 2, j: 20 });
  assert.deepStrictEqual(B.moves(p10, r10).j, [1, 4, 9]);
  assert.deepStrictEqual(B.moves(p10, r10).e, [-1, 4, -1]); // now top of column 2, came from the bottom of column 1
});

test('reorder: nothing to move from after a first round; old places and totals before the move', () => {
  const B = require('../core/board.js');
  const pl = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
  assert.strictEqual(B.hasStandings(B.gameRows(pl, {})), false);
  const prev = B.gameRows(pl, { a: 4, b: 2 }), rows = B.gameRows(pl, { a: 4, b: 7 }, { b: 'Full house' });
  assert.strictEqual(B.hasStandings(prev), true);
  const f0 = B.reorderFrame(prev, rows, 0);
  assert.strictEqual(f0.phase, 'before');
  assert.deepStrictEqual(f0.rows.map(r => [r.id, r.rank, r.total]), [['b', 2, 2], ['a', 1, 4]]);
  assert.deepStrictEqual(f0.rows[0].tags, []);
  const html = B.html(f0.rows, { move: f0.move, delay: f0.delay });
  assert.match(html, /class="p2 mv up" data-id="b" style="--dx0:0;--dy0:1;--di:1;animation-delay:1800ms"/);
  const f1 = B.reorderFrame(prev, rows, B.REORDER.hold + 100);
  assert.strictEqual(f1.phase, 'move');
  assert.strictEqual(f1.rows[0].total, 7);
  assert.strictEqual(f1.delay, -100);
  assert.strictEqual(B.reorderFrame(prev, rows, 99999).phase, 'done');
});
