const test = require('node:test'), assert = require('node:assert');
const P = require('../core/portrait.js');
test('same id gives the same portrait', () => { assert.strictEqual(P.svg('abc'), P.svg('abc')); });
test('ids spread across hair styles', () => {
  const seen = new Set(); for (let i = 0; i < 200; i++) { const m = P.svg('p' + i); seen.add(m); }
  assert.ok(seen.size > 150);
});
test('html uses a valid photo and ignores anything else', () => {
  assert.match(P.html({ id: 'a', photo: 'data:image/jpeg;base64,AAAA' }), /<img src="data:image\/jpeg;base64,AAAA"/);
  assert.doesNotMatch(P.html({ id: 'a', photo: 'javascript:alert(1)' }), /<img/);
  assert.match(P.html({ id: 'a' }), /<svg/);
});
