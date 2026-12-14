// Unit tests for the skill games' pure logic (Sharpshooter, Quick Draw, Shape Shift). Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const SK = require('../games/skill-kit.js');
const sharp = require('../games/sharpshooter.js');
const qd = require('../games/quick-draw.js');
const shape = require('../games/shape-shift.js');
const P = ids => ids.map(id => ({ id }));

test('tierTickets: places, ties share a place, top half, everyone gets participation', () => {
  const pl = P(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
  const t = SK.tierTickets(pl, [{ id: 'a', v: 9 }, { id: 'b', v: 9 }, { id: 'c', v: 5 }, { id: 'd', v: 4 }, { id: 'e', v: 1 }], { placements: '5,4,3', topHalf: 2, participation: 1 });
  assert.deepStrictEqual(t.rank, { a: 1, b: 1, c: 3, d: 4, e: 5 });
  assert.deepStrictEqual(t.pts, { a: 5, b: 5, c: 3, d: 2, e: 1, f: 1, g: 1 });
  // participation is a floor even when a place pays less
  const u = SK.tierTickets(P(['a', 'b']), [{ id: 'a', v: 1 }, { id: 'b', v: 0 }], { placements: '0', topHalf: 0, participation: 2 });
  assert.deepStrictEqual(u.pts, { a: 2, b: 2 });
});

test('rng is seeded: same seed, same numbers', () => {
  const a = SK.rng(123), b = SK.rng(123), c = SK.rng(124);
  const x = [a(), a(), a()], y = [b(), b(), b()];
  assert.deepStrictEqual(x, y); assert.notDeepStrictEqual(x, [c(), c(), c()]);
});

test('Sharpshooter: every phone gets the same targets in the same order, never on a busy cell', () => {
  for (const kind of ['grid', 'flick', 'cake']) {
    const busy = {}, seq1 = [], seq2 = [];
    for (let i = 0; i < 40; i++) { const s = sharp.spawn(99, i, busy, kind, SK); seq1.push(s); seq2.push(sharp.spawn(99, i, busy, kind, SK)); assert.ok(!busy[s.cell]); busy[s.cell] = true; if (Object.keys(busy).length > 2) delete busy[Object.keys(busy)[0]]; }
    assert.deepStrictEqual(seq1, seq2);
  }
  const cakes = [...Array(200)].filter((_, i) => sharp.spawn(5, i, {}, 'cake', SK).cake).length;
  assert.ok(cakes > 30 && cakes < 90, 'about 3 in 10 are cakes: ' + cakes);
  assert.ok(![...Array(50)].some((_, i) => sharp.spawn(5, i, {}, 'grid', SK).cake), 'no cakes outside the cake drill');
  assert.strictEqual(sharp.points({ h: 1, m: 9 }), 0, 'never below zero');
  assert.strictEqual(sharp.flickBonus(400), 10); assert.strictEqual(sharp.flickBonus(1200), 0);
});

test('Shape Shift: exactly one turned match, mirrors are wrong, stacks count right', () => {
  for (let i = 0; i < 400; i++) {
    for (const k of ['turned', 'turned2']) {
      const q = shape.puzzle(i * 31 + 7, i % 25, k);
      assert.strictEqual(q.opts.filter(o => shape.sameShape(q.shape, o)).length, 1);
      assert.ok(shape.sameShape(q.shape, q.opts[q.answer]));
      assert.ok(!shape.sameShape(q.shape, shape.mirror(q.shape)), 'reference is not its own mirror image');
      assert.strictEqual(new Set(q.opts.map(shape.key)).size, 4);
    }
    for (const k of ['stack', 'stack2']) {
      const q = shape.puzzle(i * 31 + 7, i % 25, k), h = q.h, g = h.length;
      assert.strictEqual(q.opts[q.answer], shape.countStack(h));
      assert.strictEqual(new Set(q.opts).size, 4);
      // never taller toward the viewer, so every column's top shows
      for (let x = 0; x < g; x++) for (let y = 0; y < g; y++) { if (x) assert.ok(h[x][y] <= h[x - 1][y]); if (y) assert.ok(h[x][y] <= h[x][y - 1]); }
    }
  }
  assert.deepStrictEqual(shape.puzzle(42, 3, 'turned'), shape.puzzle(42, 3, 'turned'), 'same seed, same puzzle');
});

test('Quick Draw: schedule is seeded, fakes sit inside the wait, stages line up', () => {
  const s = qd.schedule(77, 5, false);
  assert.deepStrictEqual(s, qd.schedule(77, 5, false));
  s.forEach((d, i) => {
    assert.ok(d.go - d.ready >= 1200 + 1600, 'a real wait before BING');
    d.fakes.forEach(f => { assert.ok(f.at > d.ready + 1200 && f.until < d.go, 'fake within the wait'); });
    assert.strictEqual(qd.stageAt(s, d.go + 10).stage, 'go');
    assert.strictEqual(qd.stageAt(s, d.go - 1).i, i);
    assert.strictEqual(qd.stageAt(s, d.end + 10).stage, 'result');
    if (d.fakes[0]) assert.strictEqual(qd.stageAt(s, d.fakes[0].at + 5).stage, 'fake');
  });
  assert.strictEqual(s[0].fakes.length, 0, 'no fake on the first draw');
  assert.ok([...Array(30)].some((_, k) => qd.schedule(k, 5, false).some(d => d.fakes.length)), 'fakes happen');
  assert.strictEqual(qd.stageAt(s, s[4].next + 1).stage, 'done');
});

test('Quick Draw: heat time, duel points and tickets', () => {
  assert.strictEqual(qd.heatTime({}, 5), qd.PENALTY);
  assert.strictEqual(qd.heatTime({ d0: { ms: 300 }, d1: { foul: 'fake' }, d2: { ms: 250 }, d3: { ms: 400 }, d4: { miss: 1 } }, 5), Math.round((250 + 300 + 400) / 3));
  assert.strictEqual(qd.duelPoint({ ms: 250 }, { ms: 260 }), 'a');
  assert.strictEqual(qd.duelPoint({ foul: 'early' }, { ms: 900 }), 'b');
  assert.strictEqual(qd.duelPoint({ foul: 'early' }, { miss: 1 }), null);
  assert.strictEqual(qd.duelPoint({ ms: 300 }, { ms: 300 }), null);
  const d = qd.duelScore({ d0: { ms: 200 }, d1: { foul: 'fake' }, d2: { ms: 210 } }, { d0: { ms: 250 }, d1: { ms: 260 }, d2: { ms: 300 } }, 3);
  assert.deepStrictEqual([d.a, d.b, d.by], [2, 1, ['a', 'b', 'a']]);
  const t = qd.heatTickets(P(['a', 'b', 'c', 'd']), { a: { d0: { ms: 200 } }, b: { d0: { ms: 300 } }, c: { d0: { foul: 'early' } } }, 1, qd.DEFAULTS);
  assert.deepStrictEqual(t.pts, { a: 4, b: 3, c: 2, d: 1 });
});
