// Browser run of "Your rooms" on the start page (core/rooms.js): rooms hosted and joined are listed on the
// device, signing in with Google (a stand-in here) keeps them at users/{uid}/rooms so another device shows them,
// Host / Open / Delete / Remove work, and rooms that are gone (deleted, or a code reused) leave the list.
// Devices are simulated in one browser context by clearing everything but the fake database between them.
// Run: node tests/e2e-my-rooms.js (about 20 seconds). SHOTS=dir saves screenshots.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const fake = fs.readFileSync(path.join(__dirname, 'fake-firebase.js'), 'utf8');
const qr = `window.qrcode=function(){return{addData(){},make(){},createDataURL(){return 'data:image/gif;base64,R0lGODlhAQABAAAAACw='}}}`;
const fail = m => { console.error('FAIL: ' + m); process.exitCode = 1; };
const check = (ok, m) => { if (!ok) fail(m); else console.log('ok -', m); };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 430, height: 900 } });
  await ctx.route('**/*', async r => {
    const u = r.request().url();
    if (u.includes('firebase-app-compat')) return r.fulfill({ body: fake, contentType: 'text/javascript' });
    if (/firebase-(database|auth)-compat/.test(u)) return r.fulfill({ body: '', contentType: 'text/javascript' });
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
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()); });
  const tree = () => pg.evaluate(() => window.__fakeTree());
  const shot = async n => { if (process.env.SHOTS) await pg.screenshot({ path: path.join(process.env.SHOTS, n + '.png'), fullPage: true }); };
  const landing = async () => { await pg.goto('http://app.test/index.html'); await pg.waitForSelector('#landing:not([hidden])'); await pg.waitForTimeout(250); };
  const rowText = c => pg.evaluate(c => { const r = document.querySelector('#my-rooms [data-code="' + c + '"]'); return r ? r.textContent : null; }, c);
  // a new device: everything but the shared fake database is gone; optionally already signed in
  const newDevice = async user => {
    await pg.evaluate(u => {
      const keep = localStorage.getItem('__fakeRtdb'); localStorage.clear(); sessionStorage.clear();
      localStorage.setItem('__fakeRtdb', keep); if (u) localStorage.setItem('__fakeUser', JSON.stringify(u));
    }, user || null);
  };
  const HOSTU = { uid: 'u-host', displayName: 'Jing', email: 'jing@example.com' };
  const ANAU = { uid: 'u-ana', displayName: 'Ana', email: 'ana@example.com' };

  // 1. host device: create a room, then the start page lists it
  await landing();
  check(/Rooms you host or join show up here/.test(await pg.textContent('#my-rooms')), 'an empty list says what it is for');
  check(await pg.isVisible('[data-mr=signin]'), 'Sign in with Google is offered');
  check(!(await pg.isVisible('.del-old')), 'visitors see Your rooms, not the admin-only Delete an old room');
  await pg.click('#host-new');
  await pg.waitForFunction(() => { const r = (window.__fakeTree().rooms || {}); const c = new URLSearchParams(location.search).get('room'); return c && r[c] && r[c].host && r[c].host.pin; });
  const CODE = await pg.evaluate(() => new URLSearchParams(location.search).get('room'));
  const PIN = (await tree()).rooms[CODE].host.pin;
  await landing();
  check(/Hosted/.test(await rowText(CODE) || '') && await pg.$('[data-code="' + CODE + '"] [data-mr=host]'), 'the new room is listed as hosted, with Host');
  check(!(await tree()).users, 'nothing is written to an account before signing in');
  await pg.evaluate(u => { window.__fakeAuthUser = u; }, HOSTU);
  await pg.click('[data-mr=signin]');
  await pg.waitForFunction(() => /Signed in as Jing/.test(document.querySelector('#my-rooms').textContent));
  await pg.waitForTimeout(200);
  let t = await tree();
  check(t.users && t.users['u-host'].rooms[CODE].host === String(PIN), 'signing in copies the hosted room, with its host code, to the account');
  await shot('my-rooms-host');

  // 2. a guest's phone: joins with no account, then the start page lists the room it played in
  await newDevice();
  await pg.goto('http://app.test/index.html?room=' + CODE); await pg.waitForSelector('#nm');
  await pg.fill('#nm', 'Ana'); await pg.click('#joinbtn');
  await pg.waitForFunction(() => /Ana/.test(document.querySelector('#pv-head').textContent));
  const PID = await pg.evaluate(() => localStorage.getItem('mp-id'));
  await landing();
  let txt = await rowText(CODE) || '';
  check(/Played as Ana/.test(txt) && !/Hosted/.test(txt), 'the guest phone lists the room as played, not hosted');
  check(await pg.$('[data-code="' + CODE + '"] [data-mr=open]') && !(await pg.$('[data-code="' + CODE + '"] [data-mr=host]')) && !(await pg.$('[data-code="' + CODE + '"] [data-mr=del]')), 'a guest gets Open and Remove, not Host or Delete');
  await pg.evaluate(u => { window.__fakeAuthUser = u; }, ANAU);
  await pg.click('[data-mr=signin]');
  await pg.waitForFunction(() => /Signed in as Ana/.test(document.querySelector('#my-rooms').textContent));
  await pg.waitForTimeout(200);
  t = await tree();
  check(t.users['u-ana'].rooms[CODE].pid === PID && t.users['u-ana'].rooms[CODE].name === 'Ana' && !t.users['u-ana'].rooms[CODE].host, 'the guest account keeps the player id and name, no host code');

  // 3. Ana on a new phone, signed in: the room is there and opens as Ana
  await newDevice(ANAU);
  await landing();
  check(/Played as Ana/.test(await rowText(CODE) || ''), 'a new device signed in as the guest shows the room');
  await pg.click('[data-code="' + CODE + '"] [data-mr=open]');
  await pg.waitForFunction(() => /Ana/.test((document.querySelector('#pv-head') || {}).textContent || ''));
  check(await pg.evaluate(p => localStorage.getItem('mp-id') !== p && sessionStorage.getItem('hob-me-' + new URLSearchParams(location.search).get('room')) === p, PID), 'Open plays as the remembered player in this tab only');
  check(!(await pg.$('#nm')), 'no second Ana is made');

  // 4. the host on a new device, signed in: Host opens the host screen, Delete removes the room
  await newDevice(HOSTU);
  await landing();
  check(/Hosted/.test(await rowText(CODE) || ''), 'a new device signed in as the host shows the hosted room');
  await pg.click('[data-code="' + CODE + '"] [data-mr=host]');
  await pg.waitForSelector('#hv:not([hidden])');
  check(true, 'Host opens the host screen with no host code typed');
  await landing();
  await pg.click('[data-code="' + CODE + '"] [data-mr=del]');
  check(/cannot be undone/.test(await rowText(CODE)), 'Delete asks first');
  await pg.click('[data-mr=del-no]');
  check((await tree()).rooms[CODE], 'Cancel deletes nothing');
  await pg.click('[data-code="' + CODE + '"] [data-mr=del]');
  await shot('my-rooms-delete');
  await pg.click('[data-mr=del-go]');
  await pg.waitForFunction(c => new RegExp('Room ' + c + ' is deleted').test(document.querySelector('#mr-msg').textContent), CODE);
  await pg.waitForTimeout(200);
  t = await tree();
  check(!(t.rooms || {})[CODE], 'Delete removes the room from the database');
  check(!(((t.users || {})['u-host'] || {}).rooms || {})[CODE] && !(await rowText(CODE)), 'and from the host account and the list');

  // 5. Ana again: the deleted room leaves her list and her account
  await newDevice(ANAU);
  await landing();
  await pg.waitForFunction(c => /no longer exists/.test(document.querySelector('#mr-msg').textContent), CODE);
  await pg.waitForTimeout(200);
  check(!(await rowText(CODE)) && !((((await tree()).users || {})['u-ana'] || {}).rooms || {})[CODE], 'a deleted room leaves the guest list and account');

  // 6. a room code reused by a new room after a delete, and a room this device hosted before the list existed
  await newDevice();
  await pg.evaluate(() => {
    firebase.database().ref('rooms/ZZZZ').set({ host: { pin: '111111' }, players: { a: { name: 'Someone' } } });
    firebase.database().ref('rooms/OLDX').set({ host: { pin: '333333' }, players: { a: { name: 'A' } } });
    localStorage.setItem('hob-rooms', JSON.stringify({ ZZZZ: { code: 'ZZZZ', host: '222222', at: 5 } }));
    localStorage.setItem('mp-host-OLDX', '1');
  });
  await landing();
  await pg.waitForTimeout(300);
  check(!(await rowText('ZZZZ')) && (await tree()).rooms.ZZZZ, 'a reused room code leaves the list and the new room is untouched');
  check(/Hosted/.test(await rowText('OLDX') || ''), 'a room this device hosted before the list existed is listed');
  check(await pg.evaluate(() => JSON.parse(localStorage.getItem('hob-rooms')).OLDX.host) === '333333', 'and its host code is filled in');
  await pg.click('[data-code=OLDX] [data-mr=drop]').catch(() => {});
  check(await pg.$('[data-code=OLDX] [data-mr=drop]') === null, 'a hosted room has no Remove (it has Delete)');

  // 7. sign out keeps this device's rooms
  await pg.evaluate(u => { window.__fakeAuthUser = u; }, ANAU);
  await pg.click('[data-mr=signin]');
  await pg.waitForFunction(() => /Signed in/.test(document.querySelector('#my-rooms').textContent));
  await pg.click('[data-mr=signout]');
  await pg.waitForFunction(() => /Signed out/.test(document.querySelector('#mr-msg').textContent));
  check(/Hosted/.test(await rowText('OLDX') || ''), 'signing out keeps the rooms from this device');

  check(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
