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
  assert.strictEqual(A.configured(), false);
  assert.strictEqual(await A.unlock('anything'), false);
  assert.strictEqual(A.unlocked(), false);
});
