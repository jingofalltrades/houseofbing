// Browser run of the permanent deletes: the host's "Delete data" card (game history, all photos, the whole room),
// other screens leaving a deleted room, the start page's "Delete an old room" (admin only), and the booth's per-guest deletes.
// Run: node tests/e2e-delete.js (about 30 seconds). SHOTS=dir saves screenshots.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const ADMIN = (s => ({ salt: s, iter: 50, hash: require('../core/admin.js').derive('party admin', s, 50) }))('test-salt'); // test passcode: 'party admin'
const fake = fs.readFileSync(path.join(__dirname, 'fake-firebase.js'), 'utf8');
const qr = `window.qrcode=function(){return{addData(){},make(){},createDataURL(){return 'data:image/gif;base64,R0lGODlhAQABAAAAACw='}}}`;
const fail = m => { console.error('FAIL: ' + m); process.exitCode = 1; };
const check = (ok, m) => { if (!ok) fail(m); else console.log('ok -', m); };
const PIC = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 } });
  await ctx.route('**/*', async r => {
    const u = r.request().url();
    if (u.includes('firebase-app-compat')) return r.fulfill({ body: fake, contentType: 'text/javascript' });
    if (u.includes('firebase-database-compat')) return r.fulfill({ body: '', contentType: 'text/javascript' });
    if (u.endsWith('/admin-config.js')) return r.fulfill({ body: 'window.HOB_ADMIN=' + JSON.stringify(ADMIN) + ';', contentType: 'text/javascript' });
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
  const tree = pg => pg.evaluate(() => window.__fakeTree());
  const room = async (pg, c) => ((await tree(pg)).rooms || {})[c];
  const put = (pg, p, v) => pg.evaluate(([p, v]) => firebase.database().ref(p).set(v), [p, v]);
  const shot = async (pg, n) => { if (process.env.SHOTS) await pg.screenshot({ path: path.join(process.env.SHOTS, n + '.png'), fullPage: true }); };

  // a host with three bots, photos, a played game and scores
  const host = await ctx.newPage(); watch(host, 'host');
  await host.goto('http://app.test/index.html?room=TEST&host=1');
  await host.waitForFunction(() => (((window.__fakeTree().rooms || {}).TEST || {}).host || {}).pin);
  await host.click('[data-sub=players]'); await host.fill('#botn', '3'); await host.click('[data-act=addbots]');
  await host.waitForFunction(() => Object.keys(window.__fakeTree().rooms.TEST.players || {}).length === 3);
  const ids = Object.keys((await room(host, 'TEST')).players);
  for (const id of ids) await put(host, 'rooms/TEST/photos/' + id, { url: PIC, kind: 'booth', at: 1 });
  await put(host, 'rooms/TEST/games/r1', { state: { phase: 'reveal' } });
  await put(host, 'rooms/TEST/night/scores', { games: { r1: { [ids[0]]: 5 } }, runs: { r1: { key: 'k1', title: 'Memory Poker', done: true } }, adj: { [ids[1]]: 2 } });
  await host.waitForTimeout(300);

  // 1. game history
  await host.click('[data-act=del-open][data-what=history]');
  check(await host.isDisabled('#del-go'), 'Delete forever is off until the room code is typed');
  await host.fill('#del-type', 'TEXT');
  check(await host.isDisabled('#del-go'), 'a wrong room code keeps it off');
  await host.click('[data-act=del-cancel]');
  check(!(await host.$('#del-type')), 'Cancel closes the confirmation');
  await host.click('[data-act=del-open][data-what=history]');
  await host.fill('#del-type', 'test');
  await shot(host, 'host-delete-confirm');
  await host.click('#del-go'); await host.waitForTimeout(400);
  let t = await room(host, 'TEST');
  check(!t.games && !(t.night && t.night.scores) && t.night.state.mode === 'lobby', 'game history: games and scores are gone, the night is back in the lobby');
  check(Object.keys(t.players).length === 3 && Object.keys(t.photos).length === 3 && t.host.pin, 'game history: guests, photos and host code stay');

  // 2. all photos
  await host.click('[data-act=del-open][data-what=photos]');
  check(/3 photos/.test(await host.textContent('.del-confirm')), 'the photo confirmation says how many photos go');
  await host.fill('#del-type', 'TEST'); await host.click('#del-go'); await host.waitForTimeout(400);
  t = await room(host, 'TEST');
  check(!t.photos && Object.keys(t.players).length === 3, 'all photos: photos are gone, guests stay');

  // 3. the whole room, with a guest phone and the TV open
  for (const id of ids) await put(host, 'rooms/TEST/photos/' + id, { url: PIC, kind: 'default', at: 1 });
  const guest = await ctx.newPage(); watch(guest, 'guest');
  await guest.goto('http://app.test/index.html');
  await guest.evaluate(() => localStorage.removeItem('mp-host-TEST'));
  await guest.goto('http://app.test/index.html?room=TEST'); await guest.waitForSelector('#pv:not([hidden])');
  await host.evaluate(() => localStorage.setItem('mp-host-TEST', '1'));
  const tv = await ctx.newPage(); watch(tv, 'tv');
  await tv.goto('http://app.test/index.html?room=TEST&tv=1'); await tv.waitForSelector('#tv:not([hidden])');
  // a second host screen (another device with the host code)
  const host2 = await ctx.newPage(); watch(host2, 'host2');
  await host2.goto('http://app.test/index.html?room=TEST'); await host2.waitForSelector('#hv:not([hidden])');
  await host.waitForTimeout(500);
  await host.click('[data-act=del-open][data-what=room]');
  check(/3 guests, 3 photos/.test(await host.textContent('.del-confirm')), 'the room confirmation lists what goes');
  await host.fill('#del-type', 'TEST'); await host.press('#del-type', 'Enter');
  await host.waitForSelector('#landing:not([hidden])', { timeout: 6000 });
  await host.waitForFunction(() => /Room TEST was deleted/.test(document.querySelector('#msg').textContent), null, { timeout: 2000 }).catch(() => {});
  check(/Room TEST was deleted/.test(await host.textContent('#msg')), 'the host lands on the start page and is told');
  await host.waitForTimeout(5000); // past a timer heartbeat from the other host screen
  check(!(await room(host, 'TEST')), 'nothing of room TEST is left in the database');
  check(await host.evaluate(() => localStorage.getItem('mp-host-TEST')) === null, 'this device forgets it hosted TEST');
  for (const [pg, n] of [[guest, 'guest phone'], [tv, 'TV'], [host2, 'second host screen']]) {
    check(await pg.evaluate(() => !location.search && !document.querySelector('#landing').hidden), n + ' leaves the deleted room for the start page');
  }
  await shot(guest, 'guest-after-room-deleted');
  await guest.close(); await tv.close(); await host2.close();

  // 4. start page: delete an old room by room code and host code
  await put(host, 'rooms/OLD1', { host: { pin: '123456' }, players: { a: { name: 'A' }, b: { name: 'Bot', bot: true } }, photos: { a: { url: PIC } }, night: { state: { mode: 'lobby' } } });
  await put(host, 'rooms/OLD2', { players: { a: { name: 'A' } } });
  await put(host, 'rooms/KEEP', { host: { pin: '654321' }, players: { a: { name: 'A' } } });
  check(await host.isHidden('details.del-old'), 'Delete an old room is hidden until the admin passcode is entered');
  await host.click('#adm-open'); await host.fill('#adm-pass', 'party admin'); await host.click('[data-adm=go]');
  await host.waitForSelector('details.del-old:visible');
  await host.click('details.del-old summary');
  await host.fill('#dr-code', 'old1'); await host.fill('#dr-pin', '000000'); await host.click('#dr-check');
  await host.waitForFunction(() => /does not match/.test(document.querySelector('#dr-msg').textContent));
  check(await host.isHidden('#dr-go'), 'a wrong host code is refused');
  await host.fill('#dr-code', 'NOPE'); await host.click('#dr-check');
  await host.waitForFunction(() => /No room NOPE/.test(document.querySelector('#dr-msg').textContent));
  check(true, 'an unknown room is refused');
  await host.fill('#dr-code', 'OLD1'); await host.fill('#dr-pin', '123456'); await host.click('#dr-check');
  await host.waitForSelector('#dr-go:not([hidden])');
  check(/1 guest, 1 bot, 1 photo, 0 games/.test(await host.textContent('#dr-msg')) && (await room(host, 'OLD1')), 'the right host code shows what is in the room, and deletes nothing yet');
  await shot(host, 'landing-delete-check');
  await host.click('#dr-go'); await host.waitForFunction(() => /is deleted/.test(document.querySelector('#dr-msg').textContent));
  check(!(await room(host, 'OLD1')) && (await room(host, 'KEEP')), 'Delete forever removes that room only');
  await host.fill('#dr-code', 'OLD2'); await host.click('#dr-check');
  await host.waitForSelector('#dr-go:not([hidden])');
  check(/no host code/.test(await host.textContent('#dr-msg')), 'an old room from before host codes needs no host code');
  await host.click('#dr-cancel');
  check(await room(host, 'OLD2'), 'Cancel deletes nothing');

  // 5. booth: delete one guest's photo, then remove a guest
  await put(host, 'rooms/BOO', { host: { pin: '111111' }, players: { a: { name: 'Ana', expected: true, addedAt: 1 }, b: { name: 'Ben', joinedAt: 2 } }, photos: { a: { url: PIC, kind: 'default' }, b: { url: PIC, kind: 'booth' } } });
  const booth = await ctx.newPage(); watch(booth, 'booth');
  await booth.goto('http://app.test/booth.html?room=BOO'); await booth.click('[data-tab=list]');
  await booth.waitForSelector('[data-act=del-photo][data-id=b]');
  let asked = '';
  booth.once('dialog', d => { asked = d.message(); d.dismiss(); });
  await booth.click('[data-act=del-photo][data-id=b]'); await booth.waitForTimeout(200);
  check(/Ben's photo/.test(asked) && (await room(booth, 'BOO')).photos.b, 'the booth asks before deleting a photo, and No keeps it');
  booth.once('dialog', d => d.accept());
  await booth.click('[data-act=del-photo][data-id=b]'); await booth.waitForTimeout(300);
  t = await room(booth, 'BOO');
  check(!t.photos.b && t.players.b, 'Delete photo removes the photo and keeps the guest');
  booth.once('dialog', d => d.accept());
  await booth.click('[data-act=remove][data-id=a]'); await booth.waitForTimeout(300);
  t = await room(booth, 'BOO');
  check(!t.players.a && !t.photos, 'Remove deletes the guest and their photo');

  check(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
