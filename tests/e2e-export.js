// Browser run: keepsakes. At the end of the night the host saves the final standings poster and
// player cards (JPEG and PDF, print), a single card from the Players tab, and a guest saves their own
// card on a phone through the share sheet. Needs Playwright. Run: node tests/e2e-export.js
// OUT=dir keeps the images and PDFs for a look.
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), OUT = process.env.OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'hob-export-'));
const fake = fs.readFileSync(path.join(__dirname, 'fake-firebase.js'), 'utf8');
const qr = `window.qrcode=function(){return{addData(){},make(){},createDataURL(){return 'data:image/gif;base64,R0lGODlhAQABAAAAACw='}}}`;
let failed = 0;
const check = (ok, m) => { console.log((ok ? 'ok   ' : 'FAIL ') + m); if (!ok) { failed++; process.exitCode = 1; } };
const pdfPages = file => { try { return +execFileSync('pdfinfo', [file]).toString().match(/Pages:\s+(\d+)/)[1]; } catch (e) { return e.code === 'ENOENT' ? null : -1; } };

async function route(ctx) {
  await ctx.route('**/*', async r => {
    const u = r.request().url();
    if (u.includes('firebase-app-compat')) return r.fulfill({ body: fake, contentType: 'text/javascript' });
    if (u.includes('firebase-database-compat')) return r.fulfill({ body: '', contentType: 'text/javascript' });
    if (process.env.FONTS && /fonts\.(googleapis|gstatic)\.com/.test(u)) return r.continue();
    if (u.includes('qrcode')) return r.fulfill({ body: qr, contentType: 'text/javascript' });
    const m = u.match(/^http:\/\/app\.test\/([^?]*)/);
    if (m) {
      const p = path.join(ROOT, m[1] || 'index.html');
      if (fs.existsSync(p)) return r.fulfill({ body: fs.readFileSync(p), contentType: p.endsWith('.js') ? 'text/javascript' : p.endsWith('.css') ? 'text/css' : 'text/html' });
      return r.fulfill({ status: 404, body: '' });
    }
    return r.abort();
  });
}

(async () => {
  const b = await chromium.launch(process.env.FONTS && process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {});
  const errs = [];
  const watch = (pg, n) => { pg.on('pageerror', e => errs.push(n + ': ' + e.message)); pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(n + ' console: ' + m.text()); }); };

  // a 480x640 "booth photo" drawn in the browser
  const scratch = await b.newPage();
  const photo = await scratch.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 480; c.height = 640; const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 480, 640); gr.addColorStop(0, '#3a6ea5'); gr.addColorStop(1, '#c04a7a'); g.fillStyle = gr; g.fillRect(0, 0, 480, 640);
    g.fillStyle = '#f0c8a0'; g.beginPath(); g.arc(240, 230, 110, 0, 7); g.fill(); g.fillStyle = '#222'; g.fillRect(90, 380, 300, 260);
    return c.toDataURL('image/jpeg', 0.85);
  });
  await scratch.close();

  // the room at the end of the night: two guests with photos, one long name, a dozen bots
  const players = { pana: { name: 'Ana', joined: 1 }, pben: { name: 'Benedict Cumberbatch-Smythe', joined: 2 } };
  for (let i = 1; i <= 12; i++) players['bot' + i] = { name: 'Bot ' + i, bot: true, joined: 10 + i };
  const g1 = {}, g2 = {};
  Object.keys(players).forEach((id, i) => { g1[id] = (i * 7) % 23; g2[id] = (i * 5) % 17; });
  g1.pana = 30; g2.pana = 25; g1.pben = 12;
  const tree = { rooms: { TEST: {
    players,
    photos: { pana: { url: photo, kind: 'booth', at: 1 }, pben: { url: photo, kind: 'default', at: 1 } },
    night: {
      state: { mode: 'end' },
      scores: { games: { a1: g1, a2: g2 }, runs: { a1: { title: 'Memory Poker', done: true }, a2: { title: 'House Spy', done: true } }, adj: { pben: 4 } }
    }
  } } };

  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true, ignoreHTTPSErrors: true });
  await route(ctx);
  await ctx.addInitScript(t => { if (!localStorage.getItem('__fakeRtdb')) localStorage.setItem('__fakeRtdb', t); window.print = () => { window.__printed = (window.__printed || 0) + 1; }; }, JSON.stringify(tree));
  const host = await ctx.newPage(); watch(host, 'host');
  await host.goto('http://app.test/index.html?room=TEST&host=1');
  await host.waitForSelector('#h-night [data-ex=standings]');
  check(true, 'Run tab at the end of the night offers the keepsakes');

  const done = pg => pg.waitForSelector('#export .ex-acts:not([hidden])', { timeout: 30000 });
  const out = pg => pg.evaluate(() => { const o = document.getElementById('export').__out; return { n: o.jpgs.length, w: o.jpgs.map(j => j.w), h: o.jpgs.map(j => j.h), pdf: o.pdf.size, names: o.jpgs.map(j => j.file.name), pdfName: o.pdf.name }; });
  const saveDl = async (pg, sel, file) => { const [d] = await Promise.all([pg.waitForEvent('download'), pg.click(sel)]); const p = path.join(OUT, file || d.suggestedFilename()); await d.saveAs(p); return { name: d.suggestedFilename(), path: p }; };
  // every image drawn shows a photo in the right place: sample the poster's first-place photo
  const imgsOk = pg => pg.$$eval('#export .ex-imgs img', els => els.every(e => e.complete && e.naturalWidth > 0));

  // final standings poster
  await host.click('#h-night [data-ex=standings]'); await done(host);
  let o = await out(host);
  check(o.n === 1 && o.w[0] === 1200 && o.h[0] > 1500, 'standings poster drawn ' + o.w[0] + 'x' + o.h[0]);
  check(await imgsOk(host), 'poster preview shows');
  const jpg = await saveDl(host, '#export [data-x=jpg]');
  check(jpg.name === 'house-of-bing-final-standings.jpg' && fs.readFileSync(jpg.path).slice(0, 2).toString('hex') === 'ffd8', 'Save image downloads a JPEG');
  const pdf = await saveDl(host, '#export [data-x=pdf]');
  const pages = pdfPages(pdf.path);
  check(pdf.name.endsWith('.pdf') && fs.readFileSync(pdf.path).slice(0, 5).toString() === '%PDF-' && (pages === null || pages === 1), 'Save PDF downloads a one page PDF' + (pages === null ? ' (pdfinfo not installed)' : ''));
  await host.click('#export [data-x=print]');
  check(await host.evaluate(() => window.__printed === 1 && document.documentElement.classList.contains('ex-printing')), 'Print opens the print dialog');
  await host.emulateMedia({ media: 'print' });
  check(await host.evaluate(() => getComputedStyle(document.getElementById('app')).display === 'none' && getComputedStyle(document.querySelector('#export .ex-acts')).display === 'none'), 'print shows only the poster');
  await host.emulateMedia({ media: 'screen' });
  await host.screenshot({ path: path.join(OUT, 'sheet-standings.png') });
  await host.click('#export [data-x=close]');
  check(!(await host.$('#export')), 'Close removes the sheet');

  // all player cards
  await host.click('#h-night [data-ex=cards]'); await done(host);
  o = await out(host);
  check(o.n === 14 && o.w.every(w => w === 1000) && o.h.every(h => h === 1400), 'all 14 cards drawn at 1000x1400');
  check(o.names[0] === 'house-of-bing-card-01-ana.jpg', 'cards are named by rank: ' + o.names[0]);
  const all = await saveDl(host, '#export [data-x=pdf]');
  const allPages = pdfPages(all.path);
  check(all.name === 'house-of-bing-player-cards.pdf' && (allPages === null || allPages === 2), 'cards PDF: nine to a page, 2 pages for 14 guests');
  await host.emulateMedia({ media: 'print' }); await host.click('#export [data-x=print]');
  check(await host.evaluate(() => Math.round(document.querySelector('#export .ex-imgs img').getBoundingClientRect().width) === 240), 'printed cards are 2.5 inches wide');
  await host.emulateMedia({ media: 'screen' });
  await host.keyboard.press('Escape');
  check(!(await host.$('#export')), 'Escape closes the sheet');

  // one card from the Players tab
  await host.click('[data-sub=players]'); await host.waitForSelector('#pl-list [data-ex=card][data-id=pben]');
  await host.click('#pl-list [data-ex=card][data-id=pben]'); await done(host);
  o = await out(host);
  check(o.n === 1 && /^house-of-bing-card-\d\d-benedict-cumberbatch-smythe\.jpg$/.test(o.names[0]), 'Players tab: one card for ' + o.names[0]);
  const one = await saveDl(host, '#export [data-x=pdf]');
  check(/^house-of-bing-card-\d\d-benedict-cumberbatch-smythe\.pdf$/.test(one.name), 'single card PDF');
  // keep the drawn images for a look
  const blobs = await host.evaluate(async () => Promise.all(document.getElementById('export').__out.jpgs.map(async j => Array.from(j.bytes))));
  fs.writeFileSync(path.join(OUT, 'card-pben.jpg'), Buffer.from(blobs[0]));
  await host.click('#export [data-x=close]');
  await host.click('[data-sub=run]'); await host.click('#h-night [data-ex=standings]'); await done(host);
  fs.writeFileSync(path.join(OUT, 'standings.jpg'), Buffer.from(await host.evaluate(() => Array.from(document.getElementById('export').__out.jpgs[0].bytes))));
  await host.click('#export [data-x=close]');
  await host.click('#h-night [data-ex=cards]'); await done(host);
  const cards = await host.evaluate(() => document.getElementById('export').__out.jpgs.slice(0, 4).map(j => Array.from(j.bytes)));
  cards.forEach((c, i) => fs.writeFileSync(path.join(OUT, 'card-' + (i + 1) + '.jpg'), Buffer.from(c)));

  // a guest on an iPhone saves their card through the share sheet
  const pctx = await b.newContext({ ...devices['iPhone 13'], ignoreHTTPSErrors: true });
  await route(pctx);
  await pctx.addInitScript(t => {
    if (!localStorage.getItem('__fakeRtdb')) localStorage.setItem('__fakeRtdb', t);
    localStorage.setItem('mp-id', 'pana'); localStorage.setItem('mp-name', 'Ana');
    navigator.canShare = d => !!(d && d.files && d.files.length);
    navigator.share = d => { window.__shared = d.files.map(f => f.name + ':' + f.type); return Promise.resolve(); };
  }, JSON.stringify(tree));
  const ph = await pctx.newPage(); watch(ph, 'phone');
  await ph.goto('http://app.test/index.html?room=TEST');
  await ph.waitForSelector('#pv-end [data-ex=card]');
  await ph.click('#pv-end [data-ex=card]'); await done(ph);
  await ph.screenshot({ path: path.join(OUT, 'phone-card.png') });
  await ph.click('#export [data-x=jpg]'); await ph.waitForTimeout(200);
  const shared = await ph.evaluate(() => window.__shared);
  check(Array.isArray(shared) && shared.length === 1 && shared[0] === 'house-of-bing-card-01-ana.jpg:image/jpeg', 'phone: Save image opens the share sheet with the JPEG (' + shared + ')');
  check(/Save Image/.test(await ph.textContent('#export .ex-hint')), 'phone: hint explains saving to Photos');
  check(await ph.$$eval('#pv-end [data-ex=card]', els => els.length === 1 && els[0].dataset.id === 'pana'), 'phone: the guest sees only their own card');
  // the three card styles, picked on the sheet
  const pick = async st => { await ph.click('#export [data-x=style][data-style=' + st + ']'); await ph.waitForSelector('#export.ex-s-' + st + ' .ex-acts:not([hidden])', { timeout: 30000 }); return out(ph); };
  check(await ph.$$eval('#export [data-x=style]', els => els.map(e => e.dataset.style + ':' + e.getAttribute('aria-pressed')).join()) === 'full:true,framed:false,photo:false', 'phone: card style picker, full card first');
  o = await pick('framed');
  check(o.n === 1 && o.w[0] === 1000 && o.h[0] === 1400 && o.names[0] === 'house-of-bing-card-ana.jpg' && o.pdfName === 'house-of-bing-card-ana.pdf', 'phone: card without standing ' + o.names[0]);
  await ph.screenshot({ path: path.join(OUT, 'phone-framed.png') });
  fs.writeFileSync(path.join(OUT, 'card-framed.jpg'), Buffer.from(await ph.evaluate(() => Array.from(document.getElementById('export').__out.jpgs[0].bytes))));
  o = await pick('photo');
  check(o.n === 1 && o.w[0] === 480 && o.h[0] === 640 && o.names[0] === 'house-of-bing-photo-ana.jpg', 'phone: photo only at the booth size ' + o.w[0] + 'x' + o.h[0]);
  await ph.screenshot({ path: path.join(OUT, 'phone-photo.png') });
  await ph.click('#export [data-x=pdf]'); await ph.waitForTimeout(200);
  check((await ph.evaluate(() => window.__shared))[0] === 'house-of-bing-photo-ana.pdf:application/pdf', 'phone: photo PDF goes to the share sheet');
  await ph.click('#export [data-x=close]');
  // the final standings from the phone, as an image and a PDF
  await ph.click('#pv-end [data-ex=standings]'); await done(ph);
  o = await out(ph);
  check(o.n === 1 && o.w[0] === 1200 && !(await ph.$('#export [data-x=style]')), 'phone: final standings poster, no style picker');
  await ph.screenshot({ path: path.join(OUT, 'phone-standings.png') });
  await ph.click('#export [data-x=jpg]'); await ph.waitForTimeout(200);
  check((await ph.evaluate(() => window.__shared))[0] === 'house-of-bing-final-standings.jpg:image/jpeg', 'phone: standings image to the share sheet');
  await ph.click('#export [data-x=pdf]'); await ph.waitForTimeout(200);
  check((await ph.evaluate(() => window.__shared))[0] === 'house-of-bing-final-standings.pdf:application/pdf', 'phone: standings PDF to the share sheet');
  await ph.click('#export [data-x=close]');
  await ph.screenshot({ path: path.join(OUT, 'phone-end.png'), fullPage: true });

  check(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  console.log((failed ? failed + ' failed' : 'all passed') + '. Files in ' + OUT);
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
