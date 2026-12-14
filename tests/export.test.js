// Unit tests for the keepsakes' pure parts (core/export.js). Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const X = require('../core/export.js');

const latin = b => Buffer.from(b).toString('latin1');

test('pdfBytes writes a valid structure: objects, offsets and page count', () => {
  const jpeg = new Uint8Array([0xFF, 0xD8, 0xFF, 0xD9]);
  const pages = X.cardSheet(11);
  const pdf = X.pdfBytes(Array.from({ length: 11 }, () => ({ bytes: jpeg, w: 1000, h: 1400 })), pages);
  const s = latin(pdf);
  assert.ok(s.startsWith('%PDF-1.4'));
  assert.ok(s.trimEnd().endsWith('%%EOF'));
  assert.match(s, /\/Type \/Pages \/Kids \[[^\]]+\] \/Count 2 >>/);
  // every xref offset points at the start of its object
  const xref = +s.match(/startxref\n(\d+)/)[1];
  assert.ok(s.slice(xref).startsWith('xref\n'));
  const lines = s.slice(xref).split('\n'), count = +lines[1].split(' ')[1];
  for (let n = 1; n < count; n++) {
    const off = +lines[2 + n].slice(0, 10);
    assert.ok(s.slice(off).startsWith(n + ' 0 obj'), 'object ' + n + ' offset');
  }
  // stream lengths match
  for (const m of s.matchAll(/\/Length (\d+) >>\nstream\n/g)) {
    const start = m.index + m[0].length, len = +m[1];
    assert.strictEqual(s.slice(start + len, start + len + 10), '\nendstream');
  }
});

test('cardSheet lays out trading cards nine to a letter page, inside the page', () => {
  const p = X.cardSheet(10);
  assert.strictEqual(p.length, 2);
  assert.strictEqual(p[0].images.length, 9);
  assert.strictEqual(p[1].images.length, 1);
  for (const d of p[0].images) {
    assert.strictEqual(d.w, 180); assert.strictEqual(d.h, 252); // 2.5 x 3.5 in
    assert.ok(d.x >= 0 && d.y >= 0 && d.x + d.w <= 612 && d.y + d.h <= 792);
  }
  // first card top left (PDF y counts from the bottom)
  assert.ok(p[0].images[0].y > p[0].images[3].y);
  assert.ok(p[0].images[0].x < p[0].images[1].x);
  assert.deepStrictEqual(X.cardSheet(0), []);
});

test('posterLayout: podium for the top three, two list columns past eight more', () => {
  const a = X.posterLayout(3), b = X.posterLayout(11), c = X.posterLayout(12), z = X.posterLayout(0);
  assert.strictEqual(a.pod, 3); assert.strictEqual(a.rows, 0);
  assert.strictEqual(b.cols, 1); assert.strictEqual(b.rows, 8);
  assert.strictEqual(c.cols, 2); assert.strictEqual(c.rows, 5);
  assert.ok(c.H < b.H, 'two columns keep a big party poster shorter');
  assert.strictEqual(z.pod, 0);
  assert.ok(z.H > 0);
});

test('file names are safe and sort by rank', () => {
  assert.strictEqual(X.fileName('card', { rank: 3, name: 'Zoë O\'Brien' }, 'jpg'), 'house-of-bing-card-03-zoe-o-brien.jpg');
  assert.strictEqual(X.fileName('card', { rank: 12, name: '🎂' }, 'pdf'), 'house-of-bing-card-12-guest.pdf');
  assert.strictEqual(X.fileName('standings', null, 'pdf'), 'house-of-bing-final-standings.pdf');
  assert.strictEqual(X.fileName('cards', null, 'pdf'), 'house-of-bing-player-cards.pdf');
});

test('single card styles: file names and PDF page sizes', () => {
  const row = { rank: 3, name: 'Ana Lee' };
  assert.strictEqual(X.fileName('card', row, 'jpg'), 'house-of-bing-card-03-ana-lee.jpg');
  assert.strictEqual(X.fileName('card', row, 'jpg', 'framed'), 'house-of-bing-card-ana-lee.jpg');
  assert.strictEqual(X.fileName('card', row, 'pdf', 'photo'), 'house-of-bing-photo-ana-lee.pdf');
  assert.deepStrictEqual(X.styles.map(s => s.key), ['full', 'framed', 'photo']);
  const pg = (k, s, w, h) => { const p = X.singlePage(k, s, w, h)[0]; return [p.w, p.h]; };
  assert.deepStrictEqual(pg('card', 'full', 1000, 1400), [180, 252]);
  assert.deepStrictEqual(pg('card', 'framed', 1000, 1400), [180, 252]);
  assert.deepStrictEqual(pg('card', 'photo', 480, 640), [216, 288]);
  assert.deepStrictEqual(pg('standings', 'photo', 1200, 2400), [612, 1224]);
});
