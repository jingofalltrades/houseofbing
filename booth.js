/* Guest list and photo booth. Open booth.html?room=CODE on the device you take photos with.
   Guest list: names become players marked expected (players/{id}.expected) until the guest
   claims their name on a phone. Each guest can have a default photo until the booth photo.
   Photos live at rooms/CODE/photos/{id} = { url, kind: 'default' | 'booth', at }, a 480x640 JPEG. */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var params = new URLSearchParams(location.search);
  var db = null, PL = [], PH = {}, tab = 'booth', showBots = params.get('bots') === '1';
  var cam = { id: null, stream: null, facing: 'user', still: null, timer: 0 };

  function flash(t) { var m = $('#msg'); m.innerHTML = '<div class="flash"></div>'; m.firstChild.textContent = t; clearTimeout(flash.t); flash.t = setTimeout(function () { m.innerHTML = ''; }, 6000); }
  var fail = function (m) { return function (e) { flash(m + ((e && (e.message || e.code)) || e || '')); }; };
  var rid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); };
  var face = function (p, cls) { var ph = PH[p.id]; return HOBPortrait.html(p, cls, ph && ph.url); };
  var guests = function () { return PL.filter(function (p) { return showBots || !p.bot; }); };
  function status(p) { return p.expected ? 'Expected' : p.bot ? 'Bot' : 'Joined'; }
  function photoKind(p) { var ph = PH[p.id]; return ph && ph.url ? (ph.kind === 'booth' ? 'booth' : 'default') : (p.photo ? 'selfie' : 'none'); }

  /* ---------- guest list ---------- */
  function addNames() {
    var names = $('#names').value.split('\n').map(function (s) { return s.trim().slice(0, 20); }).filter(Boolean);
    var have = {}; PL.forEach(function (p) { have[String(p.name).toLowerCase()] = 1; });
    var fresh = names.filter(function (n) { var k = n.toLowerCase(); if (have[k]) return false; have[k] = 1; return true; });
    var skipped = names.length - fresh.length, t = Date.now(), chain = Promise.resolve();
    fresh.forEach(function (n, i) { chain = chain.then(function () { return db.doc('players/g-' + rid()).set({ name: n, expected: true, addedAt: t + i }); }); });
    chain.then(function () { $('#names').value = ''; if (skipped) flash(skipped + ' name' + (skipped === 1 ? ' was' : 's were') + ' already on the list.'); }, fail('Could not add: '));
  }
  function renderList() {
    var rows = guests().slice().sort(function (a, b) { return (a.addedAt || a.joinedAt || 0) - (b.addedAt || b.joinedAt || 0); });
    var label = { booth: 'Booth photo', default: 'Default photo', selfie: 'Phone photo', none: 'Drawn portrait' };
    $('#table').innerHTML = rows.length ? '<tr><th></th><th>Guest</th><th>Status</th><th>Photo</th><th></th></tr>' + rows.map(function (p) {
      var k = photoKind(p);
      return '<tr><td>' + face(p, 'thumb') + '</td><td><input type="text" maxlength="20" value="' + esc(p.name) + '" data-rename="' + esc(p.id) + '" aria-label="Name"></td>' +
        '<td><span class="v-tag ' + (p.expected ? '' : 'on') + '">' + status(p) + '</span></td><td><span class="v-tag ' + (k === 'booth' ? 'on' : '') + '">' + label[k] + '</span></td>' +
        '<td><div class="v-row"><label class="v-btn ghost sm">Default photo<input type="file" accept="image/*" data-default="' + esc(p.id) + '" hidden></label>' +
        (PH[p.id] ? '<button class="v-btn ghost sm" data-act="del-photo" data-id="' + esc(p.id) + '">Delete photo</button>' : '') +
        '<button class="v-btn ghost sm" data-act="remove" data-id="' + esc(p.id) + '">' + (p.expected ? 'Remove' : 'Remove guest') + '</button></div></td></tr>';
    }).join('') : '<tr><td class="v-note">No guests yet. Add names above.</td></tr>';
  }

  /* ---------- booth grid ---------- */
  function renderGrid() {
    // who still needs a booth photo comes first: guests here, then guests on their way
    var order = function (p) { var k = photoKind(p) === 'booth'; return (k ? 2 : 0) + (p.expected ? 1 : 0); };
    var list = guests().slice().sort(function (a, b) { return order(a) - order(b) || String(a.name).localeCompare(String(b.name)); });
    var done = list.filter(function (p) { return photoKind(p) === 'booth'; }).length;
    $('#booth-note').textContent = list.length ? done + ' of ' + list.length + ' guests photographed. Tap a guest to take their photo.' : 'Add guests on the Guest list tab, or add a walk-in below.';
    $('#grid').innerHTML = list.map(function (p) {
      var k = photoKind(p);
      return '<button class="b-card' + (k === 'booth' ? ' done' : '') + '" data-shoot="' + esc(p.id) + '">' + face(p) +
        '<span class="b-name">' + esc(p.name) + '</span><span class="b-tag">' + (k === 'booth' ? 'Done' : p.expected ? 'Not joined yet' : 'Needs photo') + '</span></button>';
    }).join('');
  }
  function render() {
    // do not redraw the guest table under someone typing a name
    if (tab === 'list') { var ae = document.activeElement; if (ae && $('#table').contains(ae) && ae.tagName === 'INPUT' && ae.type === 'text') return; renderList(); }
    else renderGrid();
  }
  function setTab(t) {
    tab = t;
    document.querySelectorAll('#tabs button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.tab === t)); });
    $('#tab-booth').hidden = t !== 'booth'; $('#tab-list').hidden = t !== 'list'; render();
  }

  /* ---------- camera ---------- */
  function startStream() {
    stopStream();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { flash('This browser has no camera access. Use Default photo on the Guest list instead.'); return Promise.resolve(); }
    return navigator.mediaDevices.getUserMedia({ video: { facingMode: cam.facing, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }).then(function (s) {
      cam.stream = s; var v = $('#video'); v.srcObject = s; v.classList.toggle('mirror', cam.facing === 'user'); return v.play().catch(function () { });
    }, function (e) { flash('Camera blocked: ' + (e.message || e.name) + '. Allow camera access for this site and try again.'); });
  }
  function stopStream() { if (cam.stream) cam.stream.getTracks().forEach(function (t) { t.stop(); }); cam.stream = null; }
  function openCam(id) {
    var p = PL.find(function (x) { return x.id === id; }); if (!p) return;
    cam.id = id; cam.still = null;
    $('#cam-name').textContent = p.name; $('#cam').hidden = false; showLive(true);
    startStream();
  }
  function closeCam() { clearInterval(cam.timer); stopStream(); $('#cam').hidden = true; cam.id = null; render(); }
  function showLive(on) {
    $('#video').hidden = !on; $('#guide').style.display = on ? '' : 'none'; $('#still').hidden = on;
    $('#bar-live').hidden = !on; $('#bar-still').hidden = on; $('#count').hidden = true;
  }
  function shoot() {
    var v = $('#video'); if (!cam.stream || !v.videoWidth || cam.timer) return;
    var n = 3, c = $('#count'); c.hidden = false; c.textContent = n;
    cam.timer = setInterval(function () {
      n--; if (n > 0) { c.textContent = n; return; }
      clearInterval(cam.timer); cam.timer = 0;
      cam.still = HOBPortrait.fromVideo(v, false);
      $('#frame').classList.add('flash'); setTimeout(function () { $('#frame').classList.remove('flash'); }, 300);
      $('#still').src = cam.still; showLive(false);
    }, 800);
  }
  function save() {
    if (!cam.id || !cam.still) return;
    var id = cam.id, url = cam.still;
    db.doc('photos/' + id).set({ url: url, kind: 'booth', at: Date.now() }).then(function () { flash('Saved.'); closeCam(); }, fail('Could not save: '));
  }

  /* ---------- events ---------- */
  function onClick(e) {
    var t = e.target.closest('[data-act],[data-shoot],[data-tab]'); if (!t) return;
    if (t.dataset.tab) { setTab(t.dataset.tab); return; }
    if (t.dataset.shoot) { openCam(t.dataset.shoot); return; }
    var a = t.dataset.act;
    if (a === 'add') addNames();
    else if (a === 'remove' || a === 'del-photo') {
      var id = t.dataset.id, p = PL.find(function (x) { return x.id === id; }), nm = p ? p.name : 'this guest';
      var ask = a === 'del-photo' ? 'Permanently delete ' + nm + '\'s photo? They show a drawn portrait until a new one is taken.'
        : 'Permanently remove ' + nm + ' and their photo?' + (p && !p.expected ? ' They have joined: their phone goes back to the join screen and their tickets stop counting.' : '');
      if (!confirm(ask)) return;
      (a === 'remove' ? db.doc('players/' + id).delete() : Promise.resolve()).then(function () { return db.doc('photos/' + id).delete(); })
        .then(function () { flash(a === 'remove' ? nm + ' removed.' : nm + '\'s photo deleted.'); }, fail('Could not delete: '));
    }
    else if (a === 'walkin') {
      var n = $('#walkin').value.trim().slice(0, 20); if (!n) return;
      var wid = 'g-' + rid();
      db.doc('players/' + wid).set({ name: n, expected: true, addedAt: Date.now() }).then(function () { $('#walkin').value = ''; openCam(wid); }, fail('Could not add: '));
    }
    else if (a === 'close') closeCam();
    else if (a === 'flip') { cam.facing = cam.facing === 'user' ? 'environment' : 'user'; startStream(); }
    else if (a === 'shoot') shoot();
    else if (a === 'retake') { cam.still = null; showLive(true); }
    else if (a === 'save') save();
  }
  function onChange(e) {
    var t = e.target;
    if (t.dataset.rename) { var v = t.value.trim().slice(0, 20); if (v) db.doc('players/' + t.dataset.rename).update({ name: v }).catch(fail('Could not rename: ')); }
    else if (t.dataset.default) {
      var id = t.dataset.default, f = t.files && t.files[0];
      if (photoKind({ id: id }) === 'booth' && !confirm('This guest already has a booth photo. Replace it with this picture?')) return;
      HOBPortrait.fromFile(f).then(function (url) { return db.doc('photos/' + id).set({ url: url, kind: 'default', at: Date.now() }); }).catch(fail(''));
    }
    else if (t.id === 'showbots') { showBots = t.checked; render(); }
  }

  function start() {
    var cfg = window.FIREBASE_CONFIG;
    if (!cfg || !cfg.databaseURL || !window.firebase) { flash('Firebase is not set up. See firebase-config.js.'); $('#status').textContent = 'setup needed'; return; }
    if (!ROOM) { $('#status').textContent = 'no room'; flash('Open this page from the host\'s Invite tab, or add ?room=CODE to the address.'); return; }
    db = window.storeInit(cfg).room(ROOM);
    $('#main').hidden = false; $('#status').textContent = 'Room ' + ROOM; $('#showbots').checked = showBots;
    document.addEventListener('click', onClick);
    document.addEventListener('change', onChange);
    document.addEventListener('keydown', function (e) {
      if ($('#cam').hidden || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
      if (e.key === ' ') { e.preventDefault(); if (!$('#bar-live').hidden) shoot(); }
      else if (e.key === 'Enter' && !$('#bar-still').hidden) save();
      else if (e.key === 'Escape') closeCam();
    });
    var err = function (e) { flash('Lost connection to the room (' + ((e && e.code) || 'error') + ').'); };
    db.collection('players').onSnapshot(function (s) { PL = s.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }); if ($('#cam').hidden) render(); }, err);
    db.collection('photos').onSnapshot(function (s) { PH = {}; s.docs.forEach(function (d) { PH[d.id] = d.data(); }); if ($('#cam').hidden) render(); }, err);
  }
  start();
})();
