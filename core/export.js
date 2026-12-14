/* Keepsakes: the final standings poster and a player card per guest, drawn on a canvas in the
   VCT look, saved as JPEG or PDF, shared to Photos on iPhone and iPad, or printed.
   Everything renders in the browser. Guest photos are data URLs (rooms/CODE/photos/{id}), so the
   canvas is never tainted; guests without a photo get their drawn portrait (core/portrait.js).
   HOBExport.open('standings' | 'card' | 'cards', data, id, opts) shows the preview sheet with the buttons.
   A single card comes in three styles (opts.style, picked on the sheet): 'full' (rank of N, tickets,
   top games), 'framed' (the card frame and name, no standing) and 'photo' (the plain 3:4 portrait).
   data: { rows (HOBBoard.standings), photo: function (id) -> url, room, currency }.
   Pure parts (pdfBytes, cardSheet, posterLayout, fileName) are covered by tests/export.test.js. */
(function () {
  'use strict';
  var RED = '#FF4655', INK = '#0F1923', PANEL = '#1A2530', PANEL2 = '#22303C', PAPER = '#ECE8E1', MUTED = '#8B98A5';
  var DISPLAY = "Anton, Impact, 'Arial Narrow', sans-serif", COND = "'Barlow Condensed', 'Arial Narrow', sans-serif";
  var CARD_W = 1000, CARD_H = 1400, POSTER_W = 1200;

  /* ---------- pure helpers ---------- */
  function ord(n) { var t = n % 100, u = n % 10; return t > 10 && t < 14 ? 'th' : u === 1 ? 'st' : u === 2 ? 'nd' : u === 3 ? 'rd' : 'th'; }
  function slug(s) { return String(s || 'guest').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'guest'; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  var STYLES = [{ key: 'full', label: 'With rank' }, { key: 'framed', label: 'No rank' }, { key: 'photo', label: 'Photo only' }];
  function styleOf(s) { return s === 'framed' || s === 'photo' ? s : 'full'; }
  function fileName(kind, row, ext, style) {
    if (kind === 'standings') return 'house-of-bing-final-standings.' + ext;
    if (kind === 'cards') return 'house-of-bing-player-cards.' + ext;
    style = styleOf(style);
    if (style === 'photo') return 'house-of-bing-photo-' + slug(row.name) + '.' + ext;
    if (style === 'framed') return 'house-of-bing-card-' + slug(row.name) + '.' + ext;
    return 'house-of-bing-card-' + pad(row.rank) + '-' + slug(row.name) + '.' + ext;
  }
  // PDF page for one image: trading card size for cards (2.5 x 3.5 in), 3 x 4 in for a photo,
  // US Letter width for the poster.
  function singlePage(kind, style, w, h) {
    var photo = kind !== 'standings' && styleOf(style) === 'photo';
    var pw = kind === 'standings' ? 612 : photo ? 216 : 180, ph = kind === 'standings' ? 612 * h / w : photo ? 288 : 252;
    return [{ w: pw, h: ph, images: [{ img: 0, x: 0, y: 0, w: pw, h: ph }] }];
  }

  /* Poster geometry for n ranked rows: the top three on a podium, everyone else in a list
     (two columns past eight). Returns the canvas height and where each part goes. */
  function posterLayout(n) {
    var W = POSTER_W, M = 40, head = 300, podTop = head + 30, pod = Math.min(3, n);
    var podH = pod ? 533 + 240 : 0, listTop = podTop + podH + (pod ? 50 : 0);
    var rest = Math.max(0, n - 3), cols = rest > 8 ? 2 : 1, rows = Math.ceil(rest / cols), rowH = 96, gap = 12;
    var colW = cols === 2 ? (W - 2 * M - 20) / 2 : W - 2 * M;
    var listH = rows ? rows * rowH + (rows - 1) * gap : 0;
    return { W: W, M: M, head: head, podTop: podTop, pod: pod, listTop: listTop, cols: cols, rows: rows, rowH: rowH, gap: gap, colW: colW, H: listTop + listH + (rows ? 60 : 10) + 70 };
  }

  /* Print sheet for cards: real trading card size (2.5 x 3.5 in) on US Letter, nine to a page. */
  function cardSheet(count) {
    var pw = 612, ph = 792, cw = 180, ch = 252, cols = 3, rows = 3, ox = (pw - cols * cw) / 2, oy = (ph - rows * ch) / 2, pages = [];
    for (var i = 0; i < count; i++) {
      var k = i % 9, c = k % cols, r = Math.floor(k / cols);
      if (k === 0) pages.push({ w: pw, h: ph, images: [], lines: [] });
      pages[pages.length - 1].images.push({ img: i, x: ox + c * cw, y: ph - oy - (r + 1) * ch, w: cw, h: ch });
    }
    return pages;
  }

  /* A minimal PDF writer for JPEG pages.
     images: [{ bytes: Uint8Array (JPEG), w, h }] in pixels.
     pages: [{ w, h, images: [{ img, x, y, w, h }] }] in points, y from the bottom (PDF space). */
  function pdfBytes(images, pages) {
    var chunks = [], len = 0, offs = [];
    function str(s) { var b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; }
    function put(b) { if (typeof b === 'string') b = str(b); chunks.push(b); len += b.length; }
    function obj(n, body, stream) {
      offs[n] = len; put(n + ' 0 obj\n' + body);
      if (stream) { put('\nstream\n'); put(stream); put('\nendstream'); }
      put('\nendobj\n');
    }
    var nImg = images.length, firstImg = 3, firstPage = firstImg + nImg, total = firstPage + pages.length * 2 - 1;
    put('%PDF-1.4\n'); put(new Uint8Array([37, 226, 227, 207, 211, 10]));
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    var kids = pages.map(function (p, i) { return (firstPage + i * 2) + ' 0 R'; }).join(' ');
    obj(2, '<< /Type /Pages /Kids [' + kids + '] /Count ' + pages.length + ' >>');
    images.forEach(function (im, i) {
      obj(firstImg + i, '<< /Type /XObject /Subtype /Image /Width ' + im.w + ' /Height ' + im.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + im.bytes.length + ' >>', im.bytes);
    });
    function f(n) { return (Math.round(n * 100) / 100).toString(); }
    pages.forEach(function (p, i) {
      var used = {}, draw = '';
      p.images.forEach(function (d) { used[d.img] = 1; draw += 'q ' + f(d.w) + ' 0 0 ' + f(d.h) + ' ' + f(d.x) + ' ' + f(d.y) + ' cm /Im' + d.img + ' Do Q\n'; });
      (p.lines || []).forEach(function (l) { draw += 'q 0.75 G 0.3 w ' + f(l[0]) + ' ' + f(l[1]) + ' m ' + f(l[2]) + ' ' + f(l[3]) + ' l S Q\n'; });
      var xo = Object.keys(used).map(function (k) { return '/Im' + k + ' ' + (firstImg + +k) + ' 0 R'; }).join(' ');
      var content = str(draw);
      obj(firstPage + i * 2, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + f(p.w) + ' ' + f(p.h) + '] /Resources << /XObject << ' + xo + ' >> >> /Contents ' + (firstPage + i * 2 + 1) + ' 0 R >>');
      obj(firstPage + i * 2 + 1, '<< /Length ' + content.length + ' >>', content);
    });
    var xref = len, rows = '0000000000 65535 f \n';
    for (var n = 1; n <= total; n++) rows += ('0000000000' + offs[n]).slice(-10) + ' 00000 n \n';
    put('xref\n0 ' + (total + 1) + '\n' + rows + 'trailer\n<< /Size ' + (total + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
    var out = new Uint8Array(len), at = 0;
    chunks.forEach(function (c) { out.set(c, at); at += c.length; });
    return out;
  }

  /* ---------- drawing ---------- */
  var fontsReady = null;
  function loadFonts() {
    if (fontsReady) return fontsReady;
    var d = typeof document !== 'undefined' ? document : null;
    if (!d || !d.fonts || !d.fonts.load) return (fontsReady = Promise.resolve());
    var all = Promise.all(['100px Anton', '700 40px "Barlow Condensed"', '600 40px "Barlow Condensed"'].map(function (f) { return d.fonts.load(f).catch(function () { }); }));
    return (fontsReady = Promise.race([all, new Promise(function (r) { setTimeout(r, 2500); })]));
  }
  function loadImg(src) {
    return new Promise(function (resolve) {
      if (!src) { resolve(null); return; }
      var im = new Image();
      im.onload = function () { resolve(im); };
      im.onerror = function () { resolve(null); };
      im.src = src;
    });
  }
  var okUrl = function (u) { return typeof u === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(u) ? u : ''; };
  // The guest's photo, or their drawn portrait as an SVG image (safe: no external references).
  function portraitOf(data, row, noDrawings) {
    var url = okUrl(data.photo && data.photo(row.id));
    if (url) return loadImg(url).then(function (im) { return im ? { img: im, photo: true } : null; });
    if (noDrawings || !window.HOBPortrait) return Promise.resolve(null);
    var svg = HOBPortrait.svg(row.id).replace('<svg ', '<svg width="600" height="600" ');
    return loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)).then(function (im) { return im ? { img: im, photo: false } : null; });
  }
  // cut corners like the app's --cut: top right and bottom left
  function cutPath(g, x, y, w, h, c) {
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + w - c, y); g.lineTo(x + w, y + c); g.lineTo(x + w, y + h); g.lineTo(x + c, y + h); g.lineTo(x, y + h - c); g.closePath();
  }
  // draw a portrait into a box: photos cover the box (kept near the top, where the face is);
  // drawings sit at the bottom of the box on a panel.
  function drawPortrait(g, p, x, y, w, h) {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    var bg = g.createLinearGradient(0, y, 0, y + h); bg.addColorStop(0, '#2A3A49'); bg.addColorStop(1, '#16212B');
    g.fillStyle = bg; g.fillRect(x, y, w, h);
    if (p && p.img) {
      var iw = p.img.naturalWidth || p.img.width || 1, ih = p.img.naturalHeight || p.img.height || 1;
      if (p.photo) {
        var s = Math.max(w / iw, h / ih), cw = w / s, ch = h / s;
        g.drawImage(p.img, (iw - cw) / 2, Math.max(0, (ih - ch) * 0.22), cw, ch, x, y, w, h);
      } else {
        var d = Math.min(w, h) * 0.96;
        g.drawImage(p.img, x + (w - d) / 2, y + h - d, d, d);
      }
    }
    g.restore();
  }
  function font(g, weight, size, fam) { g.font = (weight ? weight + ' ' : '') + Math.round(size) + 'px ' + fam; }
  // largest size (down to min) at which text fits maxW; then ellipsis if still too long
  function fit(g, text, maxW, size, min, weight, fam) {
    text = String(text == null ? '' : text);
    for (var s = size; s >= min; s -= 2) { font(g, weight, s, fam); if (g.measureText(text).width <= maxW) return text; }
    font(g, weight, min, fam);
    while (text.length > 1 && g.measureText(text + '…').width > maxW) text = text.slice(0, -1);
    return text + '…';
  }
  function spaced(g, text, x, y, track, align) {
    // letter-spaced caps for labels (canvas letterSpacing is not everywhere yet)
    var w = 0, i, chars = String(text).split('');
    for (i = 0; i < chars.length; i++) w += g.measureText(chars[i]).width + (i < chars.length - 1 ? track : 0);
    var cx = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x, a = g.textAlign; g.textAlign = 'left';
    for (i = 0; i < chars.length; i++) { g.fillText(chars[i], cx, y); cx += g.measureText(chars[i]).width + track; }
    g.textAlign = a; return w;
  }
  function stripes(g, W, H, alpha) {
    g.save(); g.strokeStyle = 'rgba(236,232,225,' + alpha + ')'; g.lineWidth = 2;
    for (var i = -H; i < W; i += 28) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + H, H); g.stroke(); }
    g.restore();
  }
  function dateLine() {
    try { return new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }); } catch (e) { return ''; }
  }
  function canvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  // The plain portrait: the booth photo as taken (3:4), or the drawn portrait on its panel.
  function drawPhoto(row, data, noDrawings) {
    return portraitOf(data, row, noDrawings).then(function (p) {
      var w = 900, h = 1200;
      if (p && p.photo) { w = p.img.naturalWidth || p.img.width || w; h = p.img.naturalHeight || p.img.height || h; }
      var c = canvas(w, h), g = c.getContext('2d');
      if (p && p.photo) g.drawImage(p.img, 0, 0, w, h); else drawPortrait(g, p, 0, 0, w, h);
      return c;
    });
  }

  // One guest's card. n: how many guests were ranked. style: 'full' (default) or 'framed' (no standing).
  function drawCard(row, n, data, noDrawings, style) {
    if (styleOf(style) === 'photo') return drawPhoto(row, data, noDrawings);
    var framed = styleOf(style) === 'framed';
    return Promise.all([loadFonts(), portraitOf(data, row, noDrawings)]).then(function (r) {
      var p = r[1], W = CARD_W, H = CARD_H, c = canvas(W, H), g = c.getContext('2d'), cut = 70, cur = (data.currency || 'tickets').toUpperCase();
      if (framed) return frameOnly(g, p, row, W, H, cut, c);
      g.fillStyle = INK; g.fillRect(0, 0, W, H);
      g.save(); cutPath(g, 0, 0, W, H, cut); g.clip();
      g.fillStyle = PANEL; g.fillRect(0, 0, W, H); stripes(g, W, H, 0.025);
      // photo, fading into the panel
      var ph = 1010; drawPortrait(g, p, 0, 0, W, ph);
      var fade = g.createLinearGradient(0, ph - 420, 0, ph); fade.addColorStop(0, 'rgba(26,37,48,0)'); fade.addColorStop(1, 'rgba(26,37,48,1)');
      g.fillStyle = fade; g.fillRect(0, ph - 420, W, 421);
      var top = g.createLinearGradient(0, 0, 0, 220); top.addColorStop(0, 'rgba(15,25,35,.75)'); top.addColorStop(1, 'rgba(15,25,35,0)');
      g.fillStyle = top; g.fillRect(0, 0, W, 220);
      // header: house name and date
      g.fillStyle = RED; g.fillRect(56, 62, 10, 74);
      font(g, 700, 34, COND); g.fillStyle = PAPER; g.textBaseline = 'alphabetic'; spaced(g, 'THE HOUSE OF BING', 86, 96, 5);
      font(g, 600, 28, COND); g.fillStyle = 'rgba(236,232,225,.7)'; spaced(g, dateLine().toUpperCase(), 86, 132, 3);
      // rank badge, top right
      var bw = 230, bh = 210, bx = W - bw - 50, by = 56;
      g.save(); cutPath(g, bx, by, bw, bh, 28); g.fillStyle = row.rank <= 3 ? RED : INK; g.fill();
      if (row.rank > 3) { g.strokeStyle = RED; g.lineWidth = 5; g.stroke(); }
      g.restore();
      g.fillStyle = '#fff'; g.textAlign = 'center';
      var rk = String(row.rank); font(g, '', rk.length > 1 ? 120 : 140, DISPLAY);
      var rw = g.measureText(rk).width; font(g, 700, 44, COND); var sw = g.measureText(ord(row.rank).toUpperCase()).width;
      var rx = bx + bw / 2 - (rw + sw + 4) / 2;
      g.textAlign = 'left'; font(g, '', rk.length > 1 ? 120 : 140, DISPLAY); g.fillText(rk, rx, by + 165);
      font(g, 700, 44, COND); g.fillText(ord(row.rank).toUpperCase(), rx + rw + 4, by + 92);
      font(g, 700, 26, COND); g.fillStyle = row.rank <= 3 ? 'rgba(255,255,255,.85)' : MUTED; g.textAlign = 'center';
      spaced(g, 'OF ' + n, bx + bw / 2, by + bh - 14, 3, 'center');
      // name
      g.textAlign = 'left'; g.fillStyle = PAPER;
      var name = fit(g, String(row.name || 'Guest').toUpperCase(), W - 120, 150, 70, '', DISPLAY);
      g.fillText(name, 60, 1040);
      g.fillStyle = RED; g.fillRect(60, 1072, 140, 10); g.fillStyle = 'rgba(236,232,225,.18)'; g.fillRect(210, 1076, W - 270, 2);
      // stats
      function stat(x, label, value) {
        font(g, 600, 28, COND); g.fillStyle = MUTED; spaced(g, label, x, 1135, 4);
        font(g, '', 96, DISPLAY); g.fillStyle = PAPER; g.fillText(value, x, 1235);
      }
      stat(60, 'FINAL RANK', row.rank + ord(row.rank).toUpperCase());
      stat(400, cur, String(row.total));
      // best games
      var games = (row.byGame || []).filter(function (b) { return b.pts > 0; }).sort(function (a, b) { return b.pts - a.pts; }).slice(0, 3);
      if (games.length) {
        var gx = 60, gy = 1280; font(g, 700, 28, COND);
        games.forEach(function (b) {
          var t = String(b.title).toUpperCase() + '  ' + b.pts, tw = g.measureText(t).width + 36;
          if (gx + tw > W - 60) return;
          g.save(); cutPath(g, gx, gy, tw, 50, 10); g.fillStyle = PANEL2; g.fill(); g.restore();
          g.fillStyle = PAPER; g.fillText(t, gx + 18, gy + 36); gx += tw + 12;
        });
      }
      g.restore();
      // red edge along the cut shape, and a slash in the bottom right
      g.save(); cutPath(g, 6, 6, W - 12, H - 12, cut - 4); g.strokeStyle = 'rgba(255,70,85,.9)'; g.lineWidth = 6; g.stroke(); g.restore();
      g.save(); g.fillStyle = RED; g.beginPath(); g.moveTo(W - 120, H - 30); g.lineTo(W - 92, H - 30); g.lineTo(W - 60, H - 88); g.lineTo(W - 88, H - 88); g.closePath(); g.fill(); g.restore();
      return c;
    });
  }

  // The card frame with the guest's name and the night, without rank, tickets or games.
  function frameOnly(g, p, row, W, H, cut, c) {
    g.fillStyle = INK; g.fillRect(0, 0, W, H);
    g.save(); cutPath(g, 0, 0, W, H, cut); g.clip();
    g.fillStyle = PANEL; g.fillRect(0, 0, W, H); stripes(g, W, H, 0.025);
    var ph = 1200; drawPortrait(g, p, 0, 0, W, ph);
    var fade = g.createLinearGradient(0, ph - 460, 0, ph); fade.addColorStop(0, 'rgba(26,37,48,0)'); fade.addColorStop(1, 'rgba(26,37,48,1)');
    g.fillStyle = fade; g.fillRect(0, ph - 460, W, 461);
    var top = g.createLinearGradient(0, 0, 0, 220); top.addColorStop(0, 'rgba(15,25,35,.75)'); top.addColorStop(1, 'rgba(15,25,35,0)');
    g.fillStyle = top; g.fillRect(0, 0, W, 220);
    g.fillStyle = RED; g.fillRect(56, 62, 10, 74);
    font(g, 700, 34, COND); g.fillStyle = PAPER; g.textBaseline = 'alphabetic'; spaced(g, 'THE HOUSE OF BING', 86, 96, 5);
    font(g, 600, 28, COND); g.fillStyle = 'rgba(236,232,225,.7)'; spaced(g, dateLine().toUpperCase(), 86, 132, 3);
    g.textAlign = 'left'; g.fillStyle = PAPER;
    g.fillText(fit(g, String(row.name || 'Guest').toUpperCase(), W - 120, 160, 70, '', DISPLAY), 60, 1220);
    g.fillStyle = RED; g.fillRect(60, 1254, 140, 10); g.fillStyle = 'rgba(236,232,225,.18)'; g.fillRect(210, 1258, W - 270, 2);
    font(g, 600, 28, COND); g.fillStyle = MUTED; spaced(g, 'PLAYER', 60, 1316, 6);
    g.restore();
    g.save(); cutPath(g, 6, 6, W - 12, H - 12, cut - 4); g.strokeStyle = 'rgba(255,70,85,.9)'; g.lineWidth = 6; g.stroke(); g.restore();
    g.save(); g.fillStyle = RED; g.beginPath(); g.moveTo(W - 120, H - 30); g.lineTo(W - 92, H - 30); g.lineTo(W - 60, H - 88); g.lineTo(W - 88, H - 88); g.closePath(); g.fill(); g.restore();
    return c;
  }

  // The final standings poster.
  function drawPoster(rows, data, noDrawings) {
    var L = posterLayout(rows.length);
    return Promise.all([loadFonts()].concat(rows.map(function (r) { return portraitOf(data, r, noDrawings); }))).then(function (res) {
      var ps = res.slice(1), W = L.W, M = L.M, c = canvas(W, L.H), g = c.getContext('2d'), cur = (data.currency || 'tickets').toUpperCase();
      g.fillStyle = INK; g.fillRect(0, 0, W, L.H); stripes(g, W, L.H, 0.02);
      g.textBaseline = 'alphabetic';
      // header
      g.fillStyle = RED; g.fillRect(M, 60, 12, 200);
      font(g, 700, 36, COND); g.fillStyle = RED; spaced(g, ('THE HOUSE OF BING · ' + dateLine()).toUpperCase(), M + 36, 100, 5);
      g.fillStyle = PAPER; g.fillText(fit(g, 'FINAL STANDINGS', W - 2 * M - 40, 150, 80, '', DISPLAY), M + 32, 250);
      // podium: second, first, third
      var spots = [{ i: 1, w: 340, drop: 40 }, { i: 0, w: 400, drop: 0 }, { i: 2, w: 340, drop: 70 }], gap = (W - 2 * M - 1080) / 2, x = M;
      spots.forEach(function (s) {
        var r = rows[s.i]; if (!r) { x += s.w + gap; return; }
        var phH = Math.round(s.w * 4 / 3), base = L.podTop + 533 + 240, plTop = L.podTop + 533 + s.drop, phTop = plTop - phH;
        g.save(); cutPath(g, x, phTop, s.w, base - phTop, 26); g.clip();
        drawPortrait(g, ps[s.i], x, phTop, s.w, phH);
        g.fillStyle = s.i === 0 ? RED : PANEL2; g.fillRect(x, plTop, s.w, base - plTop);
        g.restore();
        if (s.i === 0) { g.save(); cutPath(g, x - 3, phTop - 3, s.w + 6, base - phTop + 6, 28); g.strokeStyle = RED; g.lineWidth = 6; g.stroke(); g.restore(); }
        var cx = x + 24;
        font(g, '', 76, DISPLAY); g.fillStyle = '#fff'; var rk = String(r.rank); g.fillText(rk, cx, plTop + 84);
        var rw = g.measureText(rk).width; font(g, 700, 32, COND); g.fillText(ord(r.rank).toUpperCase(), cx + rw + 4, plTop + 46);
        font(g, 700, 30, COND); g.fillStyle = s.i === 0 ? '#fff' : PAPER; g.textAlign = 'right'; g.fillText(r.total + ' ' + cur, x + s.w - 22, plTop + 84); g.textAlign = 'left';
        var nm = fit(g, String(r.name).toUpperCase(), s.w - 48, 50, 26, '', DISPLAY); g.fillStyle = '#fff'; g.fillText(nm, cx, plTop + 146);
        x += s.w + gap;
      });
      // everyone else
      rows.slice(3).forEach(function (r, k) {
        var col = L.cols === 2 ? Math.floor(k / L.rows) : 0, row = L.cols === 2 ? k % L.rows : k;
        var rx = M + col * (L.colW + 20), ry = L.listTop + row * (L.rowH + L.gap), w = L.colW, h = L.rowH;
        g.save(); cutPath(g, rx, ry, w, h, 14); g.fillStyle = PANEL; g.fill(); g.restore();
        font(g, '', 52, DISPLAY); g.fillStyle = MUTED; g.textAlign = 'center'; g.fillText(String(r.rank), rx + 46, ry + 68); g.textAlign = 'left';
        drawPortrait(g, ps[3 + k], rx + 92, ry + 8, 60, 80);
        font(g, '', 46, DISPLAY); var tot = String(r.total), tw = g.measureText(tot).width;
        font(g, 700, 22, COND); var cw = g.measureText(cur).width;
        var nameW = w - 92 - 60 - 24 - tw - cw - 40;
        g.fillStyle = PAPER; g.fillText(fit(g, String(r.name).toUpperCase(), nameW, 44, 26, '', DISPLAY), rx + 172, ry + (L.cols === 2 ? 64 : 56));
        if (L.cols === 1) {
          var tags = (r.byGame || []).map(function (b) { return b.title + ' ' + b.pts; }).join(' · ');
          if (tags) { g.fillStyle = MUTED; g.fillText(fit(g, tags.toUpperCase(), nameW, 22, 18, 600, COND), rx + 174, ry + 84); }
        }
        font(g, '', 46, DISPLAY); g.fillStyle = PAPER; g.textAlign = 'right'; g.fillText(tot, rx + w - 22 - cw - 8, ry + 66);
        font(g, 700, 22, COND); g.fillStyle = MUTED; g.fillText(cur, rx + w - 22, ry + 66); g.textAlign = 'left';
      });
      // footer
      g.fillStyle = RED; g.fillRect(M, L.H - 64, 80, 8);
      font(g, 600, 26, COND); g.fillStyle = MUTED; spaced(g, ('THANKS FOR PLAYING' + (data.room ? ' · ROOM ' + data.room : '')).toUpperCase(), M + 100, L.H - 52, 4);
      return c;
    });
  }

  // canvas -> { blob, bytes, w, h }. A tainted canvas throws; the caller redraws without drawings.
  function toJpeg(c) {
    return new Promise(function (resolve, reject) {
      try {
        c.toBlob(function (b) {
          if (!b) { reject(new Error('Could not make the image.')); return; }
          var w = c.width, h = c.height;
          c.width = c.height = 0; // free the canvas memory (matters on iPhone)
          b.arrayBuffer().then(function (ab) { resolve({ blob: b, bytes: new Uint8Array(ab), w: w, h: h }); }, reject);
        }, 'image/jpeg', 0.92);
      } catch (e) { reject(e); }
    });
  }
  function render(draw) {
    return draw(false).then(toJpeg).catch(function (e) {
      if (e && e.name === 'SecurityError') return draw(true).then(toJpeg);
      throw e;
    });
  }

  /* ---------- the preview sheet ---------- */
  var SHEET = null, URLS = [];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function touch() { try { return matchMedia('(pointer:coarse)').matches; } catch (e) { return false; } }
  function canShare(files) { try { return !!(navigator.canShare && navigator.share && navigator.canShare({ files: files })); } catch (e) { return false; } }
  function download(blob, name) {
    var u = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = u; a.download = name; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
  }
  // On a phone or tablet: the share sheet (Save Image to Photos, Save to Files, AirDrop, Print).
  // Elsewhere, or if sharing fails: plain downloads.
  function save(files, note) {
    if (touch() && canShare(files)) {
      return navigator.share({ files: files }).catch(function (e) {
        if (e && e.name === 'AbortError') return;
        files.forEach(function (f, i) { setTimeout(function () { download(f, f.name); }, i * 300); });
      });
    }
    files.forEach(function (f, i) { setTimeout(function () { download(f, f.name); }, i * 300); });
    if (note) note();
    return Promise.resolve();
  }
  function close() {
    if (!SHEET) return;
    SHEET.remove(); SHEET = null; document.documentElement.classList.remove('ex-printing');
    URLS.forEach(function (u) { URL.revokeObjectURL(u); }); URLS = [];
  }

  /* kind: 'standings' | 'card' | 'cards'. id: the guest for 'card'. opts.style: the card style. */
  function open(kind, data, id, opts) {
    close();
    var style = styleOf(opts && opts.style);
    var rows = data.rows || [], n = rows.length, list = kind === 'standings' ? null : kind === 'card' ? rows.filter(function (r) { return r.id === id; }) : rows.slice();
    if (list && !list.length) return Promise.resolve(null);
    var title = kind === 'standings' ? 'Final standings' : kind === 'card' ? list[0].name + (style === 'photo' ? '\'s photo' : '\'s card') : 'All player cards';
    var picker = kind === 'card' ? '<div class="ex-pick" role="group" aria-label="Style">' + STYLES.map(function (s) {
      return '<button class="btn sm' + (s.key === style ? '' : ' ghost') + '" data-x="style" data-style="' + s.key + '" aria-pressed="' + (s.key === style) + '">' + esc(s.label) + '</button>';
    }).join('') + '</div>' : '';
    SHEET = document.createElement('div'); SHEET.id = 'export'; SHEET.className = 'ex-sheet ex-' + kind + (kind === 'card' ? ' ex-s-' + style : ''); SHEET.setAttribute('role', 'dialog'); SHEET.setAttribute('aria-label', title);
    SHEET.innerHTML = '<div class="ex-bar"><div class="ex-title">' + esc(title) + '</div><button class="btn ghost sm" data-x="close">Close</button></div>' + picker +
      '<div class="ex-status">Drawing' + (list && list.length > 1 ? ' ' + list.length + ' cards' : '') + '…</div><div class="ex-imgs"></div>' +
      '<div class="ex-acts" hidden><button class="btn" data-x="jpg">' + (list && list.length > 1 ? 'Save images' : 'Save image') + '</button><button class="btn ghost" data-x="pdf">Save PDF</button><button class="btn ghost" data-x="print">Print</button></div>' +
      '<p class="hint ex-hint" hidden></p>';
    document.body.appendChild(SHEET);
    var sheet = SHEET, out = { kind: kind, style: kind === 'card' ? style : null, jpgs: [], pdf: null };
    sheet.addEventListener('click', function (e) {
      var b = e.target.closest('[data-x]'); if (!b) return;
      var x = b.dataset.x;
      if (x === 'close') close();
      else if (x === 'style') { if (b.dataset.style !== style) open(kind, data, id, { style: b.dataset.style }); }
      else if (x === 'jpg') save(out.jpgs.map(function (j) { return j.file; }), function () { if (out.jpgs.length > 1) hint('If only one image downloaded, allow this site to download several files.'); });
      else if (x === 'pdf') save([out.pdf]);
      else if (x === 'print') { document.documentElement.classList.add('ex-printing'); window.print(); }
    });
    function hint(t) { var h = sheet.querySelector('.ex-hint'); h.hidden = false; h.textContent = t; }
    // draw one at a time so a phone never holds more than one big canvas
    var jobs = kind === 'standings' ? [{ draw: function (nd) { return drawPoster(rows, data, nd); }, name: fileName('standings', null, 'jpg') }]
      : list.map(function (r) { return { draw: function (nd) { return drawCard(r, n, data, nd, kind === 'card' ? style : 'full'); }, name: fileName('card', r, 'jpg', kind === 'card' ? style : 'full') }; });
    var chain = Promise.resolve(), imgs = sheet.querySelector('.ex-imgs');
    jobs.forEach(function (j, i) {
      chain = chain.then(function () {
        if (SHEET !== sheet) throw new Error('closed');
        sheet.querySelector('.ex-status').textContent = jobs.length > 1 ? 'Drawing card ' + (i + 1) + ' of ' + jobs.length + '…' : 'Drawing…';
        return render(j.draw);
      }).then(function (r) {
        r.file = new File([r.blob], j.name, { type: 'image/jpeg' }); out.jpgs.push(r);
        var u = URL.createObjectURL(r.blob); URLS.push(u);
        var im = document.createElement('img'); im.src = u; im.alt = j.name; im.width = r.w; im.height = r.h; imgs.appendChild(im);
      });
    });
    return chain.then(function () {
      var pages;
      if (kind === 'cards') pages = cardSheet(out.jpgs.length);
      else pages = singlePage(kind, style, out.jpgs[0].w, out.jpgs[0].h);
      var pdf = pdfBytes(out.jpgs.map(function (j) { return { bytes: j.bytes, w: j.w, h: j.h }; }), pages);
      out.pdf = new File([pdf], fileName(kind, list && list[0], 'pdf', style), { type: 'application/pdf' });
      sheet.querySelector('.ex-status').hidden = true; sheet.querySelector('.ex-acts').hidden = false;
      hint(touch() ? (canShare([out.jpgs[0].file]) ? 'Save image opens the share sheet: pick Save Image to keep it in Photos. You can also press and hold a picture.' : 'Press and hold a picture to save it to Photos.')
        : kind === 'cards' ? 'The PDF and Print lay the cards out at trading card size, nine to a page.' : 'Save image downloads a JPEG. Save PDF or Print for paper.');
      sheet.__out = out; // for tests
      return out;
    }).catch(function (e) {
      if (e && e.message === 'closed') return null;
      var st = sheet.querySelector('.ex-status'); st.hidden = false; st.textContent = 'Could not draw this: ' + ((e && e.message) || e);
      return null;
    });
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('afterprint', function () { document.documentElement.classList.remove('ex-printing'); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && SHEET) close(); });
  }

  var api = { open: open, close: close, pdfBytes: pdfBytes, cardSheet: cardSheet, posterLayout: posterLayout, fileName: fileName, singlePage: singlePage, styles: STYLES, slug: slug, drawCard: drawCard, drawPoster: drawPoster };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.HOBExport = api;
})();
