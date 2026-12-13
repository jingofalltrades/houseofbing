/* Party leaderboard: live standings from the ticket ledger, plus host controls. */
(function () {
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var params = new URLSearchParams(location.search);
  var LG = null, V = { meta: {}, guests: {}, entries: {} }, first = true, prev = {}, deltas = {}, justShown = null, clearArm = 0;
  var showBots = params.get('bots') === '1';

  function flash(t) { var m = $('#msg'); m.innerHTML = '<div class="flash"></div>'; m.firstChild.textContent = t; clearTimeout(flash.t); flash.t = setTimeout(function () { m.innerHTML = ''; }, 6000); }
  var cur = function () { return V.meta.currency || 'tickets'; };
  var reveal = function () { return V.meta.reveal || { on: false, shown: 0 }; };

  function rows() { return Ledger.standings(V.guests, V.entries, { hideBots: !showBots }); }

  function render() {
    var list = rows(), rv = reveal(), n = list.length, c = esc(cur());
    $('#title').textContent = V.meta.name || 'House of Bing';
    $('#subtitle').textContent = 'Party leaderboard · ' + cur();
    document.title = (V.meta.name || 'House of Bing') + ' leaderboard';

    $('#board').classList.toggle('dense', n > 8);
    $('#board').style.setProperty('--half', Math.ceil(n / 2));
    var bots = Object.keys(V.guests).filter(function (id) { return V.guests[id] && V.guests[id].bot; }).length;
    if (!n) {
      $('#board').innerHTML = '<li class="empty" style="display:block">' +
        (bots && !showBots ? 'Only test bots so far. Tick "Show test bots" to see them.' : 'No ' + c + ' yet. Standings appear here after the first round is scored.') + '</li>';
    } else {
      var hiddenCount = rv.on ? Math.max(0, n - (rv.shown || 0)) : 0;
      var t = Date.now();
      $('#board').innerHTML = list.map(function (r, i) {
        var hidden = i < hiddenCount, d = deltas[r.id], cls = [];
        if (!hidden && r.rank <= 3) cls.push('p' + r.rank);
        if (hidden) cls.push('hidden');
        if (!hidden && d && t - d.t < 8000) cls.push('bump');
        if (!hidden && justShown === r.id) cls.push('just');
        var games = Object.keys(r.byGame).filter(function (g) { return r.byGame[g]; })
          .map(function (g) { return '<span>' + esc(Ledger.gameName(g)) + ' ' + r.byGame[g] + '</span>'; }).join('');
        var badge = !hidden && d && t - d.t < 8000 ? '<span class="delta' + (d.v < 0 ? ' neg' : '') + '">' + (d.v > 0 ? '+' : '') + d.v + '</span>' : '';
        return '<li class="' + cls.join(' ') + '"><span class="rk">' + (hidden ? '?' : r.rank) + '</span>' +
          '<div style="min-width:0"><div class="nm">' + (hidden ? '• • •' : esc(r.name) + badge) + '</div><div class="games">' + (hidden ? '<span>hidden</span>' : games) + '</div></div>' +
          '<div class="tot">' + (hidden ? '000' : r.total) + '<span class="cur">' + c + '</span></div></li>';
      }).join('');
    }

    var recent = Object.keys(V.entries).map(function (k) { return V.entries[k]; }).filter(Boolean)
      .sort(function (a, b) { return (b.at || 0) - (a.at || 0); }).slice(0, 3);
    $('#ticker').textContent = rv.on ? 'Final reveal in progress' : recent.map(function (e) {
      var g = V.guests[e.guest]; return (g ? g.name : 'Guest') + ' ' + (e.amount > 0 ? '+' : '') + e.amount + ' (' + Ledger.gameName(e.game) + (e.label ? ', ' + e.label : '') + ')';
    }).join('   ·   ');

    if (!$('#host').hidden) renderHost(list);
  }

  function renderHost(list) {
    var rv = reveal(), n = list.length;
    $('#rv-state').textContent = rv.on ? 'Revealed ' + Math.min(rv.shown || 0, n) + ' of ' + n + '. ' + ((rv.shown || 0) >= n ? 'Everyone is shown.' : 'Next up: place ' + list[n - 1 - (rv.shown || 0)].rank + '.') : 'Board is showing normally.';
    $('#rv-next').disabled = !rv.on || (rv.shown || 0) >= n;
    var sel = $('#g-who'), keep = sel.value;
    var all = Ledger.standings(V.guests, V.entries, {}).sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
    sel.innerHTML = all.map(function (r) { return '<option value="' + esc(r.id) + '">' + esc(r.name) + (r.bot ? ' (bot)' : '') + '</option>'; }).join('');
    if (keep) sel.value = keep;
    ['name', 'currency'].forEach(function (k) { var el = $(k === 'name' ? '#m-name' : '#m-cur'); if (document.activeElement !== el) el.value = V.meta[k] || (k === 'name' ? 'House of Bing' : 'tickets'); });
    var entries = Object.keys(V.entries).map(function (k) { return Object.assign({ key: k }, V.entries[k]); })
      .sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    $('#log').innerHTML = entries.map(function (e) {
      var g = V.guests[e.guest], when = e.at ? new Date(e.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
      return '<li><div><div>' + esc(g ? g.name : 'Guest') + '</div><div class="meta">' + esc(Ledger.gameName(e.game)) + (e.label ? ' · ' + esc(e.label) : '') + (e.room ? ' · room ' + esc(e.room) : '') + (when ? ' · ' + when : '') + '</div></div>' +
        '<span class="amt' + (e.amount < 0 ? ' neg' : '') + '">' + (e.amount > 0 ? '+' : '') + e.amount + '</span>' +
        '<button class="btn ghost sm" data-act="rm" data-key="' + esc(e.key) + '" aria-label="Remove this entry">✕</button></li>';
    }).join('') || '<li><span class="hint">Nothing recorded yet.</span></li>';
  }

  function onData(v) {
    var before = V.meta.reveal || {};
    V = v;
    var bal = Ledger.balances(V.entries), t = Date.now();
    Object.keys(bal).forEach(function (id) {
      var was = prev[id] || 0, now = bal[id].total;
      if (!first && now !== was) deltas[id] = { v: now - was, t: t };
    });
    Object.keys(prev).forEach(function (id) { if (!bal[id] && !first) deltas[id] = { v: -prev[id], t: t }; });
    prev = {}; Object.keys(bal).forEach(function (id) { prev[id] = bal[id].total; });
    first = false;
    var rv = reveal();
    justShown = null;
    if (rv.on && (rv.shown || 0) > (before.shown || 0)) {
      var list = rows(), idx = list.length - rv.shown;
      if (list[idx]) justShown = list[idx].id;
    }
    $('#status').textContent = 'party ' + LG.party;
    render();
  }

  function setReveal(on, shown) { return LG.setMeta({ reveal: { on: on, shown: shown } }); }

  function act(e) {
    var b = e.target.closest('[data-act]'); if (!b) return;
    var a = b.dataset.act, rv = reveal();
    var fail = function (err) { flash('Could not save: ' + ((err && (err.message || err.code)) || err)); };
    if (a === 'rv-start') setReveal(true, 0).catch(fail);
    else if (a === 'rv-next') setReveal(true, Math.min(rows().length, (rv.shown || 0) + 1)).catch(fail);
    else if (a === 'rv-end') setReveal(false, 0).catch(fail);
    else if (a === 'give') {
      var who = $('#g-who').value, amt = parseInt($('#g-amt').value, 10), why = $('#g-why').value.trim();
      if (!who) { flash('Pick a guest first.'); return; }
      if (!isFinite(amt) || !amt) { flash('Enter an amount other than zero.'); return; }
      LG.pay([{ key: Ledger.key('manual', Date.now().toString(36), who), guest: who, amount: amt, game: 'manual', label: why || (amt > 0 ? 'Bonus' : 'Penalty') }])
        .then(function () { $('#g-why').value = ''; flash('Recorded.'); }, fail);
    }
    else if (a === 'rm') LG.remove([b.dataset.key]).catch(fail);
    else if (a === 'clearbots') {
      var botIds = Object.keys(V.guests).filter(function (id) { return V.guests[id] && V.guests[id].bot; });
      var keys = Object.keys(V.entries).filter(function (k) { return V.entries[k] && botIds.indexOf(V.entries[k].guest) >= 0; });
      LG.remove(keys).then(function () { return LG.removeGuests(botIds); }).then(function () { flash('Removed ' + botIds.length + ' bots.'); }, fail);
    }
    else if (a === 'clearall') {
      if (Date.now() < clearArm) {
        clearArm = 0; b.textContent = 'Clear the whole ledger';
        LG.remove(Object.keys(V.entries)).then(function () { flash('Ledger cleared.'); }, fail);
      } else {
        clearArm = Date.now() + 3500; b.textContent = 'Tap again to clear everything';
        setTimeout(function () { if (clearArm && Date.now() >= clearArm - 100) { clearArm = 0; b.textContent = 'Clear the whole ledger'; } }, 3600);
      }
    }
  }

  function metaChange(e) {
    if (e.target.id === 'm-name') LG.setMeta({ name: e.target.value.trim().slice(0, 40) || 'House of Bing' });
    if (e.target.id === 'm-cur') LG.setMeta({ currency: e.target.value.trim().slice(0, 14) || 'tickets' });
  }

  function start() {
    var cfg = window.FIREBASE_CONFIG;
    if (!cfg || !cfg.databaseURL || /YOUR/.test(cfg.databaseURL) || !window.firebase) {
      $('#msg').innerHTML = '<div class="flash">Firebase is not set up yet. Fill in firebase-config.js (see the README).</div>';
      $('#status').textContent = 'setup needed'; return;
    }
    var code = Ledger.cleanCode(params.get('party') || window.PARTY_ID);
    if (!code) {
      $('#pick').hidden = false; $('#status').textContent = 'no party';
      var go = function () { var c = Ledger.cleanCode($('#pcode').value); if (c) location.search = '?party=' + c; };
      $('#pgo').onclick = go; $('#pcode').onkeydown = function (e) { if (e.key === 'Enter') go(); };
      return;
    }
    var fb = window.storeInit(cfg);
    LG = Ledger.connect(fb.rdb, code);
    $('#main').hidden = false;
    $('#showbots').checked = showBots;
    $('#showbots').onchange = function () { showBots = this.checked; render(); };
    var isHost = params.get('host') === '1';
    var setHost = function (on) { $('#host').hidden = !on; $('#hosttoggle').textContent = on ? 'Hide host controls' : 'Host controls'; render(); };
    $('#hosttoggle').onclick = function () { setHost($('#host').hidden); };
    setHost(isHost);
    $('#main').addEventListener('click', act);
    $('#host').addEventListener('change', metaChange);
    // Space or right arrow reveals the next place, so a clicker or keyboard can drive the finale.
    document.addEventListener('keydown', function (e) {
      if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
      if ((e.key === ' ' || e.key === 'ArrowRight') && reveal().on && !$('#host').hidden) { e.preventDefault(); $('#rv-next').click(); }
    });
    LG.watch(onData, function (e) { flash('Lost connection to the ledger (' + ((e && e.code) || 'error') + ').'); });
    // Clears the +N badges after they expire.
    setInterval(function () { var t = Date.now(), live = Object.keys(deltas).some(function (id) { return t - deltas[id].t < 9000; }); if (live) render(); }, 2000);
  }
  start();
})();
