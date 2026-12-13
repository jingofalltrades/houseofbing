// Browser run of the leaderboard against the in-memory Firebase stand-in. Needs Playwright.
// Run: node tests/e2e-leaderboard.js
// The host adds test bots and plays Memory Poker rounds; the leaderboard (TV and host phone) must follow along.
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
  const host = await ctx.newPage(); watch(host, 'host');
  await host.goto('http://app.test/index.html?room=TEST&host=1');
  await host.click('[data-sub=players]');
  await host.fill('#botn', '12'); await host.click('[data-act=addbots]');
  await host.waitForTimeout(400);
  await host.click('[data-sub=invite]');
  // the Invite tab keeps an optional link to the leaderboard-only page
  const links = (await host.$$eval('#sub-invite a.btn', as => as.map(a => a.getAttribute('href')))).filter(h => h.startsWith('leaderboard.html'));
  if (links[0] !== 'leaderboard.html?room=TEST') fail('invite link ' + links);
  links[1] = 'leaderboard.html?room=TEST&host=1';
  const tv = await ctx.newPage(); watch(tv, 'tv'); await tv.setViewportSize({ width: 1600, height: 900 });
  await tv.goto('http://app.test/' + links[0] + '&bots=1');
  await tv.waitForSelector('.board li .nm');
  const n0 = (await tv.$$('.board li')).length; if (n0 !== 12) fail('tv rows ' + n0);

  await host.click('[data-sub=run]');
  await host.click('[data-act=start-night]'); await host.click('[data-act=intro-start]'); await host.waitForSelector('[data-act=start]');
  for (let i = 0; i < 2; i++) {
    await host.click('[data-act=start]'); await host.waitForSelector('[data-act=skip]');
    await host.click('[data-act=skip]'); await host.waitForSelector('[data-act=end]'); await host.waitForTimeout(300);
    await host.click('[data-act=end]'); await host.waitForTimeout(600);
  }
  await tv.waitForTimeout(400);
  const tree = await host.evaluate(() => window.__fakeTree());
  const sc = tree.rooms.TEST.night.scores; let want = 0;
  for (const r in sc.games) for (const id in sc.games[r]) want += sc.games[r][id];
  const totals = await tv.$$eval('.board li .tot', els => els.map(e => parseInt(e.textContent)));
  const got = totals.reduce((a, x) => a + x, 0);
  console.log('scores in room', want, 'shown on board', got);
  if (!want || got !== want) fail('board total mismatch');
  if (!(await tv.$('.board li.bump'))) fail('no bump highlight after scoring');
  await tv.screenshot({ path: path.join(OUT, 'lb-tv.png') });

  const ph = await ctx.newPage(); watch(ph, 'phone'); await ph.setViewportSize({ width: 390, height: 844 });
  await ph.goto('http://app.test/' + links[1] + '&bots=1');
  await ph.waitForSelector('#rv-next');
  await ph.click('[data-act=rv-start]'); await tv.waitForTimeout(300);
  if ((await tv.$$('.board li.hidden')).length !== 12) fail('hide all');
  for (let i = 0; i < 4; i++) { await ph.click('#rv-next'); await ph.waitForTimeout(120); }
  await tv.waitForTimeout(300);
  const hid = (await tv.$$('.board li.hidden')).length; if (hid !== 8) fail('hidden after 4 reveals: ' + hid);
  await tv.screenshot({ path: path.join(OUT, 'lb-tv-reveal.png') });
  await ph.screenshot({ path: path.join(OUT, 'lb-phone-host.png'), fullPage: true });
  await ph.click('[data-act=rv-end]'); await tv.waitForTimeout(300);
  if ((await tv.$$('.board li.hidden')).length) fail('show all');
  if (errs.length) fail('errors: ' + errs.join(' | '));
  console.log(process.exitCode ? 'FAILED' : 'PASSED', '- screenshots in', OUT);
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
