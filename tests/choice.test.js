// Choice interludes (games/choice.js): every dilemma's payouts, defaults for guests who never lock in,
// losses only when allowed and never below zero, Double or Safe settling, and the narrator's numbers.
// Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const C = require('../games/choice.js');
const N = require('../core/narrator.js');
const S = require('../narration/scripts.js');
const ids = n => Array.from({ length: n }, (_, i) => 'p' + i);
const picks = (list, k) => Object.fromEntries(list.map(id => [id, k]));

test('every dilemma has two options, rules and a resolve', () => {
  assert.deepStrictEqual(C.ORDER.slice().sort(), Object.keys(C.DILEMMAS).sort());
  for (const d of C.ORDER) {
    const D = C.DILEMMAS[d], c = C.cfg({ dilemma: d });
    assert.notStrictEqual(D.a.k, D.b.k, d);
    assert.ok(D.rules(c, 10).length >= 2, d);
    const r = C.resolve(d, ids(6), {}, c, { pairs: C.makePairs(ids(6)), last: ['p0'] });
    assert.strictEqual(r.groups.a.length + r.groups.b.length, 6, d);
    assert.ok(r.verdict && r.sub, d);
  }
});

test('Share or Keep: enough sharers pays everyone, keepers one more; too few pays keepers only', () => {
  const c = C.cfg({ dilemma: 'share', reward: 3, threshold: 50 }), P = ids(10);
  const ok = C.resolve('share', P, Object.assign(picks(P.slice(0, 5), 'share'), picks(P.slice(5), 'keep')), c);
  assert.strictEqual(ok.pts.p0, 3); assert.strictEqual(ok.pts.p9, 4); assert.strictEqual(ok.win, 'a');
  const no = C.resolve('share', P, picks(P.slice(0, 4), 'share'), c); // the rest never locked in: Keep
  assert.strictEqual(no.pts.p0, 0); assert.strictEqual(no.pts.p9, 1); assert.strictEqual(no.groups.b.length, 6);
});

test('losses only when allowed, and never below zero', () => {
  const P = ids(4), off = C.cfg({ dilemma: 'share' }), on = C.cfg({ dilemma: 'share', losses: true, risk: 2 });
  assert.strictEqual(off.risk, 0);
  const pk = { p0: 'share' };
  assert.strictEqual(C.resolve('share', P, pk, off, { have: { p0: 10 } }).pts.p0, 0);
  assert.strictEqual(C.resolve('share', P, pk, on, { have: { p0: 10 } }).pts.p0, -2);
  assert.strictEqual(C.resolve('share', P, pk, on, { have: { p0: 1 } }).pts.p0, -1);
  assert.strictEqual(C.resolve('share', P, pk, on, { have: {} }).pts.p0, 0);
  assert.strictEqual(C.cfg({ losses: true, risk: 9 }).risk, 3);
});

test('Jackpot or Split: a quarter of the room or fewer win the jackpot', () => {
  const P = ids(12), c = C.cfg({ dilemma: 'jackpot', reward: 3 });
  assert.strictEqual(C.jackpotMax(12), 3);
  const win = C.resolve('jackpot', P, picks(['p0', 'p1', 'p2'], 'jackpot'), c);
  assert.strictEqual(win.pts.p0, 6); assert.strictEqual(win.pts.p5, 1);
  const lose = C.resolve('jackpot', P, picks(['p0', 'p1', 'p2', 'p3'], 'jackpot'), c);
  assert.strictEqual(lose.pts.p0, 0); assert.strictEqual(lose.pts.p5, 1);
});

test('Chip In or Pocket: the pot is split evenly, pocketers keep one more', () => {
  const P = ids(6), c = C.cfg({ dilemma: 'pot', reward: 3 });
  const r = C.resolve('pot', P, picks(P.slice(0, 4), 'chip'), c); // pot 12, 2 each
  assert.strictEqual(r.pts.p0, 2); assert.strictEqual(r.pts.p5, 3);
  const all = C.resolve('pot', P, picks(P, 'chip'), c);
  assert.strictEqual(all.pts.p0, 3);
});

test('Split or Steal: pairs, the House plays the odd one out', () => {
  const c = C.cfg({ dilemma: 'pair', reward: 3, losses: true, risk: 1 }), P = ids(5);
  const pairs = [['p0', 'p1'], ['p2', 'p3'], ['p4', 'house']];
  const r = C.resolve('pair', P, { p0: 'steal', p1: 'split', p2: 'steal', p3: 'steal', p4: 'split' }, c, { pairs, house: 'split', have: { p2: 5, p3: 0 } });
  assert.deepStrictEqual([r.pts.p0, r.pts.p1, r.pts.p2, r.pts.p3, r.pts.p4], [6, 0, -1, 0, 3]);
  const mp = C.makePairs(P); assert.strictEqual(mp.length, 3); assert.ok(mp.some(p => p[1] === 'house'));
});

test('Lifeline or Bounty: lifelines lift everyone tied for last', () => {
  const P = ids(6), c = C.cfg({ dilemma: 'lifeline', reward: 3 });
  const last = C.lastPlace(P, { p0: 5, p1: 5, p2: 2, p3: 2, p4: 9, p5: 9 });
  assert.deepStrictEqual(last, ['p2', 'p3']);
  const r = C.resolve('lifeline', P, picks(['p0', 'p1', 'p2', 'p4'], 'life'), c, { last });
  assert.strictEqual(r.pts.p2, 4); assert.strictEqual(r.pts.p3, 3 + 4); assert.strictEqual(r.pts.p0, 0); assert.strictEqual(r.pts.p5, 3);
});

test('Double or Safe settles on the next game: double the top half, insure the bottom half', () => {
  const c = C.cfg({ dilemma: 'double', reward: 3, losses: true, risk: 2 }), P = ids(4);
  const w = { c, picks: { p0: 'double', p1: 'safe', p2: 'double', p3: 'safe' } };
  const game = { p0: 20, p1: 8, p2: 2, p3: 1 };
  const r = C.settleDouble(w, game, P, { p0: 30, p1: 10, p2: 1, p3: 4 });
  assert.deepStrictEqual(r, { p0: 9, p1: 0, p2: -1, p3: 3 }); // capped at 3x reward; loss stops at zero
  assert.deepStrictEqual(C.resolve('double', P, w.picks, c).pts, {});
});

test('narrator: the choice intro quotes the dilemma in play, and narrator.html can list every line', () => {
  for (const d of C.ORDER) {
    const s = Object.assign({}, C.DEFAULTS, { dilemma: d });
    const ls = N.lines('choice', s, 12), t = ls.map(l => l.text).join(' ');
    assert.ok(ls.some(l => l.id === d), d);
    assert.ok(!ls.some(l => /-loss$/.test(l.id)), d + ' no loss lines when losses are off');
    assert.ok(!/[{}]/.test(t), t);
    assert.deepStrictEqual(N.facts('choice', s, 12).rows, C.DILEMMAS[d].rules(C.cfg(s), 12));
  }
  const t = N.lines('choice', { dilemma: 'share', reward: 4, threshold: 75, losses: true, risk: 2 }).map(l => l.text).join(' ');
  assert.match(t, /seventy-five percent of you share, everyone earns four tickets/);
  assert.match(t, /lose two tickets/);
  const all = N.lines('choice', { dilemma: 'all' });
  assert.strictEqual(all.length, S.choice.lines.length);
  assert.strictEqual(new Set(S.choice.lines.map(l => l.id)).size, S.choice.lines.length);
});
