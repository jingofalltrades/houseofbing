/* narrator.html: read and hear every intro line, set this device's voice, and record each line.
   Takes are saved in the database at narration/ (core/narrator.js saveTake), the same for every room.
   With ?room=CODE the lines use that room's lineup settings; otherwise each game's defaults. */
(function () {
  'use strict';
  var N = window.HOBNarrator, G = window.HOB.games, S = window.HOB_NARRATION || {};
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var ORDER = Object.keys(S);
  var SETTINGS = {}, NPLAYERS = 0, TITLES = {}, LINES = {}, REC = {};
  var player = null, single = { dead: true }, R = window.HOBRecorder, fb = null;
  var recAt = null; // {g, id} of the line being recorded from the list, so a re-render keeps its controls

  function flash(t) { $('#msg').innerHTML = '<div class="flash"></div>'; $('#msg').firstChild.textContent = t; clearTimeout(flash.t); flash.t = setTimeout(function () { $('#msg').innerHTML = ''; }, 5000); }
  function settingsFor(g) { return Object.assign({}, (G[g] && G[g].defaults) || {}, SETTINGS[g] || {}); }
  // before anything plays: close the mic too (iPhones play through the quiet earpiece while it is open)
  function forPlay() { stopAll(); if (R) R.release(); }
  function stopAll() {
    if (player) player.stop();
    single.dead = true; clearTimeout(single.t); if (single.audio) single.audio.pause();
    if (window.speechSynthesis) speechSynthesis.cancel();
    document.querySelectorAll('.nl.on').forEach(function (e) { e.classList.remove('on'); });
  }

  /* ---------- voice settings ---------- */
  function fillVoices() {
    var p = N.prefs(), vs = N.voices(), cur = N.pickVoice(p.voice);
    $('#v-voice').innerHTML = vs.length ? vs.map(function (v) { return '<option' + (cur && v.name === cur.name ? ' selected' : '') + '>' + esc(v.name) + '</option>'; }).join('') : '<option value="">No speech voices in this browser</option>';
  }
  function showPrefs() {
    var p = N.prefs();
    $('#v-sound').value = p.sound; $('#v-pitch').value = p.pitch; $('#v-rate').value = p.rate;
    $('#v-pitch-v').textContent = (+p.pitch).toFixed(2); $('#v-rate-v').textContent = (+p.rate).toFixed(2);
    fillVoices();
    $('#v-note').textContent = N.canSpeak() ? 'Voices differ by browser and computer. Lower pitch and slower speed sound more ominous. Chrome and Safari on a Mac have the most English voices.' : 'This browser has no speech voice. Lines without a recording show as text.';
  }
  function bindPrefs() {
    $('#v-sound').onchange = function () { N.setPrefs({ sound: this.value }); };
    $('#v-voice').onchange = function () { N.setPrefs({ voice: this.value }); };
    $('#v-pitch').oninput = function () { N.setPrefs({ pitch: +this.value }); $('#v-pitch-v').textContent = (+this.value).toFixed(2); };
    $('#v-rate').oninput = function () { N.setPrefs({ rate: +this.value }); $('#v-rate-v').textContent = (+this.value).toFixed(2); };
    $('#v-reset').onclick = function () { try { localStorage.removeItem('hob-narrator'); } catch (e) { } showPrefs(); };
    $('#v-test').onclick = function () { forPlay(); single = { dead: false }; N.say('_test', { id: '_none', text: 'Players. Welcome to the House of Bing. Let the game... begin.' }, single); };
    $('#stop').onclick = stopAll;
    if (window.speechSynthesis) speechSynthesis.addEventListener('voiceschanged', fillVoices);
  }

  /* ---------- lines ---------- */
  // status of a line: 'take' (recorded here, words match), 'stale' (recorded, words changed), 'file', 'none', undefined (checking)
  function status(g, L) {
    var T = N.takeOf(g, L.id);
    if (T) return N.takeMatches(T, L) ? 'take' : 'stale';
    var f = REC[g + '/' + L.id];
    return f === undefined ? undefined : f ? 'file' : 'none';
  }
  var TAG = { take: ['rec', 'RECORDED'], stale: ['warn', 'RECORD AGAIN · WORDS CHANGED'], file: ['rec', 'SOUND FILE'], none: ['', 'NOT RECORDED'] };
  function tags(g, L) {
    var st = status(g, L), t = TAG[st] || ['', 'CHECKING'], T = N.takeOf(g, L.id);
    return '<span class="tag ' + t[0] + '">' + t[1] + '</span>' + (T && st === 'take' && T.ms ? '<span class="tag">' + (T.ms / 1000).toFixed(1) + ' S</span>' : '') +
      (L.uses.length ? '<span class="tag">SETTINGS</span>' : '') + (L.show ? '<span class="tag">SHOWS ' + esc(L.show.toUpperCase()) + '</span>' : '');
  }
  function lineRow(g, L, i) {
    var T = N.takeOf(g, L.id), st = status(g, L), here = recAt && recAt.g === g && recAt.id === L.id;
    return '<li class="nl' + (here ? ' recording' : '') + '" data-g="' + esc(g) + '" data-i="' + i + '"><button class="btn ghost sm" data-one="' + i + '" aria-label="Play this line">▶</button><div style="flex:1;min-width:0"><div class="txt">' + esc(L.text) + '</div>' +
      (st === 'stale' ? '<div class="was">Recorded: “' + esc(T.text) + '”</div>' : '') +
      '<div class="meta">' + tags(g, L) + (st === 'file' ? '<code>' + esc(REC[g + '/' + L.id]) + '</code>' : '') + '</div>' +
      '<div class="nl-act">' + (here
        ? '<button class="btn sm tp-rec on" data-stop="' + i + '">Stop</button><span class="lvl"><i></i></span><span class="t">0.0 s</span>'
        : '<button class="btn sm" data-rec="' + i + '">' + (T ? 'Record again' : 'Record') + '</button>' + (T ? '<button class="btn sm ghost" data-del="' + i + '">Delete take</button>' : '')) +
      '</div></div></li>';
  }
  function render() {
    if (recAt) return; // keep the live controls; render again when the take is saved
    var need = 0, total = 0;
    $('#games').innerHTML = ORDER.map(function (g) {
      var ls = LINES[g] = N.lines(g, settingsFor(g), NPLAYERS), title = TITLES[g] = (G[g] && G[g].name) || g;
      var done = ls.filter(function (L) { return status(g, L) === 'take'; }).length;
      total += ls.length; need += ls.length - done;
      return '<div class="card" data-game="' + esc(g) + '"><div class="row" style="justify-content:space-between"><h2 style="margin:0">' + esc(title) + ' <small class="hint">' + done + ' of ' + ls.length + ' recorded</small></h2><div class="row"><button class="btn sm ghost" data-through="' + esc(g) + '">Record through</button><button class="btn sm" data-all="' + esc(g) + '">Play the intro</button></div></div>' +
        '<ol class="nar-list">' + ls.map(function (L, i) { return lineRow(g, L, i); }).join('') + '</ol></div>';
    }).join('');
    $('#rec-count').textContent = need ? need + ' of ' + total + ' lines still need a take.' : 'Every line has a take.';
    if (TP.open) tpShow();
  }
  function checkRecordings() {
    ORDER.forEach(function (g) {
      (LINES[g] || []).forEach(function (L) {
        N.findAudio(g, L.id).then(function (url) { var k = g + '/' + L.id; if (REC[k] !== url) { REC[k] = url; schedRender(); } });
      });
    });
  }
  var rt = 0; function schedRender() { clearTimeout(rt); rt = setTimeout(render, 60); }
  function mark(g, i) {
    document.querySelectorAll('.nl.on').forEach(function (e) { e.classList.remove('on'); });
    var el = document.querySelector('.nl[data-g="' + g + '"][data-i="' + i + '"]'); if (el) { el.classList.add('on'); el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  }

  /* ---------- recording ---------- */
  var rec = null;
  function canSave() { return !!fb; }
  /* Records one line. ui: {level(v), tick(ms), state(text)}. Resolves with the saved take's result or null. */
  function startTake(g, L, ui) {
    stopAll();
    if (!canSave()) { flash('Recording needs the database, which this page could not reach.'); return Promise.resolve(false); }
    rec = R.create({ maxMs: 60000, onLevel: ui.level, onTick: ui.tick });
    return rec.start().then(function () { return true; }, function (e) { rec = null; ui.state(e.message, true); return false; });
  }
  function finishTake(g, L, ui) {
    var r = rec; rec = null; if (!r) return Promise.resolve(null);
    return r.stop().then(function (res) {
      if (!res || !res.blob.size) { ui.state('Nothing was recorded. Try again.', true); return null; }
      if (res.ms < 400) { ui.state('That take was too short. Try again.', true); return null; }
      ui.state('Saving…');
      return N.saveTake(g, L, res.blob, res.ms).then(function () { ui.state('Saved. Every room now plays this take.'); return res; },
        function (e) { ui.state('Could not save: ' + ((e && e.message) || 'the database refused it') + '. Check the narration rule in Firebase (see the note at the top).', true); return null; });
    });
  }
  function listUi(li) {
    return {
      level: function (v) { var i = li.querySelector('.lvl i'); if (i) i.style.width = Math.round(v * 100) + '%'; },
      tick: function (ms) { var t = li.querySelector('.t'); if (t) t.textContent = (ms / 1000).toFixed(1) + ' s'; },
      state: function (t, bad) { flash(t); }
    };
  }

  function bindLines() {
    $('#games').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var card = b.closest('[data-game]'), g = card && card.dataset.game; if (!g) return;
      if (b.dataset.stop != null) {
        var Ls = LINES[g][+b.dataset.stop], li0 = b.closest('.nl'); b.disabled = true;
        finishTake(g, Ls, listUi(li0)).then(function () { recAt = null; render(); });
        return;
      }
      if (recAt) return;
      stopAll();
      if (b.dataset.all || b.dataset.one != null) forPlay();
      if (b.dataset.all) {
        player = new N.Player({ game: g, onLine: function (i) { mark(g, i); }, onEnd: function () { mark('', -1); } });
        player.play(LINES[g], 0);
      } else if (b.dataset.through) {
        tpOpen([g]);
      } else if (b.dataset.one != null) {
        var i = +b.dataset.one; mark(g, i); single = { dead: false };
        N.say(g, LINES[g][i], single).then(function () { if (!single.dead) mark('', -1); });
      } else if (b.dataset.rec != null) {
        var L = LINES[g][+b.dataset.rec];
        recAt = { g: g, id: L.id };
        var li = b.closest('.nl'); li.outerHTML = lineRow(g, L, +b.dataset.rec);
        li = document.querySelector('.nl[data-g="' + g + '"][data-i="' + b.dataset.rec + '"]');
        startTake(g, L, listUi(li)).then(function (ok) { if (!ok) { recAt = null; render(); } });
      } else if (b.dataset.del != null) {
        var Ld = LINES[g][+b.dataset.del];
        if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to delete'; setTimeout(function () { if (b.isConnected) { b.dataset.sure = ''; b.textContent = 'Delete take'; } }, 4000); return; }
        N.deleteTake(g, Ld.id).then(function () { flash('Take deleted.'); }, function () { flash('Could not delete the take.'); });
      }
    });
    $('#copy').onclick = function () {
      var t = 'THE HOUSE OF BING · NARRATOR SCRIPT\nRecord each line as audio/narration/<game>/<line>.mp3\n';
      ORDER.forEach(function (g) {
        t += '\n' + TITLES[g].toUpperCase() + '   (folder: audio/narration/' + g + '/)\n';
        LINES[g].forEach(function (L) { t += '  ' + L.id + '.mp3  ' + L.text + '\n'; });
      });
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { flash('Script copied.'); }, function () { flash('Could not copy in this browser.'); });
    };
    $('#recheck').onclick = function () { N.forget(); REC = {}; render(); checkRecordings(); };
    $('#rt-all').onclick = function () { tpOpen(ORDER); };
    $('#room-code').value = window.ROOM || '';
    $('#room-use').onclick = function () {
      var c = $('#room-code').value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6), u = new URL(location.href);
      if (c) u.searchParams.set('room', c); else u.searchParams.delete('room');
      location.href = u.toString();
    };
  }

  /* ---------- record through: one line at a time, teleprompter style ---------- */
  var TP = { open: false, q: [], k: 0, take: null, busy: false };
  function tpCur() { var q = TP.q[TP.k]; return q && { g: q.g, L: (LINES[q.g] || []).filter(function (L) { return L.id === q.id; })[0] }; }
  function tpOpen(games) {
    stopAll();
    var only = $('#rt-missing').checked, q = [];
    games.forEach(function (g) { (LINES[g] || []).forEach(function (L) { if (!only || status(g, L) !== 'take') q.push({ g: g, id: L.id }); }); });
    if (!q.length) { flash(only ? 'Every line here already has a take. Untick "Only lines that still need a take" to go through them again.' : 'No lines.'); return; }
    TP = { open: true, q: q, k: 0, take: null, busy: false };
    $('#tp').hidden = false; document.body.classList.add('tp-on');
    tpStatus(R.supported() ? 'Tap Record, read the line, tap Stop. The take saves at once.' : R.explain(), !R.supported());
    tpShow();
  }
  function tpClose() { if (rec) { rec.cancel(); rec = null; } forPlay(); TP.open = false; $('#tp').hidden = true; document.body.classList.remove('tp-on'); render(); }
  function tpStatus(t, bad) { var s = $('#tp-status'); s.textContent = t || ''; s.classList.toggle('bad', !!bad); }
  function tpShow() {
    var c = tpCur(); if (!c || !c.L) return;
    var T = N.takeOf(c.g, c.L.id), st = status(c.g, c.L), next = TP.q[TP.k + 1];
    $('#tp-pos').textContent = 'Line ' + (TP.k + 1) + ' of ' + TP.q.length;
    $('#tp-game').textContent = TITLES[c.g] || c.g;
    $('#tp-tags').innerHTML = tags(c.g, c.L);
    $('#tp-text').textContent = c.L.text;
    var nL = next && (LINES[next.g] || []).filter(function (L) { return L.id === next.id; })[0];
    $('#tp-after').textContent = nL ? 'Next: ' + nL.text : 'Last line.';
    var on = !!rec;
    if (!on) $('#tp-lvl').style.width = '0';
    $('#tp-rec').textContent = on ? 'Stop' : T ? 'Record again' : 'Record';
    $('#tp-rec').classList.toggle('on', on);
    $('#tp-play').disabled = on || !(st === 'take' || TP.take);
    $('#tp-back').disabled = on || TP.k === 0;
    $('#tp-next').disabled = on;
    $('#tp-next').textContent = TP.k >= TP.q.length - 1 ? 'Finish' : 'Next ▶';
    $('#tp-next').classList.toggle('ghost', !(st === 'take' && !on));
  }
  var tpUi = {
    level: function (v) { $('#tp-lvl').style.width = Math.round(v * 100) + '%'; },
    tick: function (ms) { tpStatus('Recording… ' + (ms / 1000).toFixed(1) + ' s'); },
    state: function (t, bad) { tpStatus(t, bad); }
  };
  function tpRec() {
    var c = tpCur(); if (!c || TP.busy) return;
    TP.busy = true;
    if (rec) {
      finishTake(c.g, c.L, tpUi).then(function (res) { TP.busy = false; if (res) TP.take = res; render(); tpShow(); });
    } else {
      TP.take = null; stopAll(); tpStatus('Starting the microphone…');
      startTake(c.g, c.L, tpUi).then(function (ok) { TP.busy = false; if (ok) tpStatus('Recording… read the line now.'); tpShow(); });
      tpShow();
    }
  }
  function tpPlay() {
    var c = tpCur(); if (!c || rec) return;
    forPlay(); single = { dead: false }; tpStatus('Playing…');
    N.say(c.g, c.L, single).then(function () { if (!single.dead) tpStatus(''); });
  }
  function tpGo(d) {
    if (rec || TP.busy) return;
    if (TP.k + d >= TP.q.length) { tpClose(); flash('Done. ' + $('#rec-count').textContent); return; }
    TP.k = Math.max(0, TP.k + d); TP.take = null; stopAll(); tpStatus(''); tpShow();
  }
  function bindTp() {
    $('#tp-close').onclick = tpClose;
    $('#tp-rec').onclick = tpRec;
    $('#tp-play').onclick = tpPlay;
    $('#tp-back').onclick = function () { tpGo(-1); };
    $('#tp-next').onclick = function () { tpGo(1); };
    document.addEventListener('keydown', function (e) {
      if (!TP.open || e.target.closest('input,select,textarea')) return;
      if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); tpRec(); }
      else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); tpGo(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); tpGo(-1); }
      else if (e.key === 'p' || e.key === 'P') tpPlay();
      else if (e.key === 'Escape') tpClose();
    });
    // a phone locking or switching apps mid-take: drop it rather than save half a line
    document.addEventListener('visibilitychange', function () { if (document.hidden && rec) { rec.cancel(); rec = null; recAt = null; if (TP.open) { tpStatus('Recording stopped when the page was hidden. Record the line again.', true); tpShow(); } else render(); } });
  }

  /* ---------- database (takes are global) and room settings (optional) ---------- */
  function connect() {
    var cfg = window.FIREBASE_CONFIG;
    if (!cfg || !window.firebase || !window.storeInit || /YOUR/.test(cfg.databaseURL || '')) { $('#rec-note').textContent = 'No database configured, so takes cannot be saved here.'; return; }
    fb = window.storeInit(cfg);
    N.onTakes(schedRender);
    N.loadTakes().then(schedRender);
  }
  function loadRoom() {
    if (!window.ROOM || !fb) return Promise.resolve();
    var db = fb.room(window.ROOM);
    return Promise.all([db.doc('night/plan').get(), db.collection('players').get()]).then(function (r) {
      var plan = r[0].exists ? r[0].data() : null;
      ((plan && plan.items) || []).forEach(function (it) { if (it && it.type === 'game' && it.game && !SETTINGS[it.game]) SETTINGS[it.game] = it.settings || {}; });
      NPLAYERS = r[1].docs.filter(function (d) { return !(d.data() || {}).expected; }).length;
      $('#role').textContent = 'room ' + window.ROOM + ' settings';
      $('#rec-which').textContent = 'shown here with room ' + window.ROOM + "'s settings";
    }).catch(function () { flash('Could not read room ' + window.ROOM + '. Showing default settings.'); });
  }

  // admin only (site-wide passcode, core/admin.js): everyone else gets the unlock form
  var AD = window.HOBAdmin;
  if (!AD || !AD.unlocked()) {
    document.querySelectorAll('#app > .card, #games').forEach(function (e) { e.hidden = true; });
    var g = document.createElement('div'); g.className = 'card'; g.id = 'adm-card';
    g.innerHTML = '<h2>Admin only</h2><p>The narrator setup is for the hosts. Enter the site admin passcode (not a room\'s host code).</p>' +
      '<label for="adm-pass">Admin passcode</label><input id="adm-pass" type="password" autocomplete="current-password">' +
      '<p class="hint" id="adm-msg" role="status"></p><button class="btn block" id="adm-go">Unlock on this device</button>' +
      '<p class="hint"><a href="./">Back to the start page</a></p>';
    $('#app').appendChild(g); $('#role').textContent = 'locked';
    var go = function () {
      if (!AD || !AD.configured()) { $('#adm-msg').textContent = 'No admin passcode is set for this site yet. Set one with node tools/admin-hash.js.'; return; }
      $('#adm-go').disabled = true; $('#adm-msg').textContent = 'Checking…';
      AD.unlock($('#adm-pass').value).then(function (ok) { $('#adm-go').disabled = false; if (ok) location.reload(); else $('#adm-msg').textContent = 'That is not the admin passcode.'; });
    };
    $('#adm-go').onclick = go; $('#adm-pass').onkeydown = function (e) { if (e.key === 'Enter') go(); };
    return;
  }
  showPrefs(); bindPrefs(); bindLines(); bindTp(); connect(); render();
  loadRoom().then(function () { render(); checkRecordings(); });
})();
