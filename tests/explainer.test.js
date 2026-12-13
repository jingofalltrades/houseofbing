// Animated explainers: every scene a script names exists, and each renders with tonight's numbers.
const test = require('node:test'), assert = require('node:assert');
const N = require('../core/narrator.js'), X = require('../core/explainer.js');
const SCRIPTS = require('../narration/scripts.js'), SCENES = require('../narration/scenes.js');

test('every scene named in narration/scripts.js exists in narration/scenes.js', () => {
  Object.keys(SCRIPTS).forEach(g => SCRIPTS[g].lines.forEach(L => {
    if (L.scene) assert.ok(SCENES[g] && typeof SCENES[g][L.scene] === 'function', g + '/' + L.id + ' names missing scene ' + L.scene);
  }));
});

test('memory poker: every line has a picture with the settings filled in', () => {
  const s = { handPoints: '0,3,5,7,9,11,13,16,25', placements: '2', perfect: 3, rounds: 4, memorizeSec: 15 };
  const f = N.facts('memory-poker', s, 8), ls = N.lines('memory-poker', s, 8);
  assert.ok(X.has('memory-poker'));
  ls.forEach(L => {
    const h = X.html('memory-poker', L, f, { title: 'Memory Poker', gameNo: 'Game 1 of 3' });
    assert.ok(h.length > 100, L.id + ' renders');
    assert.ok(!/undefined|NaN/.test(h), L.id + ' has no blanks: ' + h);
  });
  const get = id => X.html('memory-poker', ls.find(L => L.id === id), f, {});
  assert.match(get('cards'), /<b>15<\/b>/);
  assert.match(get('hands'), /Straight flush<\/span><i><\/i><b>\+25/);
  assert.match(get('first'), /\+9<\/strong>/); // three of a kind 7 + best hand 2
  assert.match(get('perfect'), /\+3<\/b>/);
  assert.equal((get('rounds').match(/xp-node/g) || []).length, 4);
});

test('a game without scenes keeps the plain layout', () => {
  assert.equal(X.has('house-spy'), false);
  assert.equal(X.html('house-spy', { id: 'open', show: 'title' }, {}, {}), '');
});
