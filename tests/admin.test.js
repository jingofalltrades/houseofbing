// core/admin.js: SHA-256 matches node's, and the passcode check (derive) is stable.
const test = require('node:test'), assert = require('node:assert'), crypto = require('crypto');
const A = require('../core/admin.js');
test('sha256 matches node crypto', () => {
  for (const s of ['', 'abc', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'héllo 🎂 '.repeat(20)])
    assert.strictEqual(A.sha256(s), crypto.createHash('sha256').update(s).digest('hex'));
});
test('derive: same passcode and salt give the same hash; trims spaces; salt matters', () => {
  const h = A.derive('party admin', 's1', 100);
  assert.strictEqual(A.derive('  party admin ', 's1', 100), h);
  assert.notStrictEqual(A.derive('party admin', 's2', 100), h);
  assert.notStrictEqual(A.derive('Party admin', 's1', 100), h);
  assert.match(h, /^[0-9a-f]{64}$/);
});
test('nothing unlocks without a configured passcode', async () => {
  globalThis.HOB_ADMIN = null;
  await A.load();
  assert.strictEqual(A.configured(), false);
  assert.strictEqual(await A.unlock('anything'), false);
  assert.strictEqual(A.unlocked(), false);
});
test('admin-config.js wins and unlocks with its passcode', async () => {
  const mem = {}; globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; }, removeItem: k => { delete mem[k]; } };
  globalThis.HOB_ADMIN = { salt: 'abc', iter: 10, hash: A.derive('party admin', 'abc', 10) };
  await A.load();
  assert.strictEqual(A.source(), 'file');
  assert.strictEqual(await A.unlock('nope'), false);
  assert.strictEqual(await A.unlock('party admin'), true);
  assert.strictEqual(A.unlocked(), true);
  A.lock(); assert.strictEqual(A.unlocked(), false);
  await assert.rejects(A.change('party admin', 'something new'), /file/);
  delete globalThis.localStorage; globalThis.HOB_ADMIN = null;
});
