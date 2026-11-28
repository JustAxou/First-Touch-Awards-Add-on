(function () {
  "use strict";
  /*
   * First Touch Awards - FX engine (game window).
   * Everything is synthesized: no audio file, no image, nothing to load (the game's CSP stays happy).
   *   FTFX.sound(name)      whoosh, tick, drumroll, riser, bronze, silver, gold, epic, fanfare, applause, coin, sparkle, tweet, next
   *   FTFX.ambient(on)      soft golden pad under the ceremony
   *   FTFX.confetti(root, n, opts) / FTFX.fireworks(root, bursts) / FTFX.stop()
   *   FTFX.countUp(el, to, ms, fmt)
   *   FTFX.muted / FTFX.setMuted(bool)
   */
  var KEY = "ft-awards-muted";
  var ctx = null, master = null, padNodes = null;
  var muted = false;
  try { muted = window.localStorage.getItem(KEY) === "1"; } catch (e) { muted = false; }
  var reduce = false;
  try { reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { reduce = false; }

  function ac() {
    if (muted) return null;
    try {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      if (!ctx) {
        ctx = new C();
        master = ctx.createGain();
        master.gain.value = 0.8;
        var comp = ctx.createDynamicsCompressor();
        master.connect(comp);
        comp.connect(ctx.destination);
      }
      if (ctx.state === "suspended") ctx.resume();
      return ctx;
    } catch (e) { return null; }
  }

  function tone(freq, t0, dur, type, gain, slideTo, dest) {
    var c = ac(); if (!c) return;
    var t = c.currentTime + (t0 || 0);
    var o = c.createOscillator(), g = c.createGain();
    o.type = type || "triangle";
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain || 0.1, t + Math.min(0.03, dur / 3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  var noiseBuf = null;
  function noiseBuffer(c) {
    if (noiseBuf) return noiseBuf;
    var len = c.sampleRate * 2, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    noiseBuf = b; return b;
  }
  // filtered noise burst: type = bandpass/lowpass/highpass, f0 -> f1 sweep
  function noise(t0, dur, gain, type, f0, f1, q) {
    var c = ac(); if (!c) return;
    var t = c.currentTime + (t0 || 0);
    var s = c.createBufferSource(); s.buffer = noiseBuffer(c); s.loop = true;
    var f = c.createBiquadFilter(); f.type = type || "bandpass";
    f.frequency.setValueAtTime(f0, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    f.Q.value = q || 1;
    var g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + Math.min(0.04, dur / 3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  function brass(freq, t0, dur, gain) { // two detuned saws through a lowpass: a cheap trumpet section
    var c = ac(); if (!c) return;
    var t = c.currentTime + t0;
    var f = c.createBiquadFilter(); f.type = "lowpass"; f.Q.value = 2;
    f.frequency.setValueAtTime(500, t);
    f.frequency.linearRampToValueAtTime(3200, t + 0.09);
    f.frequency.linearRampToValueAtTime(1800, t + dur);
    var g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.05);
    g.gain.setValueAtTime(gain * 0.85, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    f.connect(g); g.connect(master);
    [-6, 6].forEach(function (det) {
      var o = c.createOscillator(); o.type = "sawtooth"; o.frequency.value = freq; o.detune.value = det;
      o.connect(f); o.start(t); o.stop(t + dur + 0.05);
    });
  }
  function timpani(t0, gain) { tone(110, t0, 0.5, "sine", gain || 0.35, 55); noise(t0, 0.12, (gain || 0.35) * 0.4, "lowpass", 400, 120); }

  var SOUNDS = {
    next: function () { tone(320, 0, 0.18, "sine", 0.09, 540); },
    tick: function () { tone(1800, 0, 0.04, "square", 0.04, 900); },
    whoosh: function () { noise(0, 0.9, 0.16, "bandpass", 300, 5200, 0.8); },
    sparkle: function () { for (var i = 0; i < 7; i++) tone(1800 + Math.random() * 2600, i * 0.05 + Math.random() * 0.04, 0.35, "sine", 0.035); },
    coin: function () { tone(988, 0, 0.12, "square", 0.05); tone(1319, 0.09, 0.4, "square", 0.05); },
    tweet: function () { tone(880, 0, 0.09, "sine", 0.07); tone(1175, 0.08, 0.16, "sine", 0.07); },
    drumroll: function (sec) {
      sec = sec || 1.2;
      var n = Math.floor(sec * 22);
      for (var i = 0; i < n; i++) {
        var p = i / n;
        noise(p * p * sec * 0.55 + (i / n) * sec * 0.45, 0.07, 0.05 + 0.11 * p, "bandpass", 1800, 0, 0.7);
      }
      timpani(0, 0.2);
      noise(0, sec, 0.03, "lowpass", 200, 900);
    },
    riser: function (sec) {
      sec = sec || 2.2;
      tone(110, 0, sec, "sawtooth", 0.07, 880);
      tone(220, 0, sec, "triangle", 0.06, 1760);
      noise(0, sec, 0.12, "bandpass", 400, 7000, 1.2);
    },
    bronze: function () { tone(330, 0, 0.35, "triangle", 0.13); tone(415, 0.07, 0.45, "sine", 0.11); timpani(0, 0.12); },
    silver: function () { tone(392, 0, 0.35, "triangle", 0.14); tone(494, 0.07, 0.45, "triangle", 0.13); tone(587, 0.14, 0.55, "sine", 0.1); timpani(0, 0.16); },
    gold: function () {
      timpani(0, 0.28);
      [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) { brass(f, 0.04 + i * 0.07, 0.9, 0.07); });
      tone(1567.98, 0.28, 0.9, "sine", 0.07);
      SOUNDS.sparkle();
    },
    fanfare: function () { // C major flourish, then a held chord
      var seq = [[392, 0, 0.18], [392, 0.2, 0.18], [392, 0.4, 0.18], [523.25, 0.62, 0.5], [440, 1.15, 0.18], [523.25, 1.35, 0.18], [659.25, 1.55, 0.18], [783.99, 1.8, 1.8]];
      seq.forEach(function (n) { brass(n[0], n[1], n[2] + 0.1, 0.075); brass(n[0] / 2, n[1], n[2] + 0.1, 0.05); });
      [261.63, 329.63, 392, 523.25].forEach(function (f) { brass(f, 1.8, 2.2, 0.05); });
      timpani(0, 0.3); timpani(0.62, 0.3); timpani(1.8, 0.4);
      noise(1.8, 0.5, 0.1, "highpass", 5000, 9000);
    },
    epic: function () {
      timpani(0, 0.45);
      [261.63, 392, 523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) { brass(f, i * 0.09, 2.6, 0.065); });
      tone(130.81, 0, 3, "sawtooth", 0.08);
      tone(1318.5, 0.5, 1.8, "sine", 0.08); tone(1567.98, 0.7, 1.8, "sine", 0.07); tone(2093, 0.9, 1.8, "sine", 0.05);
      noise(0, 1.4, 0.14, "bandpass", 500, 8000, 0.6);
      SOUNDS.sparkle();
      for (var i = 0; i < 5; i++) { timpani(0.6 + i * 0.25, 0.2); }
    },
    applause: function (sec) {
      sec = sec || 3;
      var c = ac(); if (!c) return;
      for (var i = 0; i < sec * 38; i++) {
        var t = Math.random() * sec;
        var env = Math.min(1, t / 0.4) * Math.min(1, (sec - t) / 0.9);
        noise(t, 0.05 + Math.random() * 0.05, 0.035 * env + 0.004, "bandpass", 1200 + Math.random() * 3600, 0, 0.9);
      }
      noise(0, sec, 0.03, "bandpass", 2200, 0, 0.4);
    },
    launch: function () { // the button press: a low boom, a rising shimmer
      timpani(0, 0.4);
      tone(196, 0, 1.4, "triangle", 0.07, 392);
      tone(1046.5, 0.15, 1.2, "sine", 0.05, 2093);
      noise(0, 1.0, 0.1, "bandpass", 400, 6000, 0.9);
      SOUNDS.sparkle();
    },
    ruby: function () { tone(87.3, 0, 2.2, "sawtooth", 0.09, 43.65); tone(1396.9, 0.15, 1.4, "sine", 0.06); }
  };

  function sound(name, arg) {
    if (muted) return;
    try { if (SOUNDS[name]) SOUNDS[name](arg); } catch (e) { /* audio must never break the game */ }
  }

  function ambient(on) {
    var c = ac();
    if (!on || !c) {
      if (padNodes && ctx) {
        try { padNodes.gain.gain.cancelScheduledValues(ctx.currentTime); padNodes.gain.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.8); } catch (e) { /* ignore */ }
        var old = padNodes; padNodes = null;
        setTimeout(function () { try { old.oscs.forEach(function (o) { o.stop(); }); } catch (e) { /* ignore */ } }, 1000);
      }
      return;
    }
    if (padNodes) return;
    var g = c.createGain(); g.gain.value = 0.0001;
    g.gain.linearRampToValueAtTime(0.006, c.currentTime + 2);
    var f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 700;
    g.connect(f); f.connect(master);
    var oscs = [130.81, 196, 261.63, 329.63].map(function (fr, i) {
      var o = c.createOscillator(); o.type = i % 2 ? "triangle" : "sine"; o.frequency.value = fr; o.detune.value = (i - 1.5) * 5;
      o.connect(g); o.start(); return o;
    });
    var lfo = c.createOscillator(), lg = c.createGain();
    lfo.frequency.value = 0.12; lg.gain.value = 200; lfo.connect(lg); lg.connect(f.frequency); lfo.start(); oscs.push(lfo);
    padNodes = { gain: g, oscs: oscs };
  }

  // ------------------------------------------------------------------ particles
  var canvas = null, c2d = null, parts = [], raf = 0, lastT = 0, host = null;
  var PALETTE = ["#ffe596", "#f5c451", "#fff6d6", "#ffd166", "#ff9f1c", "#ffffff"];
  var RUBY = ["#ff5d7a", "#e11d48", "#ffe4e6", "#fb7185", "#ffd166", "#ffffff"];

  function ensureCanvas(root) {
    if (canvas && canvas.parentNode === root) return true;
    if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
    canvas = document.createElement("canvas");
    canvas.className = "ft-fx-canvas";
    root.appendChild(canvas);
    host = root;
    resize();
    c2d = canvas.getContext("2d");
    return !!c2d;
  }
  function resize() {
    if (!canvas || !host) return;
    var r = host.getBoundingClientRect();
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.floor(r.width * dpr));
    canvas.height = Math.max(1, Math.floor(r.height * dpr));
    canvas.style.width = r.width + "px"; canvas.style.height = r.height + "px";
    if (c2d) c2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener("resize", resize);

  function loop(ts) {
    if (!c2d || !canvas) { raf = 0; return; }
    var dt = Math.min(0.05, (ts - lastT) / 1000 || 0.016); lastT = ts;
    var w = canvas.width / (Math.min(2, window.devicePixelRatio || 1)), h = canvas.height / (Math.min(2, window.devicePixelRatio || 1));
    c2d.clearRect(0, 0, w, h);
    var alive = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      p.life -= dt;
      if (p.life <= 0 || p.y > h + 40) continue;
      p.vy += p.g * dt; p.vx *= p.drag; p.vy *= p.drag;
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      var a = Math.max(0, Math.min(1, p.life / p.fade));
      c2d.globalAlpha = a;
      c2d.fillStyle = p.color;
      if (p.kind === "rect") {
        c2d.save(); c2d.translate(p.x, p.y); c2d.rotate(p.rot); c2d.scale(1, Math.cos(p.rot * 2.3));
        c2d.fillRect(-p.s / 2, -p.s * 0.8, p.s, p.s * 1.6); c2d.restore();
      } else {
        c2d.beginPath(); c2d.arc(p.x, p.y, p.s, 0, 6.2832); c2d.fill();
        if (p.glow) { c2d.globalAlpha = a * 0.25; c2d.beginPath(); c2d.arc(p.x, p.y, p.s * 3, 0, 6.2832); c2d.fill(); }
      }
      alive.push(p);
    }
    c2d.globalAlpha = 1;
    parts = alive;
    if (parts.length) raf = requestAnimationFrame(loop); else { raf = 0; c2d.clearRect(0, 0, w, h); }
  }
  function kick() { if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(loop); } }

  function confetti(root, n, opts) {
    if (reduce || !root || !ensureCanvas(root)) return;
    opts = opts || {};
    var pal = opts.ruby ? RUBY : PALETTE;
    var w = canvas.clientWidth, h = canvas.clientHeight;
    n = n || 90;
    for (var i = 0; i < n; i++) {
      var fromTop = opts.rain;
      parts.push({
        kind: "rect", x: fromTop ? Math.random() * w : (opts.x != null ? opts.x : w / 2) + (Math.random() - 0.5) * 60,
        y: fromTop ? -20 - Math.random() * 200 : (opts.y != null ? opts.y : h * 0.75),
        vx: (Math.random() - 0.5) * (fromTop ? 120 : 900), vy: fromTop ? 60 + Math.random() * 120 : -(500 + Math.random() * 700),
        g: 520, drag: fromTop ? 0.995 : 0.985, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 14, s: 6 + Math.random() * 7,
        color: pal[i % pal.length], life: 3.2 + Math.random() * 1.8, fade: 0.8
      });
    }
    kick();
  }
  function burst(x, y, pal, count) {
    for (var i = 0; i < count; i++) {
      var a = Math.random() * 6.2832, sp = 120 + Math.random() * 320;
      parts.push({ kind: "dot", glow: true, x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 160, drag: 0.975, rot: 0, vr: 0, s: 1.6 + Math.random() * 1.8,
        color: pal[i % pal.length], life: 1.1 + Math.random() * 0.9, fade: 0.7 });
    }
  }
  function fireworks(root, bursts, opts) {
    if (reduce || !root || !ensureCanvas(root)) return;
    var pal = opts && opts.ruby ? RUBY : PALETTE;
    var w = canvas.clientWidth, h = canvas.clientHeight;
    for (var b = 0; b < (bursts || 5); b++) {
      (function (k) {
        setTimeout(function () {
          if (!canvas) return;
          var x = w * (0.15 + Math.random() * 0.7), y = h * (0.12 + Math.random() * 0.38);
          sound("tick");
          burst(x, y, pal, 70);
          kick();
        }, k * 380);
      })(b);
    }
  }
  // slow golden motes floating up behind the ceremony (cheap, subtle)
  function dust(root, n) {
    if (reduce || !root || !ensureCanvas(root)) return;
    var w = canvas.clientWidth, h = canvas.clientHeight;
    for (var i = 0; i < (n || 50); i++) {
      parts.push({ kind: "dot", glow: true, x: Math.random() * w, y: Math.random() * h,
        vx: (Math.random() - 0.5) * 14, vy: -(8 + Math.random() * 34), g: -2, drag: 1, rot: 0, vr: 0,
        s: 0.7 + Math.random() * 1.6, color: PALETTE[i % PALETTE.length], life: 6 + Math.random() * 6, fade: 2.5 });
    }
    kick();
  }
  function stop() {
    parts = [];
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
    canvas = null; c2d = null; host = null;
  }

  // count a number up inside an element. fmt(n) -> string
  function countUp(el, to, ms, fmt) {
    if (!el) return;
    fmt = fmt || function (n) { return String(Math.round(n)); };
    if (reduce || !to) { el.textContent = fmt(to); return; }
    var start = performance.now();
    (function tick(now) {
      var p = Math.min(1, (now - start) / (ms || 1200));
      var e = 1 - Math.pow(1 - p, 3);
      el.textContent = fmt(to * e);
      if (p < 1 && document.body.contains(el)) requestAnimationFrame(tick);
    })(start);
  }

  window.FTFX = {
    sound: sound, ambient: ambient, dust: dust, confetti: confetti, fireworks: fireworks, stop: stop, countUp: countUp,
    get muted() { return muted; },
    get reduced() { return reduce; },
    setMuted: function (m) {
      muted = !!m;
      try { window.localStorage.setItem(KEY, muted ? "1" : "0"); } catch (e) { /* ignore */ }
      if (muted) ambient(false);
    }
  };
})();
