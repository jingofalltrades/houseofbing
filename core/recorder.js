/* HOBRecorder: records the microphone with MediaRecorder, with a live level for a meter.
   iOS/macOS Safari record AAC in .m4a (audio/mp4); Chrome records mp4 where it can, else Opus in webm.
   mp4 is tried first because it plays in every browser, the TV's included.
   The mic stays open for 45 s after a take, so reading lines back to back doesn't ask for it again, and
   closes before anything plays (HOBRecorder.release()): iPhones play through the quiet earpiece while
   the mic is open.
   r = HOBRecorder.create({onLevel(0..1), onTick(ms), maxMs});  r.start() -> Promise;  r.stop() -> Promise<{blob, ms, url}>;  r.cancel() */
(function () {
  'use strict';
  var TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
  function supported() { return !!(window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia); }
  function pickType() {
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return '';
    for (var i = 0; i < TYPES.length; i++) if (MediaRecorder.isTypeSupported(TYPES[i])) return TYPES[i];
    return '';
  }
  var isApple = /iPad|iPhone|iPod|Macintosh/.test(navigator.userAgent) && /Safari/.test(navigator.userAgent) && !/Chrome|CriOS|Edg/.test(navigator.userAgent);
  /* A plain-words reason for a getUserMedia / MediaRecorder failure. */
  function explain(e) {
    var n = (e && e.name) || '';
    if (window.isSecureContext === false) return 'Recording needs the https:// address of the site.';
    if (!supported()) return 'This browser can\'t record audio. Use Safari on an iPhone or iPad (iOS 14.3 or later), or Chrome on a computer.';
    if (n === 'NotAllowedError' || n === 'SecurityError') return isApple
      ? 'Microphone access is off for this site. In Safari tap aA in the address bar, then Website Settings, set Microphone to Allow, and try again.'
      : 'Microphone access is blocked for this site. Click the icon at the left of the address bar, allow the microphone, and try again.';
    if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'No microphone found on this device.';
    if (n === 'NotReadableError' || n === 'AbortError') return 'The microphone is busy in another app. Close it there and try again.';
    return 'Could not start recording' + (e && e.message ? ': ' + e.message : '.');
  }

  var shared = null, idle = 0;
  function live(s) { return s && s.getAudioTracks().some(function (t) { return t.readyState === 'live'; }); }
  function getMic() {
    clearTimeout(idle);
    if (live(shared)) return Promise.resolve(shared);
    return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } }).then(function (s) { shared = s; return s; });
  }
  function releaseMic() { clearTimeout(idle); if (shared) shared.getTracks().forEach(function (t) { t.stop(); }); shared = null; }
  function idleMic() { clearTimeout(idle); idle = setTimeout(releaseMic, 45000); }

  function create(o) {
    o = o || {};
    var maxMs = o.maxMs || 60000;
    var stream = null, mr = null, chunks = [], ac = null, raf = 0, t0 = 0, tick = 0, stopWait = null, dead = false;
    function release() {
      cancelAnimationFrame(raf); clearInterval(tick);
      if (stream) idleMic();
      stream = null;
      if (ac) { try { ac.close(); } catch (e) { } ac = null; }
      if (o.onLevel) o.onLevel(0);
    }
    function meter() {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC || !o.onLevel) return;
      try {
        ac = new AC(); if (ac.resume) ac.resume();
        var src = ac.createMediaStreamSource(stream), an = ac.createAnalyser(); an.fftSize = 1024; src.connect(an);
        var buf = new Uint8Array(an.fftSize), smooth = 0;
        (function loop() {
          an.getByteTimeDomainData(buf);
          var sum = 0; for (var i = 0; i < buf.length; i++) { var v = (buf[i] - 128) / 128; sum += v * v; }
          var db = 20 * Math.log10(Math.sqrt(sum / buf.length) + 1e-6), lvl = Math.max(0, Math.min(1, (db + 55) / 50));
          smooth = lvl > smooth ? lvl : smooth * 0.85 + lvl * 0.15;
          o.onLevel(smooth); raf = requestAnimationFrame(loop);
        })();
      } catch (e) { }
    }
    var api = {
      recording: false,
      /* Call from a tap: asks for the mic (the first time the browser shows its prompt) and starts. */
      start: function () {
        dead = false;
        if (!supported()) return Promise.reject(new Error(explain()));
        return getMic().then(function (s) {
          if (dead) { idleMic(); throw new Error('cancelled'); }
          stream = s; chunks = [];
          var type = pickType(), opt = { audioBitsPerSecond: 96000 };
          if (type) opt.mimeType = type;
          try { mr = new MediaRecorder(stream, opt); } catch (e) { mr = new MediaRecorder(stream); }
          mr.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
          mr.onstop = function () {
            var ms = Date.now() - t0, blob = new Blob(chunks, { type: (mr.mimeType || type || 'audio/mp4') });
            release(); api.recording = false;
            if (stopWait) { var w = stopWait; stopWait = null; w({ blob: blob, ms: ms, url: URL.createObjectURL(blob) }); }
          };
          meter();
          mr.start(); t0 = Date.now(); api.recording = true;
          tick = setInterval(function () { var ms = Date.now() - t0; if (o.onTick) o.onTick(ms); if (ms >= maxMs) api.stop(); }, 100);
        }, function (e) { release(); throw new Error(explain(e)); });
      },
      stop: function () {
        if (!mr || mr.state === 'inactive') { release(); return Promise.resolve(null); }
        return new Promise(function (res) { stopWait = res; try { mr.requestData && mr.state === 'recording' && mr.requestData(); } catch (e) { } mr.stop(); });
      },
      cancel: function () { dead = true; stopWait = null; if (mr && mr.state !== 'inactive') { mr.onstop = function () { release(); }; try { mr.stop(); } catch (e) { } } release(); api.recording = false; }
    };
    return api;
  }
  window.HOBRecorder = { create: create, release: releaseMic, supported: supported, pickType: pickType, explain: explain };
})();
