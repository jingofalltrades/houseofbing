/* narrator.html: read and hear every intro line, set this device's voice, and see which lines have recordings.
   With ?room=CODE the lines use that room's lineup settings; otherwise each game's defaults. */
(function () {
  'use strict';
  var N = window.HOBNarrator, G = window.HOB.games, S = window.HOB_NARRATION || {};
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var ORDER = Object.keys(S);
  var SETTINGS = {}, NPLAYERS = 0, TITLES = {}, LINES = {}, REC = {};
  var player = null, single = { dead: true };

  function flash(t) { $('#msg').innerHTML = '<div class="flash"></div>'; $('#msg').firstChild.textContent = t; clearTimeout(flash.t); flash.t = setTimeout(function () { $('#msg').innerHTML = ''; }, 5000); }
  function settingsFor(g) { return Object.assign({}, (G[g] && G[g].defaults) || {}, SETTINGS[g] || {}); }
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
    $('#v-test').onclick = function () { stopAll(); single = { dead: false }; N.say('_test', { id: '_none', text: 'Players. Welcome to the House of Bing. Let the game... begin.' }, single); };
    $('#stop').onclick = stopAll;
    if (window.speechSynthesis) speechSynthesis.addEventListener('voiceschanged', fillVoices);
  }

  /* ---------- lines ---------- */
  function render() {
    $('#games').innerHTML = ORDER.map(function (g) {
      var ls = LINES[g] = N.lines(g, settingsFor(g), NPLAYERS), title = TITLES[g] = (G[g] && G[g].name) || g;
      return '<div class="card" data-game="' + esc(g) + '"><div class="row" style="justify-content:space-between"><h2 style="margin:0">' + esc(title) + '</h2><div class="row"><button class="btn sm" data-all="' + esc(g) + '">Play the intro</button></div></div>' +
        '<ol class="nar-list">' + ls.map(function (L, i) {
          var rec = REC[g + '/' + L.id];
          return '<li class="nl" data-g="' + esc(g) + '" data-i="' + i + '"><button class="btn ghost sm" data-one="' + i + '" aria-label="Play this line">▶</button><div><div class="txt">' + esc(L.text) + '</div><div class="meta"><code>' + esc(rec || N.audioPath(g, L.id)) + '</code>' +
            '<span class="tag ' + (rec ? 'rec' : '') + '">' + (rec === undefined ? 'CHECKING' : rec ? 'RECORDED' : 'NO RECORDING') + '</span>' + (L.uses.length ? '<span class="tag">SETTINGS</span>' : '') + (L.show ? '<span class="tag">SHOWS ' + esc(L.show.toUpperCase()) + '</span>' : '') + '</div></div></li>';
        }).join('') + '</ol></div>';
    }).join('');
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
  function bindLines() {
    $('#games').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var card = b.closest('[data-game]'), g = card && card.dataset.game; if (!g) return;
      stopAll();
      if (b.dataset.all) {
        player = new N.Player({ game: g, onLine: function (i) { mark(g, i); }, onEnd: function () { mark('', -1); } });
        player.play(LINES[g], 0);
      } else if (b.dataset.one != null) {
        var i = +b.dataset.one; mark(g, i); single = { dead: false };
        N.say(g, LINES[g][i], single).then(function () { if (!single.dead) mark('', -1); });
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
  }

  /* ---------- room settings (optional) ---------- */
  function loadRoom() {
    var cfg = window.FIREBASE_CONFIG;
    if (!window.ROOM || !cfg || !window.firebase || !window.storeInit || /YOUR/.test(cfg.databaseURL || '')) return Promise.resolve();
    var db = window.storeInit(cfg).room(window.ROOM);
    return Promise.all([db.doc('night/plan').get(), db.collection('players').get()]).then(function (r) {
      var plan = r[0].exists ? r[0].data() : null;
      ((plan && plan.items) || []).forEach(function (it) { if (it && it.type === 'game' && it.game && !SETTINGS[it.game]) SETTINGS[it.game] = it.settings || {}; });
      NPLAYERS = r[1].docs.filter(function (d) { return !(d.data() || {}).expected; }).length;
      $('#role').textContent = 'room ' + window.ROOM + ' settings';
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
  showPrefs(); bindPrefs(); bindLines(); render();
  loadRoom().then(function () { render(); checkRecordings(); });
})();
