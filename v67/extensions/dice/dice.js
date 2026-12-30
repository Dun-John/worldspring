// Dice: the page. Picks the dice, throws them in the tray, reads the total, and shares the throw with
// the table: the roller's window sends { t: 'roll' } with the starting conditions as it throws, and
// { t: 'result' } with each die's face once they settle. Every other window (this page runs in each,
// its panel open or not, since it has an overlay) throws the same way and, as its dice settle, turns
// any die that landed differently onto the roller's face, so all agree. Messages are not kept: a window opened later sees only later rolls.
// The dice are drawn over the map by the overlay (overlay.js), which this page feeds each frame by
// `peer` and shows while they move (`overlay`). Opened alone, or with no overlay, the tray is drawn here.
// ?autotest runs the settle check headless (and window.diceTest(rolls, dice)).
(function () {
  'use strict';
  var W = window.Worldspring;
  var P = window.DicePhysics;
  var S = window.DiceShapes;
  var $ = function (id) {
    return document.getElementById(id);
  };
  var TYPES = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'];
  var SIDES = { d4: 4, d6: 6, d8: 8, d10: 10, d12: 12, d20: 20, d100: 100 };
  var HISTORY = 10;

  function store(k, v) {
    try {
      if (v === undefined) return localStorage.getItem(k);
      localStorage.setItem(k, v);
    } catch (e) {
      /* no storage in the sandbox */
    }
    return null;
  }
  function loadJSON(k, d) {
    try {
      var v = JSON.parse(store(k) || 'null');
      return v === null ? d : v;
    } catch (e) {
      return d;
    }
  }

  var me = null;
  var connected = false;
  var counts = loadJSON('dice.counts', { d20: 1 });
  var mod = Number(store('dice.mod')) || 0;
  var mode = store('dice.mode') || 'normal';
  var keep = Number(store('dice.keep')) || 3;
  var secret = false;
  var history = loadJSON('dice.history', []);
  if (!Array.isArray(history)) history = [];

  var sound = new window.DiceSound();
  var sim = new P.Sim();
  /** Pixels a unit (about a die) over the map, at most: a bigger screen gets a bigger tray, not bigger dice. */
  var PX = 80;
  /** How long the dice stay over the map after they settle (ms). */
  var LINGER = 3500;
  /** How long to wait for the overlay's hello before drawing in the panel instead (ms). */
  var HELLO_WAIT = 8000;

  // Where the dice are drawn: the overlay over the map (its stand-in, fed by `peer`), or a tray here.

  function r4(x) {
    return Math.round(x * 10000) / 10000;
  }
  function noop() {}
  function Remote() {
    this.ok = true;
    this.size = null;
    this.tray = null;
    this.kinds = [];
    this.pose = [];
  }
  Remote.prototype.aspect = function () {
    return this.size ? this.size[0] / Math.max(1, this.size[1]) : 1.5;
  };
  Remote.prototype.setTray = function (t) {
    this.tray = t.slice();
    W.peer({ t: 'tray', tray: this.tray }).catch(noop);
  };
  Remote.prototype.setDice = function (dice) {
    this.kinds = dice.map(function (d) {
      return d.kind;
    });
    W.peer({ t: 'dice', kinds: this.kinds }).catch(noop);
    this.sync(dice);
  };
  Remote.prototype.sync = function (dice) {
    var p = [];
    dice.forEach(function (d) {
      var b = d.body;
      p.push(r4(b.position.x), r4(b.position.y), r4(b.position.z), r4(b.quaternion.x), r4(b.quaternion.y), r4(b.quaternion.z), r4(b.quaternion.w));
    });
    this.pose = p;
  };
  Remote.prototype.render = function () {
    W.peer({ t: 'pose', p: this.pose }).catch(noop);
  };
  Remote.prototype.resize = noop;
  /** Everything again (the overlay loaded after us, or again). */
  Remote.prototype.resend = function () {
    if (this.tray) W.peer({ t: 'tray', tray: this.tray }).catch(noop);
    W.peer({ t: 'dice', kinds: this.kinds }).catch(noop);
    this.render();
  };

  var remote = new Remote();
  var local = null;
  var inFrame = window.parent !== window;
  /** The view in use: `remote` until it is known there is no overlay. */
  var tray = inFrame ? remote : localTray();

  /** The tray in this page (made once, when there is nothing over the map to draw on). */
  function localTray() {
    if (local) return local;
    $('tray').hidden = false;
    local = new window.DiceTray($('tray'));
    if (!local.ok) {
      $('trayMsg').textContent = 'This browser cannot draw the 3D tray (no WebGL). Rolls still work.';
      $('trayMsg').hidden = false;
    }
    if ('ResizeObserver' in window) {
      new ResizeObserver(function () {
        // An idle tray takes the pane's new shape; a rolling one keeps its walls and is framed again.
        if (sim.state === 'idle') local.setTray(traySize(1));
        local.resize();
        redraw();
      }).observe($('tray'));
    }
    if (local.ok) local.renderer.domElement.addEventListener('webglcontextrestored', redraw);
    return local;
  }

  function useLocal() {
    if (tray === local) return;
    tray = localTray();
    tray.setTray(sim.state === 'idle' ? traySize(1) : sim.tray || traySize(1));
    tray.setDice(sim.dice);
    redraw();
  }

  /** The tray's half sizes for `n` dice: over the map, the screen's shape at about PX pixels a unit. */
  function traySize(n) {
    if (tray !== remote || !remote.size) return P.traySize(tray.aspect(), n);
    return P.screenTray(remote.size[0], remote.size[1], n, PX);
  }

  /** Drawing here only because the overlay was slow to answer (not because it can't draw): its
   * hello, when it comes, puts the dice back over the map. */
  var waitingHello = false;
  function useRemote() {
    waitingHello = false;
    tray = remote;
    remote.size = null;
    $('tray').hidden = true;
    $('trayMsg').hidden = true;
    // (Nothing of the pane's tray goes over the map: its throws are sized to the pane.)
    remote.tray = null;
    remote.kinds = [];
    remote.pose = [];
  }

  W.on('peer', function (m) {
    if (!m || m.t !== 'hello') return;
    if (tray === local && waitingHello) {
      if (!m.ok) waitingHello = false;
      // (Not while a throw sized to the pane is in the air: the next ask, once it lies, switches.)
      else if (moving()) return;
      else useRemote();
    }
    if (tray !== remote) return;
    if (!m.ok) return useLocal();
    var first = !remote.size;
    remote.size = [Math.max(1, Number(m.w) || 1), Math.max(1, Number(m.h) || 1)];
    if (sim.state === 'idle') remote.setTray(traySize(1));
    if (first || sim.state !== 'idle') remote.resend();
  });

  /** The roll in the tray: { id, who, mine, spec, kinds, result? }. */
  var cur = null;
  var acc = 0;
  var last = 0;
  var stats = { rolls: 0, nudged: 0, forced: 0, snapped: 0 };
  window.diceStats = stats;
  window.diceAudio = sound.stats;

  // The controls.

  function save() {
    store('dice.counts', JSON.stringify(counts));
    store('dice.mod', String(mod));
    store('dice.mode', mode);
    store('dice.keep', String(keep));
  }

  function physical(spec) {
    var kinds = [];
    TYPES.forEach(function (t) {
      for (var i = 0; i < (spec.counts[t] || 0); i++) {
        if (t === 'd100') kinds.push('d00', 'd10');
        else kinds.push(t);
      }
    });
    return kinds;
  }

  function total() {
    var n = 0;
    TYPES.forEach(function (t) {
      n += (counts[t] || 0) * (t === 'd100' ? 2 : 1);
    });
    return n;
  }

  function buildDice() {
    var box = $('dice');
    box.textContent = '';
    TYPES.forEach(function (t) {
      var chip = document.createElement('div');
      chip.className = 'chip';
      chip.id = 'chip-' + t;
      var add = document.createElement('button');
      add.className = 'add';
      add.textContent = t;
      add.title = 'One more ' + t;
      var badge = document.createElement('span');
      badge.className = 'badge';
      badge.id = 'n-' + t;
      add.appendChild(badge);
      var less = document.createElement('button');
      less.className = 'less';
      less.textContent = '−';
      less.setAttribute('aria-label', 'One ' + t + ' less');
      less.title = 'One ' + t + ' less';
      add.onclick = function () {
        counts[t] = Math.min(30, (counts[t] || 0) + 1);
        changed();
      };
      less.onclick = function () {
        counts[t] = Math.max(0, (counts[t] || 0) - 1);
        changed();
      };
      // Right-click (or a long press) takes one away too.
      add.oncontextmenu = function (e) {
        e.preventDefault();
        less.onclick();
      };
      chip.append(add, less);
      box.appendChild(chip);
    });
  }

  function formula(spec) {
    var parts = [];
    TYPES.forEach(function (t) {
      if (spec.counts[t]) parts.push(spec.counts[t] + t);
    });
    var s = parts.join(' + ') || '—';
    if (spec.mode === 'adv') s += ' adv';
    else if (spec.mode === 'dis') s += ' dis';
    else if (spec.mode === 'kh') s += ' keep ' + spec.keep + ' high';
    else if (spec.mode === 'kl') s += ' keep ' + spec.keep + ' low';
    if (spec.mod) s += (spec.mode === 'normal' ? '' : ' ') + (spec.mod > 0 ? '+' : '−') + Math.abs(spec.mod);
    return s;
  }

  function changed() {
    save();
    TYPES.forEach(function (t) {
      var n = counts[t] || 0;
      $('n-' + t).textContent = n;
      $('n-' + t).hidden = !n;
      $('chip-' + t).className = 'chip' + (n ? ' some' : '');
      $('chip-' + t).firstChild.setAttribute('aria-label', t + ', ' + n + ' chosen: one more');
    });
    $('mod').textContent = (mod < 0 ? '−' : '+') + Math.abs(mod);
    $('mode').value = mode;
    $('keep').hidden = mode !== 'kh' && mode !== 'kl';
    $('keep').value = keep;
    $('secret').hidden = !(me && me.role === 'gm' && connected);
    $('secret').className = 'ghost' + (secret ? ' on' : '');
    $('secret').setAttribute('aria-pressed', String(secret));
    $('mute').innerHTML = sound.muted ? ICON_MUTED : ICON_SOUND;
    $('mute').setAttribute('aria-label', sound.muted ? 'Sound off' : 'Sound on');
    $('volume').hidden = sound.muted;
    $('mute').setAttribute('aria-pressed', String(!sound.muted));
    $('volume').value = sound.volume;
    var n = total();
    var note = '';
    if (n > P.MAX_DICE) note = 'At most ' + P.MAX_DICE + ' dice a roll (a d100 is two).';
    $('note').textContent = note;
    $('note').hidden = !note;
    var f = n ? formula({ counts: counts, mod: mod, mode: mode, keep: keep }) : '';
    $('formula').textContent = f ? ' ' + f : '';
    // Not while our own throw is in the air (its result is still to be sent).
    $('roll').disabled = n === 0 || n > P.MAX_DICE || !!(cur && cur.mine);
  }

  var SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
  var ICON_SOUND = SVG + '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
  var ICON_MUTED = SVG + '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="m16 9 5 6M21 9l-5 6"/></svg>';

  $('modDown').onclick = function () {
    mod = Math.max(-99, mod - 1);
    changed();
  };
  $('modUp').onclick = function () {
    mod = Math.min(99, mod + 1);
    changed();
  };
  $('mode').onchange = function () {
    mode = $('mode').value;
    if ((mode === 'adv' || mode === 'dis') && (counts.d20 || 0) < 2) counts.d20 = 2;
    changed();
  };
  $('keep').onchange = function () {
    keep = Math.max(1, Math.min(29, Math.round(Number($('keep').value)) || 1));
    changed();
  };
  $('clear').onclick = function () {
    counts = {};
    mod = 0;
    mode = 'normal';
    changed();
  };
  $('secret').onclick = function () {
    secret = !secret;
    changed();
  };
  $('mute').onclick = function () {
    sound.start();
    sound.setMuted(!sound.muted);
    changed();
  };
  $('volume').oninput = function () {
    sound.setVolume(Number($('volume').value));
  };
  $('roll').onclick = roll;
  // Any click or key here starts the sound (browsers need a gesture), never before.
  document.addEventListener('pointerdown', function () {
    sound.start();
  });
  document.addEventListener('keydown', function (e) {
    if (e.code !== 'Space' && e.key !== ' ') return;
    var tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    e.preventDefault();
    if (!$('roll').disabled) roll();
  });

  // Rolling.

  function newId() {
    return Date.now().toString(36) + Math.floor(Math.random() * 1e9).toString(36);
  }

  function whoAmI() {
    if (!me) return 'You';
    return me.role === 'gm' ? 'GM' : (me.player && me.player.name) || 'Player';
  }

  function roll() {
    sound.start();
    var spec = { counts: {}, mod: mod, mode: mode, keep: keep };
    TYPES.forEach(function (t) {
      if (counts[t]) spec.counts[t] = counts[t];
    });
    var kinds = physical(spec);
    if (!kinds.length || kinds.length > P.MAX_DICE) return;
    var seed = Math.floor(Math.random() * 4294967296);
    var th = P.makeThrow(kinds, traySize(kinds.length), seed);
    var r = { id: newId(), who: whoAmI(), mine: true, secret: secret && me && me.role === 'gm', spec: spec, kinds: kinds };
    throwDice(r, th);
    if (connected && !r.secret) send({ t: 'roll', id: r.id, who: r.who, spec: spec, seed: seed, throw: th });
  }

  function send(msg) {
    W.broadcast(msg).catch(function (e) {
      W.notify(e.message);
    });
  }

  function throwDice(r, th) {
    // Someone else's throw still playing here: its result goes in the list now if it came, or
    // when it comes.
    if (cur && !cur.mine && cur !== r) {
      if (cur.faces) {
        cur.score = score(cur.spec, cur.faces);
        remember(cur);
      } else pending[cur.id] = cur;
    }
    cur = r;
    sim.start(th);
    tray.setTray(th.tray);
    tray.setDice(sim.dice);
    acc = 0;
    redraw();
    showResult(null);
    changed();
  }

  /** The values of `kinds` read as dice of the spec: [{ type, value, faces: [i…] }]. */
  function logical(spec, faces) {
    var out = [];
    var i = 0;
    TYPES.forEach(function (t) {
      for (var k = 0; k < (spec.counts[t] || 0); k++) {
        if (t === 'd100') {
          var v = faces[i] * 10 + faces[i + 1];
          out.push({ type: t, value: v || 100 });
          i += 2;
        } else {
          var f = faces[i++];
          out.push({ type: t, value: t === 'd10' && f === 0 ? 10 : f });
        }
      }
    });
    return out;
  }

  /** Which dice count: advantage/disadvantage keep one d20, keep high/low N across all. */
  function score(spec, faces) {
    var dice = logical(spec, faces);
    dice.forEach(function (d) {
      d.kept = true;
    });
    var pick = function (list, n, high) {
      var sorted = list.slice().sort(function (a, b) {
        return high ? b.value - a.value : a.value - b.value;
      });
      list.forEach(function (d) {
        d.kept = false;
      });
      sorted.slice(0, n).forEach(function (d) {
        d.kept = true;
      });
    };
    if (spec.mode === 'adv' || spec.mode === 'dis') {
      pick(
        dice.filter(function (d) {
          return d.type === 'd20';
        }),
        1,
        spec.mode === 'adv',
      );
    } else if (spec.mode === 'kh' || spec.mode === 'kl') pick(dice, Math.min(spec.keep, dice.length), spec.mode === 'kh');
    var sum = spec.mod;
    dice.forEach(function (d) {
      if (d.kept) sum += d.value;
    });
    return { dice: dice, total: sum };
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  /** "3d6+2: 4, 1, 6 +2 = 13" with dropped dice struck through (HTML). */
  function breakdown(spec, sc) {
    var vals = sc.dice
      .map(function (d) {
        return d.kept ? String(d.value) : '<s>' + d.value + '</s>';
      })
      .join(', ');
    var m = spec.mod ? ' ' + (spec.mod > 0 ? '+' : '−') + Math.abs(spec.mod) : '';
    return esc(formula(spec)) + ': <span class="vals">' + vals + m + ' = <b>' + sc.total + '</b></span>';
  }

  /** "3d6+2 · 4, 1, 6 +2" (HTML), dropped dice struck through. */
  function detail(spec, sc) {
    var vals = sc.dice
      .map(function (d) {
        return d.kept ? String(d.value) : '<s>' + d.value + '</s>';
      })
      .join(', ');
    var m = spec.mod ? ' ' + (spec.mod > 0 ? '+' : '−') + Math.abs(spec.mod) : '';
    return esc(formula(spec)) + ' · <span class="vals">' + vals + m + '</span>';
  }

  function showResult(r) {
    var tot = $('total');
    if (!r) {
      tot.textContent = '…';
      tot.className = 'idle';
      $('detail').innerHTML = '<span class="who">' + (cur && !cur.mine ? esc(cur.who) : 'You') + '</span>Rolling…';
      return;
    }
    tot.textContent = r.score.total;
    tot.className = '';
    var who = (r.mine ? 'You' : esc(r.who)) + (r.secret ? ' · secret' : '');
    $('detail').innerHTML = '<span class="who">' + who + '</span>' + detail(r.spec, r.score);
  }

  function remember(r) {
    history.push({ who: r.mine ? 'You' : r.who, html: breakdown(r.spec, r.score), secret: !!r.secret });
    history = history.slice(-HISTORY);
    store('dice.history', JSON.stringify(history));
    renderHistory();
  }

  function renderHistory() {
    var ul = $('history');
    $('past').hidden = !history.length;
    $('past').firstElementChild.textContent = 'History (' + history.length + ')';
    ul.innerHTML = history
      .slice()
      .reverse()
      .map(function (h) {
        return '<li>' + esc(h.who) + (h.secret ? ' (secret)' : '') + ' · ' + h.html + '</li>';
      })
      .join('');
  }

  function settled() {
    var r = cur;
    var faces = sim.dice.map(function (d) {
      return d.value;
    });
    r.faces = faces;
    r.score = score(r.spec, faces);
    stats.rolls++;
    stats.nudged += sim.stats.nudged;
    stats.forced += sim.stats.forced;
    stats.snapped += sim.stats.snapped;
    showResult(r);
    remember(r);
    if (r.mine && connected && !r.secret) send({ t: 'result', id: r.id, faces: faces, total: r.score.total });
    cur = null;
    changed();
  }

  // The tray is drawn only while dice move or ease, and once after a change (redraw): an idle
  // pane costs nothing beside the map. A hidden pane (the Extensions menu closed) gets no animation
  // frames, so a timer steps the dice then, and the overlay still shows them moving.
  var looping = false;
  var dirty = true;
  var rafId = 0;
  var timerId = 0;
  function moving() {
    return !paused && (sim.state === 'rolling' || sim.state === 'snapping');
  }
  function redraw() {
    dirty = true;
    if (looping) return;
    looping = true;
    last = 0;
    schedule();
  }
  function schedule() {
    rafId = requestAnimationFrame(step);
    timerId = setTimeout(function () {
      step(performance.now());
    }, 34);
  }
  function step(now) {
    cancelAnimationFrame(rafId);
    clearTimeout(timerId);
    frame(now);
  }

  // Over the map: shown while the dice move, gone a while after they settle.
  var shown = false;
  var hideTimer = 0;
  function overlayOn() {
    clearTimeout(hideTimer);
    hideTimer = 0;
    if (shown || tray !== remote) return;
    shown = true;
    W.overlay(true).catch(noop);
  }
  function overlayLater() {
    if (!shown || hideTimer) return;
    hideTimer = setTimeout(function () {
      hideTimer = 0;
      // (Not while frozen for a picture.)
      if (paused || moving()) return;
      shown = false;
      W.overlay(false).catch(noop);
    }, LINGER);
  }

  function frame(now) {
    var dt = last ? Math.max(0, (now - last) / 1000) : 0;
    last = now;
    if (moving()) {
      overlayOn();
      acc = sim.advance(dt, acc);
      sound.hits(sim.events);
      sim.events = [];
      if (sim.state === 'done' && cur && (cur.mine || cur.waitDone)) settled();
      else if (sim.state === 'done' && cur && !cur.mine) showResult(null);
      dirty = true;
    }
    if (dirty) {
      dirty = false;
      tray.sync(sim.dice);
      tray.render();
    }
    if (moving()) schedule();
    else {
      looping = false;
      if (sim.state !== 'idle') overlayLater();
    }
  }

  // Others' rolls.

  function num(x, lim) {
    return typeof x === 'number' && isFinite(x) && Math.abs(x) <= lim;
  }
  function vec(a, n, lim) {
    if (!Array.isArray(a) || a.length !== n) return false;
    for (var i = 0; i < n; i++) if (!num(a[i], lim)) return false;
    return true;
  }
  /** A throw from a message, checked (or null). */
  function goodThrow(th, kinds) {
    if (!th || !vec(th.tray, 2, 40) || th.tray[0] < 2 || th.tray[1] < 2 || !Array.isArray(th.dice)) return null;
    if (th.dice.length !== kinds.length) return null;
    for (var i = 0; i < th.dice.length; i++) {
      var d = th.dice[i];
      if (!d || d.s !== kinds[i] || !vec(d.p, 3, 40) || !vec(d.q, 4, 1.01) || !vec(d.v, 3, 100) || !vec(d.w, 3, 100)) return null;
    }
    return th;
  }
  function goodSpec(s) {
    if (!s || typeof s !== 'object' || !s.counts || typeof s.counts !== 'object') return null;
    var out = { counts: {}, mod: num(s.mod, 99) ? Math.round(s.mod) : 0, mode: ['normal', 'adv', 'dis', 'kh', 'kl'].indexOf(s.mode) >= 0 ? s.mode : 'normal', keep: num(s.keep, 30) ? Math.max(1, Math.round(s.keep)) : 1 };
    TYPES.forEach(function (t) {
      var n = s.counts[t];
      if (num(n, 30) && n > 0) out.counts[t] = Math.round(n);
    });
    return out;
  }

  function heard(m) {
    var d = (m && m.data) || {};
    var who = m.from && m.from.name ? m.from.name : m.from && m.from.role === 'gm' ? 'GM' : String(d.who || 'Someone').slice(0, 40);
    if (d.t === 'roll') {
      var spec = goodSpec(d.spec);
      if (!spec || typeof d.id !== 'string') return;
      var kinds = physical(spec);
      if (!kinds.length || kinds.length > P.MAX_DICE) return;
      var th = goodThrow(d.throw, kinds);
      if (!th) return;
      if (cur && cur.mine && sim.state !== 'done') {
        // Ours is still rolling: theirs goes in the list when it lands.
        pending[d.id] = { id: d.id, who: who, spec: spec, kinds: kinds };
        return;
      }
      throwDice({ id: d.id, who: who, mine: false, spec: spec, kinds: kinds }, th);
    } else if (d.t === 'result' && typeof d.id === 'string' && Array.isArray(d.faces)) {
      var r = cur && !cur.mine && cur.id === d.id ? cur : pending[d.id];
      if (!r || d.faces.length !== r.kinds.length) return;
      for (var i = 0; i < d.faces.length; i++) {
        var shape = S.SHAPES[r.kinds[i]];
        if (typeof d.faces[i] !== 'number' || !S.upFor(shape, d.faces[i])) return;
      }
      if (r === cur) {
        // Turn any die that landed otherwise onto the roller's face, as the dice settle.
        cur.waitDone = true;
        cur.faces = d.faces;
        sim.expect(d.faces);
        redraw();
        if (sim.state === 'done') settled();
      } else {
        delete pending[d.id];
        r.score = score(r.spec, d.faces);
        remember(r);
      }
    }
  }
  var pending = {};

  // The autotest: many big mixed rolls run headless (physics.js testRoll); every die must end flat on the
  // felt and inside the tray, in a pane's tray and over the map on four screen shapes.
  function diceTest(rolls, n) {
    rolls = rolls || 50;
    n = n || 32;
    var t = new P.Sim();
    var out = { rolls: 0, dice: 0, bad: [], nudged: 0, forced: 0, maxSeconds: 0, ms: 0 };
    var t0 = performance.now();
    return new Promise(function (resolve) {
      (function next() {
        if (out.rolls >= rolls) {
          out.ms = Math.round(performance.now() - t0);
          out.ok = out.bad.length === 0;
          return resolve(out);
        }
        // (Each roll in the next of the test's trays: a pane's, and over the map on four screens.)
        var bad = P.testRoll(t, out.rolls, n);
        bad.forEach(function (b) {
          out.bad.push(b);
        });
        out.nudged += t.stats.nudged;
        out.forced += t.stats.forced;
        out.dice += t.dice.length;
        out.maxSeconds = Math.max(out.maxSeconds, Math.round(t.t * 10) / 10);
        out.rolls++;
        $('autotest').textContent = 'Autotest: ' + out.rolls + ' / ' + rolls + ' rolls…';
        setTimeout(next, 0);
      })();
    });
  }
  window.diceTest = diceTest;

  // For checks and screenshots: diceRoll('4d6kh3+2') rolls a formula (NdX terms joined by +, then
  // kh/kl N, adv or dis, and a +/- modifier); ?roll=… does it on load. dicePause(true) freezes the
  // throw mid-air, and ?pause=<seconds> freezes it that long after the roll starts.
  var paused = false;
  function diceRoll(f) {
    var s = String(f || '').toLowerCase().replace(/\s+/g, '');
    var c = {};
    s.replace(/(\d*)d(\d+)/g, function (_, n, x) {
      if (SIDES['d' + x]) c['d' + x] = (c['d' + x] || 0) + (Number(n) || 1);
      return '';
    });
    counts = c;
    var k = /k([hl])(\d+)/.exec(s);
    mode = k ? 'k' + k[1] : /adv/.test(s) ? 'adv' : /dis/.test(s) ? 'dis' : 'normal';
    if (k) keep = Math.max(1, Number(k[2]));
    var m = /([+-]\d+)$/.exec(s);
    mod = m ? Number(m[1]) : 0;
    if ((mode === 'adv' || mode === 'dis') && (counts.d20 || 0) < 2) counts.d20 = 2;
    changed();
    if (!$('roll').disabled) roll();
  }
  window.diceRoll = diceRoll;
  window.dicePause = function (p) {
    paused = !!p;
    redraw();
  };
  var qRoll = /[?&]roll=([^&]+)/.exec(location.search);
  if (qRoll) {
    setTimeout(function () {
      diceRoll(decodeURIComponent(qRoll[1]));
      var qp = /[?&]pause=([\d.]+)/.exec(location.search);
      if (qp)
        setTimeout(function () {
          window.dicePause(true);
        }, Number(qp[1]) * 1000);
    }, 300);
  }
  if (/[?&]autotest\b/.test(location.search)) {
    $('autotest').hidden = false;
    setTimeout(function () {
      var m = /[?&]autotest=(\d+)/.exec(location.search);
      diceTest(m ? Number(m[1]) : 50, 32).then(function (r) {
        window.diceAutotest = r;
        var text = 'Autotest ' + (r.ok ? 'passed' : 'FAILED') + ': ' + r.rolls + ' rolls, ' + r.dice + ' dice, ' + r.bad.length + ' not flat, ' + r.nudged + ' nudged, ' + r.forced + ' eased flat; longest roll ' + r.maxSeconds + ' s (' + r.ms + ' ms in all).';
        $('autotest').textContent = text + (r.bad.length ? '\n' + JSON.stringify(r.bad.slice(0, 10)) : '');
        console.log(text, r);
      });
    }, 300);
  }

  // Start.

  buildDice();
  changed();
  renderHistory();
  if (tray === local) local.setTray(traySize(1));
  redraw();
  // The overlay says hello when it loads; ask too, in case it loaded first. No overlay: draw here.
  // (An overlay that loads but never answers, its scripts blocked or failing: draw here too.)
  if (inFrame) {
    W.peer({ t: 'hi' }).catch(function (e) {
      if (/no overlay|Not inside/.test(e.message)) useLocal();
    });
    setTimeout(function () {
      if (tray !== remote || remote.size) return;
      // (Play opening draws the map for a while, so the overlay may answer late: asked again until it does.)
      useLocal();
      waitingHello = true;
      var ask = setInterval(function () {
        if (!waitingHello) return clearInterval(ask);
        W.peer({ t: 'hi' }).catch(noop);
      }, 2000);
    }, HELLO_WAIT);
  }

  // The look: the app's (light or dark) inside Worldspring, else the device's.
  function setTheme(t) {
    document.documentElement.dataset.theme = t === 'dark' ? 'dark' : 'light';
  }
  try {
    setTheme(window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  } catch (e) {
    /* no media queries */
  }

  W.on('message', heard);
  W.on('theme', setTheme);
  W.ready()
    .then(function (r) {
      me = r;
      connected = true;
      if (r && r.theme) setTheme(r.theme);
      changed();
    })
    .catch(function () {
      // Opened on its own (not in Worldspring): rolls stay in this page.
      connected = false;
      useLocal();
      changed();
    });
})();
