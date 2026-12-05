// The tray's physics (cannon-es): a throw, then the settle check that leaves no die cocked. A die at rest
// is read only when its bottom face lies within 3° of flat on the felt; otherwise it is nudged toward
// its nearest face (twice at most), and after 3 s at rest eased onto it. Runs without drawing too
// (the autotest, and node).
(function (root) {
  'use strict';
  var C = root.CANNON || (typeof require === 'function' ? require('./vendor/cannon.min.js') : null);
  var S = root.DiceShapes || (typeof require === 'function' ? require('./shapes.cjs') : null);
  var V = S.vec;

  var STEP = 1 / 120;
  var GRAVITY = 60;
  var FLAT_COS = Math.cos((3 * Math.PI) / 180);
  var REST_STEPS = 10;
  var FORCE_AFTER = 3;
  var GIVE_UP = 9;
  var EASE = 0.25;
  var MAX_DICE = 30;

  /** A small seeded generator (mulberry32), so a throw can be remade from its seed. */
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var r3 = function (x) {
    return Math.round(x * 1000) / 1000;
  };

  /** The tray's half sizes for a pane of `aspect` (width / height) and `n` dice: about the same floor
   * at any shape, bigger for a big handful (it is drawn to fill the pane, so those dice look smaller). */
  function traySize(aspect, n) {
    var a = Math.max(0.6, Math.min(2.2, aspect || 1.5));
    var hz = Math.sqrt(Math.max(22, 1.7 * (n || 1)) / a);
    return [r3(a * hz), r3(hz)];
  }

  /** Half sizes for `n` dice thrown over a screen of w x h pixels: its shape, at most about `px`
   * pixels a unit (a bigger screen gets a bigger tray, not bigger dice). */
  function screenTray(w, h, n, px) {
    h = Math.max(1, h);
    px = px || 80;
    var a = Math.max(0.45, Math.min(3, w / h));
    var half = Math.min(400, Math.max(22, 1.7 * (n || 1), (w * h) / 4 / (px * px)));
    var hz = Math.sqrt(half / a);
    return [r3(a * hz), r3(hz)];
  }

  /** Starting conditions for `kinds` (shape names) in a tray of half sizes `tray`, from `seed`. */
  function makeThrow(kinds, tray, seed) {
    var rand = rng(seed);
    var hx = tray[0];
    var hz = tray[1];
    // From one side, toward the far half of the tray.
    var side = Math.floor(rand() * 4);
    var sx = [-1, 1, 0, 0][side];
    var sz = [0, 0, -1, 1][side];
    var cx = sx ? sx * (hx - 1.6) : (rand() - 0.5) * hx;
    var cz = sz ? sz * (hz - 1.6) : (rand() - 0.5) * hz;
    // A loose block of dice in the hand: rows of `cols`, layered.
    var cols = kinds.length > 9 ? 4 : 3;
    var span = ((cols - 1) * 1.35) / 2 + 1;
    cx = Math.max(-hx + span, Math.min(hx - span, cx));
    cz = Math.max(-hz + span, Math.min(hz - span, cz));
    var dice = kinds.map(function (kind, i) {
      var layer = Math.floor(i / (cols * cols));
      var k = i % (cols * cols);
      var gx = (k % cols) - (cols - 1) / 2;
      var gz = Math.floor(k / cols) - (cols - 1) / 2;
      var x = cx + gx * 1.35 + (rand() - 0.5) * 0.2;
      var z = cz + gz * 1.35 + (rand() - 0.5) * 0.2;
      var y = 2.4 + layer * 1.9 + rand() * 0.4;
      // A uniform random turn.
      var u1 = rand();
      var u2 = rand() * Math.PI * 2;
      var u3 = rand() * Math.PI * 2;
      var q = [Math.sqrt(1 - u1) * Math.sin(u2), Math.sqrt(1 - u1) * Math.cos(u2), Math.sqrt(u1) * Math.sin(u3), Math.sqrt(u1) * Math.cos(u3)];
      var tx = -cx * 0.6 + (rand() - 0.5) * hx * 0.8;
      var tz = -cz * 0.6 + (rand() - 0.5) * hz * 0.8;
      var d = V.norm([tx - x, 0, tz - z]);
      var speed = 9 + rand() * 7;
      var spin = function () {
        return (rand() - 0.5) * 40;
      };
      return {
        s: kind,
        p: [x, y, z].map(r3),
        q: q.map(function (c) {
          return Math.round(c * 1e4) / 1e4;
        }),
        v: [d[0] * speed, -1 - rand() * 3, d[2] * speed].map(r3),
        w: [spin(), spin(), spin()].map(r3),
      };
    });
    return { tray: [hx, hz], dice: dice };
  }

  function Sim() {
    var w = new C.World({ gravity: new C.Vec3(0, -GRAVITY, 0), allowSleep: true });
    w.solver.iterations = 14;
    w.solver.tolerance = 1e-4;
    this.world = w;
    this.mat = { die: new C.Material('die'), floor: new C.Material('floor'), wall: new C.Material('wall') };
    w.addContactMaterial(new C.ContactMaterial(this.mat.die, this.mat.floor, { friction: 0.32, restitution: 0.32 }));
    w.addContactMaterial(new C.ContactMaterial(this.mat.die, this.mat.die, { friction: 0.18, restitution: 0.45 }));
    w.addContactMaterial(new C.ContactMaterial(this.mat.die, this.mat.wall, { friction: 0.12, restitution: 0.5 }));
    this.walls = [];
    this.dice = [];
    this.events = [];
    this.t = 0;
    this.state = 'idle';
    this.stats = { nudged: 0, forced: 0, snapped: 0 };
    this.shapes = {};
    this.forced = null;
    var floor = new C.Body({ mass: 0, material: this.mat.floor, shape: new C.Plane() });
    floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    floor.userData = { kind: 'table' };
    w.addBody(floor);
  }

  Sim.prototype.setTray = function (tray) {
    var w = this.world;
    var self = this;
    this.walls.forEach(function (b) {
      w.removeBody(b);
    });
    this.walls = [];
    this.tray = tray;
    var hx = tray[0];
    var hz = tray[1];
    // Four walls and a lid, facing in.
    [
      [hx, 0, 0, 0, -Math.PI / 2, 0],
      [-hx, 0, 0, 0, Math.PI / 2, 0],
      [0, 0, hz, 0, Math.PI, 0],
      [0, 0, -hz, 0, 0, 0],
      [0, 14, 0, Math.PI / 2, 0, 0],
    ].forEach(function (p) {
      var b = new C.Body({ mass: 0, material: self.mat.wall, shape: new C.Plane() });
      b.position.set(p[0], p[1], p[2]);
      b.quaternion.setFromEuler(p[3], p[4], p[5]);
      b.userData = { kind: 'wall' };
      w.addBody(b);
      self.walls.push(b);
    });
  };

  Sim.prototype.cannonShape = function (kind) {
    if (!this.shapes[kind]) {
      var s = S.SHAPES[kind];
      this.shapes[kind] = {
        vertices: s.verts.map(function (p) {
          return new C.Vec3(p[0], p[1], p[2]);
        }),
        faces: s.faces.map(function (f) {
          return f.idx.slice();
        }),
      };
    }
    var c = this.shapes[kind];
    return new C.ConvexPolyhedron({ vertices: c.vertices, faces: c.faces });
  };

  Sim.prototype.clear = function () {
    var w = this.world;
    this.dice.forEach(function (d) {
      w.removeBody(d.body);
    });
    this.dice = [];
    this.state = 'idle';
  };

  /** Throw: `th` from makeThrow. */
  Sim.prototype.start = function (th) {
    this.clear();
    this.setTray(th.tray);
    this.t = 0;
    this.events = [];
    this.stats = { nudged: 0, forced: 0, snapped: 0 };
    this.forced = null;
    var self = this;
    th.dice.forEach(function (t, i) {
      var b = new C.Body({ mass: 1, material: self.mat.die, shape: self.cannonShape(t.s), linearDamping: 0.08, angularDamping: 0.12 });
      b.position.set(t.p[0], t.p[1], t.p[2]);
      b.quaternion.set(t.q[0], t.q[1], t.q[2], t.q[3]);
      b.quaternion.normalize();
      b.velocity.set(t.v[0], t.v[1], t.v[2]);
      b.angularVelocity.set(t.w[0], t.w[1], t.w[2]);
      b.sleepSpeedLimit = 0.05;
      b.sleepTimeLimit = 0.2;
      b.userData = { kind: 'die', i: i };
      var d = { i: i, kind: t.s, shape: S.SHAPES[t.s], body: b, rest: 0, restSince: -1, lastNudge: -9, nudges: 0, flat: false, ease: null, value: null };
      b.addEventListener('collide', function (e) {
        var other = e.body.userData || {};
        if (other.kind === 'die' && other.i < i) return;
        var speed = Math.abs(e.contact.getImpactVelocityAlongNormal());
        if (speed > 0.8) self.events.push({ kind: other.kind || 'table', speed: speed });
      });
      self.world.addBody(b);
      self.dice.push(d);
    });
    this.state = 'rolling';
  };

  /** The world's down in a die's own frame. */
  function localDown(b) {
    var q = b.quaternion;
    var inv = new C.Quaternion(-q.x, -q.y, -q.z, q.w);
    var v = inv.vmult(new C.Vec3(0, -1, 0));
    return [v.x, v.y, v.z];
  }
  function worldDir(b, n) {
    var v = b.quaternion.vmult(new C.Vec3(n[0], n[1], n[2]));
    return [v.x, v.y, v.z];
  }

  /** How the die lies: its bottom face, whether that is flat, and whether it rests on the felt. */
  Sim.prototype.lie = function (d) {
    var b = d.body;
    var bt = S.bottom(d.shape, localDown(b));
    var flat = bt.cos >= FLAT_COS;
    var onTable = Math.abs(b.position.y - bt.face.d) < 0.06;
    return { face: bt.face, cos: bt.cos, flat: flat, onTable: onTable };
  };

  Sim.prototype.read = function (d) {
    var dn = localDown(d.body);
    return S.readUp(d.shape, [-dn[0], -dn[1], -dn[2]]);
  };

  function slow(b) {
    return b.velocity.lengthSquared() < 0.12 * 0.12 && b.angularVelocity.lengthSquared() < 0.25 * 0.25;
  }

  /** The nearest other die's centre (flat distance), or null. */
  Sim.prototype.nearest = function (d) {
    var p = d.body.position;
    var best = null;
    var bd = 1e9;
    this.dice.forEach(function (o) {
      if (o === d) return;
      var q = o.ease ? o.ease.p1 : o.body.position;
      var dist = (q.x - p.x) * (q.x - p.x) + (q.z - p.z) * (q.z - p.z);
      if (dist < bd) {
        bd = dist;
        best = q;
      }
    });
    return best;
  };

  /** A small push and turn toward the nearest face (and off another die or the wall). */
  Sim.prototype.nudge = function (d, lie) {
    var b = d.body;
    var n = worldDir(b, lie.face.n);
    var axis = V.cross(n, [0, -1, 0]);
    var al = Math.sqrt(V.dot(axis, axis));
    var spin = 5 + Math.random() * 2;
    if (al > 1e-4) b.angularVelocity.set((axis[0] / al) * spin, (axis[1] / al) * spin, (axis[2] / al) * spin);
    else b.angularVelocity.set((Math.random() - 0.5) * 4, 0, (Math.random() - 0.5) * 4);
    var push = [0, 0];
    var near = this.nearest(d);
    if (near) {
      // Away from the die it leans on (or lies on).
      var away = V.norm([b.position.x - near.x + (Math.random() - 0.5) * 0.2, 0, b.position.z - near.z + (Math.random() - 0.5) * 0.2]);
      var k = lie.onTable ? 1.2 : 2.5;
      push = [away[0] * k, away[2] * k];
    }
    // Off a wall it leans on.
    var hx = this.tray[0] - d.shape.radius - 0.05;
    var hz = this.tray[1] - d.shape.radius - 0.05;
    if (b.position.x > hx) push[0] -= 1.5;
    if (b.position.x < -hx) push[0] += 1.5;
    if (b.position.z > hz) push[1] -= 1.5;
    if (b.position.z < -hz) push[1] += 1.5;
    b.velocity.set(push[0], 3 + Math.random(), push[1]);
    b.wakeUp();
    d.nudges++;
    d.lastNudge = this.t;
    d.rest = 0;
    d.flat = false;
    this.stats.nudged++;
  };

  /** A clear spot on the felt for a die of radius `r` near (x, z), away from the other dice. */
  Sim.prototype.freeSpot = function (d, x, z) {
    var self = this;
    var r = d.shape.radius;
    var hx = this.tray[0] - r * 0.8;
    var hz = this.tray[1] - r * 0.8;
    function clearance(px, pz) {
      var c = 1e9;
      self.dice.forEach(function (o) {
        if (o === d) return;
        var q = o.ease ? o.ease.p1 : o.body.position;
        var dist = Math.sqrt((q.x - px) * (q.x - px) + (q.z - pz) * (q.z - pz)) - (r + o.shape.radius) * 0.82;
        if (dist < c) c = dist;
      });
      return c;
    }
    var best = null;
    var bc = -1e9;
    for (var ring = 0; ring <= 40; ring++) {
      var rad = ring * 0.25;
      var steps = ring ? Math.max(8, ring * 6) : 1;
      for (var s = 0; s < steps; s++) {
        var a = (s / steps) * Math.PI * 2;
        var px = Math.max(-hx, Math.min(hx, x + Math.cos(a) * rad));
        var pz = Math.max(-hz, Math.min(hz, z + Math.sin(a) * rad));
        var c = clearance(px, pz);
        if (c >= 0) return { x: px, z: pz };
        if (c > bc) {
          bc = c;
          best = { x: px, z: pz };
        }
      }
    }
    return best;
  };

  /** Ease a die so `up` (local) points up, lying on the felt at a clear spot. */
  Sim.prototype.easeTo = function (d, up, hold) {
    var b = d.body;
    var cur = worldDir(b, up);
    // The shortest turn taking `cur` to straight up, then the die's own turn.
    var turn = new C.Quaternion();
    turn.setFromVectors(new C.Vec3(cur[0], cur[1], cur[2]), new C.Vec3(0, 1, 0));
    var q1 = turn.mult(b.quaternion);
    q1.normalize();
    var downLocal = [-up[0], -up[1], -up[2]];
    var face = S.bottom(d.shape, downLocal).face;
    var spot = this.freeSpot(d, b.position.x, b.position.z);
    d.ease = {
      t0: this.t,
      p0: b.position.clone(),
      q0: b.quaternion.clone(),
      p1: new C.Vec3(spot.x, face.d, spot.z),
      q1: q1,
      hold: !!hold,
    };
    b.type = C.Body.KINEMATIC;
    b.velocity.set(0, 0, 0);
    b.angularVelocity.set(0, 0, 0);
    b.wakeUp();
    d.flat = false;
  };

  Sim.prototype.force = function (d, lie) {
    this.stats.forced++;
    this.easeTo(d, [-lie.face.n[0], -lie.face.n[1], -lie.face.n[2]]);
  };

  function smooth(x) {
    return x * x * (3 - 2 * x);
  }

  Sim.prototype.stepEase = function (d) {
    var e = d.ease;
    var b = d.body;
    var k = Math.min(1, (this.t - e.t0) / EASE);
    var s = smooth(k);
    var lift = Math.sin(Math.PI * k) * 0.5;
    b.position.set(e.p0.x + (e.p1.x - e.p0.x) * s, e.p0.y + (e.p1.y - e.p0.y) * s + lift, e.p0.z + (e.p1.z - e.p0.z) * s);
    e.q0.slerp(e.q1, s, b.quaternion);
    if (k >= 1) {
      b.position.copy(e.p1);
      b.quaternion.copy(e.q1);
      // A die turned onto the roller's face stays put (nothing still moving can knock it over).
      b.type = e.hold ? C.Body.STATIC : C.Body.DYNAMIC;
      b.velocity.set(0, 0, 0);
      b.angularVelocity.set(0, 0, 0);
      b.updateMassProperties();
      if (!e.hold) b.sleep();
      d.ease = null;
      d.flat = true;
      d.rest = REST_STEPS;
    }
  };

  /** One fixed step. */
  Sim.prototype.tick = function () {
    if (this.state !== 'rolling' && this.state !== 'snapping') return;
    this.world.step(STEP);
    this.t += STEP;
    var self = this;
    var all = true;
    this.dice.forEach(function (d) {
      if (d.ease) {
        self.stepEase(d);
        all = false;
        return;
      }
      var b = d.body;
      if (b.sleepState === C.Body.SLEEPING || slow(b)) d.rest++;
      else {
        d.rest = 0;
        d.flat = false;
      }
      if (d.rest < REST_STEPS) {
        all = false;
        return;
      }
      if (d.flat) return;
      var lie = self.lie(d);
      if (lie.flat && lie.onTable) {
        d.flat = true;
        b.velocity.set(0, 0, 0);
        b.angularVelocity.set(0, 0, 0);
        b.sleep();
        return;
      }
      all = false;
      if (d.restSince < 0) d.restSince = self.t;
      if (self.t - d.restSince >= FORCE_AFTER) self.force(d, lie);
      else if (d.nudges < 2 && self.t - d.lastNudge > 0.3) self.nudge(d, lie);
    });
    // A die that keeps moving (rocking in a corner) is set down at last.
    if (!all && this.t > GIVE_UP) {
      this.dice.forEach(function (d) {
        if (!d.ease && !d.flat) self.force(d, self.lie(d));
      });
    }
    if (all) this.finish();
  };

  Sim.prototype.finish = function () {
    var self = this;
    // Every die is read lying flat on the felt, or the check goes on.
    for (var i = 0; i < this.dice.length; i++) {
      var lie = this.lie(this.dice[i]);
      if (!lie.flat || !lie.onTable) {
        this.dice[i].flat = false;
        this.dice[i].rest = 0;
        return;
      }
    }
    if (this.forced) {
      var wrong = this.dice.filter(function (d, j) {
        return self.read(d) !== self.forced[j];
      });
      // The target holds until every die shows its face (a die knocked while easing is turned again).
      if (wrong.length) {
        wrong.forEach(function (d) {
          self.stats.snapped++;
          self.easeTo(d, S.upFor(d.shape, self.target[d.i]), true);
        });
        return;
      }
      this.forced = null;
    }
    this.dice.forEach(function (d) {
      d.value = self.read(d);
      d.body.type = C.Body.STATIC;
      d.body.updateMassProperties();
    });
    this.state = 'done';
  };

  /** Make the dice end showing `values` (another window's result): eased on, once they settle. */
  Sim.prototype.expect = function (values) {
    this.target = values.slice();
    this.forced = values.slice();
    if (this.state === 'done') {
      this.state = 'snapping';
      this.dice.forEach(function (d) {
        d.body.type = C.Body.DYNAMIC;
        d.body.updateMassProperties();
        d.body.sleep();
      });
      this.finish();
    }
  };

  /** Advance by `dt` seconds of real time (fixed steps, at most a few per frame). */
  Sim.prototype.advance = function (dt, acc) {
    acc = (acc || 0) + Math.min(dt, 0.1);
    while (acc >= STEP) {
      this.tick();
      acc -= STEP;
    }
    return acc;
  };

  /** Run to the end without drawing; returns the steps taken. */
  Sim.prototype.runOut = function (maxSteps) {
    var n = 0;
    while ((this.state === 'rolling' || this.state === 'snapping') && n < (maxSteps || 4000)) {
      this.tick();
      n++;
    }
    return n;
  };

  /** Whether every die lies flat on the felt (and on no other die): the autotest's check. */
  Sim.prototype.check = function () {
    var self = this;
    var bad = [];
    this.dice.forEach(function (d) {
      var lie = self.lie(d);
      if (!lie.flat || !lie.onTable) bad.push({ i: d.i, kind: d.kind, deg: (Math.acos(Math.min(1, lie.cos)) * 180) / Math.PI, y: d.body.position.y, faceD: lie.face.d });
    });
    return bad;
  };

  /** The trays the autotest throws into, in turn: a pane's (wide), then over the map on a phone, a
   * laptop, a desktop and a 4K screen. */
  var TEST_TRAYS = [
    function (n) {
      return traySize(1.6, n);
    },
    function (n) {
      return screenTray(375, 667, n);
    },
    function (n) {
      return screenTray(1600, 1000, n);
    },
    function (n) {
      return screenTray(1920, 1080, n);
    },
    function (n) {
      return screenTray(3840, 2160, n);
    },
  ];
  var TEST_KINDS = ['d4', 'd6', 'd8', 'd10', 'd00', 'd12', 'd20'];

  /** The autotest's roll `k` of `n` mixed dice in `sim`: thrown, run out, and every die checked flat on
   * the felt and inside the tray. Returns the dice that are not. */
  function testRoll(sim, k, n) {
    var ks = [];
    for (var i = 0; i < Math.min(n, MAX_DICE + 10); i++) ks.push(TEST_KINDS[(i * 5 + k) % TEST_KINDS.length]);
    var tray = TEST_TRAYS[k % TEST_TRAYS.length](ks.length);
    sim.start(makeThrow(ks, tray, 1000 + k));
    sim.runOut(6000);
    var bad = sim.state === 'done' ? sim.check() : [{ state: sim.state }];
    sim.dice.forEach(function (d) {
      var p = d.body.position;
      if (Math.abs(p.x) > tray[0] || Math.abs(p.z) > tray[1]) bad.push({ i: d.i, kind: d.kind, out: [p.x, p.z], tray: tray });
    });
    bad.forEach(function (b) {
      b.roll = k;
      b.tray = tray;
    });
    return bad;
  }

  var api = { Sim: Sim, makeThrow: makeThrow, traySize: traySize, screenTray: screenTray, testRoll: testRoll, rng: rng, MAX_DICE: MAX_DICE, STEP: STEP };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DicePhysics = api;
})(this);
