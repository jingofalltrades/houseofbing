// Browser run of the admin passcode kept in the database (no admin-config.js): set it from the start page,
// unlock, lock, change it (needs the current one) and the narrator page lock.
// Run: node tests/e2e-admin.js. SHOTS=dir saves screenshots. The database rules are checked separately
// in tests/rules-emulator.js (the in-memory stand-in does not enforce rules).
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const fake = fs.readFileSync(path.join(__dirname, 'fake-firebase.js'), 'utf8');
const fail = m => { console.error('FAIL: ' + m); process.exitCode = 1; };
const check = (ok, m) => { if (!ok) fail(m); else console.log('ok -', m); };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 430, height: 900 } });
  await ctx.route('**/*', async r => {
    const u = r.request().url();
    if (u.includes('firebase-app-compat')) return r.fulfill({ body: fake, contentType: 'text/javascript' });
    if (u.includes('firebase-database-compat') || u.includes('qrcode')) return r.fulfill({ body: '', contentType: 'text/javascript' });
    const m = u.match(/^http:\/\/app\.test\/([^?]*)/);
    if (m) {
      const p = path.join(ROOT, m[1] || 'index.html');
      if (fs.existsSync(p)) return r.fulfill({ body: fs.readFileSync(p), contentType: p.endsWith('.js') ? 'text/javascript' : p.endsWith('.css') ? 'text/css' : 'text/html' });
      return r.fulfill({ status: 404, body: '' });
    }
    return r.abort();
  });
  const errs = [];
  const watch = (pg, n) => { pg.on('pageerror', e => errs.push(n + ': ' + e.message)); pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(n + ' console: ' + m.text()); }); };
  const shot = async (pg, n) => { if (process.env.SHOTS) await pg.screenshot({ path: path.join(process.env.SHOTS, n + '.png'), fullPage: true }); };
  const msg = pg => pg.textContent('#adm-body .adm-msg');
  const setup = pg => pg.isVisible('#landing a[href^="narrator.html"]');

  const pg = await ctx.newPage(); watch(pg, 'start');
  await pg.goto('http://app.test/index.html'); await pg.waitForSelector('#adm-open:not([hidden])');
  check(!(await setup(pg)), 'visitor sees no Setup');
  await pg.click('#adm-open'); await pg.waitForSelector('#adm-new');
  check(/No admin passcode is set/.test(await pg.textContent('#adm-body')), 'with nothing set, Admin offers to set a passcode');
  await shot(pg, 'admin-set');
  await pg.fill('#adm-new', 'short'); await pg.fill('#adm-new2', 'short'); await pg.click('[data-adm=go]');
  check(/at least 8/.test(await msg(pg)), 'too short is refused');
  await pg.fill('#adm-new', 'birthday party'); await pg.fill('#adm-new2', 'birthday partx'); await pg.click('[data-adm=go]');
  check(/do not match/.test(await msg(pg)), 'mismatch is refused');
  await pg.fill('#adm-new2', 'birthday party'); await pg.click('[data-adm=go]');
  await pg.waitForFunction(() => document.querySelector('#landing a[href^="narrator.html"]').offsetParent);
  const tree = await pg.evaluate(() => window.__fakeTree());
  const a = (tree.site || {}).admin || {};
  check(a.pub && /^[0-9a-f]{64}$/.test(a.pub.hash) && a.pub.salt && a.pub.iter >= 100000 && /^[0-9a-f]{64}$/.test(a.wkey), 'saved as site/admin {pub:{salt,iter,hash}, wkey}');
  check(!JSON.stringify(tree).includes('birthday'), 'the passcode itself is not stored');
  check(await setup(pg) && await pg.isVisible('details.del-old'), 'setting it unlocks this device');

  await pg.click('#adm-lock'); check(!(await setup(pg)), 'Lock hides Setup');
  await pg.click('#adm-open'); await pg.waitForSelector('#adm-pass');
  check(!(await pg.$('#adm-new')), 'once set, Admin asks for the passcode instead of offering to set one');
  await pg.fill('#adm-pass', 'wrong guess'); await pg.click('[data-adm=go]');
  await pg.waitForFunction(() => /not the admin passcode/.test(document.querySelector('#adm-body .adm-msg').textContent));
  await pg.fill('#adm-pass', 'birthday party'); await pg.press('#adm-pass', 'Enter');
  await pg.waitForFunction(() => document.querySelector('#landing a[href^="narrator.html"]').offsetParent);
  check(true, 'unlocks with the passcode');

  await pg.click('#adm-change'); await pg.waitForSelector('#adm-cur');
  await shot(pg, 'admin-change');
  await pg.fill('#adm-cur', 'not it at all'); await pg.fill('#adm-new', 'second passcode'); await pg.fill('#adm-new2', 'second passcode'); await pg.click('[data-adm=go]');
  await pg.waitForFunction(() => /not the current/.test(document.querySelector('#adm-body .adm-msg').textContent));
  check(true, 'changing needs the current passcode');
  await pg.fill('#adm-cur', 'birthday party'); await pg.click('[data-adm=go]');
  await pg.waitForSelector('#adm-card', { state: 'hidden' });
  const a2 = (await pg.evaluate(() => window.__fakeTree())).site.admin;
  check(a2.pub.hash !== a.pub.hash && a2.proof === a.wkey, 'change writes the new hash with proof of the old passcode');
  check(await setup(pg), 'still unlocked after changing');

  const np = await ctx.newPage(); watch(np, 'narrator');
  await np.goto('http://app.test/narrator.html'); await np.waitForSelector('.nl');
  check(!(await np.$('#adm-card')), 'narrator page opens on the unlocked device');
  await pg.click('#adm-lock');
  await np.reload(); await np.waitForSelector('#adm-pass');
  check(await np.isHidden('#games'), 'narrator page is locked after Lock');
  await np.fill('#adm-pass', 'birthday party'); await np.click('[data-adm=go]');
  await np.waitForFunction(() => /not the admin passcode/.test(document.querySelector('#adm-body .adm-msg').textContent));
  check(true, 'the old passcode no longer works');
  await np.fill('#adm-pass', 'second passcode'); await np.click('[data-adm=go]'); await np.waitForSelector('.nl');
  check(true, 'the new passcode unlocks the narrator page');

  check(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join('\n') : ''));
  await b.close();
})();
