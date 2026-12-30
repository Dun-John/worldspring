// The dice: each shape's corners, faces (outward, counter-clockwise seen from outside) and numbers.
// Plain numbers only (no three.js or cannon here), so the physics and the tray share it.
(function (root) {
  'use strict';
  var PHI = (1 + Math.sqrt(5)) / 2;

  function sub(a, b) {
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  }
  function dot(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }
  function cross(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }
  function norm(a) {
    var l = Math.sqrt(dot(a, a)) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  }
  function scale(a, s) {
    return [a[0] * s, a[1] * s, a[2] * s];
  }

  /** The faces of the convex hull of `v` (a small, symmetric set: every plane through three corners). */
  function hull(v) {
    var eps = 1e-6;
    var faces = [];
    var seen = {};
    for (var i = 0; i < v.length; i++)
      for (var j = i + 1; j < v.length; j++)
        for (var k = j + 1; k < v.length; k++) {
          var n = cross(sub(v[j], v[i]), sub(v[k], v[i]));
          if (dot(n, n) < eps) continue;
          n = norm(n);
          var d = dot(n, v[i]);
          var pos = 0;
          var neg = 0;
          for (var m = 0; m < v.length; m++) {
            var s = dot(n, v[m]) - d;
            if (s > 1e-5) pos++;
            else if (s < -1e-5) neg++;
          }
          if (pos && neg) continue;
          if (pos) {
            n = scale(n, -1);
            d = -d;
          }
          var idx = [];
          for (m = 0; m < v.length; m++) if (Math.abs(dot(n, v[m]) - d) < 1e-5) idx.push(m);
          var key = idx.join(',');
          if (seen[key]) continue;
          seen[key] = 1;
          var c = [0, 0, 0];
          idx.forEach(function (q) {
            c = [c[0] + v[q][0] / idx.length, c[1] + v[q][1] / idx.length, c[2] + v[q][2] / idx.length];
          });
          var a = norm(sub(v[idx[0]], c));
          var b = cross(n, a);
          idx.sort(function (p, q) {
            var dp = sub(v[p], c);
            var dq = sub(v[q], c);
            return Math.atan2(dot(dp, b), dot(dp, a)) - Math.atan2(dot(dq, b), dot(dq, a));
          });
          faces.push({ idx: idx, n: n, c: c, d: d });
        }
    return faces;
  }

  /** Numbers opposite faces so they add up to `sum` (the usual rule), in a fixed scattered order. */
  function pairValues(faces, values, sum) {
    var key = [0.31, 0.77, 0.55];
    var order = faces.slice().sort(function (a, b) {
      return dot(a.n, key) - dot(b.n, key);
    });
    var next = 0;
    order.forEach(function (f) {
      if (f.value !== undefined) return;
      var opp = null;
      faces.forEach(function (g) {
        if (g.value === undefined && g !== f && dot(g.n, f.n) < -0.999) opp = g;
      });
      f.value = values[next++];
      if (opp) opp.value = sum - f.value;
    });
  }

  var KINDS = {
    d4: { color: '#8a2f2b', ink: '#f6ecd6', r: 1.05 },
    d6: { color: '#efe6cf', ink: '#2b241d', r: 0.85 },
    d8: { color: '#2f5d50', ink: '#f6ecd6', r: 0.92 },
    d10: { color: '#3d4f7a', ink: '#f6ecd6', r: 0.86 },
    d00: { color: '#5a3d6e', ink: '#f6ecd6', r: 0.86 },
    d12: { color: '#a8722a', ink: '#fbf3df', r: 0.9 },
    d20: { color: '#3a322a', ink: '#f3dca0', r: 0.95 },
  };

  function corners(kind) {
    var v = [];
    var s;
    if (kind === 'd4') v = [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]];
    else if (kind === 'd6') {
      for (var i = 0; i < 8; i++) v.push([i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1]);
    } else if (kind === 'd8') v = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    else if (kind === 'd12') {
      for (i = 0; i < 8; i++) v.push([i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1]);
      for (i = 0; i < 4; i++) {
        var a = i & 1 ? 1 : -1;
        var b = i & 2 ? 1 : -1;
        v.push([0, a / PHI, b * PHI], [a / PHI, b * PHI, 0], [a * PHI, 0, b / PHI]);
      }
    } else if (kind === 'd20') {
      for (i = 0; i < 4; i++) {
        a = i & 1 ? 1 : -1;
        b = i & 2 ? 1 : -1;
        v.push([0, a, b * PHI], [a, b * PHI, 0], [a * PHI, 0, b]);
      }
    } else {
      // A pentagonal trapezohedron: two apexes and a zigzag ring; the kites are flat when the apex
      // stands (1 + cos 36°) / (1 - cos 36°) times as high as the ring's half-height.
      var c36 = Math.cos(Math.PI / 5);
      var h = 0.1;
      var top = (h * (1 + c36)) / (1 - c36);
      v.push([0, top, 0], [0, -top, 0]);
      for (i = 0; i < 10; i++) {
        var t = (i * Math.PI) / 5;
        v.push([Math.cos(t), i % 2 ? -h : h, Math.sin(t)]);
      }
    }
    var r = 0;
    v.forEach(function (p) {
      r = Math.max(r, Math.sqrt(dot(p, p)));
    });
    s = KINDS[kind].r / r;
    return v.map(function (p) {
      return scale(p, s);
    });
  }

  function make(kind) {
    var v = corners(kind);
    var faces = hull(v);
    var shape = { kind: kind, verts: v, faces: faces, radius: KINDS[kind].r, color: KINDS[kind].color, ink: KINDS[kind].ink };
    var range = function (a, b) {
      var out = [];
      for (var x = a; x <= b; x++) out.push(x);
      return out;
    };
    if (kind === 'd4') {
      // Read at the corner on top (each face shows the numbers of its three corners).
      shape.vertexValues = [1, 2, 3, 4];
      faces.forEach(function (f) {
        f.labels = f.idx.map(function (q) {
          return String(shape.vertexValues[q]);
        });
      });
    } else {
      var n = faces.length;
      if (kind === 'd10' || kind === 'd00') pairValues(faces, range(0, 9), 9);
      else pairValues(faces, range(1, n), n + 1);
      faces.forEach(function (f) {
        f.label = kind === 'd00' ? (f.value ? String(f.value * 10) : '00') : String(f.value);
      });
    }
    return shape;
  }

  var SHAPES = {};
  Object.keys(KINDS).forEach(function (k) {
    SHAPES[k] = make(k);
  });

  /** The local direction that points up when `value` is read. */
  function upFor(shape, value) {
    if (shape.vertexValues) {
      var at = shape.vertexValues.indexOf(value);
      return at < 0 ? null : norm(shape.verts[at]);
    }
    for (var i = 0; i < shape.faces.length; i++) if (shape.faces[i].value === value) return shape.faces[i].n;
    return null;
  }

  /** The value read with `up` the world's up direction in the die's own frame. */
  function readUp(shape, up) {
    var best = -2;
    var val = null;
    if (shape.vertexValues) {
      shape.verts.forEach(function (p, i) {
        var s = dot(norm(p), up);
        if (s > best) {
          best = s;
          val = shape.vertexValues[i];
        }
      });
      return val;
    }
    shape.faces.forEach(function (f) {
      var s = dot(f.n, up);
      if (s > best) {
        best = s;
        val = f.value;
      }
    });
    return val;
  }

  /** The face lying lowest with `down` the world's down in the die's frame: { face, cos }. */
  function bottom(shape, down) {
    var best = null;
    var cos = -2;
    shape.faces.forEach(function (f) {
      var s = dot(f.n, down);
      if (s > cos) {
        cos = s;
        best = f;
      }
    });
    return { face: best, cos: cos };
  }

  var api = { SHAPES: SHAPES, upFor: upFor, readUp: readUp, bottom: bottom, vec: { dot: dot, cross: cross, norm: norm, sub: sub, scale: scale } };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DiceShapes = api;
})(this);
