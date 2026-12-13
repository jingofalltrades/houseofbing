// Browser run of the ledger with the fake database. Needs Playwright. Run: node tests/e2e-ledger.js
// Plays rounds with test bots, re-scores, adjusts, resets, then checks the leaderboard and final reveal.

const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const fake = fs.readFileSync(ROOT + '/tests/fake-firebase.js', 'utf8');
const cfg = `window.FIREBASE_CONFIG={databaseURL:"https://test.example"};window.PARTY_ID="BING2027";`;
const qr = `window.qrcode=function(){return{addData(){},make(){},createDataURL(){return 'data:image/gif;base64,R0lGODlhAQABAAAAACw='}}}`;
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } });
  await ctx.route('**/*', async r => {
    const u = r.request().url();
    if (u.includes('firebase-app-compat')) return r.fulfill({ body: fake, contentType: 'text/javascript' });
    if (u.includes('firebase-database-compat')) return r.fulfill({ body: '', contentType: 'text/javascript' });
    if (u.includes('qrcode')) return r.fulfill({ body: qr, contentType: 'text/javascript' });
    if (u.includes('fonts.')) return r.abort();
    const m = u.match(/^http:\/\/app\.test\/([^?]*)/);
    if (m) {
      const f = m[1] || 'index.html';
      if (f === 'firebase-config.js') return r.fulfill({ body: cfg, contentType: 'text/javascript' });
      const p = path.join(ROOT, f);
      if (fs.existsSync(p)) return r.fulfill({ body: fs.readFileSync(p), contentType: f.endsWith('.js') ? 'text/javascript' : 'text/html' });
      return r.fulfill({ status: 404, body: '' });
    }
    return r.abort();
  });
  const errs = [];
  const host = await ctx.newPage();
  host.on('pageerror', e => errs.push('host: ' + e.message));
  await host.goto('http://app.test/index.html?room=TEST&host=1');
  await host.waitForSelector('#h-top .btn');
  await host.fill('#botn', '18'); await host.click('[data-act=addbots]');
  await host.waitForFunction(() => document.querySelectorAll('#h-list li .who').length === 18);
  const playRound = async () => {
    await host.click('[data-act=start]'); await host.waitForSelector('[data-act=skip]');
    await host.click('[data-act=skip]'); await host.waitForSelector('[data-act=end]');
    await host.waitForTimeout(300);
    await host.click('[data-act=end]'); await host.waitForSelector('#h-res:not([hidden])',{timeout:3000});
    await host.waitForTimeout(300);
  };
  await playRound();
  const tree = () => host.evaluate(() => window.__fakeTree());
  const sumLedger = t => Object.values(t.parties.BING2027.ledger).reduce((a, e) => a + e.amount, 0);
  const sumRoom = t => { const sb = t.rooms.TEST.game.scoreboard; let s = 0; for (const r in sb.rounds) for (const id in sb.rounds[r]) s += sb.rounds[r][id]; for (const id in (sb.adj || {})) s += sb.adj[id]; return s; };
  let t = await tree();
  console.log('after round 1: ledger', sumLedger(t), 'room', sumRoom(t), 'entries', Object.keys(t.parties.BING2027.ledger).length, 'guests', Object.keys(t.parties.BING2027.guests).length);

  // re-score with a different scale, should overwrite not add
  await host.fill('#s-pl', '20,10,5'); await host.dispatchEvent('#s-pl', 'change'); await host.waitForTimeout(200);
  await host.click('[data-act=rescore]'); await host.waitForTimeout(400);
  t = await tree(); console.log('after rescore: ledger', sumLedger(t), 'room', sumRoom(t), 'entries', Object.keys(t.parties.BING2027.ledger).length);

  // host adjustment +5 then -5 again: entry should vanish
  await host.click('#h-list li:first-child [data-d="5"]'); await host.waitForTimeout(400);
  t = await tree(); console.log('after +5: ledger', sumLedger(t), 'room', sumRoom(t), 'entries', Object.keys(t.parties.BING2027.ledger).length);
  await host.click('#h-list li:first-child [data-d="-5"]'); await host.waitForTimeout(400);
  t = await tree(); console.log('after -5: ledger', sumLedger(t), 'entries', Object.keys(t.parties.BING2027.ledger).length);
  const before = sumLedger(t);

  // reset and play again: party total should grow, room total restarts
  await host.click('#resetbtn'); await host.click('#resetbtn'); await host.waitForTimeout(500);
  await playRound();
  t = await tree(); console.log('after reset + round: ledger', sumLedger(t), '= before', before, '+ room', sumRoom(t), sumLedger(t) === before + sumRoom(t) ? 'OK' : 'MISMATCH');
  await host.screenshot({ path: '' + require('os').tmpdir() + '/host.png', fullPage: true });

  const lb = await ctx.newPage();
  lb.on('pageerror', e => errs.push('lb: ' + e.message));
  await lb.goto('http://app.test/leaderboard.html?bots=1&host=1');
  await lb.waitForSelector('.board li .nm');
  const shown = await lb.$$eval('.board li .tot', els => els.map(e => parseInt(e.textContent)));
  console.log('leaderboard rows', shown.length, 'sum', shown.reduce((a, b) => a + b, 0));
  await lb.screenshot({ path: '' + require('os').tmpdir() + '/lb.png' });

  // live update: give a bonus from the host panel, check the board updates
  await lb.fill('#g-amt', '7'); await lb.fill('#g-why', 'Side bet'); await lb.click('[data-act=give]'); await lb.waitForTimeout(400);
  console.log('bump badge present:', await lb.$('.delta') != null);
  await lb.screenshot({ path: '' + require('os').tmpdir() + '/lb-bump.png' });
  // reveal
  await lb.click('[data-act=rv-start]'); await lb.waitForTimeout(200);
  for (let i = 0; i < 3; i++) { await lb.click('#rv-next'); await lb.waitForTimeout(150); }
  console.log('hidden rows during reveal:', (await lb.$$('.board li.hidden')).length);
  await lb.screenshot({ path: '' + require('os').tmpdir() + '/lb-reveal.png' });
  const tv = await ctx.newPage(); await tv.setViewportSize({width:1600,height:900});
  await tv.goto('http://app.test/leaderboard.html?bots=1'); await tv.waitForTimeout(500);
  await tv.screenshot({ path: '' + require('os').tmpdir() + '/tv-reveal.png' });
  await lb.click('[data-act=rv-end]'); await tv.waitForTimeout(400);
  await tv.screenshot({ path: '' + require('os').tmpdir() + '/tv.png' });
  await tv.setViewportSize({width:390,height:800}); await tv.screenshot({ path: '' + require('os').tmpdir() + '/phone.png' });
  console.log('errors:', errs);
  await lb.click('[data-act=clearbots]'); await lb.waitForTimeout(300);
  console.log('after clearbots board text:', (await lb.textContent('#board')).slice(0, 80));
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
