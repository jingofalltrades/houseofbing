// In-app narration recorder on narrator.html, against the in-memory Firebase stand-in with Chromium's fake microphone.
// Run: node tests/e2e-narration-rec.js   (OUT=dir keeps screenshots)
// Records a line from the list (level meter moves, take saved globally at narration/), records two lines in
// Record through, plays a take, sees a take go stale when its words change, deletes a take, and checks that a TV
// page (another room) picks the saved take over a repo file and skips a stale one.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..'), OUT = process.env.OUT || os.tmpdir();
const fake = fs.readFileSync(path.join(__dirname, 'fake-firebase.js'), 'utf8');
const ADMIN = (s => ({ salt: s, iter: 50, hash: require('../core/admin.js').derive('party admin', s, 50) }))('test-salt');
const qr = `window.qrcode=function(){return{addData(){},make(){},createDataURL(){return 'data:image/gif;base64,R0lGODlhAQABAAAAACw='}}}`;
const fail = m => { console.error('FAIL: ' + m); process.exitCode = 1; };
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 1000, height: 1000 }, permissions: ['microphone'] });
  await ctx.route('**/*', async r => {
    const u = r.request().url();
    if (u.includes('firebase-app-compat')) return r.fulfill({ body: fake, contentType: 'text/javascript' });
    if (u.includes('firebase-database-compat')) return r.fulfill({ body: '', contentType: 'text/javascript' });
    if (u.includes('qrcode')) return r.fulfill({ body: qr, contentType: 'text/javascript' });
    if (u.endsWith('/admin-config.js')) return r.fulfill({ body: 'window.HOB_ADMIN=' + JSON.stringify(ADMIN) + ';', contentType: 'text/javascript' });
    if (u.endsWith('audio/narration/memory-poker/cards.mp3')) return r.fulfill({ body: Buffer.alloc(64), contentType: 'audio/mpeg' });
    const m = u.match(/^http:\/\/localhost\/([^?]*)/);
    if (m) {
      const p = path.join(ROOT, m[1] || 'index.html');
      if (fs.existsSync(p) && fs.statSync(p).isFile()) return r.fulfill({ body: fs.readFileSync(p), contentType: p.endsWith('.js') ? 'text/javascript' : p.endsWith('.css') ? 'text/css' : 'text/html' });
      return r.fulfill({ status: 404, body: '' });
    }
    return r.abort();
  });
  await ctx.addInitScript(() => { try { localStorage.setItem('hob-narrator', JSON.stringify({ sound: 'files' })); } catch (e) { } });
  const errs = [];
  const watch = (pg, n) => { pg.on('pageerror', e => errs.push(n + ': ' + e.message)); pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(n + ' console: ' + m.text()); }); };
  const np = await ctx.newPage(); watch(np, 'narrator');
  await np.goto('http://localhost/narrator.html');
  await np.fill('#adm-pass', 'party admin'); await np.click('[data-adm=go]');
  await np.waitForSelector('.nl [data-rec]');
  const row = (g, i) => `.nl[data-g="${g}"][data-i="${i}"]`;
  const tree = () => np.evaluate(() => window.__fakeTree());

  // record from the list
  console.log('mime', await np.evaluate(() => HOBRecorder.pickType()));
  await np.click(row('memory-poker', 0) + ' [data-rec]');
  await np.waitForSelector(row('memory-poker', 0) + ' [data-stop]', { timeout: 5000 }).catch(async () => { throw new Error('no stop: ' + await np.textContent('#msg')); });
  await np.waitForTimeout(1500);
  const lvl = await np.$eval(row('memory-poker', 0) + ' .lvl i', e => parseFloat(e.style.width) || 0);
  if (!(lvl > 0)) fail('level meter did not move ' + lvl);
  await np.screenshot({ path: path.join(OUT, 'rec-list-recording.png') });
  await np.click(row('memory-poker', 0) + ' [data-stop]');
  await np.waitForSelector(row('memory-poker', 0) + ' .tag.rec >> text=RECORDED', { timeout: 5000 }).catch(() => fail('line not marked recorded'));
  let t = await tree();
  const ix = t.narration && t.narration.index && t.narration.index['memory-poker'] && t.narration.index['memory-poker'].open;
  if (!ix || !/Memory Poker/.test(ix.text) || !(ix.ms > 1000)) fail('index entry ' + JSON.stringify(ix));
  const clip = t.narration.clips['memory-poker'].open;
  if (!/^data:audio\/(webm|mp4|ogg)/.test(clip)) fail('clip ' + String(clip).slice(0, 40));

  // playing the line uses the take (blob URL)
  const played = await np.evaluate(async () => {
    const L = HOBNarrator.lines('memory-poker', HOB.games['memory-poker'].defaults, 0)[0];
    const s = await HOBNarrator.sourceFor('memory-poker', L); return s && s.kind + ' ' + s.url.slice(0, 5);
  });
  if (played !== 'take blob:') fail('source for recorded line ' + played);

  // record through: only lines that still need a take
  const total = await np.$$eval('.nl', l => l.length);
  await np.click('#rt-all');
  await np.waitForSelector('#tp:not([hidden])');
  const pos = await np.textContent('#tp-pos');
  if (pos !== 'Line 1 of ' + (total - 1)) fail('record through count ' + pos + ' of ' + total);
  for (let k = 0; k < 2; k++) {
    await np.keyboard.press('Space');
    await np.waitForSelector('#tp-rec.on');
    await np.waitForTimeout(1200);
    if (k === 0) await np.screenshot({ path: path.join(OUT, 'rec-through-recording.png') });
    await np.keyboard.press('Space');
    await np.waitForFunction(() => /Saved/.test(document.querySelector('#tp-status').textContent), null, { timeout: 5000 }).catch(() => fail('take ' + k + ' not saved'));
    if (k === 0) { await np.click('#tp-play'); await np.screenshot({ path: path.join(OUT, 'rec-through-saved.png') }); }
    await np.keyboard.press('ArrowRight');
  }
  if (await np.textContent('#tp-pos') !== 'Line 3 of ' + (total - 1)) fail('did not advance');
  await np.setViewportSize({ width: 390, height: 844 });
  await np.screenshot({ path: path.join(OUT, 'rec-through-phone.png') });
  await np.setViewportSize({ width: 1000, height: 1000 });
  await np.click('#tp-close');
  t = await tree();
  const n = Object.keys(t.narration.index['memory-poker']).length; if (n !== 3) fail('takes saved ' + n);

  // a take whose words changed: marked stale, and skipped for playback in favour of the repo file
  const np2 = await ctx.newPage(); watch(np2, 'narrator2');
  await np2.goto('http://localhost/narrator.html');
  await np2.evaluate(() => firebase.database().ref('narration/index/memory-poker/cards/text').set('Six cards will appear.'));
  await np.waitForTimeout(300); await np.reload();
  await np.waitForSelector(row('memory-poker', 2) + ' .tag.warn', { timeout: 5000 }).catch(() => fail('stale take not flagged'));
  if (!/Six cards/.test(await np.textContent(row('memory-poker', 2) + ' .was'))) fail('recorded words not shown');
  await np.screenshot({ path: path.join(OUT, 'rec-list.png'), fullPage: false });

  // a TV in another room uses the saved takes
  const tv = await ctx.newPage(); watch(tv, 'tv');
  await tv.goto('http://localhost/index.html?room=OTHR&tv=1'); await tv.waitForTimeout(500);
  const src = await tv.evaluate(async () => {
    const ls = HOBNarrator.lines('memory-poker', {}, 8), out = [];
    for (const i of [0, 1, 2, 3]) { const s = await HOBNarrator.sourceFor('memory-poker', ls[i]); out.push(s ? s.kind : 'none'); }
    return out.join(',');
  });
  if (src !== 'take,take,file,none') fail('tv sources ' + src);

  // delete a take
  await np.click(row('memory-poker', 1) + ' [data-del]'); await np.click(row('memory-poker', 1) + ' [data-del]');
  await np.waitForFunction(s => !document.querySelector(s + ' .tag.rec'), row('memory-poker', 1), { timeout: 5000 }).catch(() => fail('take not deleted'));
  t = await tree(); if (t.narration.clips['memory-poker'].premise) fail('clip left after delete');

  if (errs.length) fail(errs.join('\n'));
  await b.close();
  console.log(process.exitCode ? 'FAILED' : 'PASSED - screenshots in ' + OUT);
})();
