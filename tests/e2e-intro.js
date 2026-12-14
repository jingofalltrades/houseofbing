// Browser run of the narrated game intros against the in-memory Firebase stand-in. Needs Playwright.
// Run: node tests/e2e-intro.js   (OUT=dir to keep screenshots)
// Host starts the night; the TV plays Memory Poker's animated explainer (one line has a recording, the rest are text),
// the phone shows the short how-to card, the TV asks for a tap for sound, host and TV keys step through slides,
// host replays from a line and starts the game. A game with the
// intro switched off starts straight away. narrator.html lists the lines and finds the recording.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
// TV=WIDTHxHEIGHT runs the TV at another size, e.g. TV=1180x820 for an iPad held sideways
const tvSize = () => { const m = (process.env.TV || '1600x900').split('x').map(Number); return { width: m[0], height: m[1] }; };
const ROOT = path.join(__dirname, '..'), OUT = process.env.OUT || os.tmpdir();
const ADMIN = (s => ({ salt: s, iter: 50, hash: require('../core/admin.js').derive('party admin', s, 50) }))('test-salt'); // test passcode: 'party admin'
const fake = fs.readFileSync(path.join(__dirname, 'fake-firebase.js'), 'utf8');
const qr = `window.qrcode=function(){return{addData(){},make(){},createDataURL(){return 'data:image/gif;base64,R0lGODlhAQABAAAAACw='}}}`;
const fail = m => { console.error('FAIL: ' + m); process.exitCode = 1; };
// one second of silence as a WAV: stands in for a recording of memory-poker/open
function wav(sec) {
  const rate = 8000, n = rate * sec, b = Buffer.alloc(44 + n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); b.fill(128, 44);
  return b;
}
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 });
  let audioGets = 0;
  await ctx.route('**/*', async r => {
    const u = r.request().url();
    if (u.includes('firebase-app-compat')) return r.fulfill({ body: fake, contentType: 'text/javascript' });
    if (u.includes('firebase-database-compat')) return r.fulfill({ body: '', contentType: 'text/javascript' });
    if (u.endsWith('/admin-config.js')) return r.fulfill({ body: 'window.HOB_ADMIN=' + JSON.stringify(ADMIN) + ';', contentType: 'text/javascript' });
    if (u.includes('qrcode')) return r.fulfill({ body: qr, contentType: 'text/javascript' });
    if (u.endsWith('audio/narration/memory-poker/open.wav')) { if (r.request().method() === 'GET') audioGets++; return r.fulfill({ body: wav(1), contentType: 'audio/wav' }); }
    const m = u.match(/^http:\/\/app\.test\/([^?]*)/);
    if (m) {
      const p = path.join(ROOT, m[1] || 'index.html');
      if (fs.existsSync(p) && fs.statSync(p).isFile()) return r.fulfill({ body: fs.readFileSync(p), contentType: p.endsWith('.js') ? 'text/javascript' : p.endsWith('.css') ? 'text/css' : 'text/html' });
      return r.fulfill({ status: 404, body: '' });
    }
    return r.abort();
  });
  // recordings first, otherwise text on a reading timer (headless Chromium has no speech voices)
  await ctx.addInitScript(() => { try { localStorage.setItem('hob-narrator', JSON.stringify({ sound: 'files' })); } catch (e) { } });
  const errs = [];
  const watch = (pg, n) => { pg.on('pageerror', e => errs.push(n + ': ' + e.message)); pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(n + ' console: ' + m.text()); }); };

  const host = await ctx.newPage(); watch(host, 'host');
  await host.goto('http://app.test/index.html?room=INTR&host=1');
  await host.click('[data-sub=players]'); await host.fill('#botn', '6'); await host.click('[data-act=addbots]'); await host.waitForTimeout(300);

  const phone = await ctx.newPage(); watch(phone, 'phone'); await phone.setViewportSize({ width: 390, height: 844 });
  await phone.goto('http://app.test/index.html?room=INTR');
  await phone.evaluate(() => { localStorage.setItem('mp-id', 'pphone'); localStorage.setItem('mp-name', 'Jing'); localStorage.removeItem('mp-host-INTR'); });
  await phone.reload(); await phone.fill('#nm', 'Jing'); await phone.click('#joinbtn'); await phone.waitForSelector('#pv-lobby:not([hidden])');

  const tvp = await ctx.newPage(); watch(tvp, 'tv'); await tvp.setViewportSize(tvSize());
  await tvp.goto('http://app.test/index.html?room=INTR&tv=1');

  // the House Spy item gets its intro switched off in the Lineup tab
  await host.click('[data-sub=lineup]'); await host.waitForSelector('[data-act=toggle-intro]');
  const boxes = await host.$$('[data-act=toggle-intro]');
  const nGames = await host.evaluate(() => Object.keys(window.HOB.games).filter(id => !window.HOB.games[id].interlude).length);
  if (boxes.length !== nGames) fail('intro checkboxes ' + boxes.length + ' of ' + nGames);
  await boxes[1].uncheck(); await host.waitForTimeout(200);

  await host.click('[data-sub=run]');
  await host.click('[data-act=start-night]');
  await host.waitForSelector('[data-act=intro-start]');
  await tvp.waitForSelector('.nar .nar-big');
  // sound: the TV asks for a tap until it has been touched; the tap clears the prompt and replays the slide
  if (!(await tvp.isVisible('.nar-unmute'))) fail('no tap-for-sound prompt before the TV was touched ' + await tvp.evaluate(() => JSON.stringify([HOBNarrator.isBlocked(), navigator.userActivation.hasBeenActive, HOBNarrator.prefs()])));
  const k0 = await tvp.getAttribute('.nar', 'data-k');
  await tvp.click('.nar-unmute');
  await tvp.waitForSelector('.nar-unmute', { state: 'detached', timeout: 3000 }).catch(() => fail('sound prompt stayed after a tap'));
  if (await tvp.getAttribute('.nar', 'data-k') === k0) fail('tap did not replay the slide');
  const big = await tvp.textContent('.nar-big'); if (!/Memory Poker/.test(big)) fail('tv title ' + big);
  await tvp.waitForSelector('.nar-line[data-i="1"]', { timeout: 6000 }).catch(() => fail('tv did not move past the recorded line'));
  if (audioGets < 1) fail('recording was not played');
  const pips = (await tvp.$$('.nar-pips i')).length; if (pips !== 10) fail('pips ' + pips);
  if (await tvp.isVisible('#tv-game')) fail('game showing during intro');

  // phone: short version with steps and the scoring table from settings
  await phone.waitForSelector('#pv-intro:not([hidden]) .nar-phone');
  const steps = (await phone.$$('#pv-intro ol li')).length; if (steps !== 3) fail('phone steps ' + steps);
  const ptxt = await phone.textContent('#pv-intro'); if (!/One pair\s*\+2/.test(ptxt) || !/Straight flush\s*\+20/.test(ptxt)) fail('phone score table ' + ptxt);
  await phone.screenshot({ path: path.join(OUT, 'intro-phone.png') });

  // host: replay from the scoring line, then from the last line
  const hostLines = await host.$$eval('.nar-lines li span', s => s.map(x => x.textContent));
  const hi = hostLines.findIndex(t => /A pair pays two tickets/.test(t)); if (hi < 0) fail('host line list ' + hostLines.join(' | '));
  await host.click('.nar-lines summary');
  await host.click('[data-act=intro-from][data-i="2"]');
  await tvp.waitForSelector('.xp-scene[data-scene=deal] .xc.deal'); await tvp.waitForTimeout(1200);
  if ((await tvp.$$('.xp-scene .xp-grid .xc')).length !== 8) fail('deal scene cards');
  await tvp.screenshot({ path: path.join(OUT, 'intro-tv-steps.png') });
  await host.click('[data-act=intro-from][data-i="' + hi + '"]');
  await tvp.waitForSelector('.xp-scene[data-scene=hands]'); await tvp.waitForTimeout(1200);
  const rung = await tvp.$$eval('.xp-rung.hot', r => r.map(x => x.textContent)); if (rung.length !== 3 || !/One pair\+2/.test(rung.join('|'))) fail('hands scene ' + rung);
  await tvp.screenshot({ path: path.join(OUT, 'intro-tv-score.png') });
  await host.click('[data-act=intro-from][data-i="0"]'); await tvp.waitForSelector('.nar-big'); await tvp.waitForTimeout(900);
  await tvp.screenshot({ path: path.join(OUT, 'intro-tv-title.png') });
  // slide controls: host buttons move relative to the TV's slide; the old picture swipes out
  await host.click('[data-act=intro-from][data-i="3"]'); await tvp.waitForSelector('.nar[data-line="3"]');
  await host.click('[data-act=intro-step][data-step="1"]'); await tvp.waitForSelector('.nar[data-line="4"]').catch(() => fail('host next'));
  if (!(await tvp.$('.nar.xp-swap .xp-leaving'))) fail('no swipe out on next');
  await host.click('[data-act=intro-step][data-step="-1"]'); await tvp.waitForSelector('.nar[data-line="3"]').catch(() => fail('host previous'));
  const k1 = await tvp.getAttribute('.nar', 'data-k');
  await host.click('[data-act=intro-step][data-step="0"]'); await tvp.waitForTimeout(400);
  if (await tvp.getAttribute('.nar', 'data-k') === k1 || await tvp.getAttribute('.nar', 'data-line') !== '3') fail('host replay slide');
  await tvp.keyboard.press('ArrowRight'); await tvp.waitForSelector('.nar[data-line="4"]').catch(() => fail('TV right arrow'));
  await tvp.keyboard.press('ArrowLeft'); await tvp.waitForSelector('.nar[data-line="3"]').catch(() => fail('TV left arrow'));
  await host.keyboard.press('ArrowRight'); await tvp.waitForSelector('.nar[data-line="4"]').catch(() => fail('host right arrow'));
  await host.click('[data-act=intro-step][data-step="end"]'); await tvp.waitForSelector('.nar-wait').catch(() => fail('skip to summary'));
  await host.click('[data-act=intro-from][data-i="9"]');
  await tvp.waitForSelector('.nar-wait', { timeout: 8000 }).catch(() => fail('intro did not reach its end card'));
  await tvp.waitForTimeout(900);
  await tvp.screenshot({ path: path.join(OUT, 'intro-tv-end.png') });
  await host.screenshot({ path: path.join(OUT, 'intro-host.png') });

  // start the game: the TV and phone leave the intro
  await host.click('[data-act=intro-start]');
  await tvp.waitForSelector('#tv-game:not([hidden])');
  await phone.waitForSelector('#game-player:not([hidden])');
  await host.waitForSelector('[data-act=start]');

  // restarting the game plays its intro again; Start the game skips it
  await host.click('#h-night [data-act=restart]'); await host.waitForTimeout(100); await host.click('#h-night [data-act=restart]');
  await host.waitForSelector('[data-act=intro-start]');
  await tvp.waitForSelector('.nar .nar-big'); if (!(await tvp.isVisible('.nar'))) fail('no intro after restart');
  await host.click('[data-act=intro-start]'); await host.waitForSelector('[data-act=start]');
  await tvp.waitForSelector('#tv-game:not([hidden])');

  // next game has its intro off, so it starts at once
  await host.click('[data-act=next]');
  await host.waitForSelector('#h-night .lab >> text=House Spy · in progress');
  await tvp.waitForTimeout(500); if (await tvp.isVisible('.nar')) fail('intro shown for a game with it switched off: ' + await host.evaluate(() => localStorage.getItem('__fakeRtdb').match(/"night":.{0,900}/)[0]));

  // narrator page: lines, paths, recording found
  const np = await ctx.newPage(); watch(np, 'narrator');
  await np.goto('http://app.test/narrator.html?room=INTR');
  await np.fill('#adm-pass', 'party admin'); await np.click('[data-adm=go]');
  await np.waitForSelector('.nl .tag.rec');
  const rec = await np.$$eval('.nl', ls => ls.filter(l => l.querySelector('.tag.rec')).map(l => l.querySelector('code').textContent));
  if (rec.length !== 1 || !/memory-poker\/open\.wav/.test(rec[0])) fail('recordings found ' + rec);
  const nl = (await np.$$('.nl')).length; if (nl < 40) fail('narrator lines ' + nl);
  await np.setViewportSize({ width: 900, height: 1200 });
  await np.screenshot({ path: path.join(OUT, 'narrator-page.png') });

  if (errs.length) fail(errs.join('\n'));
  await b.close();
  console.log(process.exitCode ? 'FAILED' : 'PASSED - screenshots in ' + OUT);
})();
