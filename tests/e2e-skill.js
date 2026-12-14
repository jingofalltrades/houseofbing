// Browser run of the skill games (Sharpshooter, Quick Draw, Shape Shift) with one guest on a phone,
// bots and the TV: practice rounds pay nothing, the phone plays full screen without scrolling,
// taps score, every player gets tickets each round, the TV shows the live race, results and standings,
// and Quick Draw ends in a final on the TV. Needs Playwright. Run: node tests/e2e-skill.js (OUT=dir keeps screenshots)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..'), OUT = process.env.OUT || os.tmpdir();
const fake = fs.readFileSync(path.join(__dirname, 'fake-firebase.js'), 'utf8');
const qr = `window.qrcode=function(){return{addData(){},make(){},createDataURL(){return 'data:image/gif;base64,R0lGODlhAQABAAAAACw='}}}`;
const fail = m => { console.error('FAIL: ' + m); process.exitCode = 1; };
const BOTS = 5, N = BOTS + 1;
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
    if (/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u) && process.env.FONTS) return r.continue().catch(() => r.abort());
    return r.abort();
  });
  const errs = [];
  const watch = (pg, n) => { pg.on('pageerror', e => errs.push(n + ': ' + e.message)); pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(n + ' console: ' + m.text()); }); };
  const host = await ctx.newPage(); watch(host, 'host');
  await host.goto('http://app.test/index.html?room=TEST&host=1');
  await host.click('[data-sub=players]');
  await host.fill('#botn', String(BOTS)); await host.click('[data-act=addbots]');
  await host.waitForTimeout(500);
  const ph = await ctx.newPage(); watch(ph, 'phone'); await ph.setViewportSize({ width: 390, height: 844 });
  await ph.goto('http://app.test/index.html?room=TEST');
  await ph.evaluate(() => { localStorage.removeItem('mp-host-TEST'); localStorage.setItem('mp-id', 'pat'); });
  await ph.goto('http://app.test/index.html?room=TEST');
  await ph.waitForSelector('#nm'); await ph.fill('#nm', 'Pat'); await ph.click('#joinbtn');
  await ph.waitForSelector('.me-who');
  await host.evaluate(() => localStorage.setItem('mp-host-TEST', '1'));
  const tv = await ctx.newPage(); watch(tv, 'tv'); await tv.setViewportSize({ width: 1600, height: 900 });
  await tv.goto('http://app.test/index.html?room=TEST&tv=1');
  await tv.waitForSelector('.tv-guest');
  await tv.evaluate(() => { window.HOB.roundBeat = 1500; });
  const tree = () => host.evaluate(() => window.__fakeTree().rooms.TEST);
  const shot = (pg, name) => pg.screenshot({ path: path.join(OUT, 'skill-' + name + '.png') });
  // only the three skill games, short
  await host.evaluate(() => firebase.database().ref('rooms/TEST/night/plan').set({ items: [
    { key: 'ks', type: 'game', game: 'sharpshooter', enabled: true, title: 'Sharpshooter', settings: { rounds: 2, sec: 10, practiceSec: 5 } },
    { key: 'kq', type: 'game', game: 'quick-draw', enabled: true, title: 'Quick Draw', settings: { draws: 3, practiceDraws: 1, to: 2 } },
    { key: 'kh', type: 'game', game: 'shape-shift', enabled: true, title: 'Shape Shift', settings: { rounds: 1, sec: 12, practiceSec: 5 } }
  ] }));
  await host.waitForTimeout(300);
  await host.click('[data-sub=run]');
  await host.click('[data-act=start-night]');
  const act = async a => { await host.waitForSelector('#game-host [data-act=' + a + ']', { timeout: 20000 }); await host.click('#game-host [data-act=' + a + ']'); };
  const gameScores = async () => { const t = await tree(); const runs = (t.night.scores && t.night.scores.games) || {}; return runs[t.night.state.run] || {}; };
  const noScroll = async what => {
    const r = await ph.evaluate(() => { const o = document.querySelector('.sk-over'); const st = o && getComputedStyle(o); return { over: !!o, fixed: st && st.position, ta: st && st.touchAction, lock: document.documentElement.classList.contains('sk-lock'), scroll: document.scrollingElement.scrollHeight > innerHeight && getComputedStyle(document.documentElement).overflow !== 'hidden' }; });
    if (!r.over || r.fixed !== 'fixed' || r.ta !== 'none' || !r.lock || r.scroll) fail(what + ': play surface ' + JSON.stringify(r));
  };

  /* ---------- Sharpshooter ---------- */
  await host.waitForSelector('[data-act=intro-start]'); await host.click('[data-act=intro-start]');
  await tv.waitForSelector('#tv-game .tv-lede'); await shot(tv, 'sharp-tv-intro');
  await act('practice');
  await ph.waitForSelector('.sk-over .sk-count:not([hidden])'); await shot(ph, 'sharp-phone-count');
  await ph.waitForSelector('.sk-over .sk-t', { timeout: 8000 });
  await noScroll('Sharpshooter practice');
  const tapTargets = async (ms, missEvery) => {
    const end = Date.now() + ms; let n = 0, hits = 0;
    while (Date.now() < end) {
      const t = await ph.$('.sk-over .sk-t:not(.hit):not(.gone):not(.cake)');
      if (!t) { await ph.waitForTimeout(60); if (!(await ph.$('.sk-over'))) break; continue; }
      const bb = await t.boundingBox().catch(() => null); if (!bb) continue;
      n++;
      if (missEvery && n % missEvery === 0) await ph.mouse.click(Math.max(2, bb.x - 30), bb.y + bb.height + 40); // a miss
      else { await ph.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); hits++; }
      await ph.waitForTimeout(40);
    }
    return hits;
  };
  await tapTargets(2500, 0);
  await ph.waitForSelector('.sk-over', { state: 'detached', timeout: 12000 });
  await host.waitForSelector('#game-host [data-act=start]', { timeout: 15000 });
  let t = await tree();
  if (Object.keys((t.night.scores && t.night.scores.games) || {}).length) fail('practice paid tickets');
  await ph.waitForTimeout(500); await shot(ph, 'sharp-phone-practice');
  for (let r = 1; r <= 2; r++) {
    await act('start');
    await ph.waitForSelector('.sk-over .sk-t', { timeout: 8000 });
    await ph.waitForTimeout(300);
    if (r === 1) { await shot(ph, 'sharp-phone-play'); }
    const hits = await tapTargets(r === 1 ? 4000 : 3000, 4);
    if (r === 1) { await tv.waitForTimeout(300); await shot(tv, 'sharp-tv-race'); if (!(await tv.$$('#tv-game .sk-race li')).length) fail('no live race on the TV'); }
    await ph.waitForSelector('.sk-over', { state: 'detached', timeout: 15000 });
    await host.waitForSelector('#game-host [data-act=' + (r === 2 ? 'finish' : 'start') + ']', { timeout: 15000 });
    const res = (await tree()).games[(await tree()).night.state.run].result;
    const mine = res.stats.pat;
    if (!mine || mine.h < Math.min(hits, 3) || !(mine.m >= 1)) fail('Sharpshooter round ' + r + ': phone stats ' + JSON.stringify(mine) + ' after ' + hits + ' hits');
    const pts = res.pts; if (Object.keys(pts).length !== N || Object.values(pts).some(v => v < 1)) fail('Sharpshooter round ' + r + ' tickets ' + JSON.stringify(pts));
    console.log('Sharpshooter round', r, 'pat', JSON.stringify(mine), 'tickets', JSON.stringify(pts));
    await tv.waitForSelector('#tv-game .tv-round li'); if (r === 1) await shot(tv, 'sharp-tv-results');
    await tv.waitForSelector('#tv-game .tv-board', { timeout: 6000 }); if (r === 1) await shot(tv, 'sharp-tv-standings');
    await ph.waitForTimeout(400); if (r === 1) await ph.screenshot({ path: path.join(OUT, 'skill-sharp-phone-results.png'), fullPage: true });
  }
  const gs = await gameScores(); if (Object.keys(gs).length !== N) fail('Sharpshooter ledger ' + JSON.stringify(gs));
  await act('finish');
  await tv.waitForSelector('#tv-shell .tv-board'); await host.click('#h-night [data-act=next]');

  /* ---------- Quick Draw ---------- */
  await host.waitForSelector('[data-act=intro-start]'); await host.click('[data-act=intro-start]');
  // the phone taps 500 ms after BING in practice (so the screenshot catches it), 150 ms in the heat,, and taps on the first fake word it sees
  await ph.evaluate(() => {
    window.__qd = { fakes: 0, taps: 0, delay: 500 };
    setInterval(() => {
      const s = document.querySelector('.qd-stage'); if (!s) return;
      const w = s.querySelector('b').textContent;
      const tap = () => s.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
      if (/^BING!$/.test(w) && s.dataset.done !== s.parentNode.querySelector('.sk-draw').textContent) { s.dataset.done = s.parentNode.querySelector('.sk-draw').textContent; setTimeout(() => { tap(); window.__qd.taps++; }, window.__qd.delay); }
      else if (s.classList.contains('go') && w !== 'BING!' && !window.__qd.fakes) { window.__qd.fakes++; tap(); }
    }, 10);
  });
  await act('practice');
  await ph.waitForSelector('.sk-over .qd-stage', { timeout: 6000 }); await noScroll('Quick Draw');
  await shot(ph, 'qd-phone-ready');
  await ph.waitForSelector('.qd-stage.go', { timeout: 15000 }); await shot(ph, 'qd-phone-go'); await shot(tv, 'qd-tv-go');
  await host.waitForSelector('#game-host [data-act=start]', { timeout: 30000 });
  t = await tree(); const pr = t.games[t.night.state.run];
  console.log('Quick Draw practice pat', JSON.stringify(pr.result.taps.pat), 'fakes tapped', await ph.evaluate(() => window.__qd.fakes));
  if (Object.keys(pr.result.pts || {}).length) fail('Quick Draw practice paid');
  await ph.evaluate(() => { window.__qd.delay = 150; });
  await act('start');
  await ph.waitForSelector('.qd-stage.hit', { timeout: 20000 }); await shot(ph, 'qd-phone-hit');
  await tv.waitForSelector('#tv-game .tv-round li', { timeout: 15000 }); await shot(tv, 'qd-tv-fastest');
  await host.waitForSelector('#game-host [data-act=final]', { timeout: 40000 });
  t = await tree(); let qr2 = t.games[t.night.state.run].result;
  console.log('Quick Draw heat pat', JSON.stringify(qr2.taps.pat), 'time', qr2.times.pat, 'finalists', qr2.finalists);
  const valid = Object.values(qr2.taps.pat || {}).filter(v => typeof v.ms === 'number');
  if (!valid.length || valid.some(v => v.ms < 100 || v.ms > 600)) fail('phone reaction times ' + JSON.stringify(qr2.taps.pat));
  if (Object.keys(qr2.pts).length !== N || Object.values(qr2.pts).some(v => v < 1)) fail('Quick Draw heat tickets ' + JSON.stringify(qr2.pts));
  if (qr2.finalists.indexOf('pat') < 0) fail('the fastest phone is not in the final');
  await tv.waitForSelector('#tv-game .tv-board', { timeout: 6000 }); await shot(tv, 'qd-tv-heat-standings');
  await ph.waitForTimeout(300); await ph.screenshot({ path: path.join(OUT, 'skill-qd-phone-heat.png'), fullPage: true });
  await act('final');
  await tv.waitForSelector('#tv-game .qd-duel'); await tv.waitForTimeout(1500); await shot(tv, 'qd-tv-final-count');
  await tv.waitForSelector('#tv-game .qd-mid.flash', { timeout: 15000 }); await shot(tv, 'qd-tv-final-bing');
  await tv.waitForSelector('#tv-game .qd-mid b.sm', { timeout: 15000 }); await tv.waitForTimeout(300); await shot(tv, 'qd-tv-final-point');
  await host.waitForSelector('#game-host [data-act=finish]', { timeout: 60000 });
  await tv.waitForSelector('#tv-game .qd-champ', { timeout: 5000 }); await shot(tv, 'qd-tv-champ');
  t = await tree(); const ch = t.games[t.night.state.run].champ;
  console.log('Quick Draw final', ch.a, '-', ch.b, 'winner', ch.winner, 'bonus', JSON.stringify(ch.pts));
  if (Math.max(ch.a, ch.b) < 2 && Object.keys(ch.pts).length !== 2) fail('final did not finish');
  const qs = await gameScores(); if (Object.keys(qs).length !== N || qs[ch.winner] < 5) fail('Quick Draw ledger ' + JSON.stringify(qs));
  await act('finish');
  await tv.waitForSelector('#tv-shell .tv-board'); await host.click('#h-night [data-act=next]');

  /* ---------- Shape Shift ---------- */
  await host.waitForSelector('[data-act=intro-start]'); await host.click('[data-act=intro-start]');
  await tv.waitForSelector('#tv-game .sk-tvq'); await shot(tv, 'shape-tv-intro');
  await act('start');
  await ph.waitForSelector('.sk-over .sk-opt', { timeout: 8000 }); await noScroll('Shape Shift');
  await shot(ph, 'shape-phone-turned');
  // answer from the page's own puzzle: right twice, then one wrong
  let right = 0, wrong = 0;
  for (let i = 0; i < 4; i++) {
    await ph.waitForSelector('.sk-over .sk-opt:not(.right):not(.wrong)');
    const ans = await ph.evaluate(i => {
      const st = window.__fakeTree().rooms.TEST.games; const run = window.__fakeTree().rooms.TEST.night.state.run; const S = st[run].state;
      return window.HOB_SHAPES.puzzle(S.seed, i, S.kind).answer;
    }, i + wrong * 0);
    const pick = i === 2 ? (ans + 1) % 4 : ans; if (i === 2) wrong++; else right++;
    await ph.click('.sk-over .sk-opt[data-i="' + pick + '"]');
    if (i === 2) { await ph.waitForTimeout(150); await shot(ph, 'shape-phone-wrong'); await ph.waitForTimeout(1100); } else await ph.waitForTimeout(250);
  }
  await tv.waitForTimeout(500); await shot(tv, 'shape-tv-race');
  await ph.waitForSelector('.sk-over', { state: 'detached', timeout: 20000 });
  await host.waitForSelector('#game-host [data-act=finish]', { timeout: 15000 });
  t = await tree(); const sr = t.games[t.night.state.run].result;
  console.log('Shape Shift pat', JSON.stringify(sr.stats.pat), 'tickets', JSON.stringify(sr.pts));
  if (!sr.stats.pat || sr.stats.pat.h !== right || sr.stats.pat.m !== wrong) fail('Shape Shift phone stats ' + JSON.stringify(sr.stats.pat));
  if (Object.values(sr.pts).some(v => v < 1) || Object.keys(sr.pts).length !== N) fail('Shape Shift tickets');
  await tv.waitForSelector('#tv-game .tv-board', { timeout: 6000 }); await shot(tv, 'shape-tv-standings');

  // a stack puzzle on the phone, for the screenshots
  await act('start');
  await ph.waitForSelector('.sk-over .sk-opt', { timeout: 8000 });
  await ph.click('.sk-over .sk-opt[data-i="' + await ph.evaluate(() => { const T = window.__fakeTree().rooms.TEST; const S = T.games[T.night.state.run].state; return window.HOB_SHAPES.puzzle(S.seed, 0, S.kind).answer; }) + '"]');
  await ph.waitForTimeout(400); await shot(ph, 'shape-phone-stack');
  await ph.waitForSelector('.sk-over', { state: 'detached', timeout: 20000 });

  if (errs.length) fail('errors: ' + errs.join(' | '));
  console.log(process.exitCode ? 'FAILED' : 'PASSED', '- screenshots in', OUT);
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
