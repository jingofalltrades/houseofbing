/* Playtest (playtest.html), admin only. Makes a throwaway room (code PTxxxx) with test bots and you as a
   player, starts the game, interlude or part of the night you pick, and shows the host screen, your
   phone and the TV side by side in frames (one at a time on a phone). The frames are the normal app
   with ?pt=1 (kept off Your rooms); the phone frame adds &guest=1&me=pt-you so it plays as you even
   though this device hosts the room. Rooms are listed on this device and deleted after 12 hours. */
(function () {
  'use strict';
  // the games register into this stand-in; only their names and defaults are needed here
  var HOB = window.HOB = window.HOB || { games: {}, register: function (g) { HOB.games[g.id] = g; } };
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var rid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); };
  var CH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', LIST = 'hob-playtests', CUR = 'hob-pt-cur', MAX_AGE = 12 * 3600 * 1000;
  var ME = 'pt-you', BOTS = ['Mina', 'Joon', 'Haru', 'Priya', 'Dev', 'Noor', 'Tess', 'Kofi', 'Lena', 'Omar', 'Yuki', 'Ravi', 'Ines', 'Theo', 'Zara', 'Milo', 'Anya', 'Bruno', 'Cleo'];
  var fb = null, cur = null, pane = 'phone';

  function flash(t) { var m = $('#msg'); m.innerHTML = '<div class="flash"></div>'; m.firstChild.textContent = t; clearTimeout(flash.t); flash.t = setTimeout(function () { m.innerHTML = ''; }, 6000); }
  function errText(e) { return (e && (e.message || e.code)) || String(e); }
  function list() { try { return JSON.parse(localStorage.getItem(LIST) || '[]').filter(function (x) { return x && /^PT[A-Z0-9]{4}$/.test(x.code); }); } catch (e) { return []; } }
  function saveList(l) { try { localStorage.setItem(LIST, JSON.stringify(l)); } catch (e) { } }
  function forget(code) {
    saveList(list().filter(function (x) { return x.code !== code; }));
    try { localStorage.removeItem('mp-host-' + code); } catch (e) { }
  }

  /* ---------- what can be tried ---------- */
  var BDAY_GAMES = ['birthday-bluff', 'tuned-in']; // games with a "The birthday people" setting
  function games() { return Object.keys(HOB.games).filter(function (id) { return !HOB.games[id].interlude; }); }
  function choices() {
    var C = window.HOBChoice; if (!C || !HOB.games.choice) return [];
    return C.ORDER.map(function (k) { return { v: 'choice:' + k, label: C.DILEMMAS[k].name }; });
  }
  var PARTS = [
    { v: 'part:lobby', label: 'Lobby with the full lineup (run the night from the start)' },
    { v: 'part:between', label: 'Overall standings between games (rows slide to new places)' },
    { v: 'part:final', label: 'End of the night (final reveal from the host Run tab)' }
  ];
  function options() {
    var g = games().map(function (id) { return { v: 'game:' + id, label: HOB.games[id].name }; });
    var grp = function (name, os) { return os.length ? '<optgroup label="' + esc(name) + '">' + os.map(function (o) { return '<option value="' + esc(o.v) + '">' + esc(o.label) + '</option>'; }).join('') + '</optgroup>' : ''; };
    return grp('Games', g) + grp('Choice interludes', choices()) + grp('Parts of the night', PARTS);
  }
  function labelOf(v) {
    var o = document.querySelector('#pt-what option[value="' + v + '"]');
    return o ? o.textContent : v;
  }

  /* ---------- building the room ---------- */
  function gameItem(id, extra) { return Object.assign({ key: 'k' + rid(), type: 'game', game: id, enabled: true, title: HOB.games[id].name }, extra || {}); }
  function hasIntro(id) { return !!(window.HOBNarrator && HOBNarrator.has(id)); }
  function build(o) {
    var t = Date.now(), players = {}, ids = [];
    for (var i = 0; i < o.bots; i++) {
      var id = 'bot-pt-' + i; ids.push(id);
      players[id] = { name: BOTS[i % BOTS.length] + (i >= BOTS.length ? ' 2' : ''), bot: true, mem: +(0.3 + Math.random() * 0.55).toFixed(2), joinedAt: t + i };
    }
    if (o.me) { players[ME] = { name: o.name || 'Tester', joinedAt: t - 1 }; ids.push(ME); }
    var kind = o.what.split(':')[0], arg = o.what.split(':')[1], items = [], state = { mode: 'lobby' }, scores = null;
    var fakeRuns = function (its) {
      var S = { games: {}, runs: {}, adj: {} };
      its.forEach(function (it, n) {
        var r = 'r' + rid() + n, m = {};
        ids.forEach(function (id) { m[id] = Math.floor(Math.random() * 13); });
        S.games[r] = m; S.runs[r] = { title: it.title, key: it.key, at: t - (its.length - n) * 60000, done: true }; it.run = r;
      });
      return S;
    };
    var start = function (it) {
      var run = 'r' + rid();
      state = { mode: 'play', key: it.key, phase: 'running', run: run };
      if (o.intro && hasIntro(it.game)) { state.phase = 'intro'; state.intro = { n: rid(), from: 0 }; }
      else it.intro = false;
      scores = { runs: {} }; scores.runs[run] = { title: it.title, key: it.key, at: t };
    };
    var gs = games();
    if (kind === 'game' && HOB.games[arg]) {
      var it = gameItem(arg);
      if (BDAY_GAMES.indexOf(arg) >= 0 && o.bday && o.me) it.settings = { birthday: ME };
      items.push(it); start(it);
    } else if (kind === 'choice') {
      var ch = { key: 'k' + rid(), type: 'game', game: 'choice', enabled: true, title: 'Choice', settings: { dilemma: arg } };
      items.push(ch);
      if (gs.length) items.push(gameItem(gs[0])); // Double or Safe bets on the next game
      start(ch);
    } else if (arg === 'between' || arg === 'final') {
      items = gs.slice(0, arg === 'between' ? 2 : 3).map(function (id) { return gameItem(id); });
      scores = fakeRuns(items);
      if (arg === 'between') { var last = items[items.length - 1]; state = { mode: 'play', key: last.key, phase: 'done', run: last.run }; }
      else state = { mode: 'end' };
      items.forEach(function (x) { delete x.run; });
    } else {
      items = gs.map(function (id) { return gameItem(id); });
    }
    var room = { host: { pin: o.pin }, players: players, night: { plan: { items: items }, state: state }, playtest: { at: t, what: o.what } };
    if (scores) room.night.scores = scores;
    return room;
  }
  function newCode() {
    var tries = 0;
    return (function pick() {
      var code = 'PT'; for (var i = 0; i < 4; i++) code += CH[Math.floor(Math.random() * CH.length)];
      tries++;
      return fb.roomExists(code).catch(function () { return false; }).then(function (taken) { return taken && tries < 8 ? pick() : code; });
    })();
  }
  function readForm() {
    return {
      what: $('#pt-what').value,
      bots: Math.min(19, Math.max(1, parseInt($('#pt-bots').value, 10) || 7)),
      name: $('#pt-name').value.trim().slice(0, 20) || 'Tester',
      me: $('#pt-me').checked, intro: $('#pt-intro').checked, bday: $('#pt-bday').checked
    };
  }
  function seed(code, o) {
    try { localStorage.setItem('mp-host-' + code, '1'); localStorage.setItem('hob-pt-form', JSON.stringify(o)); } catch (e) { }
    return fb.seedRoom(code, build(Object.assign({ pin: o.pin }, o)));
  }

  function startNew() {
    var o = readForm(), b = $('#pt-go');
    o.pin = ''; for (var i = 0; i < 6; i++) o.pin += Math.floor(Math.random() * 10);
    b.disabled = true; $('#pt-note').textContent = 'Setting up the room…';
    newCode().then(function (code) {
      return seed(code, o).then(function () {
        var l = list().filter(function (x) { return x.code !== code; }); l.push({ code: code, at: Date.now(), what: o.what }); saveList(l);
        b.disabled = false; $('#pt-note').textContent = '';
        openView(code, o);
      });
    }).catch(function (e) { b.disabled = false; $('#pt-note').textContent = 'Could not make the room: ' + errText(e); });
  }

  /* ---------- the side by side view ---------- */
  function urls(code) {
    var base = location.pathname.replace(/[^/]*$/, '') + 'index.html?room=' + code + '&pt=1';
    return { host: base, phone: base + '&guest=1&me=' + ME, tv: base + '&tv=1' };
  }
  function openView(code, o) {
    cur = { code: code, o: o };
    try { sessionStorage.setItem(CUR, JSON.stringify(cur)); } catch (e) { }
    $('#pt-form').hidden = true; $('#pt-view').hidden = false; $('#app').classList.add('on');
    $('#pt-what-t').textContent = labelOf(o.what);
    $('#pt-code-t').textContent = 'room ' + code + ' · ' + o.bots + ' bot' + (o.bots === 1 ? '' : 's') + (o.me ? ' + ' + o.name : '');
    $('#role').textContent = 'playtest · ' + code;
    var u = urls(code);
    document.querySelector('.pt-pane[data-pane=phone]').hidden = !o.me;
    if (!o.me && pane === 'phone') pane = 'tv';
    document.querySelectorAll('#pt-panes .pt-pane').forEach(function (p) {
      var k = p.dataset.pane, f = p.querySelector('iframe');
      p.querySelector('[data-link]').href = u[k];
      if (k === 'phone' && !o.me) { f.src = 'about:blank'; return; }
      f.src = u[k] + '&v=' + rid(); // a fresh load each time
    });
    layout();
  }
  function closeView() {
    document.querySelectorAll('#pt-panes iframe').forEach(function (f) { f.src = 'about:blank'; });
    cur = null; try { sessionStorage.removeItem(CUR); } catch (e) { }
    $('#pt-view').hidden = true; $('#pt-form').hidden = false; $('#app').classList.remove('on');
    $('#role').textContent = 'admin'; renderOld();
  }
  function endRoom(code) {
    return fb.deleteRoom(code).then(function () { forget(code); }, function (e) { flash('Could not delete room ' + code + ': ' + errText(e)); });
  }
  // fit the frames: host and phone at phone size next to the TV; one at a time when the screen is narrow
  function layout() {
    if ($('#pt-view').hidden) return;
    var panes = $('#pt-panes'), all = [].slice.call(panes.querySelectorAll('.pt-pane')).filter(function (p) { return !p.hidden; });
    var W = panes.clientWidth, top = panes.getBoundingClientRect().top, H = Math.max(240, window.innerHeight - top - 56), gap = 14;
    var size = function (p) { var f = p.querySelector('iframe'); return { w: +f.dataset.w, h: +f.dataset.h }; };
    var put = function (p, s, h) {
      var f = p.querySelector('iframe'), z = size(p), box = p.querySelector('.pt-box');
      if (h) z.h = h; // a phone-shaped frame as tall as the space left
      f.style.width = z.w + 'px'; f.style.height = z.h + 'px'; f.style.transform = 'scale(' + s + ')';
      box.style.width = Math.floor(z.w * s) + 'px'; box.style.height = Math.floor(z.h * s) + 'px';
    };
    var phones = all.filter(function (p) { return !p.classList.contains('wide'); }), tv = all.filter(function (p) { return p.classList.contains('wide'); })[0];
    var s = Math.min(1, H / 900), used = phones.reduce(function (a, p) { return a + size(p).w * s + gap; }, 0);
    var tvS = tv ? Math.min((W - used) / 1920, H / 1080) : 0;
    var narrow = tv && tvS * 1920 < 360;
    panes.classList.toggle('one', !!narrow);
    $('#pt-tabs').hidden = !narrow;
    if (narrow) {
      if (!all.some(function (p) { return p.dataset.pane === pane; })) pane = all[0].dataset.pane;
      document.querySelectorAll('#pt-tabs button').forEach(function (b) { b.hidden = !all.some(function (p) { return p.dataset.pane === b.dataset.pane; }); b.setAttribute('aria-pressed', String(b.dataset.pane === pane)); });
      all.forEach(function (p) {
        var on = p.dataset.pane === pane, z = size(p); p.classList.toggle('off', !on);
        if (!on) return;
        if (p.classList.contains('wide')) put(p, Math.min(1, W / z.w, H / z.h));
        else { var k = Math.min(1, W / z.w); put(p, k, Math.max(480, Math.floor(H / k))); }
      });
    } else {
      all.forEach(function (p) { p.classList.remove('off'); });
      phones.forEach(function (p) { put(p, s); });
      if (tv) put(tv, tvS);
    }
  }

  /* ---------- rooms made here ---------- */
  function renderOld() {
    var l = list(), el = $('#pt-old');
    $('#pt-old-card').hidden = !l.length;
    el.innerHTML = l.slice().reverse().map(function (x) {
      var when = ''; try { when = new Date(x.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); } catch (e) { }
      return '<li><div><div class="who">' + esc(x.code) + '</div><div class="meta">' + esc(labelOf(x.what)) + (when ? ' · ' + esc(when) : '') + '</div></div><div class="adj"><button class="btn ghost sm" data-open="' + esc(x.code) + '">Open</button><button class="btn ghost sm" data-del="' + esc(x.code) + '">Delete</button></div></li>';
    }).join('');
  }
  function sweep() {
    var t = Date.now(), old = list().filter(function (x) { return !x.at || t - x.at > MAX_AGE; });
    old.forEach(function (x) { endRoom(x.code).then(renderOld); });
  }
  function lastForm() { try { return JSON.parse(localStorage.getItem('hob-pt-form') || 'null'); } catch (e) { return null; } }
  function syncForm() {
    var bd = BDAY_GAMES.some(function (g) { return $('#pt-what').value === 'game:' + g; });
    $('#pt-bday-row').hidden = !bd || !$('#pt-me').checked;
    var w = $('#pt-what').value.split(':'), n = '';
    if (w[0] === 'game' && !hasIntro(w[1])) n = 'This game has no narrated intro yet.';
    $('#pt-intro').disabled = !!n; $('#pt-note').textContent = n;
  }

  function start() {
    $('#pt-form').hidden = false;
    $('#pt-what').innerHTML = options();
    var f = lastForm();
    if (f) {
      if (document.querySelector('#pt-what option[value="' + f.what + '"]')) $('#pt-what').value = f.what;
      if (f.bots) $('#pt-bots').value = f.bots; if (f.name) $('#pt-name').value = f.name;
      $('#pt-me').checked = f.me !== false; $('#pt-intro').checked = !!f.intro; $('#pt-bday').checked = !!f.bday;
    }
    syncForm();
    ['#pt-what', '#pt-me'].forEach(function (s) { $(s).addEventListener('change', syncForm); });
    $('#pt-go').onclick = startNew;
    $('#pt-old').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.del) { b.disabled = true; endRoom(b.dataset.del).then(renderOld); return; }
      var x = list().find(function (r) { return r.code === b.dataset.open; }); if (!x) return;
      fb.hostPin(x.code).then(function (pin) {
        if (!pin) { forget(x.code); renderOld(); flash('Room ' + x.code + ' is gone.'); return; }
        try { localStorage.setItem('mp-host-' + x.code, '1'); } catch (er) { }
        openView(x.code, Object.assign({ bots: 0, name: '', me: true }, lastForm() || {}, { what: x.what, pin: String(pin) }));
      });
    });
    $('#pt-tabs').addEventListener('click', function (e) { var b = e.target.closest('[data-pane]'); if (b) { pane = b.dataset.pane; layout(); } });
    $('#pt-again').onclick = function () {
      if (!cur) return; var b = this; b.disabled = true;
      seed(cur.code, cur.o).then(function () { b.disabled = false; openView(cur.code, cur.o); }, function (e) { b.disabled = false; flash('Could not start over: ' + errText(e)); });
    };
    $('#pt-new').onclick = function () { if (!cur) return; var c = cur.code; closeView(); endRoom(c).then(renderOld); };
    $('#pt-end').onclick = function () { if (!cur) return; var c = cur.code; closeView(); endRoom(c).then(function () { renderOld(); flash('Room ' + c + ' is deleted.'); }); };
    window.addEventListener('resize', layout);
    sweep(); renderOld();
    // a reload keeps the playtest that was open in this tab
    var c = null; try { c = JSON.parse(sessionStorage.getItem(CUR) || 'null'); } catch (e) { }
    if (c && c.code) fb.hostPin(c.code).then(function (pin) { if (pin) openView(c.code, c.o); else { forget(c.code); renderOld(); } });
  }

  window.addEventListener('load', function () {
    var cfg = window.FIREBASE_CONFIG;
    if (!cfg || !cfg.databaseURL || /YOUR/.test(cfg.databaseURL) || !window.firebase) { flash('Firebase is not set up yet. Fill in firebase-config.js (see the README).'); return; }
    fb = window.storeInit(cfg);
    var AD = window.HOBAdmin, g = document.createElement('div');
    g.className = 'card'; g.id = 'adm-card';
    g.innerHTML = '<h2>Admin only</h2><p>Playtest is for the hosts. Enter the site admin passcode (not a room\'s host code).</p><div id="adm-body"></div><p class="hint"><a href="./">Back to the start page</a></p>';
    if (!AD) { $('#app').appendChild(g); return; }
    AD.load().then(function () {
      if (AD.unlocked()) { start(); return; }
      $('#app').appendChild(g); $('#role').textContent = 'locked';
      AD.mount($('#adm-body'), 'auto', function () { location.reload(); });
    });
  });
})();
