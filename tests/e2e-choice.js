// Browser run of the choice interludes against the in-memory Firebase stand-in. Needs Playwright.
// Run: node tests/e2e-choice.js   (OUT=dir keeps screenshots, TV=1180x820 runs the TV at iPad size)
// The host adds two interludes to the lineup (Share or Keep, then Double or Safe) ahead of Memory Poker.
// Share or Keep: narrated intro, phone picks and locks in, bots pick, it reveals once everyone is in,
// the TV reveal and the phone result, tickets in the shared ledger. Double or Safe: pays nothing at
// first, then settles when Memory Poker ends, is taken back when Memory Poker restarts, and settles again.
// Play again on an interlude replaces its tickets instead of adding to them.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const C = require('../games/choice.js');
const tvSize = () => { const m = (process.env.TV || '1600x900').split('x').map(Number); return { width: m[0], height: m[1] }; };
const ROOT = path.join(__dirname, '..'), OUT = process.env.OUT || os.tmpdir();
const fake = fs.readFileSync(path.join(__dirname, 'fake-firebase.js'), 'utf8');
const qr = `window.qrcode=function(){return{addData(){},make(){},createDataURL(){return 'data:image/gif;base64,R0lGODlhAQABAAAAACw='}}}`;
const fail = m => { console.error('FAIL: ' + m); process.exitCode = 1; };
const check = (ok, m) => { if (!ok) fail(m); else console.log('ok -', m); };
const nz = m => Object.fromEntries(Object.entries(m || {}).filter(([, v]) => v).sort());
const sum = m => Object.values(m || {}).reduce((a, x) => a + x, 0);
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
  await host.fill('#botn', process.env.BOTS || '7'); await host.click('[data-act=addbots]');
  await host.waitForTimeout(400);
  const tv = await ctx.newPage(); watch(tv, 'tv'); await tv.setViewportSize(tvSize());
  await tv.goto('http://app.test/index.html?room=TEST&tv=1');
  const ph = await ctx.newPage(); watch(ph, 'phone'); await ph.setViewportSize({ width: 390, height: 844 });
  await ph.addInitScript(() => { localStorage.removeItem('mp-host-TEST'); localStorage.setItem('mp-id', 'pjing'); });
  await ph.goto('http://app.test/index.html?room=TEST');
  await ph.fill('#nm', 'Jing'); await ph.click('#joinbtn'); await ph.waitForTimeout(300);

  const tree = () => host.evaluate(() => window.__fakeTree().rooms.TEST);
  const night = sel => host.click('#h-night ' + sel);
  const confirm = async sel => { await night(sel); await host.waitForTimeout(80); await night(sel); await host.waitForTimeout(600); };
  const shot = (pg, name) => pg.screenshot({ path: path.join(OUT, name) });

  // ---- lineup: two interludes ahead of the games, each with its own dilemma ----
  await host.click('[data-sub=lineup]');
  check(!(await host.$$eval('#add-game option', os => os.some(o => o.value === 'choice'))), 'interludes are not in the Add game list');
  const moveTop = async key => { for (let i = 0; i < 12; i++) { const bt = await host.$(`#sub-lineup [data-act=up][data-key="${key}"]:not([disabled])`); if (!bt) break; await bt.click(); await host.waitForTimeout(80); } };
  await host.click('#sub-lineup [data-act=add-choice]'); await host.waitForTimeout(200);
  await host.click('#sub-lineup [data-act=add-choice]'); await host.waitForTimeout(200);
  let t = await tree(), its = t.night.plan.items;
  const share = its[its.length - 2], dbl = its[its.length - 1];
  check(share.game === 'choice' && share.settings.dilemma === 'share' && share.title === 'Share or Keep', 'first interlude is Share or Keep');
  check(dbl.settings.dilemma === 'double' && dbl.title === 'Double or Safe', 'second interlude gets the next dilemma (Double or Safe)');
  await moveTop(dbl.key); await moveTop(share.key);
  t = await tree(); its = t.night.plan.items;
  check(its[0].key === share.key && its[1].key === dbl.key && its[2].game === 'memory-poker', 'lineup: Share or Keep, Double or Safe, Memory Poker…');
  check((await host.textContent('#sub-lineup')).includes('CHOICE'), 'lineup tags interludes CHOICE');
  // the dilemma select renames an interlude still named after its dilemma
  await host.click(`#sub-lineup details[data-key="${share.key}"] summary`);
  await host.waitForTimeout(300); // let the lineup settle after the moves before picking
  await host.selectOption(`#f-${share.key}-dilemma`, 'jackpot'); await host.waitForTimeout(200);
  check((await tree()).night.plan.items[0].title === 'Jackpot or Split', 'changing the dilemma renames the item');
  check(await host.isVisible(`#f-${share.key}-dilemma`), 'settings stay open after the change');
  await host.selectOption(`#f-${share.key}-dilemma`, 'share'); await host.waitForTimeout(200);
  check((await tree()).night.plan.items[0].title === 'Share or Keep', 'and back');
  await shot(host, 'choice-host-lineup.png');

  // ---- Share or Keep ----
  await host.click('[data-sub=run]');
  await night('[data-act=start-night]'); await host.waitForTimeout(500);
  t = await tree();
  check(t.night.state.key === share.key && t.night.state.phase === 'intro', 'the night opens on the interlude\'s narrated intro');
  await tv.waitForTimeout(400);
  check(/Share, or keep/.test(await tv.textContent('#tv-shell')) || /choice/i.test(await tv.textContent('#tv-shell')), 'TV plays the interlude intro');
  await tv.waitForTimeout(2500); await shot(tv, 'choice-tv-intro.png');
  check(!(await ph.isHidden('#pv-intro')) && /lock it in/i.test(await ph.textContent('#pv-intro')), 'phone shows the short how-to');
  await night('[data-act=intro-start]');
  await host.waitForSelector('#game-host [data-act=open]');
  await tv.waitForSelector('#tv-game .ci-tv-opts');
  await ph.waitForSelector('#game-player .ci-opt');
  await host.click('#game-host [data-act=open]');
  await ph.waitForSelector('#game-player [data-pick=share]');
  await tv.waitForSelector('#tv-game .ci-face.in'); // bots lock in at once
  await shot(tv, 'choice-tv-choose.png');
  check(await ph.isDisabled('#game-player [data-lock]'), 'Lock in waits for a pick');
  await ph.click('#game-player [data-pick=share]'); await ph.waitForTimeout(150);
  check((await ph.textContent('#game-player [data-lock]')).includes('Lock in Share'), 'phone: Lock in names the pick');
  await shot(ph, 'choice-phone-pick.png');
  await ph.click('#game-player [data-lock]');
  await ph.waitForSelector('#game-player .ci-locked');
  check((await ph.textContent('#game-player')).includes('Waiting for the others'), 'phone waits for the others after locking in');
  await shot(ph, 'choice-phone-locked.png');
  await shot(host, 'choice-host-panel.png');
  t = await tree();
  const run1 = t.night.state.run;
  check(t.games[run1].picks.pjing === 'share', 'the pick is saved');
  // everyone is in: the host reveals on its own
  await host.waitForFunction(r => { const g = window.__fakeTree().rooms.TEST.games[r]; return g && g.state && g.state.phase === 'reveal'; }, run1, { timeout: 5000 });
  await tv.waitForSelector('#tv-game .ci-reveal');
  await tv.waitForTimeout(500); await shot(tv, 'choice-tv-suspense.png');
  check(/choices are in/i.test(await tv.textContent('#tv-game')), 'TV builds tension before the split');
  await tv.waitForTimeout(3500); await shot(tv, 'choice-tv-reveal-mid.png');
  check(/Watch the TV/i.test(await ph.textContent('#game-player')), 'phone holds the result until the TV has revealed it');
  t = await tree();
  const g1 = t.games[run1], ids = Object.keys(g1.result.picks);
  const want = C.resolve('share', ids, g1.result.picks, C.cfg(share.settings), {}).pts;
  check(JSON.stringify(nz(t.night.scores.games[run1])) === JSON.stringify(nz(want)), 'Share or Keep tickets in the night ledger match the rules (' + sum(want) + ')');
  check(ids.length === +(process.env.BOTS || 7) + 1, 'every guest counted');
  await ph.waitForSelector('#game-player .ci-verdict', { timeout: 15000 });
  await tv.waitForSelector('#tv-game .ci-reveal.settled', { timeout: 15000 });
  await shot(tv, 'choice-tv-reveal.png'); await shot(ph, 'choice-phone-result.png');
  check((await ph.textContent('#game-player')).includes(g1.result.verdict), 'phone shows the verdict');
  check((await tv.$$('#tv-game .ci-col .ci-face')).length === ids.length, 'TV places every face in a column');
  const pay1 = sum(t.night.scores.games[run1]);
  await host.click('#game-host [data-act=finish]'); await host.waitForTimeout(600);
  check(/After the choice/.test(await tv.textContent('#tv-shell')), 'TV shows the overall standings after the choice');
  check((await ph.textContent('#pv-between')).includes('Choice complete'), 'phone: Choice complete');

  // ---- Double or Safe: nothing now, pays out after Memory Poker ----
  await night('[data-act=next]'); await host.waitForTimeout(500);
  await night('[data-act=intro-start]');
  await host.waitForSelector('#game-host [data-act=open]');
  check((await host.textContent('#game-host')).includes('Memory Poker'), 'host sees which game the bet is on');
  await host.click('#game-host [data-act=open]');
  await ph.waitForSelector('#game-player [data-pick=double]');
  await ph.click('#game-player [data-pick=double]'); await ph.waitForTimeout(150); await ph.click('#game-player [data-lock]');
  t = await tree(); const run2 = t.night.state.run;
  await host.waitForFunction(r => { const g = window.__fakeTree().rooms.TEST.games[r]; return g && g.state && g.state.phase === 'reveal'; }, run2, { timeout: 5000 });
  await host.waitForTimeout(400);
  t = await tree();
  const w = t.night.scores.runs[run2].wager;
  check(w && w.target === its[2].key && w.picks.pjing === 'double', 'the bet is recorded against Memory Poker');
  check(!sum(t.night.scores.games[run2]), 'Double or Safe pays nothing yet');
  await tv.waitForSelector('#tv-game .ci-reveal.settled', { timeout: 15000 }); await shot(tv, 'choice-tv-double.png');
  await ph.waitForSelector('#game-player .ci-verdict', { timeout: 15000 });
  check((await ph.textContent('#game-player')).includes('Pays out when Memory Poker ends'), 'phone says when the bet pays');
  await host.click('#game-host [data-act=finish]'); await host.waitForTimeout(400);
  await night('[data-act=next]'); await host.waitForTimeout(500);
  const pastIntro = async () => { await host.waitForSelector('#h-night [data-act=intro-start], #game-host [data-act=start]'); const bt = await host.$('#h-night [data-act=intro-start]'); if (bt) await bt.click(); };
  const playPoker = async () => {
    await pastIntro(); await host.waitForSelector('#game-host [data-act=start]');
    await host.click('#game-host [data-act=start]'); await host.waitForSelector('#game-host [data-act=skip]');
    await host.click('#game-host [data-act=skip]'); await host.waitForSelector('#game-host [data-act=end]'); await host.waitForTimeout(300);
    await host.click('#game-host [data-act=end]'); await host.waitForSelector('#game-host [data-act=finish]'); await host.waitForTimeout(200);
    await host.click('#game-host [data-act=finish]'); await host.waitForTimeout(700);
  };
  await playPoker();
  t = await tree();
  const mpRun = t.night.state.run, game = t.night.scores.games[mpRun] || {}, plIds = Object.keys(t.players);
  const have = {}; plIds.forEach(id => { have[id] = (t.night.scores.games[run1] || {})[id] || 0; have[id] += game[id] || 0; });
  const expect = nz(C.settleDouble(w, game, plIds, have));
  check(JSON.stringify(nz(t.night.scores.games[run2])) === JSON.stringify(expect), 'Double or Safe settled when Memory Poker ended: ' + JSON.stringify(expect));
  await tv.waitForTimeout(500);
  check(/Double or Safe paid out/.test(await tv.textContent('#tv-shell')), 'TV says the bet paid out');
  check((await ph.textContent('#pv-between')).includes('Double or Safe'), 'phone shows the bet\'s payout');
  await shot(ph, 'choice-phone-double-paid.png');
  // restart Memory Poker: the bet is taken back until it finishes again
  await confirm('[data-act=restart]');
  t = await tree();
  check(!sum(t.night.scores.games[run2]) && !t.night.scores.games[mpRun], 'restarting the game takes the bet\'s payout back');
  await playPoker();
  t = await tree();
  { const g2 = t.night.scores.games[t.night.state.run] || {}, hv = {}; plIds.forEach(id => { hv[id] = ((t.night.scores.games[run1] || {})[id] || 0) + (g2[id] || 0); });
    check(JSON.stringify(nz(t.night.scores.games[run2])) === JSON.stringify(nz(C.settleDouble(w, g2, plIds, hv))), 'the bet settles again on the replay'); }

  // ---- Play again on an interlude replaces its tickets ----
  const before = sum(t.night.scores.games[run1]);
  check(before === pay1, 'Share or Keep tickets still there');
  await night(`[data-act=jump][data-key="${share.key}"]`); await host.waitForTimeout(80); await night(`[data-act=jump][data-key="${share.key}"]`); await host.waitForTimeout(600);
  t = await tree();
  check(!t.night.scores.games[run1] && t.night.scores.replaced[run1] && t.night.state.key === share.key, 'Play again sets the earlier interlude tickets aside');

  // ---- the same item as Split or Steal: random pairs, the House partners an odd one out ----
  await host.click('[data-sub=lineup]'); await host.waitForTimeout(300);
  if (!(await host.isVisible(`#f-${share.key}-dilemma`))) { await host.click(`#sub-lineup details[data-key="${share.key}"] summary`); await host.waitForTimeout(300); }
  await host.selectOption(`#f-${share.key}-dilemma`, 'pair'); await host.waitForTimeout(300);
  await host.click('[data-sub=run]');
  await night('[data-act=intro-start]');
  await host.waitForSelector('#game-host [data-act=open]'); await host.click('#game-host [data-act=open]');
  await ph.waitForSelector('#game-player .ci-partner');
  check(/Your partner/.test(await ph.textContent('#game-player')), 'phone names the partner');
  await ph.click('#game-player [data-pick=steal]'); await ph.waitForTimeout(150); await ph.click('#game-player [data-lock]');
  await shot(ph, 'choice-phone-pair.png');
  t = await tree(); const run3 = t.night.state.run;
  await host.waitForFunction(r => { const g = window.__fakeTree().rooms.TEST.games[r]; return g && g.result; }, run3, { timeout: 5000 });
  t = await tree();
  const r3 = t.games[run3].result, pids = Object.keys(r3.picks);
  check(r3.pairs.length === Math.ceil(pids.length / 2) && r3.pairs.flat().filter(x => x !== 'house').sort().join() === pids.sort().join(), 'everyone is in exactly one pair');
  check(JSON.stringify(nz(t.night.scores.games[run3])) === JSON.stringify(nz(C.resolve('pair', pids, r3.picks, C.cfg({ dilemma: 'pair' }), { pairs: r3.pairs, house: r3.house }).pts)), 'Split or Steal tickets match the rules');
  await tv.waitForSelector('#tv-game .ci-reveal.settled', { timeout: 20000 }); await shot(tv, 'choice-tv-pairs.png');
  await ph.waitForSelector('#game-player .ci-verdict', { timeout: 15000 }); await shot(ph, 'choice-phone-pair-result.png');

  if (errs.length) fail('errors: ' + errs.join(' | '));
  console.log(process.exitCode ? 'FAILED' : 'PASSED', '- screenshots in', OUT);
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
