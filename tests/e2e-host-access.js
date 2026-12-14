// Browser run of host access: the host code, "Host an existing room" on the start page, host links,
// and which host screen runs the game timers when two are open.
// Run: node tests/e2e-host-access.js (about 40 seconds). SHOTS=dir saves phone and iPad screenshots.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..'), OUT = process.env.OUT || os.tmpdir();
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
  const T = () => host.evaluate(() => window.__fakeTree().rooms.TEST);
  const lead = pg => pg.$eval('#h-night .leadline', e => e.classList.contains('other') ? 'other' : 'here').catch(() => 'none');
  const shot = async (pg, n) => { if (process.env.SHOTS) await pg.screenshot({ path: path.join(process.env.SHOTS, n + '.png') }); };

  // iPad: the first host screen, in a fresh room
  const host = await ctx.newPage(); watch(host, 'ipad'); await host.setViewportSize({ width: 1180, height: 820 });
  await host.goto('http://app.test/index.html?room=TEST&host=1');
  await host.waitForFunction(() => /^\d{6}$/.test(((window.__fakeTree().rooms || {}).TEST || {}).host && window.__fakeTree().rooms.TEST.host.pin || ''));
  const pin = (await T()).host.pin;
  check(/^\d{6}$/.test(pin), 'the room gets a 6-digit host code (' + pin + ')');
  check(!/host=/.test(host.url()), 'the host link is taken out of the address bar');
  await host.click('[data-sub=players]'); await host.fill('#botn', '3'); await host.click('[data-act=addbots]');
  await host.click('[data-sub=run]'); await host.waitForTimeout(500);
  check(await lead(host) === 'here', 'the only host screen runs the timers');
  await host.click('[data-sub=invite]');
  check(!(await host.$('#host-pin')), 'the host code stays hidden until asked for');
  await host.click('[data-act=show-pin]');
  check(await host.textContent('#host-pin') === pin, 'Invite shows the host code');
  await shot(host, 'ipad-invite');
  await host.click('[data-sub=run]');

  // the phone: start page, Host an existing room. (Pages share storage here, so drop the host flag first.)
  const ph = await ctx.newPage(); watch(ph, 'phone'); await ph.setViewportSize({ width: 390, height: 844 });
  await ph.goto('http://app.test/index.html');
  await ph.evaluate(() => localStorage.removeItem('mp-host-TEST'));
  await ph.fill('#hj-code', 'test'); await ph.fill('#hj-pin', '000000'); await ph.click('#hj-btn');
  await ph.waitForFunction(() => /does not match/.test(document.querySelector('#hj-msg').textContent));
  check(true, 'a wrong host code is refused');
  await ph.fill('#hj-code', 'NOPE'); await ph.fill('#hj-pin', pin); await ph.click('#hj-btn');
  await ph.waitForFunction(() => /No room/.test(document.querySelector('#hj-msg').textContent));
  check(true, 'an unknown room is refused');
  await shot(ph, 'phone-landing');
  await ph.fill('#hj-code', 'test'); await ph.fill('#hj-pin', pin); await ph.click('#hj-btn');
  await ph.waitForSelector('#h-night .leadline');
  check(/host · TEST/.test(await ph.textContent('#role')), 'the right code opens the host screen on the phone');
  check(await lead(ph) === 'other' && await lead(host) === 'here', 'the phone defers to the iPad for timers');
  await shot(ph, 'phone-run-other');

  // a wrong host link lands as a guest
  const g = await ctx.newPage(); watch(g, 'guest'); await g.setViewportSize({ width: 390, height: 844 });
  await g.goto('http://app.test/index.html');
  await g.evaluate(() => localStorage.removeItem('mp-host-TEST'));
  await g.goto('http://app.test/index.html?room=TEST&host=123123');
  await g.waitForSelector('#pv:not([hidden])');
  await g.waitForTimeout(200);
  check(/room TEST/.test(await g.textContent('#role')) && /does not match/.test(await g.textContent('#msg')), 'a wrong host link opens the guest screen and says why');
  await g.close();
  // the right host link (the QR code on Invite) opens host straight away
  const g2 = await ctx.newPage(); watch(g2, 'link');
  await g2.goto('http://app.test/index.html');
  await g2.evaluate(() => localStorage.removeItem('mp-host-TEST'));
  await g2.goto('http://app.test/index.html?room=TEST&host=' + pin);
  await g2.waitForSelector('#h-night .leadline');
  check(/host · TEST/.test(await g2.textContent('#role')), 'the host link opens the host screen');
  await g2.close();
  await host.evaluate(() => localStorage.setItem('mp-host-TEST', '1'));

  // the phone takes the timers; Memory Poker timers then run from the phone only
  await ph.click('[data-act=take-lead]'); await ph.waitForTimeout(400);
  check(await lead(ph) === 'here' && await lead(host) === 'other', 'Run timers here moves the timers to the phone');
  await shot(host, 'ipad-run-other');
  await host.click('[data-sub=lineup]'); await host.waitForSelector('#sub-lineup [data-field=memorizeSec]', { state: 'attached' });
  await host.evaluate(() => {
    const set = (f, v) => { const e = document.querySelector('#sub-lineup [data-field=' + f + ']'); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); };
    set('memorizeSec', 3); set('pickSec', 5); set('rounds', 1);
  });
  await host.waitForTimeout(300); await host.click('[data-sub=run]');
  await host.waitForTimeout(300);
  await host.click('#h-night [data-act=start-night]');
  await host.waitForSelector('#h-night [data-act=intro-start]'); await host.click('#h-night [data-act=intro-start]');
  await host.waitForSelector('#game-host [data-act=start]'); await host.click('#game-host [data-act=start]');
  const st = async () => { const t = await T(); const r = t.night.state.run; return t.games[r].state; };
  await host.waitForTimeout(500);
  check((await st()).phase === 'memorize', 'the iPad started the round');
  await host.waitForFunction(() => { const t = window.__fakeTree().rooms.TEST; const s = t.games[t.night.state.run].state; return s.phase === 'pick'; }, null, { timeout: 8000 });
  const e1 = (await st()).endsAt; await host.waitForTimeout(1500);
  check((await st()).endsAt === e1, 'memorize ran out once: the pick timer was set once, by the phone');

  // the phone locks (page closed): the iPad takes the timers back on its own
  await ph.close();
  await host.waitForFunction(() => document.querySelector('#h-night .leadline:not(.other)'), null, { timeout: 20000 });
  check(true, 'the iPad takes over the timers when the phone goes quiet');
  await host.waitForFunction(() => { const t = window.__fakeTree().rooms.TEST; const s = t.games[t.night.state.run].state; return s.phase === 'reveal'; }, null, { timeout: 10000 });
  check(true, 'the round still ends on time');

  check(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
