/* Stand-in portraits: flat geometric busts in black tie, picked from the player's id so each
   guest keeps the same look on every screen. A guest's photo (rooms/CODE/photos/{id}: a 480x640
   JPEG data URL from the photo booth, or a default photo the host loaded) replaces the drawing.
   HOBPortrait.svg(id) returns SVG markup; HOBPortrait.html(player, cls, url) returns the photo or the drawing. */
(function () {
  'use strict';
  var SKIN = ['#F3D5B8', '#E6BE9A', '#D2A27A', '#B47E56', '#8A5A3B', '#5E3D2A'];
  var HAIR = ['#141414', '#141414', '#2E1D12', '#5A3820', '#B98B4A', '#8C8C8C', '#6E2E17'];
  var STYLES = ['part', 'long', 'curly', 'bun', 'braids', 'cap', 'buzz', 'knot', 'bob', 'bald'];
  var TIES = ['bow', 'bow', 'bow', 'pearls'];

  function hash(s) { s = String(s || ''); var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function pick(a, h, salt) { var x = Math.imul(h ^ Math.imul(salt, 0x9E3779B1), 0x85EBCA6B); x ^= x >>> 13; x = Math.imul(x, 0xC2B2AE35); x ^= x >>> 16; return a[(x >>> 0) % a.length]; }

  // Hair drawn behind the head (long styles) and in front of it (everything else).
  function hairBack(style, c) {
    if (style === 'long') return '<polygon points="30,30 50,14 70,30 72,66 60,58 40,58 28,66" fill="' + c + '"/>';
    if (style === 'braids') return '<polygon points="31,30 50,15 69,30 68,46 32,46" fill="' + c + '"/>' + braid(33, 44, c) + braid(67, 44, c);
    if (style === 'bob') return '<polygon points="30,30 50,15 70,30 71,50 62,52 38,52 29,50" fill="' + c + '"/>';
    return '';
  }
  function braid(x, y, c) {
    var s = '';
    for (var i = 0; i < 5; i++) { var yy = y + i * 4.2; s += '<polygon points="' + x + ',' + yy + ' ' + (x + 2.4) + ',' + (yy + 2.1) + ' ' + x + ',' + (yy + 4.2) + ' ' + (x - 2.4) + ',' + (yy + 2.1) + '" fill="' + c + '"/>'; }
    return s;
  }
  function hairFront(style, c) {
    switch (style) {
      case 'part': return '<polygon points="32,34 34,22 46,15 62,17 69,26 68,35 63,26 49,24 40,27" fill="' + c + '"/>';
      case 'long': return '<polygon points="33,33 38,20 50,15 62,20 67,33 58,25 50,22 42,25" fill="' + c + '"/>';
      case 'curly': {
        var s = '', xs = [34, 41, 48, 55, 62, 67, 31, 38, 45, 52, 59, 66];
        xs.forEach(function (x, i) { s += '<circle cx="' + x + '" cy="' + (i < 6 ? 19 + (i % 2) * 2 : 26 + (i % 2)) + '" r="' + (i < 6 ? 6 : 4.6) + '" fill="' + c + '"/>'; });
        return s;
      }
      case 'bun': return '<circle cx="50" cy="11" r="6" fill="' + c + '"/><polygon points="33,32 37,21 50,16 63,21 67,32 60,25 40,25" fill="' + c + '"/>';
      case 'braids': return '<polygon points="34,33 38,21 50,15 62,21 66,33 51,23 49,23" fill="' + c + '"/>';
      case 'cap': return '<polygon points="32,29 35,18 50,13 65,18 68,29" fill="#121212"/><polygon points="20,30 68,27 68,31 24,33" fill="#121212"/><rect x="62" y="20" width="2.5" height="4" fill="#F4F1E8"/>';
      case 'buzz': return '<polygon points="34,29 38,21 50,18 62,21 66,29 62,25 38,25" fill="' + c + '"/>';
      case 'knot': return '<polygon points="50,6 55,12 50,18 45,12" fill="' + c + '"/><polygon points="35,30 40,21 50,18 60,21 65,30 57,24 43,24" fill="' + c + '"/>';
      case 'bob': return '<polygon points="32,36 36,21 50,15 64,21 68,36 62,26 50,23 38,26" fill="' + c + '"/>';
      default: return '';
    }
  }

  function svg(id) {
    var h = hash(id), skin = pick(SKIN, h, 1), hair = pick(HAIR, h, 2), style = pick(STYLES, h, 3), tie = pick(TIES, h, 4);
    var gold = '#D4AF5A', goldDark = '#9C7A2E';
    var neckwear = tie === 'pearls'
      ? [44, 47, 50, 53, 56].map(function (x, i) { return '<circle cx="' + x + '" cy="' + (63 + Math.abs(i - 2) * -1 + 2) + '" r="1.5" fill="#F4F1E8"/>'; }).join('')
      : '<polygon points="43,62 50,65 43,68" fill="' + gold + '"/><polygon points="57,62 50,65 57,68" fill="' + goldDark + '"/><rect x="48.6" y="63.6" width="2.8" height="2.8" fill="' + gold + '"/>';
    return '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">' +
      hairBack(style, hair) +
      // tuxedo: black triangle with a lighter right facet, white shirt front
      '<polygon points="12,62 88,62 50,100" fill="#101010"/><polygon points="50,62 88,62 50,100" fill="#1E1E1E"/>' +
      '<polygon points="41,62 59,62 50,79" fill="#F4F1E8"/>' +
      '<polygon points="41,62 45,62 50,79" fill="#D9D4C7"/>' +
      // neck and face: flat top, pointed chin, shaded right half
      '<rect x="44" y="50" width="12" height="13" fill="' + skin + '"/><rect x="50" y="50" width="6" height="13" fill="#000" opacity=".12"/>' +
      '<polygon points="34,28 66,28 66,42 50,57 34,42" fill="' + skin + '"/><polygon points="50,28 66,28 66,42 50,57" fill="#000" opacity=".08"/>' +
      hairFront(style, hair) + neckwear + '</svg>';
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var okUrl = function (u) { return typeof u === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(u) ? u : ''; };
  // url: the guest's photo (rooms/CODE/photos/{id}.url); falls back to an older players/{id}/photo, then the drawing.
  function html(p, cls, url) {
    p = p || {};
    var photo = okUrl(url) || okUrl(p.photo);
    return '<span class="portrait' + (cls ? ' ' + cls : '') + (photo ? ' photo' : '') + '">' + (photo ? '<img src="' + esc(photo) + '" alt="">' : svg(p.id)) + '</span>';
  }

  // Draws the centre of an image or video frame into a w x h JPEG data URL (cover crop).
  // lift moves the crop up by that share of the spare height, so heads are not cut at the top.
  function crop(src, sw, sh, w, h, lift, mirror) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var scale = Math.max(w / sw, h / sh), cw = w / scale, ch = h / scale;
    var sx = (sw - cw) / 2, sy = Math.max(0, (sh - ch) / 2 - (sh - ch) * (lift || 0));
    var g = c.getContext('2d');
    if (mirror) { g.translate(w, 0); g.scale(-1, 1); }
    g.drawImage(src, sx, sy, cw, ch, 0, 0, w, h);
    return c.toDataURL('image/jpeg', 0.82);
  }
  // Booth photos and default photos: 3:4 portrait, 480 x 640 (about 40 to 60 KB).
  var W = 480, H = 640;
  function fromFile(file, w, h) {
    w = w || W; h = h || H;
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//.test(file.type)) { reject(new Error('Pick an image file.')); return; }
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(crop(img, img.naturalWidth, img.naturalHeight, w, h, 0.5)); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Could not read that image.')); };
      img.src = url;
    });
  }
  function fromVideo(video, mirror) { return crop(video, video.videoWidth, video.videoHeight, W, H, 0, mirror); }

  var api = { svg: svg, html: html, fromFile: fromFile, fromVideo: fromVideo, hash: hash, STYLES: STYLES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.HOBPortrait = api;
})();
