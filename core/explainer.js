/* Animated explainers: the TV picture under each narrator line, in the style of a game-show rules
   explainer (flat diagrams that build up step by step, the narrator's words as a subtitle).
   Scenes live in narration/scenes.js; a line in narration/scripts.js picks one with  scene: '<name>'.
   A game with no scenes keeps the plain text layout in core/shell.js.
   Exposes window.HOBExplainer: has(game), html(game, line, facts, ctx), hit('boom'|'step'|'slam'), unlock(). */
(function () {
  'use strict';
  var SCENES = typeof window !== 'undefined' ? window.HOB_SCENES : require('../narration/scenes.js');
  var SUIT = { S: '♠', H: '♥', D: '♦', C: '♣' };
  var CARDS = typeof window !== 'undefined' ? window.HOBCards : require('./cards.js');
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function st(o) { return ' style="--d:' + (o.d || 0) + (o.style ? ';' + o.style : '') + '"'; }

  /* ---------- drawing helpers handed to every scene ---------- */
  function card(c, o) {
    o = o || {}; var r = c[0] === 'T' ? '10' : c[0], s = c[1];
    if (o.std && CARDS) return '<div class="xc std' + (s === 'H' || s === 'D' ? ' red' : '') + (o.cls ? ' ' + o.cls : '') + '"' + st(o) + '>' + CARDS.svg(c) + (o.l ? '<u>' + esc(o.l) + '</u>' : '') + '</div>';
    return '<div class="xc' + (s === 'H' || s === 'D' ? ' red' : '') + (o.cls ? ' ' + o.cls : '') + '"' + st(o) + '><b>' + r + '</b><i>' + SUIT[s] + '</i>' + (o.l ? '<u>' + esc(o.l) + '</u>' : '') + '</div>';
  }
  function back(l, o) { o = o || {}; return '<div class="xc back' + (o.cls ? ' ' + o.cls : '') + '"' + st(o) + '><span>' + esc(l) + '</span></div>'; }
  /* A card that turns over at its delay: face up to its lettered back, or with cls 'reveal' the other way. */
  function flip(c, l, o) {
    o = o || {};
    return '<div class="xf' + (o.cls ? ' ' + o.cls : '') + '"' + st(o) + '><div class="xf-in">' + card(c, { cls: 'f-front', std: o.std }) + back(l, { cls: 'f-back' }) + '</div></div>';
  }
  /* Tickets as a stack of small diamonds (the pieces in the explainer diagrams). */
  function pips(n, o) {
    o = o || {}; n = Math.max(0, Math.min(30, n | 0)); var h = '';
    for (var i = 0; i < n; i++) h += '<i style="--d:' + ((o.d || 0) + i * 0.35) + '"></i>';
    return '<span class="xp-pips' + (o.cls ? ' ' + o.cls : '') + '">' + h + '</span>';
  }

  function title(f, k) {
    return '<div class="xp-title"><div class="xp-t-kick" style="--d:1">The House of Bing presents</div>' +
      '<div class="xp-t-wrap"><div class="xp-t-slash"><i style="--d:0"></i><i style="--d:1"></i></div>' +
      '<div class="nar-big xp-t-name" style="--d:2">' + esc(k.title) + '</div></div>' +
      (k.gameNo ? '<div class="xp-t-sub" style="--d:6">' + esc(k.gameNo) + '</div>' : '') + '</div>';
  }

  function has(game) { return !!(SCENES && SCENES[game]); }
  /* The stage for one line: its scene, the title card, or '' when the game or line has none. */
  function sceneHTML(game, L, f, ctx) {
    var G = SCENES && SCENES[game]; if (!G || !L) return '';
    var name = L.scene || (L.show === 'title' ? 'title' : '');
    var fn = name === 'title' ? title : G[name]; if (!fn) return '';
    var ps = (ctx.players || []).slice(0, 2);
    while (ps.length < 2) ps.push({ id: 'example-' + ps.length, name: 'Player ' + (ps.length + 1) });
    // the game's card design: scenes call k.card / k.flip as before and get the standard faces when it is set
    var std = ctx.cardStyle === 'standard';
    var kcard = function (c, o) { return card(c, std ? Object.assign({}, o, { std: true }) : o); };
    var kflip = function (c, l, o) { return flip(c, l, std ? Object.assign({}, o, { std: true }) : o); };
    var k = { card: kcard, back: back, flip: kflip, pips: pips, esc: esc, players: ps, title: ctx.title || '', gameNo: ctx.gameNo || '', face: ctx.face || function () { return ''; } };
    return '<div class="xp-scene xp-' + name + '" data-scene="' + name + '">' + fn(f, k) + '</div>';
  }

  var api = { has: has, html: sceneHTML, card: card, pips: pips };
  if (typeof window === 'undefined') { module.exports = api; return; }

  /* ---------- sound hits under the narration: a low boom on the title, a whoosh as a slide swipes out, a thud as the next one lands ---------- */
  var AC = null;
  function hit(kind) {
    var N = window.HOBNarrator; if (N && N.prefs().sound === 'off') return;
    try {
      AC = AC || new (window.AudioContext || window.webkitAudioContext)();
      if (AC.state === 'suspended') AC.resume();
      var t = AC.currentTime, g = AC.createGain(); g.connect(AC.destination);
      if (kind === 'boom') {
        var o = AC.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(38, t + 1.1);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
        o.connect(g); o.start(t); o.stop(t + 1.7);
      } else if (kind === 'slam') {
        var o2 = AC.createOscillator(); o2.type = 'triangle'; o2.frequency.setValueAtTime(150, t); o2.frequency.exponentialRampToValueAtTime(45, t + 0.22);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.45, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
        o2.connect(g); o2.start(t); o2.stop(t + 0.4);
      } else {
        var len = Math.floor(AC.sampleRate * 0.35), buf = AC.createBuffer(1, len, AC.sampleRate), d = buf.getChannelData(0);
        for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
        var src = AC.createBufferSource(), bp = AC.createBiquadFilter(); src.buffer = buf; bp.type = 'bandpass'; bp.Q.value = 0.8;
        bp.frequency.setValueAtTime(500, t); bp.frequency.exponentialRampToValueAtTime(2400, t + 0.3);
        g.gain.setValueAtTime(0.12, t); src.connect(bp); bp.connect(g); src.start(t);
      }
    } catch (e) { }
  }
  /* Call from a click or tap: browsers keep Web Audio silent until the page has been touched. */
  function unlock() {
    try {
      AC = AC || new (window.AudioContext || window.webkitAudioContext)();
      if (AC.state === 'suspended') AC.resume();
      var b = AC.createBuffer(1, 1, 22050), src = AC.createBufferSource(); src.buffer = b; src.connect(AC.destination); src.start(0);
    } catch (e) { }
  }
  api.hit = hit; api.unlock = unlock;
  window.HOBExplainer = api;
})();
