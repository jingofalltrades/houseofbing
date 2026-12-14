// Browser run: a guest on the wrong name can fix it. On the phone, "Not you?" gives a guest-list
// name back (or removes a typed-in name); on the host Players tab, a typed-in guest merges into
// their guest-list name (phone and tickets follow), and a claim can be put back on the list.
// Run: node tests/e2e-leave.js
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..'), OUT = process.env.OUT || os.tmpdir();
const fake = fs.readFileSync(path.join(__dirname, 'fake-firebase.js'), 'utf8');
const qr = `window.qrcode=function(){return{addData(){},make(){},createDataURL(){return 'data:image/gif;base64,R0lGODlhAQABAAAAACw='}}}`;
const fail = m => { console.error('FAIL: ' + m); process.exitCode = 1; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } });
  await ctx.route('**/*', async r => {
    const u = r.request().url();
    if (u.includes('firebase-app-compat')) return r.fulfill({ body: fake, contentType: 'text/javascript' });
    if (u.includes('firebase-database-compat')) return r.fulfill({ body: '', contentType: 'text/javascript' });
    if (u.includes('qrcode')) return r.fulfill({ body: qr, contentType: 'text/javascript' });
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
  const players = async pg => (await pg.evaluate(() => window.__fakeTree())).rooms.TEST.players || {};
  const byName = (pl, n) => Object.keys(pl).filter(id => pl[id].name === n);

  const host = await ctx.newPage(); watch(host, 'host');
  await host.goto('http://app.test/index.html?room=TEST&host=1');
  await host.waitForSelector('#tabs:not([hidden])');
  const booth = await ctx.newPage(); watch(booth, 'booth');
  await booth.goto('http://app.test/booth.html?room=TEST');
  await booth.click('[data-tab=list]');
  await booth.fill('#names', 'Ana\nBobby\nCara'); await booth.click('[data-act=add]');
  await booth.waitForTimeout(400); await booth.close();
  await host.click('[data-sub=players]');

  // Bobby's phone: a plain guest with its own device id
  await host.evaluate(() => { localStorage.removeItem('mp-host-TEST'); localStorage.setItem('mp-id', 'pbobby'); });
  const ph = await ctx.newPage(); watch(ph, 'phone'); await ph.setViewportSize({ width: 390, height: 844 });
  await ph.goto('http://app.test/index.html?room=TEST');
  await ph.waitForSelector('[data-claim]');
  // typing a name is folded behind "Not on the list?" while there are cards to pick
  const typeName = async n => { if (await ph.isVisible('#join-more')) { if (!(await ph.isVisible('#nm'))) await ph.click('#join-more'); } await ph.fill('#nm', n); await ph.click('#joinbtn'); };

  // 1. he types his name in instead of tapping it, then leaves: the typed-in player is gone
  await typeName('Bobby');
  await ph.waitForSelector('[data-pact=leave]');
  await host.waitForSelector('#pl-list .tag:has-text("TYPED IN")');
  await ph.click('[data-pact=leave]');
  await ph.waitForSelector('.leave-card');
  await ph.screenshot({ path: path.join(OUT, 'leave-phone-confirm.png') });
  await ph.click('[data-pact=leave-go]');
  await ph.waitForSelector('[data-claim]');
  let pl = await players(ph);
  if (pl.pbobby) fail('typed-in player not removed');
  if (byName(pl, 'Bobby').length !== 1 || !pl[byName(pl, 'Bobby')[0]].expected) fail('guest-list Bobby changed');

  // 2. he taps Ana by mistake, then leaves: Ana goes back on the list, the phone gets a new id
  const ana = byName(pl, 'Ana')[0];
  await ph.click('[data-claim]:has-text("Ana")');
  await ph.waitForSelector('.me-who:has-text("Ana")');
  await ph.click('[data-pact=leave]'); await ph.click('[data-pact=leave-go]');
  await ph.waitForSelector('[data-claim]:has-text("Ana")');
  pl = await players(ph);
  if (!pl[ana] || !pl[ana].expected || pl[ana].joinedAt) fail('Ana not back on the list: ' + JSON.stringify(pl[ana]));
  if (await ph.evaluate(() => localStorage.getItem('mp-id')) === ana) fail('phone kept Ana\'s id');

  // 3. he types "Bob", earns tickets, and the host merges him into Bobby: phone and tickets follow
  await typeName('Bob');
  await ph.waitForSelector('.me-who:has-text("Bob")');
  const bob = byName(await players(ph), 'Bob')[0];
  const bobby = byName(await players(ph), 'Bobby')[0];
  await host.click('[data-act=adj][data-id="' + bob + '"][data-d="5"]');
  await host.waitForTimeout(300);
  await host.selectOption('select[data-merge="' + bob + '"]', bobby);
  await host.screenshot({ path: path.join(OUT, 'leave-host-players.png') });
  await host.click('[data-act=merge][data-key="' + bob + '"]');
  await host.click('[data-act=merge][data-key="' + bob + '"]');
  await ph.waitForSelector('.me-who:has-text("Bobby")');
  pl = await players(ph);
  if (pl[bob]) fail('typed-in Bob still there');
  if (!pl[bobby] || pl[bobby].expected) fail('Bobby not claimed after merge');
  if (await ph.evaluate(() => localStorage.getItem('mp-id')) !== bobby) fail('phone did not move to Bobby');
  const chip = await ph.textContent('.pv-top .chip');
  if (!/^5 /.test(chip)) fail('tickets did not move: ' + chip);
  await ph.screenshot({ path: path.join(OUT, 'leave-phone-merged.png') });

  // 4. the host puts Bobby back on the list; typing a new name on that phone leaves Bobby's entry alone
  await host.click('[data-act=release][data-key="' + bobby + '"]');
  await host.click('[data-act=release][data-key="' + bobby + '"]');
  await ph.waitForSelector('[data-claim]:has-text("Bobby")');
  await typeName('Zed');
  await ph.waitForSelector('.me-who:has-text("Zed")');
  pl = await players(ph);
  if (!pl[bobby] || pl[bobby].name !== 'Bobby' || !pl[bobby].expected) fail('Bobby entry overwritten: ' + JSON.stringify(pl[bobby]));

  // 5. removing a player from the host asks twice
  const zed = byName(pl, 'Zed')[0];
  await host.click('[data-act=rm][data-key="' + zed + '"]'); await host.waitForTimeout(200);
  if (!(await players(ph))[zed]) fail('removed on one tap');
  await host.click('[data-act=rm][data-key="' + zed + '"]'); await host.waitForTimeout(300);
  if ((await players(ph))[zed]) fail('not removed');
  await ph.waitForSelector('#joinbtn');

  if (errs.length) fail('errors: ' + errs.join(' | '));
  console.log(process.exitCode ? 'FAILED' : 'PASSED', '- screenshots in', OUT);
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
