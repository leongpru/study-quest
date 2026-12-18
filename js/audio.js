/*
 * audio.js — 原創 8-bit 音效（Web Audio API 即時合成，沒有外部音檔）
 */
(function () {
  "use strict";
  var ctx = null;
  var enabled = true;

  function ac() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (e) { return null; }
    }
    if (ctx.state === "suspended" && ctx.resume) ctx.resume();
    return ctx;
  }

  function tone(freq, start, dur, type, vol, slideTo) {
    var c = ac();
    if (!c || !enabled) return;
    var o = c.createOscillator();
    var g = c.createGain();
    o.type = type || "square";
    var t0 = c.currentTime + start;
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.12, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }

  function noise(start, dur, vol) {
    var c = ac();
    if (!c || !enabled) return;
    var len = Math.floor(c.sampleRate * dur);
    var buf = c.createBuffer(1, len, c.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = c.createBufferSource();
    src.buffer = buf;
    var g = c.createGain();
    g.gain.value = vol || 0.15;
    src.connect(g); g.connect(c.destination);
    src.start(c.currentTime + start);
  }

  var SFX = {
    select: function () { tone(660, 0, 0.06, "square", 0.08); },
    cursor: function () { tone(440, 0, 0.04, "square", 0.05); },
    correct: function () { tone(784, 0, 0.08, "square", 0.1); tone(1046, 0.08, 0.14, "square", 0.1); },
    wrong: function () { tone(220, 0, 0.12, "sawtooth", 0.08); tone(160, 0.12, 0.18, "sawtooth", 0.08); },
    hit: function () { noise(0, 0.15, 0.18); tone(180, 0, 0.12, "square", 0.08, 80); },
    superHit: function () { noise(0, 0.22, 0.22); tone(300, 0, 0.2, "sawtooth", 0.1, 70); },
    heal: function () { [523, 659, 784, 1046].forEach(function (f, i) { tone(f, i * 0.07, 0.12, "sine", 0.1); }); },
    shield: function () { tone(330, 0, 0.1, "triangle", 0.12); tone(494, 0.08, 0.16, "triangle", 0.12); },
    capture: function () { tone(500, 0, 0.3, "sine", 0.1, 1200); },
    caught: function () { [659, 784, 988, 1318].forEach(function (f, i) { tone(f, i * 0.09, 0.16, "square", 0.09); }); },
    flee: function () { tone(600, 0, 0.25, "triangle", 0.1, 200); },
    faint: function () { tone(400, 0, 0.4, "square", 0.08, 90); },
    evolve: function () { [392, 494, 587, 784, 988, 1175].forEach(function (f, i) { tone(f, i * 0.1, 0.18, "square", 0.09); }); },
    win: function () { [523, 659, 784, 1046, 784, 1046].forEach(function (f, i) { tone(f, i * 0.11, 0.18, "square", 0.09); }); },
    lose: function () { [392, 370, 330, 262].forEach(function (f, i) { tone(f, i * 0.18, 0.25, "triangle", 0.1); }); },
    start: function () { [523, 659, 784].forEach(function (f, i) { tone(f, i * 0.09, 0.14, "square", 0.09); }); }
  };

  window.SFX = {
    play: function (name) { try { if (SFX[name]) SFX[name](); } catch (e) { /* 忽略音效錯誤 */ } },
    setEnabled: function (v) { enabled = !!v; },
    isEnabled: function () { return enabled; },
    unlock: function () { ac(); }
  };
})();
