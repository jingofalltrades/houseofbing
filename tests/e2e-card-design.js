// Memory Poker's Card design setting, in the browser: Simple (big rank, one suit) and Standard (pips, aces,
// court cards, two corner indices) on the TV intro, memorize, pick and reveal, and on a phone.
// The setting is picked on the host's Lineup tab; the host panel's Card design chips switch it live.
// Needs Playwright. Run: node tests/e2e-card-design.js   (OUT=dir keeps the screenshots, TV=1180x820 for an iPad)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const tvSize = () => { const m = (process.env.TV || '1600x900').split('x').map(Number); return { width: m[0], height: m[1] }; };
const ROOT = path.join(__dirname, '..'), OUT = process.env.OUT || os.tmpdir();
const fake = fs.readFileSync(path.join(__dirname, 'fake-firebase.js'), 'utf8');
const qr = `window.qrcode=function(){return{addData(){},make(){},createDataURL(){return 'data:image/gif;base64,R0lGODlhAQABAAAAACw='}}}`;
const fail = m => { console.error('FAIL: ' + m); process.exitCode = 1; };
const NAMES = { A: 'Ace', K: 'King', Q: 'Queen', J: 'Jack', T: '10' }, SUITS = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
const label = c => (NAMES[c[0]] || c[0]) + ' of ' + SUITS[c[1]];

(async () => {
  const b = await chromium.launch();
  const errs = [];
  const watch = (pg, n) => { pg.on('pageerror', e => errs.push(n + ': ' + e.message)); pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(n + ' console: ' + m.text()); }); };
  for (const style of ['simple', 'standard']) {
    const ROOM = style === 'simple' ? 'SIMPL' : 'STAND', tag = style === 'simple' ? 'before' : 'after';
    const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } });
    await ctx.route('**/*', async r => {
      const u = r.request().url();
      if (u.includes('firebase-app-compat')) return r.fulfill({ body: fake, contentType: 'text/javascript' });
      if (u.includes('firebase-database-compat') || u.includes('firebase-auth-compat')) return r.fulfill({ body: '', contentType: 'text/javascript' });
      if (u.includes('qrcode')) return r.fulfill({ body: qr, contentType: 'text/javascript' });
      const m = u.match(/^http:\/\/app\.test\/([^?]*)/);
      if (m) {
        const p = path.join(ROOT, m[1] || 'index.html');
        if (fs.existsSync(p)) return r.fulfill({ body: fs.readFileSync(p), contentType: p.endsWith('.js') ? 'text/javascript' : p.endsWith('.css') ? 'text/css' : 'text/html' });
        return r.fulfill({ status: 404, body: '' });
      }
      if (/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u)) return r.continue().catch(() => r.abort());
      return r.abort();
    });
    const host = await ctx.newPage(); watch(host, 'host');
    await host.goto('http://app.test/index.html?room=' + ROOM + '&host=1');
    await host.click('[data-sub=players]');
    await host.fill('#botn', '3'); await host.click('[data-act=addbots]');
    await host.waitForTimeout(400);

    const ph = await ctx.newPage(); watch(ph, 'phone'); await ph.setViewportSize({ width: 390, height: 844 });
    await ph.goto('http://app.test/index.html?room=' + ROOM);
    await ph.evaluate(r => { localStorage.removeItem('mp-host-' + r); localStorage.setItem('mp-id', 'pat'); }, ROOM);
    await ph.goto('http://app.test/index.html?room=' + ROOM);
    await ph.waitForSelector('#nm'); await ph.fill('#nm', 'Pat'); await ph.click('#joinbtn');
    await ph.waitForSelector('.me-who');
    await host.evaluate(r => localStorage.setItem('mp-host-' + r, '1'), ROOM);

    const tv = await ctx.newPage(); watch(tv, 'tv'); await tv.setViewportSize(tvSize());
    await tv.goto('http://app.test/index.html?room=' + ROOM + '&tv=1');
    await tv.waitForSelector('.tv-guest');

    // Lineup tab: Memory Poker's settings have a Card design select, Standard by default
    await host.click('[data-sub=lineup]');
    const det = 'details:has(select[data-field=cardStyle])';
    await host.waitForSelector(det, { state: 'attached' });
    await host.click(det + ' summary');
    const sel = det + ' select[data-field=cardStyle]';
    if (await host.$eval(sel, s => s.value) !== 'standard') fail('Card design does not default to Standard');
    if (style === 'simple') {
      await host.selectOption(sel, 'simple'); await host.waitForTimeout(400);
      const saved = await host.evaluate(r => firebase.database().ref('rooms/' + r + '/night/plan').once('value').then(s => s.val().items.find(i => i.game === 'memory-poker').settings.cardStyle), ROOM);
      if (saved !== 'simple') fail('Lineup select did not save cardStyle: ' + saved);
    }

    // intro: the deal scene uses the same design
    await host.click('[data-sub=run]');
    await host.click('[data-act=start-night]');
    await host.waitForSelector('[data-act=intro-start]');
    await host.click('.nar-lines summary');
    await host.click('[data-act=intro-from][data-i="2"]');
    await tv.waitForSelector('.xp-scene[data-scene=deal] .xc.deal'); await tv.waitForTimeout(1600);
    const xstd = await tv.$$eval('.xp-scene .xp-grid .xc', e => e.filter(x => x.querySelector('svg.cd')).length);
    if ((style === 'standard') !== (xstd === 8)) fail(style + ': intro deal scene standard cards ' + xstd);
    await tv.screenshot({ path: path.join(OUT, 'cards-' + tag + '-tv-intro.png') });
    await host.click('[data-act=intro-start]');
    await host.waitForSelector('#game-host [data-act=start]');

    // memorize: every face on the TV and the phone matches the dealt cards
    await host.click('#game-host [data-act=start]');
    await tv.waitForSelector('#tv-game .tv-cards .pc'); await tv.waitForTimeout(300);
    const dealt = await host.evaluate(r => firebase.database().ref('rooms/' + r).once('value').then(s => { const g = s.val().games; const run = Object.keys(g)[0]; return g[run].state.cards; }), ROOM).catch(() => null);
    const faces = pg => pg.$$eval('.tv-cards .pc, #game-player .cards .pc', e => e.map(x => ({ std: x.classList.contains('std'), aria: (x.querySelector('svg.cd') || {}).getAttribute ? x.querySelector('svg.cd').getAttribute('aria-label') : null, w: Math.round(x.getBoundingClientRect().width) })));
    for (const [pg, who] of [[tv, 'tv'], [ph, 'phone']]) {
      await pg.waitForSelector('.tv-cards .pc, #game-player .cards .pc');
      const f = await faces(pg);
      if (f.length !== 8) fail(who + ' memorize cards ' + f.length);
      if (f.some(x => x.std !== (style === 'standard'))) fail(who + ' memorize: wrong design');
      if (style === 'standard' && dealt && f.map(x => x.aria).join() !== dealt.map(label).join()) fail(who + ' faces do not match the deal: ' + f.map(x => x.aria).join());
      console.log(style, who, 'memorize ok, card width', f[0] && f[0].w, 'px');
    }
    if (style === 'standard') {
      // the corner index stays readable: the rank text is at least this tall on each screen
      const tvIx = await tv.$eval('.tv-cards .pc .cd-ix text', t => Math.round(t.getBoundingClientRect().height));
      const phIx = await ph.$eval('#game-player .cards .pc .cd-ix text', t => Math.round(t.getBoundingClientRect().height));
      console.log('corner rank height: tv', tvIx, 'px, phone', phIx, 'px');
      if (tvIx < 24) fail('TV corner rank too small: ' + tvIx);
      if (phIx < 14) fail('phone corner rank too small: ' + phIx);
    }
    await tv.screenshot({ path: path.join(OUT, 'cards-' + tag + '-tv-memorize.png') });
    await ph.screenshot({ path: path.join(OUT, 'cards-' + tag + '-phone-memorize.png') });

    // pick: shared cards in the design, backs keep the VCT look
    await host.click('#game-host [data-act=skip]');
    await ph.waitForSelector('#game-player button.pc.back');
    await ph.click('#game-player button.pc.back[data-l=A]'); await ph.click('#game-player button.pc.back[data-l=C]');
    await tv.waitForSelector('#tv-game .tv-comm .pc'); await tv.waitForTimeout(300);
    const comm = await tv.$$eval('#tv-game .tv-comm .pc', e => e.filter(x => x.classList.contains('std')).length);
    if ((style === 'standard') !== (comm === 3)) fail(style + ': shared cards standard ' + comm);
    await tv.screenshot({ path: path.join(OUT, 'cards-' + tag + '-tv-pick.png') });
    await ph.screenshot({ path: path.join(OUT, 'cards-' + tag + '-phone-pick.png') });

    // reveal: letters and highlights; in Standard the letter tag never covers a corner index
    await host.click('#game-host [data-act=end]');
    await tv.waitForSelector('#tv-game .tv-cards .pc .lt'); await tv.waitForTimeout(500);
    await ph.waitForSelector('#game-player .cards .pc .lt');
    for (const [pg, who] of [[tv, 'tv'], [ph, 'phone']]) {
      const r = await pg.$$eval('.tv-cards .pc, #game-player .cards .pc', e => e.map(x => {
        const lt = x.querySelector('.lt').getBoundingClientRect(), hit = [].some.call(x.querySelectorAll('.cd-ix'), g => { const q = g.getBoundingClientRect(); return !(q.right <= lt.left || q.left >= lt.right || q.bottom <= lt.top || q.top >= lt.bottom); });
        return { std: x.classList.contains('std'), hit: hit, hl: /best|mine/.test(x.className) };
      }));
      if (r.length !== 8) fail(who + ' reveal grid ' + r.length);
      if (r.some(x => x.std !== (style === 'standard'))) fail(who + ' reveal: wrong design');
      if (r.some(x => x.hit)) fail(who + ' reveal: letter tag covers a corner index');
      if (!r.some(x => x.hl)) fail(who + ' reveal: no highlighted card');
    }
    await tv.screenshot({ path: path.join(OUT, 'cards-' + tag + '-tv-reveal.png') });
    await ph.screenshot({ path: path.join(OUT, 'cards-' + tag + '-phone-reveal.png'), fullPage: true });

    // the host panel's chips switch the design live on every screen
    const other = style === 'simple' ? 'standard' : 'simple';
    await host.click('#game-host [data-act=design][data-v=' + other + ']'); await tv.waitForTimeout(600);
    const nstd = await tv.$$eval('#tv-game .tv-cards .pc.std', e => e.length), pstd = await ph.$$eval('#game-player .cards .pc.std', e => e.length);
    if ((other === 'standard' ? 8 : 0) !== nstd || (other === 'standard' ? 8 : 0) !== pstd) fail('host chip did not switch the design live: tv ' + nstd + ' phone ' + pstd);
    console.log(style, 'pick, reveal and live switch ok');
    await ctx.close();
  }
  await b.close();
  if (errs.length) fail('page errors: ' + errs.join(' | '));
  console.log(process.exitCode ? 'FAILED' : 'card design ok', '· screenshots in', OUT);
})();
