// Browser run of the one TV screen through a whole night: every game in the default lineup shows the game's standings
// after a round (portraits, place, tickets from the game, +N for the round), the overall board
// animates in after each game, and the end of the night runs the final reveal from the host's Run tab.
// The TV is opened once and never reloaded. Needs Playwright. Run: node tests/e2e-tv-standings.js
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
// TV=WIDTHxHEIGHT runs the TV at another size, e.g. TV=1180x820 for an iPad held sideways
// BOTS=N sets how many bots join besides the guest on a phone (default 12)
const tvSize = () => { const m = (process.env.TV || '1600x900').split('x').map(Number); return { width: m[0], height: m[1] }; };
const ROOT = path.join(__dirname, '..'), OUT = process.env.OUT || os.tmpdir();
const fake = fs.readFileSync(path.join(__dirname, 'fake-firebase.js'), 'utf8');
const qr = `window.qrcode=function(){return{addData(){},make(){},createDataURL(){return 'data:image/gif;base64,R0lGODlhAQABAAAAACw='}}}`;
const fail = m => { console.error('FAIL: ' + m); process.exitCode = 1; };
const BOTS = Number(process.env.BOTS) || 12, N = BOTS + 1; // bots plus one guest on a phone (BOTS=1 for a two-guest night)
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
    if (/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u)) return r.continue().catch(() => r.abort()); // the real fonts, so text widths match the party
    return r.abort();
  });
  const errs = [];
  const watch = (pg, n) => { pg.on('pageerror', e => errs.push(n + ': ' + e.message)); pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(n + ' console: ' + m.text()); }); };
  const host = await ctx.newPage(); watch(host, 'host');
  await host.goto('http://app.test/index.html?room=TEST&host=1');
  await host.click('[data-sub=players]');
  await host.fill('#botn', String(BOTS)); await host.click('[data-act=addbots]');
  await host.waitForTimeout(500);
  // one guest gets a photo; everyone else keeps a drawn portrait
  const pic = await host.evaluate(() => { const c = document.createElement('canvas'); c.width = 30; c.height = 40; const g = c.getContext('2d'); g.fillStyle = '#c33'; g.fillRect(0, 0, 30, 40); return c.toDataURL('image/jpeg'); });
  const firstBot = await host.evaluate(() => Object.keys(window.__fakeTree().rooms.TEST.players)[0]);
  await host.evaluate(([id, url]) => firebase.database().ref('rooms/TEST/photos/' + id).set({ url, kind: 'default', at: 1 }), [firstBot, pic]);

  const ph = await ctx.newPage(); watch(ph, 'phone'); await ph.setViewportSize({ width: 390, height: 844 });
  await ph.goto('http://app.test/index.html?room=TEST');
  // the host's tab shares localStorage with this page, so pick the play tab and join as a new guest
  await ph.evaluate(() => { localStorage.removeItem('mp-host-TEST'); localStorage.setItem('mp-id', 'pat'); });
  await ph.goto('http://app.test/index.html?room=TEST');
  await ph.waitForSelector('#nm'); await ph.fill('#nm', 'Pat'); await ph.click('#joinbtn');
  await ph.waitForSelector('.me-who');
  await host.evaluate(() => localStorage.setItem('mp-host-TEST', '1'));

  const tv = await ctx.newPage(); watch(tv, 'tv'); await tv.setViewportSize(tvSize());
  await tv.goto('http://app.test/index.html?room=TEST&tv=1');
  await tv.waitForSelector('.tv-guest');
  await tv.evaluate(() => { window.HOB.roundBeat = 1200; });
  const boardRows = () => tv.$$eval('#tv .tv-board .board li', els => els.length);
  const hiddenRows = () => tv.$$eval('#tv .tv-board .board li.hidden', els => els.length);
  const portraits = () => tv.$$eval('#tv .tv-board .board li .frame .portrait', els => ({ all: els.length, photos: els.filter(e => e.querySelector('img')).length }));

  await host.click('[data-sub=run]');
  await host.click('[data-act=start-night]');
  // Fragments: 3 questions keep the run short (its standings come after the last question)
  await host.evaluate(() => { const r = firebase.database().ref('rooms/TEST/night/plan'); return r.once('value').then(s => { const p = s.val(); p.items.forEach(i => { if (i.game === 'fragments') i.settings = Object.assign(i.settings || {}, { questions: 3 }); }); return r.set(p); }); });
  // host buttons inside a game, tried in this order until the TV shows the round's standings
  const ORDER = ['reveal', 'score', 'nextbook', 'step-next', 'vote', 'discuss', 'end', 'skip', 'skipfrag', 'next', 'q0', 'memorize', 'start'];
  const titles = [], shotRound = {};
  /* Nothing in a row may spill past the row (the overall board's per-game line may be cut; a round's line may not), and the last item keeps clear of the arrow tip on the right.
     Names may end in an ellipsis, but a whole row of cut-off text means the row is the wrong shape. */
  const fits = async (what, rowSel, lastSel) => {
    const bad = await tv.$$eval(rowSel, (els, last) => els.map(li => {
      const r = li.getBoundingClientRect(), e = li.querySelector(last), out = [];
      if (e) { const rg = document.createRange(); rg.selectNodeContents(e); const q = rg.getBoundingClientRect(); /* the text, not the padding */ if (q.width && r.right - q.right < 12) out.push('right edge ' + Math.round(r.right - q.right) + 'px'); }
      const nm = li.querySelector('.nm'); if (nm && nm.scrollWidth > nm.clientWidth + 1 && nm.textContent.trim().length < 8) out.push('short name cut: ' + nm.textContent.trim());
      const gm = li.querySelector('.games'); if (gm && li.closest('#tv-game') && gm.scrollWidth > gm.clientWidth + 1) out.push('line under name cut: ' + gm.textContent.trim());
      return out.join(', ');
    }).filter(Boolean), lastSel);
    if (bad.length) fail(what + ': ' + bad.join(' | '));
  };
  const GAMES = await host.evaluate(() => Object.keys(window.HOB.games).filter(id => !window.HOB.games[id].interlude).length);
  for (let g = 0; g < GAMES; g++) {
    await host.waitForSelector('[data-act=intro-start]'); await host.click('[data-act=intro-start]');
    await host.waitForSelector('#game-host [data-act]');
    const title = (await host.textContent('#h-night .lab')).replace(/ · .*/, ''); titles.push(title);
    let seen = false;
    for (let i = 0; i < 200 && !seen; i++) {
      if (await tv.$('#tv-game .tv-board')) { seen = true; break; }
      let clicked = false;
      for (const a of ORDER) {
        const sel = '#game-host [data-act=' + a + ']:not([disabled])', el = await host.$(sel);
        // the host panel redraws on its own, so click by selector, not by the handle found above
        if (el && await el.isVisible().catch(() => false)) { await host.click(sel, { timeout: 3000 }).catch(() => { }); clicked = true; break; }
      }
      await host.waitForTimeout(clicked ? 500 : 400);
      if (!shotRound[g] && await tv.$('#tv-game .tv-round li')) { shotRound[g] = 1; await tv.screenshot({ path: path.join(OUT, 'tvs-reveal-' + g + '.png') }); await fits('reveal list', '#tv-game .tv-round li:not(.more)', '.gain'); const low = await tv.$eval('#tv-game .tv-round', ul => Math.round(ul.lastElementChild.getBoundingClientRect().bottom - innerHeight)); if (low > 0) fail('reveal list runs ' + low + 'px off the bottom'); }
      if (clicked) await host.waitForTimeout(1200);
      if (!clicked) await tv.waitForTimeout(400);
    }
    if (!seen) { fail(title + ': no standings on the TV after a round'); await tv.screenshot({ path: path.join(OUT, 'tvs-stuck-' + g + '.png') }); }
    else {
      await tv.waitForTimeout(300);
      const n = await boardRows(), pt = await portraits();
      if (n !== N) fail(title + ': round standings rows ' + n);
      if (pt.all !== N || pt.photos !== 1) fail(title + ': round standings portraits ' + JSON.stringify(pt));
      await fits(title + ' round standings', '#tv .tv-board .board li', '.tot');
      const kick = await tv.textContent('#tv-game .tv-kicker');
      console.log(title, 'round standings ok ·', kick.trim());
      // the guest's phone shows where they stand in the game, with every player's tickets from it
      await ph.waitForTimeout(400);
      const card = await ph.$$eval('#game-player .card', cs => cs.map(c => c.textContent).filter(t => /Standings after|Fragments standings/.test(t)));
      const rowsOnPhone = await ph.$$eval('#game-player .lb li', e => e.length);
      if (!card.length || rowsOnPhone < N) fail(title + ': phone standings ' + card.length + ' card, ' + rowsOnPhone + ' rows');
      else if (!/#\d+of \d+ in /.test(card[0].replace(/\s+/g, ''))) { if (!/of \d+ in /.test(card[0])) fail(title + ': phone card has no place: ' + card[0].slice(0, 80)); }
      if (g === 1) await ph.screenshot({ path: path.join(OUT, 'tvs-phone-round.png'), fullPage: true });
      await tv.screenshot({ path: path.join(OUT, 'tvs-round-' + g + '.png') });
    }
    // end the game. After the first game the overall board animates in (rows start hidden, then all show);
    // after that it starts from the standings before this game and slides everyone to their new place.
    const fin = await host.$('#game-host [data-act=finish]');
    if (fin && await fin.isVisible()) await fin.click(); else await host.click('[data-act=end-game]');
    await tv.waitForSelector('#tv-shell .tv-board');
    await tv.waitForTimeout(250);
    const h0 = await hiddenRows();
    const board = () => tv.$$eval('#tv-shell .board li', els => els.map(li => li.dataset.id + ':' + li.querySelector('.tot').firstChild.textContent).join(' '));
    if (g === 0) { if (!h0) fail(title + ': overall board did not start hidden'); }
    else {
      const before = await board(), mv = await tv.$$eval('#tv-shell .board li.mv', e => e.length), badges = await tv.$$eval('#tv-shell .board .delta', e => e.length);
      if (h0) fail(title + ': overall board hid ' + h0 + ' rows instead of starting from the last standings');
      if (badges) fail(title + ': +N badges before the move');
      await tv.screenshot({ path: path.join(OUT, 'tvs-between-before-' + g + '.png') });
      await tv.waitForTimeout(2100); await tv.screenshot({ path: path.join(OUT, 'tvs-between-moving-' + g + '.png') });
      await tv.waitForTimeout(1500);
      const after = await board();
      if (before === after) fail(title + ': overall board did not change from the last standings');
      console.log(title, 'overall board reorders ·', mv, 'rows moved');
    }
    if (g === 0) { await tv.waitForTimeout(2200); await tv.screenshot({ path: path.join(OUT, 'tvs-between-mid-' + g + '.png') }); }
    await tv.waitForTimeout(g === 0 ? 5000 : 1500);
    const h1 = await hiddenRows(), n1 = await boardRows(), deltas = await tv.$$eval('#tv-shell .board .delta', e => e.length);
    if (h1 || n1 !== N) fail(title + ': overall board after animation hidden ' + h1 + ' rows ' + n1);
    await fits(title + ' overall board', '#tv .tv-board .board li', '.tot');
    console.log(title, 'overall board ok · started with', h0, 'hidden · +N badges', deltas);
    await tv.screenshot({ path: path.join(OUT, 'tvs-between-' + g + '.png') });
    await host.click('#h-night [data-act=next]');
  }
  // end of the night: final reveal driven from the host's Run tab
  await tv.waitForTimeout(600);
  if (!/Final standings/.test(await tv.textContent('#tv-shell .tv-title'))) fail('tv end title');
  await host.waitForSelector('[data-act=rv-start]');
  await host.click('[data-act=rv-start]'); await tv.waitForTimeout(400);
  if ((await hiddenRows()) !== N) fail('hide all: ' + await hiddenRows());
  for (let i = 0; i < 3; i++) { await host.click('[data-act=rv-next]'); await host.waitForTimeout(200); }
  await tv.waitForTimeout(400);
  if ((await hiddenRows()) !== Math.max(0, N - 3)) fail('after 3 reveals: ' + await hiddenRows());
  await tv.screenshot({ path: path.join(OUT, 'tvs-final-reveal.png') });
  await host.click('[data-act=rv-end]'); await tv.waitForTimeout(400);
  if (await hiddenRows()) fail('show all');
  await fits('final board', '#tv .tv-board .board li', '.tot');
  await tv.screenshot({ path: path.join(OUT, 'tvs-final.png') });
  if (errs.length) fail('errors: ' + errs.join(' | '));
  console.log(process.exitCode ? 'FAILED' : 'PASSED', '- screenshots in', OUT);
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
