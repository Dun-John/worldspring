// The sound of resin dice on a wooden table, made with Web Audio (no files). Each hit is a short sine
// knock whose pitch drops fast (the wood's body) under a quieter click of filtered noise (the resin):
// die on table a low woody knock, die on die a dry mid clack, die on the wall a duller thud. Nothing
// sounds above about 4 kHz, every hit is a little different, and loudness follows the impact.
// The AudioContext starts on the first click (browsers need a gesture); nothing plays before it.
// DiceSound.spectrum(kind) renders one hit offline and measures it (for checks).
(function (root) {
  'use strict';
  var PER_FRAME = 6;
  /** body: the knock's pitch (Hz), how far above it it starts, its decay (s); click: the noise's band
   * (Hz), Q, length (s) and loudness beside the knock. */
  var TONE = {
    table: { f: 240, drop: 1.9, decay: 0.075, cf: 2000, cq: 1.3, clen: 0.014, click: 0.22, gain: 1.0 },
    die: { f: 620, drop: 1.4, decay: 0.03, cf: 1900, cq: 1.6, clen: 0.012, click: 0.55, gain: 0.75 },
    wall: { f: 150, drop: 1.6, decay: 0.09, cf: 1100, cq: 1.0, clen: 0.016, click: 0.12, gain: 0.85 },
  };
  /** Above this nothing is heard (the master low-pass). */
  var TOP = 4000;

  function store(k, v) {
    try {
      if (v === undefined) return root.localStorage.getItem(k);
      root.localStorage.setItem(k, v);
    } catch (e) {
      /* no storage in the sandbox */
    }
    return null;
  }

  function Sound() {
    this.ctx = null;
    this.out = null;
    this.noise = null;
    this.muted = store('dice.muted') === '1';
    var v = Number(store('dice.volume'));
    this.volume = store('dice.volume') !== null && isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.7;
    // What was heard (for the autotest's sound check): counts by kind.
    this.stats = { created: false, played: { die: 0, table: 0, wall: 0 }, skipped: 0 };
  }

  /** Start the AudioContext: call from a click or key press. */
  Sound.prototype.start = function () {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch (e) {
      return;
    }
    this.stats.created = true;
    var ctx = this.ctx;
    var len = Math.floor(ctx.sampleRate * 0.25);
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = this.noise.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // A gentle limiter, so a handful landing at once stays clean.
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    this.out = ctx.createGain();
    this.out.gain.value = this.volume;
    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = TOP;
    this.out.connect(lp);
    lp.connect(comp);
    comp.connect(ctx.destination);
  };

  Sound.prototype.setMuted = function (m) {
    this.muted = !!m;
    store('dice.muted', m ? '1' : '0');
  };
  Sound.prototype.setVolume = function (v) {
    this.volume = Math.max(0, Math.min(1, v));
    store('dice.volume', String(this.volume));
    if (this.out) this.out.gain.value = this.volume;
  };

  /** One frame's impacts: [{ kind: 'die' | 'table' | 'wall', speed }]. The loudest few play. */
  Sound.prototype.hits = function (events) {
    if (!events.length) return;
    if (!this.ctx || this.muted || this.ctx.state !== 'running') {
      this.stats.skipped += events.length;
      return;
    }
    events.sort(function (a, b) {
      return b.speed - a.speed;
    });
    for (var i = 0; i < events.length; i++) {
      if (i < PER_FRAME) this.hit(events[i].kind, events[i].speed);
      else this.stats.skipped++;
    }
  };

  Sound.prototype.hit = function (kind, speed) {
    var t = TONE[kind] || TONE.table;
    var loud = Math.min(1, Math.max(0, (speed - 0.8) / 12));
    loud = Math.pow(loud, 1.3) * t.gain;
    if (loud < 0.004) return;
    this.stats.played[kind in TONE ? kind : 'table']++;
    voice(this.ctx, this.out, this.noise, t, loud, this.ctx.currentTime + Math.random() * 0.004);
  };

  function jitter(x, by) {
    return x * (1 + (Math.random() - 0.5) * by);
  }

  /** One hit of tone `t` at loudness `loud` into `out`, from time `now`. */
  function voice(ctx, out, noise, t, loud, now) {
    // The knock: a sine dropping fast from above its pitch, the wood's body.
    var f = jitter(t.f, 0.25);
    var decay = jitter(t.decay, 0.3) * (0.75 + loud * 0.5);
    var o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f * jitter(t.drop, 0.2), now);
    o.frequency.exponentialRampToValueAtTime(f, now + 0.012);
    var og = ctx.createGain();
    og.gain.setValueAtTime(0, now);
    og.gain.linearRampToValueAtTime(loud, now + 0.002);
    og.gain.exponentialRampToValueAtTime(0.0005, now + decay);
    o.connect(og);
    og.connect(out);
    o.start(now);
    o.stop(now + decay + 0.02);
    // A fainter overtone a little over two and a half times up: what makes it wood, not a drum.
    var o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = f * jitter(2.6, 0.1);
    var og2 = ctx.createGain();
    og2.gain.setValueAtTime(0, now);
    og2.gain.linearRampToValueAtTime(loud * 0.3, now + 0.002);
    og2.gain.exponentialRampToValueAtTime(0.0005, now + decay * 0.5);
    o2.connect(og2);
    og2.connect(out);
    o2.start(now);
    o2.stop(now + decay * 0.5 + 0.02);
    // The resin's click: a few milliseconds of noise in a band, kept under the knock.
    var src = ctx.createBufferSource();
    src.buffer = noise;
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = jitter(t.cf, 0.3);
    bp.Q.value = jitter(t.cq, 0.3);
    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = TOP * 0.8;
    var len = jitter(t.clen, 0.3);
    var cg = ctx.createGain();
    cg.gain.setValueAtTime(0, now);
    cg.gain.linearRampToValueAtTime(loud * t.click, now + 0.001);
    cg.gain.exponentialRampToValueAtTime(0.0005, now + len);
    src.connect(bp);
    bp.connect(lp);
    lp.connect(cg);
    cg.connect(out);
    src.start(now, Math.random() * 0.15, len + 0.01);
  }

  /** One hit of `kind` at `speed` rendered offline and measured: { peak: Hz of the loudest band, above6k:
   * the share of energy above 6 kHz, ms: how long it sounds }. A promise (null with no Web Audio). */
  Sound.spectrum = function (kind, speed) {
    var OAC = root.OfflineAudioContext || root.webkitOfflineAudioContext;
    if (!OAC) return Promise.resolve(null);
    var rate = 44100;
    var ctx = new OAC(1, Math.floor(rate * 0.2), rate);
    var noise = ctx.createBuffer(1, Math.floor(rate * 0.25), rate);
    var nd = noise.getChannelData(0);
    for (var i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = TOP;
    lp.connect(ctx.destination);
    var loud = Math.pow(Math.min(1, Math.max(0, ((speed || 8) - 0.8) / 12)), 1.3);
    voice(ctx, lp, noise, TONE[kind] || TONE.table, loud, 0);
    return ctx.startRendering().then(function (buf) {
      var x = buf.getChannelData(0);
      var n = 4096;
      var last = 0;
      for (var k = 0; k < x.length; k++) if (Math.abs(x[k]) > 0.001) last = k;
      // The power at every 25 Hz up to 11 kHz, from the first 4096 samples (a plain DFT, Hann windowed).
      var best = 0;
      var peak = 0;
      var all = 0;
      var high = 0;
      for (var hz = 25; hz <= 11000; hz += 25) {
        var re = 0;
        var im = 0;
        var w = (2 * Math.PI * hz) / rate;
        for (var j = 0; j < n; j++) {
          var v = x[j] * (0.5 - 0.5 * Math.cos((2 * Math.PI * j) / (n - 1)));
          re += v * Math.cos(w * j);
          im -= v * Math.sin(w * j);
        }
        var p = re * re + im * im;
        all += p;
        if (hz > 6000) high += p;
        if (p > best) {
          best = p;
          peak = hz;
        }
      }
      return { peak: peak, above6k: all ? Math.round((high / all) * 10000) / 10000 : 0, ms: Math.round((last / rate) * 1000) };
    });
  };

  root.DiceSound = Sound;
})(this);
