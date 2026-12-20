// Browser run of the playtest page (playtest.html): admin lock, a throwaway room with bots and you,
// host / phone / TV frames, a game, a choice interlude and the end of the night, Start over, one pane
// at a time on a phone, and the room deleted at the end and kept off Your rooms.
// Run: node tests/e2e-playtest.js (about 40 seconds). OUT=dir saves screenshots.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), OUT = process.env.OUT;
const fake = fs.readFileSync(path.join(__dirname, 'fake-firebase.js'), 'utf8');
const qr = `window.qrcode=function(){return{addData(){},make(){},createDataURL(){return 'data:image/gif;base64,R0lGODlhAQABAAAAACw='}}}`;
const ADMIN = (s => ({ salt: s, iter: 50, hash: require('../core/admin.js').derive('party admin', s, 50) }))('test-salt');
const fail = m => { console.error('FAIL: ' + m); process.exitCode = 1; };
const check = (ok, m) => { if (!ok) fail(m); else console.log('ok -', m); };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
  await ctx.route('**/*', async r => {
    const u = r.request().url();
    if (u.includes('firebase-app-compat')) return r.fulfill({ body: fake, contentType: 'text/javascript' });
    if (u.includes('compat')) return r.fulfill({ body: '', contentType: 'text/javascript' });
    if (u.includes('qrcode')) return r.fulfill({ body: qr, contentType: 'text/javascript' });
    if (u.endsWith('/admin-config.js')) return r.fulfill({ body: 'window.HOB_ADMIN=' + JSON.stringify(ADMIN) + ';', contentType: 'text/javascript' });
    const m = u.match(/^http:\/\/app\.test\/([^?]*)/);
    if (m) {
      const p = path.join(ROOT, m[1] || 'index.html');
      if (fs.existsSync(p)) return r.fulfill({ body: fs.readFileSync(p), contentType: p.endsWith('.js') ? 'text/javascript' : p.endsWith('.css') ? 'text/css' : 'text/html' });
      return r.fulfill({ status: 404, body: '' });
    }
    return r.abort();
  });
  const errs = [];
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|Permissions policy|fullscreen/i.test(m.text())) errs.push('console: ' + m.text()); });
  const shot = async n => { if (OUT) await pg.screenshot({ path: path.join(OUT, n + '.png') }); };
  const frame = k => pg.frameLocator('.pt-pane[data-pane=' + k + '] iframe');
  const tree = () => pg.evaluate(() => window.__fakeTree().rooms || {});

  await pg.goto('http://app.test/playtest.html');
  await pg.waitForSelector('#adm-pass');
  check(await pg.isHidden('#pt-form'), 'locked until the admin passcode is entered');
  await pg.fill('#adm-pass', 'party admin'); await pg.click('[data-adm=go]');
  await pg.waitForSelector('#pt-form:not([hidden])');
  const opts = await pg.$$eval('#pt-what option', os => os.map(o => o.value));
  check(opts.includes('game:memory-poker') && opts.includes('game:quick-draw') && opts.includes('choice:pair') && opts.includes('part:final'), 'lists games, choice interludes and parts (' + opts.length + ')');

  // a game, played as you with 4 bots
  await pg.selectOption('#pt-what', 'game:memory-poker'); await pg.fill('#pt-bots', '4'); await pg.fill('#pt-name', 'Jo');
  await pg.click('#pt-go');
  await pg.waitForSelector('#pt-view:not([hidden])');
  let rooms = await tree(), code = Object.keys(rooms)[0], R = rooms[code];
  check(/^PT[A-Z0-9]{4}$/.test(code), 'makes a PT room (' + code + ')');
  check(Object.keys(R.players).length === 5 && R.players['pt-you'].name === 'Jo', 'four bots plus you');
  check(R.night.state.mode === 'play' && R.night.state.phase === 'running' && R.night.plan.items[0].game === 'memory-poker', 'the game is running, intro skipped');
  await frame('host').locator('#role').filter({ hasText: 'host' }).waitFor();
  check(/playtest · host/.test(await frame('host').locator('#role').textContent()), 'host pane is the host screen');
  await frame('phone').locator('#game-player:not([hidden])').waitFor();
  check(/playtest · room/.test(await frame('phone').locator('#role').textContent()), 'phone pane is a guest, not the host');
  await frame('tv').locator('#tv-game:not([hidden])').waitFor();
  check(true, 'TV pane shows the game');
  const boxes = await pg.$$eval('.pt-box', bs => bs.map(x => x.getBoundingClientRect()).map(r => [Math.round(r.x), Math.round(r.width), Math.round(r.height)]));
  check(boxes.length === 3 && boxes.every(x => x[1] > 150) && boxes[0][0] < boxes[1][0] && boxes[1][0] < boxes[2][0], 'three panes side by side ' + JSON.stringify(boxes));
  // play a round from the host pane: the phone gets its cards
  const startBtn = frame('host').locator('#game-host button').first();
  await startBtn.waitFor(); await startBtn.click();
  await pg.waitForFunction(c => { const s = ((window.__fakeTree().rooms[c] || {}).games || {}); return Object.keys(s).length > 0; }, code);
  check(true, 'the host pane drives the game (' + (await startBtn.textContent().catch(() => '')) + ')');
  await pg.waitForTimeout(800); await shot('game');

  // start over: same room, fresh run
  const run1 = R.night.state.run;
  await pg.click('#pt-again'); await pg.waitForTimeout(500);
  R = (await tree())[code];
  check(R && R.night.state.run !== run1 && !R.games, 'Start over gives a fresh run in the same room');

  const mine = await pg.evaluate(() => localStorage.getItem('hob-rooms') || '');
  check(!mine.includes(code), 'playtest room stays off Your rooms');

  // try something else: the end of the night
  await pg.click('#pt-new');
  await pg.waitForSelector('#pt-form:not([hidden])');
  await pg.waitForFunction(c => !(window.__fakeTree().rooms || {})[c], code);
  check(true, 'Try something else deletes the old room');
  await pg.selectOption('#pt-what', 'part:final'); await pg.click('#pt-go');
  await pg.waitForSelector('#pt-view:not([hidden])');
  rooms = await tree(); code = Object.keys(rooms)[0]; R = rooms[code];
  check(R.night.state.mode === 'end' && Object.keys(R.night.scores.runs).length === 3, 'end of night with three played games');
  await frame('tv').locator('#tv-shell').filter({ hasText: 'Final standings' }).waitFor();
  check(true, 'TV shows final standings');
  await pg.waitForTimeout(1500); await shot('final');

  // a choice interlude, without playing, on a phone-size screen
  await pg.click('#pt-new'); await pg.waitForSelector('#pt-form:not([hidden])');
  await pg.selectOption('#pt-what', 'choice:pair'); await pg.uncheck('#pt-me'); await pg.click('#pt-go');
  await pg.waitForSelector('#pt-view:not([hidden])');
  rooms = await tree(); code = Object.keys(rooms)[0]; R = rooms[code];
  check(R.night.plan.items[0].game === 'choice' && R.night.plan.items[0].settings.dilemma === 'pair' && !R.players['pt-you'], 'Split or Steal with bots only');
  check(await pg.isHidden('.pt-pane[data-pane=phone]'), 'no phone pane when you do not play');
  await pg.setViewportSize({ width: 390, height: 844 }); await pg.waitForTimeout(300);
  check(await pg.isVisible('#pt-tabs'), 'phone size: one pane at a time with tabs');
  await pg.click('#pt-tabs [data-pane=host]'); await pg.waitForTimeout(200);
  check(await pg.isVisible('.pt-pane[data-pane=host]') && await pg.isHidden('.pt-pane[data-pane=tv]'), 'tabs switch panes');
  await shot('phone-tabs');
  await pg.click('#pt-end');
  await pg.waitForFunction(() => !Object.keys(window.__fakeTree().rooms || {}).length);
  check(true, 'End and delete room leaves no rooms');
  check(await pg.isHidden('#pt-old-card'), 'nothing left in the list');

  // old rooms in the list are swept after 12 hours
  await pg.evaluate(() => localStorage.setItem('hob-playtests', JSON.stringify([{ code: 'PTOLD1', at: Date.now() - 13 * 3600e3, what: 'part:lobby' }])));
  await pg.evaluate(() => { const t = window.__fakeTree(); });
  await pg.reload(); await pg.waitForSelector('#pt-form:not([hidden])'); await pg.waitForTimeout(300);
  check(!(await pg.evaluate(() => localStorage.getItem('hob-playtests'))).includes('PTOLD1'), 'rooms older than 12 hours are deleted on open');

  // the start page shows the Playtest card to admins
  await pg.setViewportSize({ width: 1000, height: 900 });
  await pg.goto('http://app.test/index.html'); await pg.waitForTimeout(400);
  check(await pg.isVisible('a[href="playtest.html"]'), 'start page links to playtest when unlocked');

  check(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
