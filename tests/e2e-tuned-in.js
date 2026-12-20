// Browser run of Tuned In against the in-memory Firebase stand-in. Needs Playwright.
// Run: node tests/e2e-tuned-in.js   (OUT=dir keeps screenshots)
// Three phones (Jing and Max picked as the birthday people) and three bots. Round 1: the psychic's
// phone shows the target and takes a clue (numbers refused), guessers drag the dial, the TV shows no
// target until the reveal, then every guess and the tickets, which reach the ledger. Round 2 is a
// birthday spectrum: a birthday person is the psychic, the host skips them and the other one takes over.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..'), OUT = process.env.OUT || os.tmpdir();
const fake = fs.readFileSync(path.join(__dirname, 'fake-firebase.js'), 'utf8');
const qr = `window.qrcode=function(){return{addData(){},make(){},createDataURL(){return 'data:image/gif;base64,R0lGODlhAQABAAAAACw='}}}`;
const T = require('../games/tuned-in.js');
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
  await host.fill('#botn', '3'); await host.click('[data-act=addbots]');
  await host.evaluate(() => firebase.database().ref('rooms/TEST/players/gmax').set({ name: 'Max', expected: true, addedAt: 1 }));
  await host.waitForTimeout(400);
  const tv = await ctx.newPage(); watch(tv, 'tv'); await tv.setViewportSize({ width: 1600, height: 900 });
  await tv.goto('http://app.test/index.html?room=TEST&tv=1');
  const phone = async (id, join) => {
    const pg = await ctx.newPage(); watch(pg, id); await pg.setViewportSize({ width: 390, height: 844 });
    // first load only: a claimed guest-list name reloads the page with the claimed id
    await pg.addInitScript(i => { if (sessionStorage.getItem('e2e-init')) return; sessionStorage.setItem('e2e-init', '1'); localStorage.removeItem('mp-host-TEST'); localStorage.setItem('mp-id', i); }, id);
    await pg.goto('http://app.test/index.html?room=TEST'); await pg.waitForTimeout(800); await join(pg); await pg.waitForTimeout(300); return pg;
  };
  const typeName = n => async pg => { if (!(await pg.isVisible('#nm'))) await pg.click('#join-more'); await pg.fill('#nm', n); await pg.click('#joinbtn'); };
  const phones = {
    pjing: await phone('pjing', typeName('Jing')),
    gmax: await phone('pmaxphone', async pg => { await pg.waitForSelector('[data-claim=gmax]'); await pg.click('[data-claim=gmax]'); await pg.waitForTimeout(600); }),
    pana: await phone('pana', typeName('Ana'))
  };
  const tree = () => host.evaluate(() => window.__fakeTree().rooms.TEST);
  const shot = (pg, name) => pg.screenshot({ path: path.join(OUT, name) });

  // ---- lineup: Tuned In first, no intro, Jing and Max as the birthday people, 3 rounds with 1 birthday round ----
  await host.click('[data-sub=lineup]');
  await host.selectOption('#add-game', 'tuned-in'); await host.click('#sub-lineup [data-act=add-game]'); await host.waitForTimeout(200);
  let t = await tree(); let its = t.night.plan.items; const it = its[its.length - 1];
  for (let i = 0; i < 12; i++) { const bt = await host.$(`#sub-lineup [data-act=up][data-key="${it.key}"]:not([disabled])`); if (!bt) break; await bt.click(); await host.waitForTimeout(80); }
  await host.click(`#sub-lineup [data-key="${it.key}"] [data-act=toggle-intro]`).catch(() => {}); await host.waitForTimeout(150);
  await host.click(`#sub-lineup details[data-key="${it.key}"] summary`); await host.waitForTimeout(200);
  const pick = id => host.click(`#sub-lineup [data-act=pick-player][data-item="${it.key}"][data-id="${id}"]`).then(() => host.waitForTimeout(200));
  await pick('pjing'); await pick('gmax');
  await host.evaluate(k => {
    const ref = firebase.database().ref('rooms/TEST/night/plan');
    return ref.once('value').then(s => { const p = s.val(); const x = p.items.find(i => i.key === k); x.settings = Object.assign(x.settings || {}, { rounds: 3, bdayRounds: 1 }); return ref.set(p); });
  }, it.key);
  await host.waitForTimeout(300);
  t = await tree();
  check(t.night.plan.items[0].key === it.key && t.night.plan.items[0].settings.birthday === 'pjing,gmax', 'Tuned In leads the lineup with Jing and Max as the birthday people');
  check(/Birthday spectrums/.test(await host.textContent('#sub-lineup')), 'Lineup shows the birthday spectrums box');
  await shot(host, 'tuned-lineup.png');

  // ---- round 1 ----
  await host.click('[data-sub=run]');
  await host.click('#h-night [data-act=start-night]'); await host.waitForTimeout(500);
  const intro = await host.$('#h-night [data-act=intro-start]'); if (intro) { await intro.click(); await host.waitForTimeout(400); }
  await host.waitForSelector('#game-host [data-act=start]');
  check(/Jing and Max/.test(await host.textContent('#game-host')), 'host panel names the birthday people');
  await host.click('#game-host [data-act=start]');
  await host.waitForTimeout(600);
  t = await tree();
  const run = t.night.state.run, G = () => tree().then(x => x.games[run]);
  let g = await G();
  check(g.state.phase === 'clue' && g.state.card.b === 0, 'round 1 is a regular spectrum: ' + g.state.card.l + ' | ' + g.state.card.r);
  check(Array.isArray(g.deck) && g.deck[1].b === 1 && /Jing|Max/.test(g.deck[1].l + g.deck[1].r), 'round 2 in the deck is a birthday spectrum naming them: ' + g.deck[1].l);
  check(!['bot', 'b'].some(p => g.state.psychic.startsWith(p)) && ['pjing', 'gmax', 'pana'].includes(g.state.psychic), 'a person, not a bot, is the first psychic (' + g.state.psychic + ')');
  const psy = g.state.psychic, guessIds = Object.keys(phones).filter(id => id !== psy);
  const P = phones[psy];
  await P.waitForSelector('#wl-in');
  check(!!(await P.$('#game-player .wl-b1')), 'psychic phone shows the target');
  for (const id of guessIds) check(!(await phones[id].$('#game-player .wl-b1')), id + ' phone does not show the target');
  await tv.waitForTimeout(300);
  check(!(await tv.$('#tv-game .wl-b1')) && /is the psychic/.test(await tv.textContent('#tv-game')), 'TV names the psychic and hides the target');
  await shot(P, 'tuned-phone-psychic.png');
  await P.fill('#wl-in', 'Room 101'); await P.click('[data-wl-clue]'); await P.waitForTimeout(300);
  check((await G()).state.phase === 'clue', 'a clue with a number is refused');
  await P.fill('#wl-in', 'Pineapple'); await P.click('[data-wl-clue]');
  await host.waitForFunction(r => window.__fakeTree().rooms.TEST.games[r].state.phase === 'guess', run, { timeout: 5000 });
  g = await G();
  check(g.state.clue === 'Pineapple', 'the clue moves the round to guessing');
  const target = g.target.r1;
  // the guessers drag their dials: one near the target, one far
  const want = { [guessIds[0]]: Math.min(100, target + 2), [guessIds[1]]: target > 50 ? 5 : 95 };
  for (const id of guessIds) {
    const pg = phones[id];
    await pg.waitForSelector('#game-player .wl-dial.mine');
    const box = await (await pg.$('#game-player .wl-dial.mine')).boundingBox();
    const a = Math.PI * (1 - want[id] / 100), x = box.x + (100 + 60 * Math.cos(a)) / 200 * box.width, y = box.y + (100 - 60 * Math.sin(a)) / 106 * box.height;
    await pg.mouse.move(box.x + box.width / 2, box.y + box.height * 0.3); await pg.mouse.down(); await pg.mouse.move(x, y, { steps: 4 }); await pg.mouse.up();
  }
  await host.waitForTimeout(600);
  // a nudge moves the far guesser one step
  await phones[guessIds[1]].click('[data-wl-nudge="1"]'); await host.waitForTimeout(500);
  g = await G();
  const got = g.guess.r1;
  check(Math.abs(got[guessIds[0]] - want[guessIds[0]]) <= 1, 'dragging saves the guess (' + got[guessIds[0]] + ' for ' + want[guessIds[0]] + ')');
  check(Math.abs(got[guessIds[1]] - (want[guessIds[1]] + 1)) <= 1, 'the nudge button moves it one step');
  check(!got[psy], 'the psychic has no guess');
  check(Object.keys(got).filter(k => !phones[k]).length === 3, 'the 3 bots guessed');
  await tv.waitForTimeout(300);
  check(!(await tv.$('#tv-game .wl-b1')) && /Pineapple/.test(await tv.textContent('#tv-game')) && /5 of 5 guesses in/.test(await tv.textContent('#tv-game')), 'TV shows the clue and the count, still no target');
  await shot(phones[guessIds[0]], 'tuned-phone-guess.png');
  await shot(tv, 'tuned-tv-guess.png');
  await host.click('#game-host [data-act=reveal]');
  await host.waitForFunction(r => { const x = window.__fakeTree().rooms.TEST.games[r]; return x.result && x.state.phase === 'reveal'; }, run, { timeout: 5000 });
  g = await G();
  const exp = T.scoreRound(t.players ? Object.keys((await tree()).players).filter(k => !(t.players[k] || {}).expected).map(id => ({ id })) : [], psy, target, g.guess.r1, T.cfg(t.night.plan.items[0].settings));
  check(g.result.pts[guessIds[0]] === 4 && g.result.pts[guessIds[1]] === 1, 'near guess earns the bullseye, far guess one ticket (' + JSON.stringify(g.result.pts) + ')');
  check(g.result.pts[psy] === exp.pts[psy] && g.result.pts[psy] >= 1, 'psychic paid on the room average (' + g.result.pts[psy] + ')');
  t = await tree();
  check(JSON.stringify(t.night.scores.games[run]) === JSON.stringify(g.result.pts) || Object.keys(g.result.pts).every(k => (t.night.scores.games[run][k] || 0) === g.result.pts[k]), 'the ledger has the round');
  await tv.waitForSelector('#tv-game .wl-b1'); await tv.waitForTimeout(900);
  check(/Pineapple/.test(await tv.textContent('#tv-game')) && (await tv.$$('#tv-game .wl-mark')).length === 5, 'TV reveals the target and all 5 guesses');
  await shot(tv, 'tuned-tv-reveal.png');
  await phones[guessIds[0]].waitForSelector('#game-player .wl-b1');
  check(/Bullseye/.test(await phones[guessIds[0]].textContent('#game-player')), 'phone tells the near guesser it was a bullseye');
  await shot(phones[guessIds[0]], 'tuned-phone-reveal.png');

  // ---- round 2: birthday spectrum, a birthday person gives the clue; skip hands it to the other ----
  await host.click('#game-host [data-act=start]'); await host.waitForTimeout(600);
  g = await G();
  check(g.state.card.b === 1 && ['pjing', 'gmax'].includes(g.state.psychic), 'birthday round: ' + g.state.psychic + ' is the psychic for "' + g.state.card.l + '"');
  const first = g.state.psychic, other = first === 'pjing' ? 'gmax' : 'pjing';
  await phones[first].waitForSelector('#wl-in');
  await tv.waitForTimeout(300);
  check(/Birthday spectrum/.test(await tv.textContent('#tv-game')), 'TV marks the birthday spectrum');
  await host.click('#game-host [data-act=skip]'); await host.waitForTimeout(600);
  g = await G();
  check(g.state.psychic === other && g.state.round === 2 && g.state.card.b === 1, 'skip hands the clue to the other birthday person');
  await phones[other].waitForSelector('#wl-in');
  check(!(await phones[first].$('#wl-in')), 'the skipped phone no longer has the clue box');
  await phones[other].fill('#wl-in', 'Karaoke'); await phones[other].click('[data-wl-clue]');
  await host.waitForFunction(r => window.__fakeTree().rooms.TEST.games[r].state.phase === 'guess', run, { timeout: 5000 });
  await host.click('#game-host [data-act=reveal]');
  await host.waitForFunction(r => window.__fakeTree().rooms.TEST.games[r].result.round === 2, run, { timeout: 5000 });
  g = await G();
  check(g.result.pts[first] === 0, 'the skipped birthday person did not guess, so earned nothing');
  check(Object.values(g.result.pts).filter(v => v > 0).length >= 4, 'everyone who guessed earned at least a ticket');
  await tv.waitForTimeout(9800);
  check(/Standings after this round/.test(await tv.textContent('#tv-game')), 'TV moves on to the game standings');
  check(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
