// Browser run: a guest photo set in the booth must show on the TV, the host's Players tab,
// the guest's phone, standings and the leaderboard. Needs Playwright.
// Run: node tests/e2e-photos.js
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..'), OUT = process.env.OUT || os.tmpdir();
const fake = fs.readFileSync(path.join(__dirname, 'fake-firebase.js'), 'utf8');
const qr = `window.qrcode=function(){return{addData(){},make(){},createDataURL(){return 'data:image/gif;base64,R0lGODlhAQABAAAAACw='}}}`;
const fail = m => { console.error('FAIL: ' + m); process.exitCode = 1; };
const imgs = (pg, sel) => pg.$$eval(sel, els => els.filter(e => /^data:image\/jpeg/.test(e.getAttribute('src') || '')).length);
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

  // guest list and a default photo for each guest, the way the host does it in the booth
  const booth = await ctx.newPage(); watch(booth, 'booth');
  await booth.goto('http://app.test/booth.html?room=TEST');
  await booth.click('[data-tab=list]');
  await booth.fill('#names', 'Ana\nBen'); await booth.click('[data-act=add]');
  await booth.waitForSelector('[data-default]', { state: 'attached' });
  const pic = path.join(os.tmpdir(), 'hob-photo.png');
  await booth.screenshot({ path: pic, clip: { x: 0, y: 0, width: 300, height: 400 } });
  // the table redraws after each save, so look each input up again by guest id
  const ids = await booth.$$eval('[data-default]', els => els.map(e => e.dataset.default));
  for (const id of ids) { await booth.setInputFiles('[data-default="' + id + '"]', pic); await booth.waitForTimeout(300); }
  await booth.waitForTimeout(300);
  const tree = await booth.evaluate(() => window.__fakeTree());
  const nPhotos = Object.keys(tree.rooms.TEST.photos || {}).length;
  if (nPhotos !== 2) fail('photos saved: ' + nPhotos);

  // TV lobby shows guests on the way with their photos
  const tv = await ctx.newPage(); watch(tv, 'tv'); await tv.setViewportSize({ width: 1600, height: 900 });
  await tv.goto('http://app.test/index.html?room=TEST&tv=1');
  await tv.waitForSelector('.tv-guest');
  if ((await imgs(tv, '.tv-guest img')) !== 2) fail('tv lobby photos (expected guests)');
  if ((await tv.$$('.tv-guest.away')).length !== 2) fail('expected guests not dimmed');

  // Ana claims her name on a phone
  const ph = await ctx.newPage(); watch(ph, 'phone'); await ph.setViewportSize({ width: 390, height: 844 });
  await ph.goto('http://app.test/index.html?room=TEST');
  await ph.click('#tabs [data-tab=play]');
  await ph.waitForSelector('[data-claim]');
  if ((await imgs(ph, '[data-claim] img')) !== 2) fail('claim buttons show no photos');
  // player cards: tall (about 2:3) with the name underneath; typing a name stays folded away
  const box = await ph.locator('[data-claim]').first().boundingBox();
  if (!box || box.height / box.width < 1.4 || box.height / box.width > 1.8) fail('claim card not portrait: ' + JSON.stringify(box));
  if (await ph.isVisible('#nm')) fail('name field shown while there are cards to pick');
  await ph.click('#join-more');
  if (!(await ph.isVisible('#nm'))) fail('Not on the list? did not open the name field');
  await ph.click('[data-claim]:has-text("Ana")');
  await ph.waitForLoadState('load'); await ph.click('#tabs [data-tab=play]');
  await ph.waitForSelector('.me-who');
  if ((await imgs(ph, '.me-who img')) !== 1) fail('phone header photo');
  if ((await imgs(ph, '.names.faces img')) !== 1) fail('phone lobby photo');
  await ph.screenshot({ path: path.join(OUT, 'photos-phone.png') });

  await tv.waitForTimeout(300);
  if ((await tv.$$('.tv-guest.away')).length !== 1) fail('Ana still shown as on the way');
  await tv.screenshot({ path: path.join(OUT, 'photos-tv-lobby.png') });

  await host.reload(); await host.click('[data-sub=players]'); await host.waitForSelector('#pl-list .who-row');
  if ((await imgs(host, '#pl-list img')) !== 1) fail('host players photo');
  await host.screenshot({ path: path.join(OUT, 'photos-host-players.png') });

  const lb = await ctx.newPage(); watch(lb, 'leaderboard'); await lb.setViewportSize({ width: 1600, height: 900 });
  await lb.goto('http://app.test/leaderboard.html?room=TEST');
  await lb.waitForSelector('.board li .frame');
  if ((await imgs(lb, '.board li img')) !== 1) fail('leaderboard photo');

  if (errs.length) fail('errors: ' + errs.join(' | '));
  console.log(process.exitCode ? 'FAILED' : 'PASSED', '- screenshots in', OUT);
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
