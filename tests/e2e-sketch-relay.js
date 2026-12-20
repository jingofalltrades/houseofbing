// Browser run of Sketch Relay with 15 guests (14 bots and a phone) against the in-memory Firebase stand-in.
// Run: node tests/e2e-sketch-relay.js   (OUT=dir keeps screenshots)
// Checks the default of two books per chain: 3 chains, 6 books (not 15), the phone draws or waits,
// the TV dims players with no book this step, playback runs 6 books, and the round scores.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const R = require('../games/sketch-relay.js');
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
  const host = await ctx.newPage(); watch(host, 'host');
  await host.goto('http://app.test/index.html?room=TEST&host=1');
  await host.click('[data-sub=players]');
  await host.fill('#botn', '14'); await host.click('[data-act=addbots]');
  await host.waitForTimeout(400);
  const tv = await ctx.newPage(); watch(tv, 'tv'); await tv.setViewportSize({ width: 1600, height: 900 });
  await tv.goto('http://app.test/index.html?room=TEST&tv=1');
  const ph = await ctx.newPage(); watch(ph, 'phone'); await ph.setViewportSize({ width: 390, height: 844 });
  await ph.addInitScript(() => { localStorage.removeItem('mp-host-TEST'); localStorage.setItem('mp-id', 'pjing'); });
  await ph.goto('http://app.test/index.html?room=TEST');
  await ph.fill('#nm', 'Jing'); await ph.click('#joinbtn'); await ph.waitForTimeout(300);
  const tree = () => host.evaluate(() => window.__fakeTree().rooms.TEST);
  const shot = (pg, name) => pg.screenshot({ path: path.join(OUT, name) });

  // Sketch Relay to the top of the lineup
  await host.click('[data-sub=lineup]');
  const keyOf = () => host.$$eval('#sub-lineup details[data-key]', ds => { const d = ds.find(x => !!x.querySelector('[id$="-books"]')); return d && d.dataset.key; });
  let key = await keyOf();
  if (!key) { await host.selectOption('#add-game', 'sketch-relay'); await host.click('#sub-lineup [data-act=add-game]'); await host.waitForTimeout(200); key = await keyOf(); }
  const item = { key };
  let t;
  for (let i = 0; i < 12; i++) { const bt = await host.$(`#sub-lineup [data-act=up][data-key="${item.key}"]:not([disabled])`); if (!bt) break; await bt.click(); await host.waitForTimeout(80); }
  check((await tree()).night.plan.items[0].game === 'sketch-relay', 'Sketch Relay is first in the lineup');
  await host.click(`#sub-lineup details[data-key="${item.key}"] summary`); await host.waitForTimeout(200);
  check(await host.isVisible(`#f-${item.key}-books`), 'Lineup has a Books per chain setting');

  await host.click('[data-sub=run]');
  await host.click('#h-night [data-act=start-night]'); await host.waitForTimeout(500);
  await host.click('#h-night [data-act=intro-start]');
  await host.waitForSelector('#game-host [data-act=start]');
  check(/6 books/.test(await host.textContent('#game-host')), 'host intro says about 6 books for 15 players');
  await host.click('#game-host [data-act=start]'); await host.waitForTimeout(600);
  t = await tree();
  const run = t.night.state.run, plan = t.games[run].plan;
  const chains = plan.chains.map(c => (c || []).filter(Boolean));
  check(plan.per === 2 && chains.length === 3, 'plan: 3 chains, 2 books per chain');
  check(Object.keys(plan.prompts).length === 6, 'only the 6 book owners get prompts');
  const total = R.maxSteps(chains, 2);
  for (let s = 0; s < total; s++) {
    await host.waitForFunction(([r, s]) => { const g = window.__fakeTree().rooms.TEST.games[r]; return g.state.phase === 'step' && g.state.step === s; }, [run, s]);
    await ph.waitForTimeout(300);
    const mine = R.bookFor(chains, 'pjing', s, 2), txt = await ph.textContent('#game-player');
    if (mine) check(s % 2 === 0 ? !!(await ph.$('#sr-pad')) : !!(await ph.$('#sr-in')), `step ${s + 1}: phone has its book (${s % 2 === 0 ? 'draw' : 'guess'})`);
    else check(/No book is with you|done for this round/.test(txt), `step ${s + 1}: phone waits with no book`);
    if (mine && s % 2 === 1) { await ph.fill('#sr-in', 'a cat'); await ph.click('[data-send]'); }
    const idle = await tv.$$eval('#tv-game .tv-names span.idle', a => a.length);
    check(idle === 15 - 6 || (idle < 15 - 6 && s >= 2), `step ${s + 1}: TV dims ${idle} players with no book`);
    if (s === 0) { await shot(tv, 'sr-tv-step.png'); await shot(ph, 'sr-phone-step.png'); }
    await host.click('#game-host [data-act=step-next]'); await host.waitForTimeout(300);
  }
  await tv.waitForSelector('#tv-game .tv-book');
  check(/Book 1 of 6/.test(await tv.textContent('#tv-game')), 'TV playback: Book 1 of 6');
  await shot(tv, 'sr-tv-book.png');
  for (let i = 0; i < 5; i++) { await host.click('#game-host [data-act=nextbook]'); await host.waitForTimeout(200); }
  check(/Book 6 of 6/.test(await tv.textContent('#tv-game')), 'TV playback reaches Book 6 of 6');
  await host.click('#game-host [data-act=score]');
  await host.waitForFunction(r => window.__fakeTree().rooms.TEST.games[r].state.phase === 'scored', run);
  t = await tree();
  check(Object.keys(t.night.scores.games[run] || {}).length >= 14, 'round tickets reach the night ledger');
  check(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
