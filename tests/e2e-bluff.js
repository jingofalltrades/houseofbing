// Browser run of Birthday Bluff's birthday people against the in-memory Firebase stand-in. Needs Playwright.
// Run: node tests/e2e-bluff.js   (OUT=dir keeps screenshots)
// The host taps Jing and Max (a guest-list name Max claims on a phone) as the birthday people in the
// Lineup. Their phones show the real answer and no write box or vote buttons, the birthday bot writes
// no fake, a guest fakes and votes, and Jing's best-laugh pick from the phone pays that fake's author.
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
  await host.fill('#botn', '3'); await host.click('[data-act=addbots]');
  await host.evaluate(() => firebase.database().ref('rooms/TEST/players/gmax').set({ name: 'Max', expected: true, addedAt: 1 }));
  await host.waitForTimeout(400);
  const tv = await ctx.newPage(); watch(tv, 'tv'); await tv.setViewportSize({ width: 1600, height: 900 });
  await tv.goto('http://app.test/index.html?room=TEST&tv=1');
  const phone = async (id, join) => {
    const pg = await ctx.newPage(); watch(pg, id); await pg.setViewportSize({ width: 390, height: 844 });
    await pg.addInitScript(i => { localStorage.removeItem('mp-host-TEST'); localStorage.setItem('mp-id', i); }, id);
    await pg.goto('http://app.test/index.html?room=TEST'); await pg.waitForTimeout(800); await join(pg); await pg.waitForTimeout(300); return pg;
  };
  const typeName = n => async pg => { if (!(await pg.isVisible('#nm'))) await pg.click('#join-more'); await pg.fill('#nm', n); await pg.click('#joinbtn'); };
  const jing = await phone('pjing', typeName('Jing'));
  const max = await phone('pmaxphone', async pg => { await pg.waitForSelector('[data-claim=gmax]'); await pg.click('[data-claim=gmax]'); });
  const ana = await phone('pana', typeName('Ana'));
  const tree = () => host.evaluate(() => window.__fakeTree().rooms.TEST);
  const shot = (pg, name) => pg.screenshot({ path: path.join(OUT, name) });
  let t = await tree();
  check(t.players.gmax && !t.players.gmax.expected, 'Max claimed the guest-list name');

  // ---- lineup: Birthday Bluff first, birthday people picked by tapping names ----
  await host.click('[data-sub=lineup]');
  await host.selectOption('#add-game', 'birthday-bluff'); await host.click('#sub-lineup [data-act=add-game]'); await host.waitForTimeout(200);
  t = await tree(); let its = t.night.plan.items; const bb = its[its.length - 1];
  for (let i = 0; i < 12; i++) { const bt = await host.$(`#sub-lineup [data-act=up][data-key="${bb.key}"]:not([disabled])`); if (!bt) break; await bt.click(); await host.waitForTimeout(80); }
  await host.click(`#sub-lineup [data-key="${bb.key}"] [data-act=toggle-intro]`).catch(() => {}); await host.waitForTimeout(150);
  await host.click(`#sub-lineup details[data-key="${bb.key}"] summary`); await host.waitForTimeout(200);
  const chips = await host.$$eval(`#sub-lineup [data-act=pick-player][data-item="${bb.key}"]`, bs => bs.map(x => x.textContent));
  check(chips.includes('Jing') && chips.includes('Max') && chips.includes('Ana') && chips.length === 3, 'chips list the guests, not bots: ' + chips.join(', '));
  const pick = id => host.click(`#sub-lineup [data-act=pick-player][data-item="${bb.key}"][data-id="${id}"]`).then(() => host.waitForTimeout(200));
  await pick('pjing'); await pick('pana'); await pick('gmax');
  t = await tree(); its = t.night.plan.items;
  check(its[0].key === bb.key && its[0].settings.birthday === 'pana,gmax', 'a third pick drops the oldest (keeps two): ' + its[0].settings.birthday);
  await pick('pana'); await pick('pjing');
  t = await tree();
  check(t.night.plan.items[0].settings.birthday === 'gmax,pjing', 'tapping again unpicks; Jing and Max are the birthday people');
  check(/2 of 2/.test(await host.textContent('#sub-lineup')), 'lineup shows 2 of 2 picked');
  await shot(host, 'bluff-lineup.png');

  // ---- play a question ----
  await host.click('[data-sub=run]');
  await host.click('#h-night [data-act=start-night]'); await host.waitForTimeout(500);
  const intro = await host.$('#h-night [data-act=intro-start]'); if (intro) { await intro.click(); await host.waitForTimeout(400); }
  await host.waitForSelector('#game-host [data-act=start]');
  check(/Jing and Max|Max and Jing/.test(await host.textContent('#game-host')), 'host panel names the birthday people');
  await host.click('#game-host [data-act=start]');
  await ana.waitForSelector('#bb-in');
  await jing.waitForSelector('#game-player .opt.real');
  check(!(await jing.$('#bb-in')), 'birthday phone has no write box');
  t = await tree(); const run = t.night.state.run, q = t.night.plan.items[0];
  const real = await jing.textContent('#game-player .opt.real');
  check(/real answer/i.test(real), 'birthday phone shows the real answer');
  await ana.fill('#bb-in', 'A llama named Gary'); await ana.click('[data-sent]'); await ana.waitForTimeout(300);
  await jing.waitForTimeout(300);
  check(/of 4 fakes in/.test(await jing.textContent('#game-player')), 'birthday phone follows how many guests have written');
  await shot(jing, 'bluff-bday-write.png');
  await tv.waitForTimeout(300);
  check(/of 4 answers in/.test(await tv.textContent('#tv-game')), 'TV counts the 4 guests, not the birthday people');
  await host.click('#game-host [data-act=vote]');
  await ana.waitForSelector('#game-player [data-opt]');
  await jing.waitForSelector('#game-player .opt');
  check(!(await jing.$('#game-player [data-opt]')), 'birthday phone has no vote buttons');
  t = await tree();
  const fakes = t.games[run].fakes.r1;
  check(!fakes.pjing && !fakes.gmax && Object.keys(fakes).length === 4, 'only guests wrote fakes (Ana + 3 bots)');
  const opts = t.games[run].options.r1, realId = t.games[run].key.r1, auth = t.games[run].authors.r1;
  const gary = opts.find(o => /llama/.test(o.text));
  const botOpt = opts.find(o => o.id !== realId && o.id !== gary.id);
  await ana.click(`#game-player [data-opt="${realId}"]`); await ana.waitForTimeout(200);
  // a stale vote from a birthday phone must not score
  await host.evaluate(([r, o]) => firebase.database().ref('rooms/TEST/games/' + r + '/votes/r1/pjing').set(o), [run, gary.id]);
  await host.waitForTimeout(200);
  await host.click('#game-host [data-act=reveal]');
  await jing.waitForSelector('#game-player [data-laugh]');
  await shot(jing, 'bluff-bday-reveal.png');
  t = await tree();
  let pts = t.games[run].result.pts;
  check(pts.pana === 2 && !pts.pjing && !pts.gmax && !t.games[run].result.votes.pjing, 'Ana found the truth; birthday people score nothing, and Jing\'s vote did not pay Ana for fooling her (' + JSON.stringify(pts) + ')');
  const botAuthor = auth[botOpt.id][0], before = pts[botAuthor] || 0;
  await jing.click(`#game-player [data-laugh="${botOpt.id}"]`);
  await host.waitForFunction(id => { const r = window.__fakeTree().rooms.TEST.games; const g = Object.values(r)[0]; return g.result && g.result.laugh === id; }, botOpt.id, { timeout: 5000 });
  t = await tree(); pts = t.games[run].result.pts;
  check(pts[botAuthor] === before + q.settings.laugh || pts[botAuthor] === before + 2, 'Jing\'s best-laugh pick pays the author');
  check((t.night.scores.games[run] || {})[botAuthor] === pts[botAuthor], 'the ledger has it');
  await ana.waitForTimeout(300);
  check(/😂/.test(await ana.textContent('#game-player')), 'guests see the laugh pick');
  await shot(tv, 'bluff-tv.png');
  check(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
