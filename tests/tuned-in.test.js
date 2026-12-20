// Tuned In (games/tuned-in.js) pure logic. Run: node --test tests/tuned-in.test.js
const test = require('node:test');
const assert = require('node:assert');
const T = require('../games/tuned-in.js');
const P = ids => ids.map(id => ({ id }));
const seeded = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

test('tickets by distance: bullseye, close, nearby, anything else', () => {
  const c = T.cfg({});
  assert.deepStrictEqual([0, 4, 5, 11, 12, 18, 19, 80].map(d => T.ticketsFor(d, c)), [4, 4, 3, 3, 2, 2, 1, 1]);
});

test('settings keep closer worth at least as much as farther', () => {
  const c = T.cfg({ bull: 1, near: 5, close: 0, participation: 2 });
  assert.ok(c.bull >= c.near && c.near >= c.close && c.close >= c.participation, JSON.stringify(c));
});

test('scoreRound: guessers by distance, psychic on the average, no guess earns nothing', () => {
  const c = T.cfg({});
  const r = T.scoreRound(P(['a', 'b', 'c', 'p', 'quiet']), 'p', 40, { a: 41, b: 30, c: 70, p: 40, ghost: 40 }, c);
  assert.deepStrictEqual(r.pts, { a: 4, b: 3, c: 1, p: 3, quiet: 0 }); // average 47, 7 off: close (3)
  assert.strictEqual(r.avg, 47);
  assert.ok(!('p' in r.dist) && !('ghost' in r.dist), 'psychic and unknown ids do not guess');
  const none = T.scoreRound(P(['a', 'p']), 'p', 40, {}, c);
  assert.deepStrictEqual(none.pts, { a: 0, p: 1 }, 'psychic still gets a ticket when nobody guesses');
  const wild = T.scoreRound(P(['a', 'p']), 'p', 40, { a: 400 }, c);
  assert.strictEqual(wild.dist.a, 60, 'guesses are clamped to the dial');
});

test('every round pays at least one ticket to everyone who took part', () => {
  const c = T.cfg({}), rand = seeded(7);
  for (let i = 0; i < 200; i++) {
    const t = 6 + Math.floor(rand() * 89), g = {};
    ['a', 'b', 'c'].forEach(id => { g[id] = Math.floor(rand() * 101); });
    const r = T.scoreRound(P(['a', 'b', 'c', 'p']), 'p', t, g, c);
    Object.values(r.pts).forEach(v => assert.ok(v >= 1));
  }
});

test('cards parse, birthday names fill in, fallback when the list is empty', () => {
  assert.deepStrictEqual(T.parseCards('Cold | Hot\nno bar here\n | Right\nA|B'), [{ l: 'Cold', r: 'Hot' }, { l: 'A', r: 'B' }]);
  assert.ok(T.parseCards('', T.DEFAULTS.spectra).length >= 20);
  assert.deepStrictEqual(T.parseCards('', null), []);
  assert.strictEqual(T.fillNames('Best gift for {A} and {B}', ['Jing', 'Max']), 'Best gift for Jing and Max');
  assert.strictEqual(T.fillNames('Best gift for {A} and {B}', ['Jing']), 'Best gift for Jing');
  assert.strictEqual(T.fillNames('{B} would love it', []), 'The birthday pair would love it');
});

test('deck spreads the birthday rounds through the game and never repeats a card early', () => {
  const gen = T.parseCards(T.DEFAULTS.spectra), bd = T.parseCards(T.DEFAULTS.bdayCards);
  const d = T.buildDeck(T.cfg({ rounds: 6, bdayRounds: 2 }), gen, bd, ['Jing', 'Max'], seeded(3));
  assert.deepStrictEqual(d.slice(0, 6).map(x => x.b), [0, 0, 1, 0, 1, 0]);
  assert.ok(d.filter(x => x.b).every(x => !/\{[AB]\}/.test(x.l + x.r)), 'names filled');
  assert.strictEqual(new Set(d.slice(0, 12).map(x => x.l)).size, 12);
  const many = T.buildDeck(T.cfg({ rounds: 3, bdayRounds: 5 }), gen, bd, [], seeded(4));
  assert.deepStrictEqual(many.slice(0, 3).map(x => x.b), [1, 1, 1], 'more birthday rounds than rounds: all birthday');
  const none = T.buildDeck(T.cfg({ rounds: 4, bdayRounds: 0 }), gen, bd, [], seeded(5));
  assert.ok(none.every(x => !x.b));
  const noBday = T.buildDeck(T.cfg({ rounds: 4, bdayRounds: 2 }), gen, [], [], seeded(6));
  assert.ok(noBday.every(x => !x.b), 'no birthday cards written: generic rounds');
});

test('psychic order puts people before bots', () => {
  const o = T.psychicOrder([{ id: 'b1', bot: true }, { id: 'a' }, { id: 'b2', bot: true }, { id: 'c' }], seeded(9));
  assert.deepStrictEqual(o.slice(0, 2).sort(), ['a', 'c']);
  assert.deepStrictEqual(o.slice(2).sort(), ['b1', 'b2']);
});

test('dial draws bands only when given a target', () => {
  assert.ok(!/wl-b1/.test(T.dialSVG({})));
  const s = T.dialSVG({ target: 2, needle: 50, avg: 40, marks: [10, 90] });
  assert.ok(/wl-b1/.test(s) && /wl-needle/.test(s) && /wl-avg/.test(s));
  assert.strictEqual((s.match(/wl-mark/g) || []).length, 2);
});
