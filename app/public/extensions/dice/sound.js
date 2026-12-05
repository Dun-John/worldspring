// The click-clack, made with Web Audio (no files): a short burst of noise through a band-pass and a
// high-pass filter, with a quick decay, each one a little different. Die on die is a high clack (with a
// hard plastic click), die on felt a lower tock, die on the wall a duller thud. Loudness follows the impact.
// The AudioContext starts on the first click (browsers need a gesture); nothing plays before it.
(function (root) {
  'use strict';
  var PER_FRAME = 6;
  var TONE = {
    die: { f: 3400, fq: 700, q: 5, hp: 1800, decay: 0.035, gain: 0.9 },
    table: { f: 1150, fq: 250, q: 2.2, hp: 260, decay: 0.06, gain: 1.0 },
    wall: { f: 520, fq: 120, q: 1.4, hp: 120, decay: 0.08, gain: 0.8 },
  };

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
    this.out.connect(comp);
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
    var ctx = this.ctx;
    var now = ctx.currentTime + Math.random() * 0.004;
    var loud = Math.min(1, Math.max(0, (speed - 0.8) / 12));
    loud = Math.pow(loud, 1.3) * t.gain;
    if (loud < 0.004) return;
    this.stats.played[kind in TONE ? kind : 'table']++;
    var jitter = function (x, by) {
      return x * (1 + (Math.random() - 0.5) * by);
    };
    var src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = jitter(1, 0.2);
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = t.f + (Math.random() - 0.5) * 2 * t.fq + speed * 20;
    bp.Q.value = jitter(t.q, 0.3);
    var hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = jitter(t.hp, 0.2);
    var env = ctx.createGain();
    var decay = jitter(t.decay, 0.3) * (0.7 + loud * 0.6);
    env.gain.setValueAtTime(0, now);
    env.gain.linearRampToValueAtTime(loud, now + 0.0015);
    env.gain.exponentialRampToValueAtTime(0.0005, now + decay);
    src.connect(bp);
    bp.connect(hp);
    hp.connect(env);
    env.connect(this.out);
    src.start(now, Math.random() * 0.15, decay + 0.02);
    if (kind === 'die') {
      // The hard plastic click on top: a tiny ringing tone.
      var o = ctx.createOscillator();
      var og = ctx.createGain();
      o.type = 'triangle';
      o.frequency.value = jitter(4200, 0.25);
      og.gain.setValueAtTime(loud * 0.25, now);
      og.gain.exponentialRampToValueAtTime(0.0003, now + 0.02);
      o.connect(og);
      og.connect(this.out);
      o.start(now);
      o.stop(now + 0.03);
    }
  };

  root.DiceSound = Sound;
})(this);
