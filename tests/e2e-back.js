// Browser run of the host's Back / Restart / Replay controls against the in-memory Firebase stand-in.
// Run: node tests/e2e-back.js
// Plays Memory Poker, moves on, steps back, replays it and checks that tickets are replaced (not doubled),
// that host adjustments survive, and that the TV and a phone follow along.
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
  const host = await ctx.newPage(); watch(host, 'host');
  await host.goto('http://app.test/index.html?room=TEST&host=1');
  await host.click('[data-sub=players]');
  await host.fill('#botn', '6'); await host.click('[data-act=addbots]');
  await host.waitForTimeout(400);
  const tv = await ctx.newPage(); watch(tv, 'tv'); await tv.setViewportSize({ width: 1600, height: 900 });
  await tv.goto('http://app.test/index.html?room=TEST&tv=1');
  const ph = await ctx.newPage(); watch(ph, 'phone'); await ph.setViewportSize({ width: 390, height: 844 });
  await ph.addInitScript(() => { localStorage.removeItem('mp-host-TEST'); localStorage.setItem('mp-id', 'pjing'); });
  await ph.goto('http://app.test/index.html?room=TEST');
  await ph.fill('#nm', 'Jing'); await ph.click('#joinbtn'); await ph.waitForTimeout(300);

  const tree = () => host.evaluate(() => window.__fakeTree().rooms.TEST.night);
  const sumGames = sc => { let t = 0; for (const r in (sc.games || {})) for (const id in sc.games[r]) t += sc.games[r][id]; return t; };
  const adjSum = sc => Object.values(sc.adj || {}).reduce((a, x) => a + x, 0);
  const night = sel => host.click('#h-night ' + sel);
  const confirm = async sel => { await night(sel); await host.waitForTimeout(80); await night(sel); await host.waitForTimeout(500); };
  // games open with a narrated intro first (tests/e2e-intro.js covers it); start the game past it
  const pastIntro = async () => {
    await host.waitForSelector('#h-night [data-act=intro-start], #game-host [data-act=start]');
    const b = await host.$('#h-night [data-act=intro-start]'); if (b) await b.click();
  };
  const playPoker = async rounds => {
    await pastIntro();
    await host.waitForSelector('#game-host [data-act=start]');
    for (let i = 0; i < rounds; i++) {
      await host.click('#game-host [data-act=start]'); await host.waitForSelector('#game-host [data-act=skip]');
      await host.click('#game-host [data-act=skip]'); await host.waitForSelector('#game-host [data-act=end]'); await host.waitForTimeout(300);
      await host.click('#game-host [data-act=end]'); await host.waitForSelector('#game-host [data-act=finish]'); await host.waitForTimeout(200);
    }
    await host.click('#game-host [data-act=finish]'); await host.waitForTimeout(500);
  };

  await host.click('[data-sub=run]');
  await night('[data-act=start-night]');
  const plan = (await tree()).plan.items, k1 = plan[0].key, k2 = plan[1].key;
  await playPoker(2);
  let n = await tree();
  const run1 = n.state.run, pay1 = sumGames(n.scores);
  check(n.state.phase === 'done' && n.state.key === k1 && pay1 > 0, 'Memory Poker finished and paid ' + pay1);
  check(n.scores.runs[run1].done === true && n.scores.runs[run1].key === k1, 'run is tagged with its lineup item and marked done');

  // host adjustment that must survive everything below
  await host.click('[data-sub=players]'); await host.click('#sub-players [data-act=adj][data-d="5"]'); await host.click('[data-sub=run]');
  await host.waitForTimeout(300);
  check(adjSum(await tree().then(x => x.scores)) === 5, 'host +5 adjustment recorded');

  // move on to the next game, then step back: Memory Poker results come back, tickets untouched
  await night('[data-act=next]'); await host.waitForTimeout(500);
  n = await tree(); check(n.state.key === k2 && ['intro', 'running'].includes(n.state.phase), 'moved on to ' + plan[1].title);
  await night('[data-act=back]'); await host.waitForTimeout(300);
  check((await host.textContent('#h-night [data-act=back]')).includes('Tap again'), 'first tap on Back only arms it');
  check(!!(await host.$('#h-night .confirm-note')), 'armed Back explains what happens');
  n = await tree(); check(n.state.key === k2, 'nothing changed before the second tap');
  await night('[data-act=back]'); await host.waitForTimeout(600);
  n = await tree();
  check(n.state.key === k1 && n.state.phase === 'done' && n.state.run === run1, 'Back shows Memory Poker results again (same run)');
  check(sumGames(n.scores) === pay1 && adjSum(n.scores) === 5, 'tickets unchanged after Back');
  check(!Object.values(n.scores.runs).some(r => r.key === k2), 'the abandoned ' + plan[1].title + ' attempt no longer counts');
  await tv.waitForTimeout(300);
  { const t = await tv.textContent('#tv-shell'); check(t.includes('Overall standings') && t.includes(plan[0].title + ' complete'), 'TV shows the Memory Poker results'); }
  check(!(await ph.isHidden('#pv-between')), 'phone shows the Memory Poker results');
  await host.screenshot({ path: path.join(OUT, 'back-host-armed-before.png') });

  // replay it: payout is replaced, not added
  await night('[data-act=restart]'); await host.waitForTimeout(100);
  await host.screenshot({ path: path.join(OUT, 'back-host-armed.png') });
  await night('[data-act=restart]'); await host.waitForTimeout(600);
  n = await tree();
  check(n.state.key === k1 && ['intro', 'running'].includes(n.state.phase) && n.state.run !== run1, 'Replay starts a new Memory Poker run');
  check(sumGames(n.scores) === 0 && adjSum(n.scores) === 5, 'old payout taken back, host adjustment kept');
  check(n.scores.replaced && n.scores.replaced[run1] && n.scores.replaced[run1].scores, 'old payout kept under replaced/');
  await playPoker(1);
  n = await tree(); const pay2 = sumGames(n.scores);
  check(pay2 > 0 && Object.keys(n.scores.games).length === 1, 'only the replay counts (' + pay2 + ')');

  // restart mid-game
  await night('[data-act=next]'); await host.waitForTimeout(500);
  await night('[data-act=back]'); await night('[data-act=back]'); await host.waitForTimeout(500);
  await confirm('[data-act=restart]'); // replay Memory Poker again
  await pastIntro();
  await host.click('#game-host [data-act=start]'); await host.waitForSelector('#game-host [data-act=skip]');
  await host.click('#game-host [data-act=skip]'); await host.waitForSelector('#game-host [data-act=end]'); await host.waitForTimeout(300);
  await host.click('#game-host [data-act=end]'); await host.waitForSelector('#game-host [data-act=finish]'); await host.waitForTimeout(300);
  n = await tree(); const midRun = n.state.run;
  check(sumGames(n.scores) > 0, 'mid-game payout so far ' + sumGames(n.scores));
  await confirm('[data-act=restart]');
  n = await tree();
  check(n.state.run !== midRun && sumGames(n.scores) === 0 && adjSum(n.scores) === 5, 'Restart mid-game clears this attempt only');

  // play-again from the lineup list asks first
  await playPoker(1);
  await night('[data-act=next]'); await host.waitForTimeout(500);
  const jump = `[data-act=jump][data-key="${k1}"]`;
  check((await host.textContent('#h-night ' + jump)).includes('Play again'), 'lineup says Play again for a finished game');
  await night(jump); await host.waitForTimeout(300);
  n = await tree(); check(n.state.key === k2, 'Play again needs a second tap');

  // walk to the end of the night and back
  for (let i = 0; i < 10 && (await tree()).state.mode !== 'end'; i++) { await night('[data-act=next]'); await host.waitForTimeout(400); }
  n = await tree(); check(n.state.mode === 'end', 'night ended');
  await confirm('[data-act=back]');
  n = await tree(); check(n.state.mode === 'play' && n.state.key === plan[plan.length - 1].key, 'Back from the end goes to the last item');
  await host.screenshot({ path: path.join(OUT, 'back-host-last.png') });
  if (errs.length) fail('errors: ' + errs.join(' | '));
  console.log(process.exitCode ? 'FAILED' : 'PASSED', '- screenshots in', OUT);
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
