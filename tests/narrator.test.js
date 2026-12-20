// The narrated intros must quote the same numbers the games score with. Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const N = require('../core/narrator.js');
const S = require('../narration/scripts.js');
const mp = require('../games/memory-poker.js');
const spy = require('../games/house-spy.js');
const relay = require('../games/sketch-relay.js');
const bluff = require('../games/birthday-bluff.js');
const frag = require('../games/fragments.js');
const sharp = require('../games/sharpshooter.js');
const qd = require('../games/quick-draw.js');
const shape = require('../games/shape-shift.js');
const SK = require('../games/skill-kit.js');
const tuned = require('../games/tuned-in.js');
const GAMES = { 'memory-poker': mp, 'house-spy': spy, 'sketch-relay': relay, 'birthday-bluff': bluff, fragments: frag, sharpshooter: sharp, 'quick-draw': qd, 'shape-shift': shape, 'tuned-in': tuned };
const P = ids => ids.map(id => ({ id }));

test('every game has a script, every placeholder is filled, line ids are unique', () => {
  for (const g of Object.keys(GAMES)) {
    assert.ok(N.has(g), g);
    const ls = N.lines(g, GAMES[g].DEFAULTS, 14);
    assert.ok(ls.length >= 6, g);
    assert.strictEqual(new Set(S[g].lines.map(l => l.id)).size, S[g].lines.length, g + ' ids');
    for (const L of ls) {
      assert.ok(!/[{}]/.test(L.text), g + '/' + L.id + ': ' + L.text);
      assert.ok(/^[a-z0-9-]+$/.test(L.id), 'file-safe id ' + L.id);
    }
    assert.ok(S[g].phone.length >= 2, g + ' phone steps');
  }
});

test('numbers read as words and plurals follow the value', () => {
  assert.strictEqual(N.fill('{a|ticket}, {b|ticket}, {c|second}', { a: 1, b: 2, c: 45 }).text, 'One ticket, two tickets, forty-five seconds');
  assert.strictEqual(N.fill('Wait... begin.', {}).text, 'Wait... begin.');
});

test('Memory Poker: quoted hand points and bonuses match ptsFor', () => {
  const s = Object.assign({}, mp.DEFAULTS, { handPoints: '1,3,5,7,9,11,13,16,25', placements: '4,2', perfect: 3 });
  const f = N.facts('memory-poker', s);
  const pts = (cls, rank, perfect) => mp.ptsFor({ cls, rank, perfect }, s);
  assert.strictEqual(f.pair + 0, pts(1, 9, false));        // rank below the placement list, no bonus
  assert.strictEqual(f.flush, pts(5, 9, false));
  assert.strictEqual(f.straightFlush, pts(8, 9, false));
  assert.strictEqual(f.first, pts(0, 1, false) - pts(0, 9, false));
  assert.strictEqual(f.perfect, pts(0, 9, true) - pts(0, 9, false));
  const text = N.lines('memory-poker', s).map(l => l.text).join(' ');
  assert.match(text, /A pair pays three tickets/);
  assert.match(text, /twenty-five tickets/);
  assert.match(text, /four tickets more/);
});

test('House Spy: quoted tickets match scoreRound', () => {
  const s = Object.assign({}, spy.DEFAULTS, { voteSpy: 3, escape: 7, guessBonus: 4, participation: 2 });
  const f = N.facts('house-spy', s, 14);
  const r = spy.scoreRound(P(['a', 'b', 'c', 'd']), ['a', 'b'], { c: 'a', d: 'a' }, {}, s);
  assert.strictEqual(r.pts.c, f.participation + f.voteSpy);
  assert.strictEqual(r.pts.b, f.escape);
  const g = spy.scoreRound(P(['a', 'b', 'c']), ['a'], { b: 'a', c: 'a' }, { a: true }, s);
  assert.strictEqual(g.pts.a, f.guessBonus);
  assert.strictEqual(f.spies, spy.autoSpies(14));
  assert.match(N.lines('house-spy', Object.assign({}, s, { spies: 1 })).map(l => l.text).join(' '), /except one spy/);
});

test('Sketch Relay and Birthday Bluff: quoted tickets match scoreRound', () => {
  const rs = Object.assign({}, relay.DEFAULTS, { participation: 2, favorite: 5, match: 0 });
  const rf = N.facts('sketch-relay', rs);
  const pts = relay.scoreRound([['a', 'b']], { a_0: { by: 'a', data: 'x' }, a_1: { by: 'b', data: 'y' } }, { b: { c0: 'a_0' } }, {}, rs);
  assert.strictEqual(pts.a, rf.participation + rf.favorite);
  assert.ok(!N.lines('sketch-relay', rs).some(l => l.id === 'match'), 'match line skipped when 0');
  const bs = Object.assign({}, bluff.DEFAULTS, { truth: 3, fooled: 2, laugh: 0 });
  const bf = N.facts('birthday-bluff', bs);
  const opts = [{ id: 'o0', authors: ['a'] }, { id: 'o1', authors: [] }];
  const b = bluff.scoreRound(P(['a', 'b', 'c']), opts, 'o1', { b: 'o0', c: 'o1' }, null, bs);
  assert.strictEqual(b.c, bf.truth); assert.strictEqual(b.a, bf.fooled);
  assert.ok(!N.lines('birthday-bluff', bs).some(l => l.id === 'laugh'), 'laugh line skipped when 0');
});

test('Fragments: quoted team tickets match finalTickets', () => {
  const s = Object.assign({}, frag.DEFAULTS, { placements: '9,5', participation: 2, fragmentSec: 0 });
  const f = N.facts('fragments', s);
  const teams = [{ members: ['a'] }, { members: ['b'] }, { members: ['c'] }];
  const r = frag.finalTickets(teams, { 0: 5, 1: 3, 2: 1 }, s);
  assert.deepStrictEqual([r.pts.a, r.pts.b, r.pts.c], [f.firstPlace, f.secondPlace, f.participation]);
  assert.ok(!N.lines('fragments', s).some(l => l.id === 'fragment'), 'second look line skipped when off');
});

test('Skill games: quoted points and tickets match the scoring', () => {
  const pl = P(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
  const entries = pl.map((p, i) => ({ id: p.id, v: 100 - i }));
  const s = Object.assign({}, sharp.DEFAULTS, { placements: '7,6', topHalf: 3, participation: 2, hit: 12, miss: 4, cake: 20 });
  const f = N.facts('sharpshooter', s), t = SK.tierTickets(pl, entries, s);
  assert.deepStrictEqual([t.pts.a, t.pts.b, t.pts.c, t.pts.e], [f.first, f.second, f.topHalf, f.participation]);
  assert.strictEqual(sharp.points({ h: 2, m: 1, f: 1 }, s), 2 * f.hit - f.miss - f.cake < 0 ? 0 : 2 * f.hit - f.miss - f.cake);
  assert.strictEqual(sharp.points({ h: 3, m: 1 }, s), 3 * f.hit - f.miss);
  assert.match(N.lines('sharpshooter', s).map(l => l.text).join(' '), /Each hit scores twelve points/);
  const q = Object.assign({}, qd.DEFAULTS, { draws: 7, practiceDraws: 0 });
  const qf = N.facts('quick-draw', q);
  assert.strictEqual(qf.keep, 5);
  // the best `keep` draws count: two fouls out of seven cost nothing
  assert.strictEqual(qd.heatTime({ d0: { ms: 200 }, d1: { ms: 200 }, d2: { ms: 200 }, d3: { ms: 200 }, d4: { ms: 200 }, d5: { foul: 'fake' } }, 7), 200);
  assert.ok(!N.lines('quick-draw', q).some(l => l.id === 'practice'), 'practice line skipped when 0');
  const sh = Object.assign({}, shape.DEFAULTS, { right: 8, wrong: 2 });
  const sf = N.facts('shape-shift', sh);
  assert.strictEqual(shape.points({ h: 3, m: 2 }, sh), 3 * sf.right - 2 * sf.wrong);
});

test('Tuned In: quoted tickets match scoreRound, birthday line follows its setting', () => {
  const s = Object.assign({}, tuned.DEFAULTS, { bull: 6, near: 4, close: 3, participation: 2, bdayRounds: 0 });
  const f = N.facts('tuned-in', s), c = tuned.cfg(s);
  const r = tuned.scoreRound(P(['a', 'b', 'c', 'd', 'p']), 'p', 50, { a: 50, b: 58, c: 66, d: 99 }, c);
  assert.deepStrictEqual([r.pts.a, r.pts.b, r.pts.c, r.pts.d], [f.bull, f.near, f.close, f.participation]);
  assert.ok(!N.lines('tuned-in', s).some(l => l.id === 'birthday'), 'birthday line skipped with no birthday rounds');
  assert.match(N.lines('tuned-in', tuned.DEFAULTS).map(l => l.text).join(' '), /two spectrums will be about the birthday pair/);
});
