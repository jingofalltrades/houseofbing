/* Fragments. Game module for The House of Bing.
   A team memory game, after Fragments of Memory from The Devil's Plan, made easier and faster.
   Everyone studies a busy party scene on the TV. Then teams answer questions about it, one
   captain locking in each answer. Halfway through, the TV shows a few fragments of the scene again.
   The scene and its questions are generated, so every game is new and needs no prep. */
(function () {
  'use strict';
  var DEFAULTS = { questions: 8, memorizeSec: 60, answerSec: 20, teamSize: 5, fragmentSec: 10, fragmentRooms: 2, phoneScene: false, placements: '6,4,3,2,1', participation: 1 };

  /* ---------- scene generation (pure) ---------- */
  var ROOMS = ['Kitchen', 'Lounge', 'Dance Floor', 'Game Room', 'Balcony', 'Bar', 'Photo Booth', 'Hallway'];
  var COLORS = { red: '#E8424F', blue: '#3D7BE0', green: '#2FAE6B', yellow: '#F2C230', purple: '#8E5BD6', orange: '#F08A2C' };
  var CNAMES = Object.keys(COLORS);
  var SKIN = ['#F2D1B3', '#E0AC86', '#C68A5E', '#8D5A3B', '#5E3A24'];
  var ITEMS = ['balloon', 'drink', 'phone', 'gift', 'cake'];
  var HATS = ['party hat', 'cap'];
  var BANNERS = ['HOUSE WINS', 'LUCKY 7', 'NO RULES', 'VIP ONLY', 'PARTY ON', 'ALL IN', 'GAME ON', 'TRUST NO ONE'];
  var TIMES = ['8:15', '9:40', '10:05', '11:30', '12:50', '7:25', '6:45', '3:10'];

  function rng(seed) { var a = seed >>> 0; return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function rint(r, lo, hi) { return lo + Math.floor(r() * (hi - lo + 1)); }
  function rpick(r, a) { return a[Math.floor(r() * a.length)]; }
  function rshuf(r, a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  /* Three floors of two rooms each. Returns plain data that every screen renders the same way. */
  function makeScene(seed) {
    var r = rng(seed), names = rshuf(r, ROOMS).slice(0, 6), rooms = [], people = [], W = 1600, H = 900, top = 40, fh = (H - top - 20) / 3;
    for (var f = 0; f < 3; f++) {
      var split = rint(r, 640, 960);
      [[20, split], [split, W - 20]].forEach(function (xs, k) {
        rooms.push({ name: names[f * 2 + k], x: xs[0], y: top + f * fh, w: xs[1] - xs[0], h: fh, props: {} });
      });
    }
    rooms.forEach(function (rm, i) {
      var n = rint(r, 4, 7), slots = rshuf(r, [0, 1, 2, 3, 4, 5, 6, 7, 8]).slice(0, n).sort(function (a, b) { return a - b; });
      slots.forEach(function (s) {
        people.push({ room: i, x: rm.x + 60 + s * (rm.w - 120) / 8, shirt: rpick(r, CNAMES), skin: rpick(r, SKIN), hat: r() < 0.3 ? rpick(r, HATS) : '', hatColor: rpick(r, CNAMES), item: r() < 0.55 ? rpick(r, ITEMS) : '', itemColor: rpick(r, CNAMES), glasses: r() < 0.25, dance: r() < 0.2 });
      });
    });
    // unique things questions can point at
    var uniq = rshuf(r, people.map(function (_, i) { return i; }));
    people.forEach(function (p) { if (p.hat === 'crown') p.hat = ''; if (p.item === 'microphone') p.item = ''; });
    people[uniq[0]].hat = 'crown'; people[uniq[1]].item = 'microphone'; people[uniq[1]].dance = true;
    var rr = rshuf(r, [0, 1, 2, 3, 4, 5]);
    rooms[rr[0]].props.dog = true; rooms[rr[1]].props.banner = rpick(r, BANNERS);
    var times = rshuf(r, TIMES); rooms[rr[2]].props.clock = times[0]; rooms[rr[3]].props.clock = times[1];
    rooms[rr[4]].props.tv = rint(r, 2, 9);
    rooms.forEach(function (rm) { rm.props.balloons = rint(r, 0, 4); });
    return { seed: seed, w: W, h: H, rooms: rooms, people: people };
  }

  /* Questions with four options, built from the scene. */
  function makeQuestions(scene, count, seed) {
    var r = rng(seed ^ 0x9e3779b9), qs = [], S = scene, roomNames = S.rooms.map(function (x) { return x.name; });
    function opts(correct, pool) {
      var o = [correct], p = rshuf(r, pool.filter(function (x) { return String(x) !== String(correct); }));
      for (var i = 0; o.length < 4 && i < p.length; i++) if (o.indexOf(p[i]) < 0) o.push(p[i]);
      o = rshuf(r, o.map(String));
      if (o.every(function (x) { return /^\d+$/.test(x); })) o.sort(function (a, b) { return a - b; });
      return { options: o, answer: o.indexOf(String(correct)) };
    }
    function nums(n) { var a = []; for (var d = -3; d <= 3; d++) if (n + d >= 0 && d) a.push(n + d); return a; }
    var crown = S.people.find(function (p) { return p.hat === 'crown'; }), mic = S.people.find(function (p) { return p.item === 'microphone'; });
    var dogRoom = S.rooms.findIndex(function (x) { return x.props.dog; }), banRoom = S.rooms.findIndex(function (x) { return x.props.banner; });
    var clocks = S.rooms.map(function (x, i) { return i; }).filter(function (i) { return S.rooms[i].props.clock; });
    var tvRoom = S.rooms.findIndex(function (x) { return x.props.tv; });
    var gen = [
      function () { var i = rint(r, 0, 5), n = S.people.filter(function (p) { return p.room === i; }).length; return Object.assign({ q: 'How many people were in the ' + roomNames[i] + '?', room: i }, opts(n, nums(n))); },
      function () { return Object.assign({ q: 'What color shirt was the person in the crown wearing?', room: crown.room, focus: S.people.indexOf(crown) }, opts(crown.shirt, CNAMES)); },
      function () { return Object.assign({ q: 'Which room was the person with the microphone in?', room: mic.room, focus: S.people.indexOf(mic) }, opts(roomNames[mic.room], roomNames)); },
      function () { return Object.assign({ q: 'Which room had the dog?', room: dogRoom }, opts(roomNames[dogRoom], roomNames)); },
      function () { return Object.assign({ q: 'What did the banner say?', room: banRoom }, opts(S.rooms[banRoom].props.banner, BANNERS)); },
      function () { var i = rpick(r, clocks); return Object.assign({ q: 'What time was on the clock in the ' + roomNames[i] + '?', room: i }, opts(S.rooms[i].props.clock, TIMES)); },
      function () { var n = S.people.filter(function (p) { return p.item === 'balloon'; }).length; return Object.assign({ q: 'How many people were holding a balloon?', room: -1 }, opts(n, nums(n))); },
      function () { var n = S.rooms[tvRoom].props.tv; return Object.assign({ q: 'What number was on the TV screen?', room: tvRoom }, opts(n, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])); },
      function () { var n = S.people.filter(function (p) { return p.glasses; }).length; return Object.assign({ q: 'How many people wore glasses?', room: -1 }, opts(n, nums(n))); },
      function () { var i = rint(r, 0, 5), n = S.people.filter(function (p) { return p.room === i && p.hat; }).length; return Object.assign({ q: 'How many people in the ' + roomNames[i] + ' wore a hat?', room: i }, opts(n, nums(n))); },
      function () {
        var c = rpick(r, CNAMES), n = S.people.filter(function (p) { return p.shirt === c; }).length;
        return Object.assign({ q: 'How many people wore a ' + c + ' shirt?', room: -1 }, opts(n, nums(n)));
      },
      function () {
        var cand = S.people.filter(function (p) { return p.item === 'cake'; });
        if (cand.length !== 1) { var b = S.rooms.reduce(function (m, x, i) { return x.props.balloons > S.rooms[m].props.balloons ? i : m; }, 0); return Object.assign({ q: 'Which room had the most balloons on the wall?', room: b }, opts(roomNames[b], roomNames)); }
        return Object.assign({ q: 'Which room was the cake in?', room: cand[0].room, focus: S.people.indexOf(cand[0]) }, opts(roomNames[cand[0].room], roomNames));
      }
    ];
    var order = rshuf(r, gen.map(function (_, i) { return i; }));
    for (var k = 0; qs.length < count && k < order.length * 3; k++) {
      var q = gen[order[k % order.length]]();
      if (q.options.length === 4 && !qs.some(function (x) { return x.q === q.q; })) qs.push(q);
    }
    return qs;
  }

  /* ---------- teams and scoring (pure) ---------- */
  var TEAMS = [['Red', '#FF4655'], ['Blue', '#4AA3FF'], ['Teal', '#3FD6A0'], ['Gold', '#F5C451'], ['Violet', '#A97BFF'], ['White', '#ECE8E1']];
  function makeTeams(ids, size) {
    var n = ids.length, k = Math.max(1, Math.min(TEAMS.length, Math.round(n / Math.max(2, size))));
    if (n >= 4) k = Math.max(2, k);
    var teams = []; for (var i = 0; i < k; i++) teams.push({ name: TEAMS[i][0], color: TEAMS[i][1], members: [] });
    ids.forEach(function (id, i) { teams[i % k].members.push(id); });
    return teams;
  }
  function captainOf(team, qi) { var m = team.members || []; return m.length ? m[qi % m.length] : null; }
  /* The captain's pick counts. If the captain didn't pick, the team's most common pick counts. */
  function teamPick(team, qi, picks) {
    var cap = captainOf(team, qi);
    if (cap && picks[cap] != null) return { pick: +picks[cap], by: 'captain' };
    var tally = {}, best = null;
    (team.members || []).forEach(function (id) { if (picks[id] != null) { tally[picks[id]] = (tally[picks[id]] || 0) + 1; if (best == null || tally[picks[id]] > tally[best]) best = picks[id]; } });
    return best == null ? { pick: null, by: 'none' } : { pick: +best, by: 'team' };
  }
  function placementsList(p) { var a = String(p == null ? '' : p).split(/[\s,]+/).filter(Boolean).map(Number).filter(isFinite); return a.length ? a : [6, 4, 3, 2, 1]; }
  /* correct: {teamIndex: number correct}. Tickets per member by team place; ties share the better place. */
  function finalTickets(teams, correct, c) {
    var pl = placementsList(c.placements), order = teams.map(function (t, i) { return i; }).sort(function (a, b) { return (correct[b] || 0) - (correct[a] || 0); });
    var place = {}, pts = {};
    order.forEach(function (ti, k) { place[ti] = k && (correct[order[k - 1]] || 0) === (correct[ti] || 0) ? place[order[k - 1]] : k + 1; });
    teams.forEach(function (t, ti) { var v = place[ti] <= pl.length ? pl[place[ti] - 1] : (+c.participation || 0); (t.members || []).forEach(function (id) { pts[id] = v; }); });
    return { place: place, pts: pts };
  }

  /* ---------- drawing (pure, returns SVG markup) ---------- */
  function personSVG(p, i, focus) {
    var x = p.x, base = 0, c = COLORS[p.shirt], hc = COLORS[p.hatColor], ic = COLORS[p.itemColor], s = '';
    var armY = p.dance ? -96 : -56, hx = x + 24, hy = base + armY;
    s += '<g>';
    if (focus) s += '<circle cx="' + x + '" cy="' + (base - 62) + '" r="68" fill="none" stroke="#FF4655" stroke-width="6"/>';
    s += '<rect x="' + (x - 13) + '" y="' + (base - 38) + '" width="11" height="38" fill="#26313B"/><rect x="' + (x + 2) + '" y="' + (base - 38) + '" width="11" height="38" fill="#26313B"/>';
    s += '<line x1="' + (x - 16) + '" y1="' + (base - 76) + '" x2="' + (x - 26) + '" y2="' + (base + armY + (p.dance ? 0 : 20)) + '" stroke="' + p.skin + '" stroke-width="8" stroke-linecap="round"/>';
    s += '<line x1="' + (x + 16) + '" y1="' + (base - 76) + '" x2="' + hx + '" y2="' + hy + '" stroke="' + p.skin + '" stroke-width="8" stroke-linecap="round"/>';
    s += '<rect x="' + (x - 18) + '" y="' + (base - 86) + '" width="36" height="52" rx="8" fill="' + c + '"/>';
    s += '<circle cx="' + x + '" cy="' + (base - 102) + '" r="15" fill="' + p.skin + '"/>';
    if (p.glasses) s += '<g fill="none" stroke="#111" stroke-width="2.5"><circle cx="' + (x - 6) + '" cy="' + (base - 103) + '" r="5"/><circle cx="' + (x + 6) + '" cy="' + (base - 103) + '" r="5"/></g>';
    if (p.hat === 'party hat') s += '<path d="M' + (x - 11) + ' ' + (base - 113) + ' L' + x + ' ' + (base - 143) + ' L' + (x + 11) + ' ' + (base - 113) + 'Z" fill="' + hc + '"/>';
    else if (p.hat === 'cap') s += '<path d="M' + (x - 15) + ' ' + (base - 108) + ' Q' + x + ' ' + (base - 130) + ' ' + (x + 15) + ' ' + (base - 108) + 'Z" fill="' + hc + '"/><rect x="' + (x + 8) + '" y="' + (base - 111) + '" width="16" height="4" fill="' + hc + '"/>';
    else if (p.hat === 'crown') s += '<path d="M' + (x - 14) + ' ' + (base - 112) + ' L' + (x - 14) + ' ' + (base - 130) + ' L' + (x - 7) + ' ' + (base - 121) + ' L' + x + ' ' + (base - 134) + ' L' + (x + 7) + ' ' + (base - 121) + ' L' + (x + 14) + ' ' + (base - 130) + ' L' + (x + 14) + ' ' + (base - 112) + 'Z" fill="#F5C451" stroke="#B8860B" stroke-width="2"/>';
    var it = p.item;
    if (it === 'balloon') s += '<line x1="' + hx + '" y1="' + hy + '" x2="' + (hx + 6) + '" y2="' + (hy - 50) + '" stroke="#555" stroke-width="1.5"/><ellipse cx="' + (hx + 6) + '" cy="' + (hy - 66) + '" rx="13" ry="16" fill="' + ic + '"/>';
    else if (it === 'drink') s += '<path d="M' + (hx - 6) + ' ' + (hy - 16) + ' L' + (hx + 6) + ' ' + (hy - 16) + ' L' + (hx + 4) + ' ' + (hy + 2) + ' L' + (hx - 4) + ' ' + (hy + 2) + 'Z" fill="' + ic + '" stroke="#333" stroke-width="1.5"/>';
    else if (it === 'phone') s += '<rect x="' + (hx - 5) + '" y="' + (hy - 16) + '" width="10" height="17" rx="2" fill="#111"/>';
    else if (it === 'gift') s += '<rect x="' + (hx - 11) + '" y="' + (hy - 20) + '" width="22" height="20" fill="' + ic + '"/><rect x="' + (hx - 2) + '" y="' + (hy - 20) + '" width="4" height="20" fill="#fff"/>';
    else if (it === 'cake') s += '<rect x="' + (hx - 14) + '" y="' + (hy - 14) + '" width="28" height="14" fill="#F7E3C3" stroke="#C88" stroke-width="2"/><rect x="' + (hx - 1.5) + '" y="' + (hy - 24) + '" width="3" height="10" fill="' + ic + '"/><circle cx="' + hx + '" cy="' + (hy - 27) + '" r="3" fill="#F5C451"/>';
    else if (it === 'microphone') s += '<rect x="' + (hx - 2.5) + '" y="' + (hy - 14) + '" width="5" height="16" fill="#333"/><circle cx="' + hx + '" cy="' + (hy - 18) + '" r="6" fill="#777"/>';
    return s + '</g>';
  }
  function roomSVG(rm, i, S, o) {
    var x = rm.x, y = rm.y, w = rm.w, h = rm.h, floor = y + h - 14, s = '', hidden = o.only && o.only.indexOf(i) < 0, dim = o.focusRoom != null && o.focusRoom >= 0 && o.focusRoom !== i;
    s += '<g' + (dim ? ' opacity="0.28"' : '') + '>';
    s += '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="#DDE7EE" stroke="#0F1923" stroke-width="6"/>';
    s += '<rect x="' + x + '" y="' + (floor) + '" width="' + w + '" height="14" fill="#B9C6D0"/>';
    if (hidden) return s + '<rect x="' + (x + 3) + '" y="' + (y + 3) + '" width="' + (w - 6) + '" height="' + (h - 6) + '" fill="#1A2530"/><text x="' + (x + w / 2) + '" y="' + (y + h / 2 + 22) + '" text-anchor="middle" font-family="Anton,Impact,sans-serif" font-size="64" fill="#2E3B47">?</text></g>';
    var P = rm.props, k;
    for (k = 0; k < (P.balloons || 0); k++) s += '<ellipse cx="' + (x + w - 40 - k * 26) + '" cy="' + (y + 44) + '" rx="10" ry="13" fill="' + COLORS[CNAMES[(k + i) % CNAMES.length]] + '"/>';
    if (P.banner) s += '<rect x="' + (x + w / 2 - 150) + '" y="' + (y + 18) + '" width="300" height="40" fill="#0F1923"/><text x="' + (x + w / 2) + '" y="' + (y + 48) + '" text-anchor="middle" font-family="Anton,Impact,sans-serif" font-size="28" fill="#FF4655" letter-spacing="2">' + P.banner + '</text>';
    if (P.clock) { var cx = x + rm.name.length * 15 + 110, cy = y + 30; s += '<rect x="' + (cx - 42) + '" y="' + (cy - 20) + '" width="84" height="40" fill="#111"/><text x="' + cx + '" y="' + (cy + 11) + '" text-anchor="middle" font-family="monospace" font-size="26" fill="#3FD6A0">' + P.clock + '</text>'; }
    if (P.tv) { var tx = x + w - 260, ty = y + 22; s += '<rect x="' + tx + '" y="' + ty + '" width="90" height="56" fill="#0F1923" stroke="#555" stroke-width="3"/><text x="' + (tx + 45) + '" y="' + (ty + 42) + '" text-anchor="middle" font-family="Anton,Impact,sans-serif" font-size="36" fill="#ECE8E1">' + P.tv + '</text>'; }
    S.people.forEach(function (p, pi) {
      if (p.room !== i) return;
      s += '<g transform="translate(' + p.x + ',' + floor + ') scale(1.3) translate(' + (-p.x) + ',0)">' + personSVG(p, pi, o.focusPerson === pi) + '</g>';
    });
    if (P.dog) { var dx = x + w - 70, dy = floor; s += '<g fill="#8B5A2B"><ellipse cx="' + dx + '" cy="' + (dy - 22) + '" rx="26" ry="13"/><circle cx="' + (dx + 26) + '" cy="' + (dy - 34) + '" r="11"/><rect x="' + (dx - 20) + '" y="' + (dy - 14) + '" width="6" height="14"/><rect x="' + (dx + 14) + '" y="' + (dy - 14) + '" width="6" height="14"/><path d="M' + (dx - 26) + ' ' + (dy - 26) + ' l-12 -10" stroke="#8B5A2B" stroke-width="5"/><ellipse cx="' + (dx + 30) + '" cy="' + (dy - 44) + '" rx="5" ry="9" fill="#5C3A1A"/></g>'; }
    s += '<rect x="' + (x + 3) + '" y="' + (y + 3) + '" width="' + (rm.name.length * 15 + 30) + '" height="30" fill="#FF4655"/><text x="' + (x + 17) + '" y="' + (y + 25) + '" font-family="Barlow Condensed,Arial Narrow,sans-serif" font-weight="700" font-size="22" letter-spacing="2" fill="#fff">' + rm.name.toUpperCase() + '</text>';
    return s + '</g>';
  }
  /* o: {only: [room indexes to show], focusRoom, focusPerson} */
  function sceneSVG(S, o) {
    o = o || {};
    return '<svg class="frag-scene" viewBox="0 0 ' + S.w + ' ' + S.h + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Party scene"><rect width="' + S.w + '" height="' + S.h + '" fill="#0F1923"/>' +
      '<path d="M20 40 L800 6 L1580 40Z" fill="#22303C"/>' + S.rooms.map(function (rm, i) { return roomSVG(rm, i, S, o); }).join('') + '</svg>';
  }

  if (typeof module !== 'undefined') module.exports = { makeScene: makeScene, makeQuestions: makeQuestions, makeTeams: makeTeams, captainOf: captainOf, teamPick: teamPick, finalTickets: finalTickets, sceneSVG: sceneSVG, DEFAULTS: DEFAULTS };
  if (typeof window === 'undefined' || !window.HOB) return;

  /* ---------- the game ---------- */
  var LET = 'ABCD';
  window.HOB.register({
    id: 'fragments',
    name: 'Fragments',
    blurb: 'Teams study a busy party scene, then answer questions about it from memory.',
    minPlayers: 2,
    defaults: DEFAULTS,
    settings: [
      { key: 'questions', label: 'Questions', type: 'number', min: 3, max: 12, presets: [6, 8] },
      { key: 'memorizeSec', label: 'Memorize seconds', type: 'number', min: 10, max: 180, presets: [45, 60, 90] },
      { key: 'answerSec', label: 'Seconds per question', type: 'number', min: 5, max: 90 },
      { key: 'teamSize', label: 'Players per team', type: 'number', min: 2, max: 10, presets: [4, 5] },
      { key: 'fragmentSec', label: 'Second look halfway (seconds, 0 = off)', type: 'number', min: 0, max: 60 },
      { key: 'fragmentRooms', label: 'Rooms shown in the second look', type: 'number', min: 1, max: 5 },
      { key: 'phoneScene', label: 'Also show the scene on phones (otherwise TV only)', type: 'checkbox' },
      { key: 'placements', label: 'Tickets per member by team place (comma separated)', type: 'text' },
      { key: 'participation', label: 'Tickets per member below the list', type: 'number', min: 0, max: 20 }
    ],
    create: function (ctx) {
      var K = window.HOB.kit, db = ctx.db, esc = ctx.esc, now = ctx.now, isHost = ctx.isHost, myId = ctx.myId, cur = ctx.currency || 'tickets';
      var S = { phase: 'intro' }, SCENE = null, TEAMSD = null, QS = null, KEYS = null, PICKS = {}, RES = {}, busy = false;
      var sceneCache = { seed: null, svg: {} };

      function cfg() {
        var s = ctx.settings();
        return { questions: K.int(s.questions, 8, 3, 12), memorizeSec: K.int(s.memorizeSec, 60, 10, 180), answerSec: K.int(s.answerSec, 20, 5, 90), teamSize: K.int(s.teamSize, 5, 2, 10),
          fragmentSec: K.int(s.fragmentSec, 10, 0, 60), fragmentRooms: K.int(s.fragmentRooms, 2, 1, 5), phoneScene: !!s.phoneScene, placements: s.placements, participation: K.int(s.participation, 1, 0, 20) };
      }
      var players = function () { return ctx.players(); };
      var nameOf = function (id) { var p = players().find(function (x) { return x.id === id; }); return p ? p.name : 'Someone'; };
      function teams() { return ((TEAMSD && TEAMSD.teams) || []).map(function (t) { return Object.assign({}, t, { members: (t.members || []).filter(Boolean) }); }); }
      function myTeam() { var ts = teams(); for (var i = 0; i < ts.length; i++) if (ts[i].members.indexOf(myId) >= 0) return i; return -1; }
      function setState(st) { S = st; return db.doc('state').set(st); }
      function guard(f) { if (busy) return; busy = true; Promise.resolve().then(f).catch(function (e) { ctx.flash('Something failed: ' + ((e && e.message) || e)); }).then(function () { busy = false; }); }
      function scene(o) {
        if (!SCENE) return '';
        var key = JSON.stringify(o || {});
        if (sceneCache.seed !== SCENE.seed) sceneCache = { seed: SCENE.seed, svg: {} };
        return sceneCache.svg[key] || (sceneCache.svg[key] = sceneSVG(SCENE, o));
      }
      function correctByTeam() { var c = {}; teams().forEach(function (t, ti) { c[ti] = 0; }); Object.keys(RES).forEach(function (q) { var r = RES[q]; if (r && r.right) (r.right || []).forEach(function (ti) { c[ti] = (c[ti] || 0) + 1; }); }); return c; }

      /* ----- host flow ----- */
      function start() {
        guard(function () {
          var c = cfg(), pl = players(); if (pl.length < 2) { ctx.flash('Fragments needs at least 2 players.'); return; }
          var seed = Math.floor(Math.random() * 2147483647), sc = makeScene(seed), qs = makeQuestions(sc, c.questions, seed);
          var ts = makeTeams(K.shuffle(pl.map(function (p) { return p.id; })), c.teamSize);
          SCENE = sc; TEAMSD = { teams: ts }; RES = {};
          return db.doc('scene').set(sc).then(function () { return db.doc('teams').set(TEAMSD); })
            .then(function () { return db.doc('qs').set(qs.map(function (q) { return { q: q.q, options: q.options, room: q.room, focus: q.focus == null ? -1 : q.focus }; })); })
            .then(function () { return db.doc('key').set(qs.map(function (q) { return q.answer; })); })
            .then(function () { return db.doc('results').delete(); })
            .then(function () { return setState({ phase: 'teams', dur: 0, endsAt: 0 }); });
        });
      }
      function memorize() { var c = cfg(); guard(function () { return setState({ phase: 'memorize', dur: c.memorizeSec, endsAt: now() + c.memorizeSec * 1000 }); }); }
      function ask(qi) {
        var c = cfg(), n = (QS || []).length;
        guard(function () {
          if (qi >= n) return setState({ phase: 'final', dur: 0, endsAt: 0 }).then(payout);
          var half = Math.ceil(n / 2);
          if (c.fragmentSec > 0 && qi === half && n > 1) {
            var only = K.shuffle([0, 1, 2, 3, 4, 5]).slice(0, Math.min(5, c.fragmentRooms));
            return setState({ phase: 'fragment', q: qi, only: only, dur: c.fragmentSec, endsAt: now() + c.fragmentSec * 1000 });
          }
          return askNow(qi);
        });
      }
      function askNow(qi) {
        var c = cfg();
        return setState({ phase: 'question', q: qi, dur: c.answerSec, endsAt: now() + c.answerSec * 1000 }).then(function () { return botsPick(qi); });
      }
      function botsPick(qi) {
        var p = Promise.resolve(), ans = KEYS ? KEYS[qi] : 0;
        players().filter(function (x) { return x.bot; }).forEach(function (b) {
          var v = Math.random() < (b.mem || 0.5) ? ans : Math.floor(Math.random() * 4);
          p = p.then(function () { return db.doc('picks/q' + qi + '/' + b.id).set(v); });
        });
        return p;
      }
      function reveal() {
        var qi = S.q;
        guard(function () {
          return db.collection('picks/q' + qi).get().then(function (snap) {
            var picks = {}; snap.docs.forEach(function (d) { picks[d.id] = d.data(); });
            var ans = KEYS ? KEYS[qi] : null, right = [], tp = {};
            teams().forEach(function (t, ti) { var x = teamPick(t, qi, picks); tp[ti] = x.pick == null ? -1 : x.pick; if (x.pick === ans) right.push(ti); });
            RES[qi] = { answer: ans, team: tp, right: right };
            return db.doc('results/q' + qi).set(RES[qi]).then(function () { return setState({ phase: 'reveal', q: qi, dur: 0, endsAt: 0 }); });
          });
        });
      }
      function payout() {
        var c = cfg(), f = finalTickets(teams(), correctByTeam(), c);
        players().forEach(function (p) { if (f.pts[p.id] == null) f.pts[p.id] = 0; });
        ctx.setScores(f.pts);
        return db.doc('final').set({ place: f.place, pts: f.pts });
      }
      function extend() { ctx.enqueue(function () { return setState(Object.assign({}, S, { endsAt: Math.max(S.endsAt || 0, now()) + 10000, dur: (S.dur || 0) + 10 })); }); }
      function onExpire(st) {
        if (st.phase === 'memorize') ask(0);
        else if (st.phase === 'fragment') guard(function () { return askNow(st.q); });
        else if (st.phase === 'question') reveal();
      }

      /* ----- pieces ----- */
      function teamChips(ti) {
        var ts = teams();
        return ts.map(function (t, i) {
          if (ti != null && ti !== i) return '';
          return '<div class="frag-team" style="--tc:' + t.color + '"><b>Team ' + esc(t.name) + '</b>' + (ctx.face ? '<div class="frag-faces">' + t.members.map(function (id) { return ctx.face(id); }).join('') + '</div>' : '') + '<span>' + t.members.map(function (id) { return esc(nameOf(id)); }).join(', ') + '</span></div>';
        }).join('');
      }
      function scoreRow() {
        var c = correctByTeam();
        return '<div class="frag-score">' + teams().map(function (t, i) { return '<div style="--tc:' + t.color + '"><span>' + esc(t.name) + '</span><b>' + (c[i] || 0) + '</b></div>'; }).join('') + '</div>';
      }
      function qObj() { return QS && S.q != null ? QS[S.q] : null; }

      /* ----- host panel ----- */
      function renderHost() {
        var el = ctx.hostEl; if (!el) return;
        var c = cfg(), ph = S.phase, n = (QS || []).length, q = qObj(), h = '<div class="card">';
        var titles = { intro: 'Fragments', teams: 'Teams are set', memorize: 'Memorize the scene', fragment: 'Second look', question: 'Question ' + ((S.q || 0) + 1) + ' of ' + n, reveal: 'Answer ' + ((S.q || 0) + 1) + ' of ' + n, final: 'Final results' };
        h += S.endsAt ? K.timerHTML(titles[ph] || '') : '<div class="timerhead"><span class="lab">' + (titles[ph] || '') + '</span></div>';
        if (ph === 'question') { var got = Object.keys(PICKS).length; h += '<p>' + got + ' of ' + players().length + ' have tapped an answer.</p>'; }
        h += '<div class="row">';
        if (ph === 'intro') h += '<button class="btn" data-act="start">Make teams and a new scene</button>';
        if (ph === 'teams') h += '<button class="btn" data-act="memorize">Show the scene (' + c.memorizeSec + ' sec)</button><button class="btn ghost" data-act="start">Shuffle teams and scene</button>';
        if (ph === 'memorize') h += '<button class="btn" data-act="q0">Hide it, start questions</button><button class="btn ghost" data-act="more">+10 sec</button>';
        if (ph === 'fragment') h += '<button class="btn" data-act="skipfrag">Hide it, next question</button>';
        if (ph === 'question') h += '<button class="btn" data-act="reveal">Reveal now</button><button class="btn ghost" data-act="more">+10 sec</button>';
        if (ph === 'reveal') h += '<button class="btn" data-act="next">' + (S.q + 1 >= n ? 'Final results' : 'Next question') + '</button>';
        if (ph === 'final') h += '<button class="btn" data-act="finish">Finish game</button>';
        h += '</div>';
        if (ph === 'intro') h += '<p class="hint" style="margin-top:12px">Splits the room into teams of about ' + c.teamSize + ', then builds a new party scene and ' + c.questions + ' questions. The scene shows on the TV' + (c.phoneScene ? ' and phones' : ' only, so everyone crowds the screen') + '.</p>';
        h += '</div>';
        if (ph === 'teams' || ph === 'final') h += '<div class="card">' + (ph === 'final' ? scoreRow() : '') + teamChips() + '</div>';
        if (ph === 'memorize' || ph === 'fragment') h += '<div class="card frag-wrap">' + scene(ph === 'fragment' ? { only: S.only || [] } : {}) + '</div>';
        if ((ph === 'question' || ph === 'reveal') && q) {
          var r = RES[S.q];
          h += '<div class="card"><div class="big-q">' + esc(q.q) + '</div><div class="opts">' + q.options.map(function (o, i) { return '<div class="opt' + (ph === 'reveal' && r && r.answer === i ? ' real' : '') + '">' + LET[i] + '. ' + esc(o) + '</div>'; }).join('') + '</div>' +
            (ph === 'reveal' ? scoreRow() + '<div class="frag-wrap" style="margin-top:12px">' + scene({ focusRoom: q.room, focusPerson: q.focus }) + '</div>' : '') + '</div>';
        }
        el.innerHTML = h;
      }

      /* ----- phone ----- */
      function renderPlayer() {
        var el = ctx.playerEl, c = cfg(), ph = S.phase, ti = myTeam(), t = teams()[ti], q = qObj(), h = '';
        var teamHead = t ? '<div class="role" style="background:' + t.color + ';color:#0F1923"><div class="h3">Your team</div><b>Team ' + esc(t.name) + '</b></div>' : '';
        if (ph === 'intro') h = '<div class="card"><h2>Fragments</h2><p>A busy party scene goes up on the TV. Study every detail with your team. Then it disappears and your team answers questions about it. Each question, one teammate is captain and locks in the answer. Everyone else can tap a suggestion.</p></div>';
        else if (ph === 'teams') h = '<div class="card">' + teamHead + (t ? '<p>' + t.members.map(function (id) { return esc(nameOf(id)); }).join(', ') + '</p>' : '<p>You joined after teams were made. Watch along this time.</p>') + '<p>Get ready to look at the TV. Split up the rooms between you.</p></div>';
        else if (ph === 'memorize' || ph === 'fragment') h = '<div class="card">' + K.timerHTML(ph === 'fragment' ? 'Second look' : 'Memorize') + teamHead + (c.phoneScene ? '<div class="frag-wrap">' + scene(ph === 'fragment' ? { only: S.only || [] } : {}) + '</div>' : '<p class="big-q">Look at the TV.</p><p>Count people, notice colors, read every sign and clock.</p>') + '</div>';
        else if (ph === 'question' && q) {
          var cap = t ? captainOf(t, S.q) : null, mine = PICKS[myId], isCap = cap === myId, done = K.timeLeft(S, now) <= 0;
          var sugg = {}; if (t) t.members.forEach(function (id) { if (id !== cap && PICKS[id] != null) sugg[PICKS[id]] = (sugg[PICKS[id]] || 0) + 1; });
          h = '<div class="card">' + K.timerHTML('Question ' + (S.q + 1)) + (t ? '<p>' + (isCap ? '<b style="color:var(--brass)">You are captain.</b> Your pick is your team\'s answer.' : 'Captain: <b>' + esc(nameOf(cap)) + '</b>. Tap to suggest.') + '</p>' : '') +
            '<div class="big-q">' + esc(q.q) + '</div><div class="opts">' + q.options.map(function (o, i) {
              return '<button class="opt' + (mine === i ? ' sel' : '') + '" data-pick="' + i + '"' + (done || !t ? ' disabled' : '') + '>' + LET[i] + '. ' + esc(o) + (sugg[i] ? '<small>' + sugg[i] + ' teammate' + (sugg[i] > 1 ? 's' : '') + ' suggest' + (sugg[i] > 1 ? '' : 's') + ' this</small>' : '') + '</button>';
            }).join('') + '</div></div>';
        } else if (ph === 'reveal' && q) {
          var r = RES[S.q], ok = r && ti >= 0 && r.right.indexOf(ti) >= 0;
          h = '<div class="card"><div class="res"><span class="pts" style="color:' + (ok ? 'var(--good)' : 'var(--bad)') + '">' + (ti < 0 ? '' : ok ? 'Your team got it' : 'Your team missed') + '</span></div><div class="big-q">' + esc(q.q) + '</div><p>Answer: <b>' + esc(r ? q.options[r.answer] : '') + '</b></p>' + scoreRow() + '</div>';
        } else if (ph === 'final') {
          var F = FINAL || { pts: {}, place: {} };
          h = '<div class="card"><h2>' + (ti >= 0 ? 'Team ' + esc(t.name) + ' placed ' + (F.place[ti] || '–') : 'Final results') + '</h2><div class="res"><span class="pts">+' + (F.pts[myId] || 0) + ' ' + esc(cur) + '</span></div>' + scoreRow() + '</div>' +
            (ctx.standingsCard && FINAL ? ctx.standingsCard({ label: 'Fragments standings', pts: F.pts }) : '');
        } else h = '<div class="card"><h2>Hang on</h2></div>';
        el.innerHTML = h;
      }

      /* ----- TV ----- */
      function renderTV() {
        var el = ctx.tvEl; if (!el) return;
        var ph = S.phase, n = (QS || []).length, q = qObj(), kick = 'Fragments' + (ph === 'question' || ph === 'reveal' ? ' · Question ' + (S.q + 1) + ' of ' + n : ''), h = '';
        if (ph === 'teams') h = K.tvHead(kick, 'Teams', false) + '<div class="frag-teams">' + teamChips() + '</div><p class="tv-note">The scene is coming up. Split the rooms between your teammates.</p>';
        else if (ph === 'memorize') h = K.tvHead(kick, 'Memorize everything', true) + '<div class="frag-stage">' + scene({}) + '</div>';
        else if (ph === 'fragment') h = K.tvHead(kick, 'Second look: fragments only', true) + '<div class="frag-stage">' + scene({ only: S.only || [] }) + '</div>';
        else if (ph === 'question' && q) h = K.tvHead(kick, 'Captains, lock it in', true) + '<div class="tv-q">' + esc(q.q) + '</div><div class="tv-opts">' + q.options.map(function (o, i) { return '<div class="tv-opt">' + LET[i] + '. ' + esc(o) + '</div>'; }).join('') + '</div>' + scoreRow();
        else if (ph === 'reveal' && q) {
          var r = RES[S.q] || { team: {}, right: [] };
          h = K.tvHead(kick, 'Answer: ' + esc(q.options[r.answer] || ''), false) + '<div class="frag-reveal"><div class="frag-stage">' + scene({ focusRoom: q.room, focusPerson: q.focus }) + '</div><div><div class="tv-sub">' + esc(q.q) + '</div>' +
            teams().map(function (t, ti) { var p = r.team[ti], ok = r.right.indexOf(ti) >= 0; return '<div class="frag-tres' + (ok ? ' ok' : '') + '" style="--tc:' + t.color + '"><span>' + esc(t.name) + '</span><em>' + (p >= 0 ? LET[p] : '–') + '</em><b>' + (ok ? '✓' : '✕') + '</b></div>'; }).join('') + scoreRow() + '</div></div>';
        } else if (ph === 'final') {
          var F = FINAL || { place: {} }, c = correctByTeam();
          h = K.tvHead('Fragments', 'Final results', false) + '<ul class="tv-lb">' + teams().map(function (t, i) { return { t: t, i: i }; }).sort(function (a, b) { return (c[b.i] || 0) - (c[a.i] || 0); }).map(function (x) {
            return '<li style="border-left:1vh solid ' + x.t.color + '"><span class="n">' + (F.place[x.i] || '') + '</span><span class="nm"><span class="nm-t">Team ' + esc(x.t.name) + '<span class="sub">' + esc(x.t.members.map(nameOf).join(', ')) + '</span></span>' +
              (ctx.face ? '<span class="frag-faces">' + x.t.members.map(function (id) { return ctx.face(id); }).join('') + '</span>' : '') + '</span><span></span><span class="v">' + (c[x.i] || 0) + '</span></li>';
          }).join('') + '</ul>';
          // then every guest's tickets from the game, by team
          if (FINAL && FINAL.pts) {
            var det = {}; teams().forEach(function (t, ti) { t.members.forEach(function (id) { det[id] = ['Team ' + t.name, '', (c[ti] || 0) + ' right'].filter(Boolean); }); });
            h = K.tvRoundStandings(ctx, 'frag:' + ctx.run + ':final', 'Fragments', FINAL.pts, L.render, det).replace('Standings after this round', 'Fragments standings') || h;
          }
        } else h = K.tvHead('Fragments', 'Fragments', false) + '<p class="tv-lede">A busy party scene goes up on this screen. Study it with your team. Then it disappears, and each team\'s captain answers questions about it from memory. Halfway through, you get a second look at a few fragments.</p>';
        el.innerHTML = h;
      }

      var FINAL = null;
      var L = K.loop(ctx, function () { return S; }, function () { renderHost(); renderPlayer(); }, onExpire, renderTV);
      ctx.playerEl.addEventListener('click', function (e) {
        var b = e.target.closest('[data-pick]'); if (!b || b.disabled || S.phase !== 'question' || K.timeLeft(S, now) <= 0) return;
        var v = +b.dataset.pick; PICKS[myId] = v; L.render();
        db.doc('picks/q' + S.q + '/' + myId).set(v).catch(function () { ctx.flash('Your answer did not save. Tap again.'); });
      });
      if (ctx.hostEl) ctx.hostEl.addEventListener('click', function (e) {
        var b = e.target.closest('[data-act]'); if (!b) return; var a = b.dataset.act;
        if (a === 'start') start(); else if (a === 'memorize') memorize(); else if (a === 'q0') ask(0);
        else if (a === 'skipfrag') guard(function () { return askNow(S.q); });
        else if (a === 'reveal') reveal(); else if (a === 'next') ask(S.q + 1); else if (a === 'more') extend(); else if (a === 'finish') ctx.finish();
      });

      /* ----- data ----- */
      var subQ = null;
      function watchQ(qi) {
        if (subQ === qi) return; subQ = qi; PICKS = {};
        db.collection('picks/q' + qi).onSnapshot(function (s) { if (subQ !== qi) return; var m = {}; s.docs.forEach(function (d) { m[d.id] = d.data(); }); PICKS = m; L.render(); });
      }
      db.doc('state').onSnapshot(function (s) { S = s.exists ? s.data() : { phase: 'intro' }; if (S.only) S.only = S.only.filter(function (x) { return x != null; }); if (S.q != null) watchQ(S.q); L.render(); });
      db.doc('scene').onSnapshot(function (s) { SCENE = s.exists ? s.data() : null; if (SCENE) { SCENE.rooms = (SCENE.rooms || []).filter(Boolean); SCENE.rooms.forEach(function (r) { r.props = r.props || {}; }); SCENE.people = (SCENE.people || []).filter(Boolean); } L.render(); });
      db.doc('teams').onSnapshot(function (s) { TEAMSD = s.exists ? s.data() : null; L.render(); });
      db.doc('qs').onSnapshot(function (s) { QS = s.exists ? (s.data() || []).filter(Boolean) : null; L.render(); });
      db.collection('results').onSnapshot(function (s) { var m = {}; s.docs.forEach(function (d) { var v = d.data(); if (v) { v.right = v.right || []; v.team = v.team || {}; m[+d.id.slice(1)] = v; } }); RES = m; L.render(); });
      db.doc('final').onSnapshot(function (s) { FINAL = s.exists ? s.data() : null; if (FINAL) { FINAL.pts = FINAL.pts || {}; FINAL.place = FINAL.place || {}; } L.render(); });
      if (isHost) db.doc('key').onSnapshot(function (s) { KEYS = s.exists ? s.data() : null; });
      ctx.onPlayers(function () { L.render(); });
      ctx.onSettings(function () { L.render(); });
      L.render();
      return { destroy: function () { L.stop(); } };
    }
  });
})();
