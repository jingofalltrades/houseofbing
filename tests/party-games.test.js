// Unit tests for the party games' pure logic. Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const kit = require('../games/party-kit.js');
const spy = require('../games/house-spy.js');
const relay = require('../games/sketch-relay.js');
const bluff = require('../games/birthday-bluff.js');
const P = ids => ids.map(id => ({ id }));

test('House Spy: votes on spies pay, escaped spies pay, ties at the cut are all caught', () => {
  const r = spy.scoreRound(P(['a', 'b', 'c', 'd', 'e', 'f']), ['a', 'b'], { c: 'a', d: 'a', e: 'b', f: 'c', a: 'c', b: 'd' }, {}, spy.DEFAULTS);
  assert.deepStrictEqual(r.caught, ['a', 'c']);
  assert.deepStrictEqual(r.escaped, ['b']);
  assert.deepStrictEqual(r.pts, { a: 0, b: 5, c: 3, d: 3, e: 3, f: 1 });
  const g = spy.scoreRound(P(['a', 'b', 'c']), ['a'], { b: 'a', c: 'a' }, { a: true }, spy.DEFAULTS);
  assert.strictEqual(g.pts.a, spy.DEFAULTS.guessBonus);
});

test('House Spy: word list parsing falls back to defaults', () => {
  assert.deepStrictEqual(spy.parseWords('Food: taco, sushi'), [{ cat: 'Food', words: ['taco', 'sushi'] }]);
  assert.ok(spy.parseWords('nonsense').length > 1);
});

test('Sketch Relay: every book visits each chain member once and starts with its owner', () => {
  for (const n of [2, 3, 5, 7, 12, 20]) {
    const ids = [...Array(n)].map((_, i) => 'p' + i), ch = relay.makeChains(ids, 5);
    for (const c of ch) {
      assert.ok(relay.stepsFor(c.length) % 2 === 0, 'chains end on a guess');
      for (let s = 0; s < relay.stepsFor(c.length); s++) assert.strictEqual(new Set(c.map(p => relay.bookFor(ch, p, s))).size, c.length);
      for (const o of c) {
        const by = []; for (let s = 0; s < relay.stepsFor(c.length); s++) by.push(c.find(p => relay.bookFor(ch, p, s) === o));
        assert.strictEqual(by[0], o); assert.strictEqual(new Set(by).size, by.length);
      }
    }
  }
  assert.deepStrictEqual(relay.makeChains([...Array(20)].map((_, i) => i), 5).map(c => c.length), [5, 5, 5, 5]);
});

test('Sketch Relay: books per chain keep everyone busy and cut the playback', () => {
  for (const per of [1, 2, 3]) for (const n of [2, 3, 4, 5, 7, 12, 15, 20]) {
    const ids = [...Array(n)].map((_, i) => 'p' + i), ch = relay.makeChains(ids, 5);
    let books = 0;
    for (const c of ch) {
      const owners = relay.ownersOf(c, per), steps = relay.stepsFor(c.length, per);
      books += owners.length;
      assert.strictEqual(owners.length, Math.min(per, c.length));
      const worked = new Set();
      for (let s = 0; s < steps; s++) {
        const held = c.map(p => relay.bookFor(ch, p, s, per)).filter(Boolean);
        assert.strictEqual(new Set(held).size, held.length, 'one player per book per step');
        assert.strictEqual(held.length, owners.length, 'every book is with someone');
        c.forEach(p => { if (relay.bookFor(ch, p, s, per)) worked.add(p); });
      }
      for (const o of owners) {
        assert.strictEqual(relay.bookFor(ch, o, 0, per), o, 'owner draws first');
        const by = []; for (let s = 0; s < steps; s++) by.push(c.find(p => relay.bookFor(ch, p, s, per) === o));
        assert.strictEqual(new Set(by).size, by.length, 'nobody gets the same book twice');
      }
      if (c.length > 1) assert.strictEqual(worked.size, c.length, 'everyone gets a turn (n=' + n + ', per=' + per + ')');
    }
    if (n === 15 && per === 2) assert.strictEqual(books, 6);
    if (n === 20 && per === 2) assert.strictEqual(books, 8);
  }
  // plans from before the setting: one book per player
  const ch = relay.makeChains(['a', 'b', 'c', 'd'], 5);
  assert.deepStrictEqual(relay.ownersOf(ch[0]), ch[0]);
});

test('Sketch Relay: favorites, participation and matches', () => {
  const E = { a_0: { by: 'a', kind: 'draw', data: 'x' }, a_1: { by: 'b', kind: 'guess', data: 'y' }, b_0: { by: 'b', kind: 'draw', data: 'x' } };
  const pts = relay.scoreRound([['a', 'b', 'c', 'd']], E, { c: { c0: 'a_1' }, d: { c0: 'a_1' }, b: { c0: 'a_1' } }, { a: true }, relay.DEFAULTS);
  assert.deepStrictEqual(pts, { a: 2, b: 5, c: 1, d: 1 });
});

test('Birthday Bluff: options merge duplicate fakes, drop ones too close to the truth, and score', () => {
  const b = bluff.buildOptions('Paris', { a: 'London', b: 'london', c: 'paris', d: 'Rome', e: 'Tokyo' }, { d: 3 }, 2, kit.shuffle);
  const texts = b.options.map(o => o.text.toLowerCase()).sort();
  assert.deepStrictEqual(texts, ['london', 'paris', 'tokyo']);
  const lon = b.options.find(o => /london/i.test(o.text));
  assert.deepStrictEqual(lon.authors, ['a', 'b']);
  const pts = bluff.scoreRound(P(['a', 'b', 'c', 'd', 'e']), b.options, b.realId, { c: b.realId, d: lon.id, e: lon.id, a: lon.id }, lon.id, bluff.DEFAULTS);
  assert.deepStrictEqual(pts, { a: 4, b: 4, c: 2, d: 0, e: 0 });
  assert.ok(bluff.tooClose('Pariss', 'Paris'));
  assert.ok(!bluff.tooClose('Berlin', 'Paris'));
});

test('Birthday Bluff: birthday people come from the setting, and their votes never score', () => {
  assert.deepStrictEqual(bluff.birthdayIds('a, b,a,zz', P(['a', 'b', 'c'])), ['a', 'b'], 'dedupes and drops people not playing');
  assert.deepStrictEqual(bluff.birthdayIds('', P(['a'])), []);
  const opts = [{ id: 'o0', text: 'Rome', authors: ['c'] }, { id: 'o1', text: 'Paris', authors: [] }];
  const pts = bluff.scoreRound(P(['a', 'b', 'c', 'd']), opts, 'o1', { a: 'o1', b: 'o0', d: 'o0' }, null, bluff.DEFAULTS, ['a', 'b']);
  assert.deepStrictEqual(pts, { a: 0, b: 0, c: 1, d: 0 }, 'a finding the truth and b being fooled pay nothing');
});

const frag = require('../games/fragments.js');
test('Fragments: every scene yields distinct four-option questions with a valid answer', () => {
  for (let s = 1; s < 150; s++) {
    const sc = frag.makeScene(s * 7919), qs = frag.makeQuestions(sc, 10, s * 7919);
    assert.ok(qs.length >= 8);
    for (const q of qs) { assert.strictEqual(new Set(q.options).size, 4); assert.ok(q.answer >= 0 && q.answer < 4); }
    assert.strictEqual(sc.people.filter(p => p.hat === 'crown').length, 1);
    assert.strictEqual(sc.people.filter(p => p.item === 'microphone').length, 1);
  }
  const a = frag.makeScene(5), b = frag.makeScene(5);
  assert.deepStrictEqual(a, b, 'same seed, same scene');
});
test('Fragments: captain rotates, captain pick wins, team majority is the fallback, ties share a place', () => {
  const t = { members: ['a', 'b', 'c'] };
  assert.strictEqual(frag.captainOf(t, 4), 'b');
  assert.deepStrictEqual(frag.teamPick(t, 0, { a: 2, b: 1, c: 1 }), { pick: 2, by: 'captain' });
  assert.deepStrictEqual(frag.teamPick(t, 0, { b: 1, c: 1 }), { pick: 1, by: 'team' });
  assert.deepStrictEqual(frag.teamPick(t, 0, {}), { pick: null, by: 'none' });
  const teams = [{ members: ['a'] }, { members: ['b'] }, { members: ['c'] }];
  const f = frag.finalTickets(teams, { 0: 3, 1: 5, 2: 3 }, { placements: '6,4,2', participation: 1 });
  assert.deepStrictEqual(f.pts, { a: 4, b: 6, c: 4 });
  assert.deepStrictEqual(frag.makeTeams([...Array(20)].map((_, i) => i), 5).map(x => x.members.length), [5, 5, 5, 5]);
});
