// Unit tests for the pure ledger functions. Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const L = require('../ledger.js');

test('key strips characters Firebase forbids and joins parts', () => {
  assert.strictEqual(L.key('memory-poker', 'AB.C', 'run1', 'r2', 'p/x#y'), 'memory-poker~AB_C~run1~r2~p_x_y');
  assert.strictEqual(L.key('a', '', null), 'a~_~_');
});

test('cleanCode uppercases and trims to 12 letters or digits', () => {
  assert.strictEqual(L.cleanCode(' bing-2027 '), 'BING2027');
  assert.strictEqual(L.cleanCode('abcdefghijklmnop'), 'ABCDEFGHIJKL');
  assert.strictEqual(L.cleanCode(undefined), '');
});

test('balances sums per guest and per game, ignoring junk', () => {
  const b = L.balances({
    a: { guest: 'g1', amount: 10, game: 'memory-poker' },
    b: { guest: 'g1', amount: -3, game: 'manual' },
    c: { guest: 'g2', amount: 4, game: 'memory-poker' },
    d: { guest: 'g2', amount: 'x', game: 'memory-poker' },
    e: { amount: 5 },
    f: null
  });
  assert.deepStrictEqual(b.g1, { total: 7, byGame: { 'memory-poker': 10, manual: -3 }, count: 2 });
  assert.strictEqual(b.g2.total, 4);
  assert.strictEqual(Object.keys(b).length, 2);
});

test('standings ranks with shared ties and includes guests with no entries', () => {
  const guests = { g1: { name: 'Ana' }, g2: { name: 'Ben' }, g3: { name: 'Cy' }, g4: { name: 'Dee', bot: true } };
  const entries = {
    a: { guest: 'g1', amount: 5 }, b: { guest: 'g2', amount: 5 }, c: { guest: 'g4', amount: 9 }, d: { guest: 'gx', amount: 1 }
  };
  const s = L.standings(guests, entries);
  assert.deepStrictEqual(s.map(r => [r.name, r.rank, r.total]), [['Dee', 1, 9], ['Ana', 2, 5], ['Ben', 2, 5], ['Guest', 4, 1], ['Cy', 5, 0]]);
  const nb = L.standings(guests, entries, { hideBots: true });
  assert.ok(!nb.some(r => r.bot));
  assert.strictEqual(nb[0].rank, 1);
});

test('re-paying the same key does not double count', () => {
  const entries = {};
  const pay = (k, e) => { entries[k] = e; };
  const k = L.key('memory-poker', 'ROOM', 'run', 'r1', 'g1');
  pay(k, { guest: 'g1', amount: 8 });
  pay(k, { guest: 'g1', amount: 10 }); // re-score
  assert.strictEqual(L.balances(entries).g1.total, 10);
});
