// database.rules.json against the real Firebase emulator: site/admin can be set once while empty, read only at pub,
// and replaced only with proof of the current passcode. Needs Java and: npm i firebase-tools @firebase/rules-unit-testing firebase
// Run: npx firebase emulators:exec --only database --project demo-hob "node tests/rules-emulator.js" (with a firebase.json naming the rules)
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const fs = require('fs'); const A = require('../core/admin.js');
const rec = (p, s) => ({ pub: { salt: s, iter: 1000, hash: A.derive(p, s, 1000) }, wkey: A.derive(p, s + ':write', 1000) });
(async () => {
  const env = await initializeTestEnvironment({ projectId: 'demo-hob', database: { rules: fs.readFileSync(require('path').join(__dirname, '..', 'database.rules.json'), 'utf8'), host: '127.0.0.1', port: 9000 } });
  const db = env.unauthenticatedContext().database();
  const ok = async (p, m) => { try { await assertSucceeds(p); console.log('ok -', m); } catch (e) { console.log('FAIL -', m, e.message); process.exitCode = 1; } };
  const no = async (p, m) => { try { await assertFails(p); console.log('ok -', m); } catch (e) { console.log('FAIL -', m, e.message); process.exitCode = 1; } };
  const r1 = rec('first pass', 'salt-aaaaaaaaaaaaaaaa');
  await ok(db.ref('site/admin/pub').once('value'), 'pub readable when empty');
  await no(db.ref('site/admin').set({ pub: r1.pub }), 'first set needs wkey');
  await no(db.ref('site/admin').set(Object.assign({ junk: 1 }, r1)), 'no extra fields');
  await ok(db.ref('site/admin').set(r1), 'first set while empty');
  await ok(db.ref('site/admin/pub').once('value'), 'pub readable');
  await no(db.ref('site/admin').once('value'), 'admin (wkey) not readable');
  await no(db.ref('site/admin/wkey').once('value'), 'wkey not readable');
  const r2 = rec('second pass', 'salt-bbbbbbbbbbbbbbbb');
  await no(db.ref('site/admin').set(r2), 'overwrite without proof refused');
  await no(db.ref('site/admin').set(Object.assign({ proof: 'x'.repeat(64) }, r2)), 'wrong proof refused');
  await no(db.ref('site/admin').remove(), 'delete refused');
  await no(db.ref('site/admin/pub').set(r2.pub), 'child pub overwrite refused');
  await no(db.ref('site/admin/wkey').set(r2.wkey), 'child wkey overwrite refused');
  await no(db.ref('site/admin/proof').set(r1.wkey.replace(/^./, 'f')), 'guess proof child refused');
  await ok(db.ref('site/admin').set(Object.assign({ proof: r1.wkey }, r2)), 'change with right proof');
  await no(db.ref('site/admin/pub').set(rec('x', 'salt-cccccccccccccccc').pub), 'after change, child pub write still refused (stale proof)');
  await no(db.ref('site/admin').set(Object.assign({ proof: r1.wkey }, rec('x', 'salt-dddddddddddddddd'))), 'old proof no longer works');
  await ok(db.ref('rooms/ABCD/x').set(1), 'rooms still open');
  await no(db.ref('other').set(1), 'other paths closed');
  await env.cleanup();
})();
