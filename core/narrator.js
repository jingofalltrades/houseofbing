/* The narrator. Turns narration/scripts.js into lines with the game's current settings,
   and plays them: a take recorded in the app (narrator.html, saved in the database at narration/,
   the same for every room) when its words still match the line, else a file from
   audio/narration/<game>/<line>.mp3, else the browser's speech voice (pitched low), else text alone.
   Exposes window.HOBNarrator. Pure parts (facts, lines, scoring rows) also load in node for tests. */
(function () {
  'use strict';
  var SCRIPTS = typeof window !== 'undefined' ? window.HOB_NARRATION : require('../narration/scripts.js');
  var AUDIO_BASE = 'audio/narration/', EXTS = ['mp3', 'm4a', 'wav', 'ogg'];

  /* ---------- facts: the numbers each game's lines can use, read from its settings ---------- */
  function int(v, d) { v = parseInt(v, 10); return isFinite(v) ? v : d; }
  function list(p, d) { var a = String(p == null ? '' : p).split(/[\s,]+/).filter(Boolean).map(Number).filter(isFinite); return a.length ? a : d; }
  function autoSpies(n) { return Math.max(1, Math.min(4, Math.round(n / 7))); } // same as games/house-spy.js
  var HANDS = ['High card', 'One pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];
  var HKEYS = ['high', 'pair', 'twoPair', 'trips', 'straight', 'flush', 'fullHouse', 'quads', 'straightFlush'];
  var ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th'];
  function plus(n) { return (n > 0 ? '+' : '') + n; }

  var FACTS = {
    'memory-poker': function (s) {
      var hp = list(s.handPoints, [0, 2, 4, 6, 8, 10, 12, 15, 20]); while (hp.length < HANDS.length) hp.push(hp[hp.length - 1]);
      var pl = list(s.placements, [1]), part = int(s.participation, 0);
      var f = { rounds: int(s.rounds, 3), cards: int(s.cardCount, 8), memorizeSec: int(s.memorizeSec, 20), pickSec: int(s.pickSec, 30), first: pl[0], perfect: int(s.perfect, 0), noPick: int(s.noPick, 0) };
      HKEYS.forEach(function (k, i) { f[k] = hp[i]; });
      var rows = HANDS.map(function (h, i) { return [h, plus(hp[i])]; }).reverse();
      pl.forEach(function (v, i) { if (v) rows.push([(i ? ORD[i] + ' best hand' : 'Best hand') + ' in the round', plus(v)]); });
      if (part) rows.push(['Every other hand', plus(part)]);
      if (f.perfect) rows.push(['Best possible pick', plus(f.perfect)]);
      if (f.noPick) rows.push(['No pick', plus(f.noPick)]);
      f.rows = rows; return f;
    },
    'house-spy': function (s, n) {
      var sp = int(s.spies, 0), num = sp > 0 ? sp : autoSpies(n || 14);
      var f = { rounds: int(s.rounds, 3), spies: num, drawSec: int(s.drawSec, 30), discussSec: int(s.discussSec, 60), voteSec: int(s.voteSec, 30), voteSpy: int(s.voteSpy, 2), escape: int(s.escape, 5), guessBonus: int(s.guessBonus, 2), participation: int(s.participation, 1) };
      f.spiesText = sp > 0 || n ? words(num) + ' ' + (num === 1 ? 'spy' : 'spies') : 'the spies';
      f.rows = [['Vote for a real spy', plus(f.voteSpy)], ['Every loyal player, each round', plus(f.participation)], ['Spy escapes the vote', plus(f.escape)], ['Caught spy names the word', plus(f.guessBonus)]];
      return f;
    },
    'sketch-relay': function (s) {
      var f = { rounds: int(s.rounds, 1), chainSize: int(s.chainSize, 5), books: int(s.books, 2), drawSec: int(s.drawSec, 90), guessSec: int(s.guessSec, 25), participation: int(s.participation, 1), favorite: int(s.favorite, 3), match: int(s.match, 1) };
      f.booksVerb = f.books === 1 ? 'receives' : 'receive';
      f.rows = [['Taking part', plus(f.participation)], ['Favorite step in a chain', plus(f.favorite)]];
      if (f.match) f.rows.push(['Chain ends on its prompt, each member', plus(f.match)]);
      return f;
    },
    'birthday-bluff': function (s) {
      var f = { rounds: int(s.rounds, 5), writeSec: int(s.writeSec, 45), voteSec: int(s.voteSec, 30), shown: int(s.shown, 7), truth: int(s.truth, 2), fooled: int(s.fooled, 1), laugh: int(s.laugh, 2) };
      f.rows = [['Pick the real answer', plus(f.truth)], ['Each player your fake fools', plus(f.fooled)]];
      if (f.laugh) f.rows.push(['Host\'s pick for best laugh', plus(f.laugh)]);
      return f;
    },
    'tuned-in': function (s) {
      var TUNED = typeof window !== 'undefined' ? window.HOBTuned : require('../games/tuned-in.js'); // loaded after this file in the browser
      var c = TUNED ? TUNED.cfg(s) : { rounds: int(s.rounds, 6), bdayRounds: int(s.bdayRounds, 2), clueSec: int(s.clueSec, 60), guessSec: int(s.guessSec, 30), bull: int(s.bull, 4), near: int(s.near, 3), close: int(s.close, 2), participation: int(s.participation, 1) };
      var f = { rounds: c.rounds, bdayRounds: Math.min(c.bdayRounds, c.rounds), clueSec: c.clueSec, guessSec: c.guessSec, bull: c.bull, near: c.near, close: c.close, participation: c.participation };
      f.rows = [['Bullseye', plus(f.bull)], ['Close', plus(f.near)], ['Nearby', plus(f.close)], ['Any other guess', plus(f.participation)], ['Psychic: where the room\'s average lands', 'same']];
      return f;
    },
    'fragments': function (s) {
      var pl = list(s.placements, [6, 4, 3, 2, 1]), part = int(s.participation, 1);
      var f = { questions: int(s.questions, 8), memorizeSec: int(s.memorizeSec, 60), answerSec: int(s.answerSec, 20), teamSize: int(s.teamSize, 5), fragmentSec: int(s.fragmentSec, 10), fragmentRooms: int(s.fragmentRooms, 2), participation: part, firstPlace: pl[0], secondPlace: pl.length > 1 ? pl[1] : part };
      f.rows = pl.map(function (v, i) { return [ORD[i] + ' place team, each member', plus(v)]; });
      f.rows.push(['Teams below that, each member', plus(part)]);
      return f;
    },
    /* skill games: tickets by place (games/skill-kit.js tierTickets) */
    'sharpshooter': function (s) {
      var f = tiers(s, [5, 4, 3]);
      f.rounds = int(s.rounds, 3); f.sec = int(s.sec, 30); f.practiceSec = int(s.practiceSec, 10); f.hit = int(s.hit, 10); f.miss = int(s.miss, 3); f.cake = int(s.cake, 15);
      return f;
    },
    'quick-draw': function (s) {
      var f = tiers(s, [4, 3, 2]);
      f.draws = int(s.draws, 5); f.keep = Math.max(1, Math.ceil(f.draws * 0.6)); f.practiceDraws = int(s.practiceDraws, 2); f.to = int(s.to, 3); f.finalist = int(s.finalist, 2); f.champion = int(s.champion, 5);
      f.rows.push(['Both finalists', plus(f.finalist)], ['Champion, on top', plus(f.champion)]);
      return f;
    },
    'shape-shift': function (s) {
      var f = tiers(s, [5, 4, 3]);
      f.rounds = int(s.rounds, 2); f.sec = int(s.sec, 45); f.practiceSec = int(s.practiceSec, 15); f.right = int(s.right, 10); f.wrong = int(s.wrong, 5);
      return f;
    }
  };
  // choice interludes: rows come from games/choice.js (loaded after this file in the browser)
  FACTS['choice'] = function (s, n) {
    var CH = typeof window !== 'undefined' ? window.HOBChoice : require('../games/choice.js');
    var all = s.dilemma === 'all', c = CH ? CH.cfg(s) : { dilemma: 'share', seconds: 30, reward: 3, risk: 0, threshold: 50 };
    var f = { seconds: c.seconds, reward: c.reward, double: c.reward * 2, cap: c.reward * 3, risk: c.risk, threshold: c.threshold };
    ['share', 'double', 'jackpot', 'pot', 'pair', 'lifeline'].forEach(function (k) { f[k] = all || c.dilemma === k; });
    ['share', 'double', 'jackpot', 'pair', 'lifeline'].forEach(function (k) { f[k + 'Loss'] = f[k] && (all || c.risk > 0); });
    if (all && !c.risk) f.risk = 1; // narrator.html: show the loss lines with a number
    f.pairSafe = f.pair && (all || !c.risk);
    f.rows = CH && !all ? CH.DILEMMAS[c.dilemma].rules(c, n || 12) : [];
    return f;
  };
  function tiers(s, d) {
    var pl = list(s.placements, d), part = int(s.participation, 1), half = Math.max(part, int(s.topHalf, 2));
    var f = { first: Math.max(part, pl[0]), second: Math.max(part, pl.length > 1 ? pl[1] : half), third: Math.max(part, pl.length > 2 ? pl[2] : half), topHalf: half, participation: part };
    f.rows = pl.map(function (v, i) { return [ORD[i] + ' place', plus(Math.max(part, v))]; });
    f.rows.push(['Rest of the top half', plus(half)], ['Everyone else', plus(part)]);
    return f;
  }
  function facts(game, settings, nPlayers) { var F = FACTS[game]; return F ? F(settings || {}, nPlayers) : { rows: [] }; }

  /* ---------- filling in the words ---------- */
  var W = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
  var TENS = { 20: 'twenty', 30: 'thirty', 40: 'forty', 50: 'fifty', 60: 'sixty', 70: 'seventy', 80: 'eighty', 90: 'ninety' };
  function words(n) {
    if (typeof n !== 'number' || !isFinite(n)) return String(n);
    if (n < 0) return 'minus ' + words(-n);
    if (n <= 20) return W[n];
    if (n < 100 && n % 10 === 0) return TENS[n];
    if (n < 100 && TENS[n - n % 10]) return TENS[n - n % 10] + '-' + W[n % 10];
    if (n === 120) return 'one hundred and twenty';
    return String(n);
  }
  function fill(text, f) {
    var used = [];
    var out = String(text || '').replace(/\{(\w+)(?:\|(\w+))?\}/g, function (m, k, unit) {
      if (!(k in f)) return m;
      used.push(k);
      var v = f[k], w = typeof v === 'number' ? words(v) : String(v);
      return unit ? w + ' ' + (v === 1 ? unit : unit + 's') : w;
    });
    // capitalize the start of each sentence after filling in
    out = out.replace(/(^|[^.][.!?]\s+)([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); });
    return { text: out, used: used };
  }
  /* The lines for a game with its settings filled in: [{id, text, show, scene, uses: [keys]}] */
  function lines(game, settings, nPlayers) {
    var S = SCRIPTS && SCRIPTS[game]; if (!S) return [];
    var f = facts(game, settings, nPlayers);
    return (S.lines || []).filter(function (L) { return !L.if || !!f[L.if]; }).map(function (L) {
      var r = fill(L.say, f);
      return { id: L.id, text: r.text, show: L.show || '', scene: L.scene || '', uses: r.used };
    });
  }
  function phoneSteps(game) { var S = SCRIPTS && SCRIPTS[game]; return (S && S.phone) || []; }
  function has(game) { return !!(SCRIPTS && SCRIPTS[game] && (SCRIPTS[game].lines || []).length); }
  function readMs(text) { var n = String(text || '').split(/\s+/).filter(Boolean).length; return Math.max(2500, n * 380 + 900); }

  var api = { facts: facts, lines: lines, phoneSteps: phoneSteps, has: has, fill: fill, words: words, readMs: readMs, audioPath: function (g, id) { return AUDIO_BASE + g + '/' + id + '.' + EXTS[0]; } };
  if (typeof window === 'undefined') { module.exports = api; return; }

  /* ---------- this device's voice settings (saved in the browser) ----------
     sound: 'voice' = recording, else speech voice. 'files' = recording, else text only. 'off' = text only. */
  var PREF_KEY = 'hob-narrator';
  var DEF = { sound: 'voice', voice: '', pitch: 0.4, rate: 0.82, volume: 1 };
  function prefs() { try { return Object.assign({}, DEF, JSON.parse(localStorage.getItem(PREF_KEY) || '{}')); } catch (e) { return Object.assign({}, DEF); } }
  function setPrefs(p) { var v = Object.assign(prefs(), p); try { localStorage.setItem(PREF_KEY, JSON.stringify(v)); } catch (e) { } return v; }

  /* ---------- recordings ---------- */
  var found = {};
  function findAudio(game, id) {
    var k = game + '/' + id;
    if (found[k]) return found[k];
    var i = 0;
    found[k] = (function next() {
      if (i >= EXTS.length || !window.fetch || location.protocol === 'file:') return Promise.resolve(null);
      var url = AUDIO_BASE + encodeURIComponent(game) + '/' + encodeURIComponent(id) + '.' + EXTS[i++];
      return fetch(url, { method: 'HEAD', cache: 'no-cache' }).then(function (r) {
        var ct = r.headers.get('content-type') || '';
        return r.ok && !/text\/html/.test(ct) ? url : next();
      }, function () { return next(); });
    })();
    return found[k];
  }
  function forget() { found = {}; }

  /* ---------- takes recorded in the app (narrator.html) ----------
     narration/index/<game>/<line> = {at, text, mime, ms, bytes}: what was said, so a take whose words
     no longer match the line (a settings number or the script changed) is skipped, not played wrong.
     narration/clips/<game>/<line> = the audio as a data URL. Global: every room uses the same takes. */
  var db = null, takes = {}, takesReady = null, takeSubs = [], clipUrls = {};
  function useDb(rdb) { db = rdb; takesReady = null; }
  function loadTakes() {
    if (!db) return Promise.resolve(takes);
    if (!takesReady) takesReady = new Promise(function (res) {
      var t = setTimeout(function () { res(takes); }, 6000); // never hold up an intro on a slow network
      db.ref('narration/index').on('value', function (s) {
        takes = s.val() || {}; clearTimeout(t); res(takes);
        takeSubs.forEach(function (f) { try { f(takes); } catch (e) { } });
      }, function () { clearTimeout(t); res(takes); });
    });
    return takesReady;
  }
  function takeOf(game, id) { return (takes[game] && takes[game][id]) || null; }
  function takeMatches(T, L) { return !!T && (!L || L.text == null || T.text === L.text); }
  function dataToBlobUrl(d) {
    // FileReader writes the recorder's full type, e.g. data:audio/mp4;codecs=mp4a.40.2;base64,...
    var m = /^data:([^,]*?)(;base64)?,(.*)$/.exec(d || ''); if (!m) return null;
    var bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3]), b = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    return URL.createObjectURL(new Blob([b], { type: m[1].split(';')[0] || 'audio/mp4' }));
  }
  // object URL of a saved take, fetched once per version (at)
  function takeUrl(game, id) {
    var T = takeOf(game, id); if (!T || !db) return Promise.resolve(null);
    var k = game + '/' + id + '@' + T.at;
    if (!clipUrls[k]) clipUrls[k] = db.ref('narration/clips/' + game + '/' + id).once('value').then(function (s) {
      return dataToBlobUrl(s.val());
    }).catch(function () { delete clipUrls[k]; return null; });
    return clipUrls[k];
  }
  /* Where a line's sound comes from: {kind:'take'|'file', url} or null. */
  function sourceFor(game, L) {
    return loadTakes().then(function () {
      if (takeMatches(takeOf(game, L.id), L)) return takeUrl(game, L.id).then(function (u) { return u ? { kind: 'take', url: u } : null; });
      return null;
    }).then(function (src) {
      return src || findAudio(game, L.id).then(function (u) { return u ? { kind: 'file', url: u } : null; });
    });
  }
  function preload(game, ls) { loadTakes().then(function () { ls.forEach(function (L) { sourceFor(game, L); }); }); }
  function readBlob(blob) { return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = rej; r.readAsDataURL(blob); }); }
  function saveTake(game, L, blob, ms) {
    if (!db) return Promise.reject(new Error('no database'));
    return readBlob(blob).then(function (d) {
      var up = {}, mime = String(blob.type || '').split(';')[0] || 'audio/mp4';
      up['clips/' + game + '/' + L.id] = d;
      up['index/' + game + '/' + L.id] = { at: Date.now(), text: L.text, mime: mime, ms: Math.round(ms || 0), bytes: blob.size };
      return db.ref('narration').update(up);
    });
  }
  function deleteTake(game, id) {
    if (!db) return Promise.reject(new Error('no database'));
    var up = {}; up['clips/' + game + '/' + id] = null; up['index/' + game + '/' + id] = null;
    return db.ref('narration').update(up);
  }

  /* ---------- speech voice ---------- */
  var synth = window.speechSynthesis || null;
  function voices() { return synth ? synth.getVoices().filter(function (v) { return /^en/i.test(v.lang); }) : []; }
  if (synth && synth.addEventListener) synth.addEventListener('voiceschanged', function () { });
  var DEEP = /daniel|arthur|george|ryan|guy|google uk english male|fred|alex|male|david|mark|james/i;
  function pickVoice(name) {
    var vs = voices();
    return vs.find(function (v) { return v.name === name; }) || vs.find(function (v) { return DEEP.test(v.name); }) || vs[0] || null;
  }

  var blocked = false; // the browser refused sound until someone clicks the page
  function wait(ms, tok) { return new Promise(function (r) { tok.t = setTimeout(r, ms); }); }

  /* Say one line. Resolves when it has finished. tok.stop() cuts it short. */
  function say(game, L, tok, p) {
    p = p || prefs();
    var text = L.text;
    var timed = function () { return wait(readMs(text), tok); };
    if (p.sound === 'off') return timed();
    return sourceFor(game, L).then(function (src) {
      var url = src && src.url;
      if (tok.dead) return;
      if (url) return new Promise(function (done) {
        var a = new Audio(url); a.volume = +p.volume || 1; tok.audio = a;
        var safety = null, fin = function () { clearTimeout(safety); done(); };
        a.onended = fin;
        a.onerror = function () { timed().then(fin); };
        a.play().then(function () { blocked = false; }, function () { blocked = true; timed().then(fin); });
        safety = setTimeout(fin, 60000);
      });
      if (p.sound !== 'voice' || !synth || !window.SpeechSynthesisUtterance) return timed();
      return new Promise(function (done) {
        var u = new SpeechSynthesisUtterance(text), v = pickVoice(p.voice), ok = false;
        if (v) u.voice = v;
        u.lang = (v && v.lang) || 'en-GB'; u.pitch = +p.pitch; u.rate = +p.rate; u.volume = +p.volume || 1;
        var guard = setTimeout(fin, readMs(text) * 2.5 + 4000);
        function fin() { clearTimeout(guard); done(); }
        u.onstart = function () { ok = true; blocked = false; };
        u.onend = fin;
        u.onerror = function (e) { if (e && e.error === 'not-allowed') blocked = true; if (!ok) { clearTimeout(guard); timed().then(done); } else fin(); };
        tok.u = u; // Chrome drops the end event of an utterance nothing holds on to
        // Chrome can swallow an utterance spoken straight after cancel(), so give it a moment
        if (synth.speaking || synth.pending) { synth.cancel(); setTimeout(function () { if (!tok.dead) synth.speak(u); }, 80); } else synth.speak(u);
      });
    });
  }

  /* Plays a list of lines in order. o: {game, onLine(i, line), onEnd()} */
  function Player(o) {
    var tok = { dead: true }, self = this;
    this.playing = false;
    this.stop = function () {
      tok.dead = true; clearTimeout(tok.t);
      if (tok.audio) { try { tok.audio.pause(); } catch (e) { } tok.audio = null; }
      if (synth) synth.cancel();
      self.playing = false;
    };
    this.play = function (ls, from) {
      self.stop();
      var my = tok = { dead: false }, i = Math.max(0, from || 0);
      self.playing = true;
      (function step() {
        if (my.dead) return;
        if (i >= ls.length) { self.playing = false; if (o.onEnd) o.onEnd(); return; }
        if (o.onLine) o.onLine(i, ls[i]);
        say(o.game, ls[i], my).then(function () { return my.dead ? null : wait(650, my); }).then(function () { if (my.dead) return; i++; step(); });
      })();
    };
  }

  /* Call from a click or tap. Phones and browsers keep speech and recordings silent until the page has
     been touched; speaking a silent word inside the tap opens the gate for the rest of the visit. */
  function unlock() {
    blocked = false;
    try { if (synth && window.SpeechSynthesisUtterance) { var u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } } catch (e) { }
    try { var a = new Audio('data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQIAAACAgA=='); a.play().catch(function () { }); } catch (e) { }
  }
  var unlocked = false;
  function activated() { return unlocked || !!(navigator.userActivation && navigator.userActivation.hasBeenActive); }

  Object.assign(api, {
    unlock: function () { unlocked = true; unlock(); },
    prefs: prefs, setPrefs: setPrefs, findAudio: findAudio, preload: preload, forget: forget,
    useDb: useDb, loadTakes: loadTakes, takeOf: takeOf, takeMatches: takeMatches, takeUrl: takeUrl, sourceFor: sourceFor,
    saveTake: saveTake, deleteTake: deleteTake, onTakes: function (f) { takeSubs.push(f); },
    voices: voices, pickVoice: pickVoice, say: say, Player: Player,
    // true until someone clicks or taps the page (or when the browser refused to play)
    isBlocked: function () { return blocked || !activated(); },
    canSpeak: function () { return !!synth; }
  });
  window.HOBNarrator = api;
})();
