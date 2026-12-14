// Browser run of the host's "Get ready for the party" button against the in-memory Firebase stand-in.
// Run: node tests/e2e-party-reset.js
// After a practice run it must keep the lineup, guest list, photos and host code, clear scores and game
// data, put claimed guest-list names back to not joined, and remove bots and self-joined test players.
// Also checks the start page's Setup card links to the narrator.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const fake = fs.readFileSync(path.join(__dirname, 'fake-firebase.js'), 'utf8');
const qr = `window.qrcode=function(){return{addData(){},make(){},createDataURL(){return 'data:image/gif;base64,R0lGODlhAQABAAAAACw='}}}`;
const fail = m => { console.error('FAIL: ' + m); process.exitCode = 1; };
const check = (ok, m) => { if (!ok) fail(m); else console.log('ok -', m); };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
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

  const land = await ctx.newPage(); watch(land, 'landing');
  await land.goto('http://app.test/index.html');
  const href = await land.getAttribute('#landing a[href^="narrator.html"]', 'href');
  check(href === 'narrator.html', 'start page has a Setup link to the narrator');

  const host = await ctx.newPage(); watch(host, 'host');
  await host.goto('http://app.test/index.html?room=TEST&host=1');
  await host.waitForTimeout(500);
  const db = (p, v) => host.evaluate(([p, v]) => firebase.database().ref('rooms/TEST/' + p).set(v), [p, v]);
  const read = p => host.evaluate(p => firebase.database().ref('rooms/TEST/' + p).once('value').then(s => s.val()), p);
  await db('players/g-wait', { name: 'Waiting', expected: true, addedAt: 1 });
  await db('players/g-came', { name: 'Came', addedAt: 2, joinedAt: 5 });
  await db('players/pself', { name: 'Self', joinedAt: 6 });
  await db('players/bot-1', { name: 'Bot', bot: true, joinedAt: 7 });
  await db('photos/g-came', { url: 'data:x', kind: 'booth', at: 1 });
  await db('photos/pself', { url: 'data:y', kind: 'booth', at: 1 });
  await db('night/scores', { games: { r1: { 'g-came': 4 } }, runs: { r1: { key: 'k', title: 'x' } } });
  await db('games/r1', { foo: 1 });
  await db('night/plan', { items: [{ key: 'k1', type: 'game', game: 'birthday-bluff', enabled: true, title: 'Birthday Bluff', settings: { questions: 'Q | A' } }] });
  await host.waitForTimeout(400);
  const planBefore = JSON.stringify(await read('night/plan'));
  const pin = await read('host/pin');

  await host.click('[data-sub=players]');
  await host.click('#partybtn');
  check(/Tap again/.test(await host.textContent('#partybtn')), 'first tap asks to confirm');
  await host.click('#partybtn');
  await host.waitForTimeout(800);

  const pl = await read('players') || {};
  check(pl['g-wait'] && pl['g-wait'].expected === true, 'guest not yet joined stays on the list');
  check(pl['g-came'] && pl['g-came'].expected === true && pl['g-came'].joinedAt == null, 'claimed guest goes back to not joined');
  check(!pl['pself'], 'self-joined test player removed');
  check(!pl['bot-1'], 'bot removed');
  check(!!(await read('photos/g-came')), 'guest photo kept');
  check(!(await read('photos/pself')), 'removed player photo removed');
  check(!(await read('night/scores')), 'scores cleared');
  check(!(await read('games')), 'game data cleared');
  check(JSON.stringify(await read('night/plan')) === planBefore && planBefore !== 'null', 'lineup kept');
  check((await read('host/pin')) === pin && !!pin, 'host code kept');
  check(((await read('night/state')) || {}).mode === 'lobby', 'night back in the lobby');

  // a phone that claimed a name in practice sees the name list again
  const ph = await ctx.newPage(); watch(ph, 'phone'); await ph.setViewportSize({ width: 390, height: 844 });
  await ph.addInitScript(() => { localStorage.removeItem('mp-host-TEST'); localStorage.setItem('mp-id', 'g-came'); });
  await ph.goto('http://app.test/index.html?room=TEST');
  await ph.waitForTimeout(600);
  check(await ph.locator('[data-claim="g-came"]').count() === 1, 'practice phone can claim the name again');

  check(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
})().catch(e => { fail(e.stack); process.exit(1); });
