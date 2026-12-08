// The tray drawn with three.js: felt, wooden walls, and the dice, their numbers painted on a canvas per
// shape (one cell a face; 6 and 9 underlined). Seen from above, a little tilted; it fills the pane.
// With { overlay: true } (over the map): no felt, walls or backdrop, only the dice and their shadows,
// seen straight down like the map (from far off through a narrow lens, so nearly without perspective:
// a d6 shows only its top), the tray's edges at the frame's. (The vendored three.js is trimmed to what is
// used here: check that a new name is exported by vendor/three.min.js before using it.)
// The light comes from the NW (x left, z up the screen), so shadows fall SE as the map's props' do.
(function (root) {
  'use strict';
  var T = root.THREE;
  var S = root.DiceShapes;
  var V = S.vec;
  var CELL = 128;
  var TILT = (22 * Math.PI) / 180;
  var FOV = 34;
  /** Over the map: a lens this narrow puts the sides of dice at the screen's edge under 2°. */
  var FOV_OVER = 2;

  /** Where each face's text points (its "up" on the face). */
  function faceUp(shape, f) {
    var v = shape.verts;
    var c = f.c;
    var target;
    if (shape.kind === 'd10' || shape.kind === 'd00') {
      // Toward the apex.
      target = f.idx.reduce(function (a, q) {
        return Math.abs(v[q][1]) > Math.abs(v[a][1]) ? q : a;
      }, f.idx[0]);
      target = v[target];
    } else if (f.idx.length === 3) target = v[f.idx[0]];
    else {
      var a = v[f.idx[0]];
      var b = v[f.idx[1]];
      target = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    }
    var d = V.sub(target, c);
    d = V.sub(d, V.scale(f.n, V.dot(d, f.n)));
    return V.norm(d);
  }

  function shade(hex, k) {
    var n = parseInt(hex.slice(1), 16);
    var ch = function (s) {
      return Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * k)));
    };
    return 'rgb(' + ch(16) + ',' + ch(8) + ',' + ch(0) + ')';
  }

  /** The geometry and material of one shape: faces as fans, each mapped onto its cell of the canvas. */
  function build(shape) {
    var F = shape.faces.length;
    var cols = Math.ceil(Math.sqrt(F));
    var rows = Math.ceil(F / cols);
    var cv = document.createElement('canvas');
    cv.width = cols * CELL;
    cv.height = rows * CELL;
    var g = cv.getContext('2d');
    g.fillStyle = shape.color;
    g.fillRect(0, 0, cv.width, cv.height);
    var pos = [];
    var nor = [];
    var uv = [];
    shape.faces.forEach(function (f, fi) {
      var col = fi % cols;
      var row = Math.floor(fi / cols);
      var up = faceUp(shape, f);
      var right = V.cross(up, f.n);
      var pts = f.idx.map(function (q) {
        var d = V.sub(shape.verts[q], f.c);
        return [V.dot(d, right), V.dot(d, up)];
      });
      var ext = 0;
      pts.forEach(function (p) {
        ext = Math.max(ext, Math.abs(p[0]), Math.abs(p[1]));
      });
      var s = 0.49 / ext;
      var cx = (col + 0.5) * CELL;
      var cy = (row + 0.5) * CELL;
      var px = pts.map(function (p) {
        return [cx + p[0] * s * CELL, cy - p[1] * s * CELL];
      });
      // The face: a soft lighter middle and a darker rim, so the edges read.
      var grad = g.createRadialGradient(cx, cy, 0, cx, cy, CELL * 0.6);
      grad.addColorStop(0, shade(shape.color, 1.08));
      grad.addColorStop(1, shade(shape.color, 0.9));
      g.beginPath();
      px.forEach(function (p, i) {
        if (i) g.lineTo(p[0], p[1]);
        else g.moveTo(p[0], p[1]);
      });
      g.closePath();
      g.fillStyle = grad;
      g.fill();
      g.lineWidth = CELL * 0.03;
      g.strokeStyle = shade(shape.color, 0.72);
      g.stroke();
      // The face's inner radius on the canvas, for the text size.
      var inr = 1e9;
      for (var i = 0; i < px.length; i++) {
        var a = px[i];
        var b = px[(i + 1) % px.length];
        var ex = b[0] - a[0];
        var ey = b[1] - a[1];
        var dist = Math.abs(ex * (a[1] - cy) - ey * (a[0] - cx)) / Math.sqrt(ex * ex + ey * ey);
        inr = Math.min(inr, dist);
      }
      g.fillStyle = shape.ink;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      var label = function (text, x, y, size, angle) {
        g.save();
        g.translate(x, y);
        g.rotate(angle);
        g.font = 'bold ' + Math.round(size) + 'px Georgia, "Times New Roman", serif';
        var w = g.measureText(text).width;
        g.fillText(text, 0, 0);
        if (text === '6' || text === '9') g.fillRect(-w / 2, size * 0.42, w, Math.max(2, size * 0.08));
        g.restore();
      };
      if (f.labels) {
        // The d4: each corner's number near it, its top toward the corner.
        f.labels.forEach(function (t, k) {
          var vx = px[k][0] - cx;
          var vy = px[k][1] - cy;
          label(t, cx + vx * 0.5, cy + vy * 0.5, inr * 0.85, Math.atan2(vx, -vy));
        });
      } else {
        var size = f.label.length > 1 ? inr * 0.95 : inr * 1.15;
        if (shape.kind === 'd10' || shape.kind === 'd00') size = inr * (f.label.length > 1 ? 1.05 : 1.3);
        label(f.label, cx, cy + (shape.kind === 'd10' || shape.kind === 'd00' ? -inr * 0.15 : 0), size, 0);
      }
      // A fan of triangles, each corner at its place on the cell.
      var tuv = pts.map(function (p) {
        return [(col + 0.5 + p[0] * s) / cols, 1 - (row + 0.5 - p[1] * s) / rows];
      });
      for (var k = 1; k + 1 < f.idx.length; k++) {
        [0, k, k + 1].forEach(function (j) {
          var p = shape.verts[f.idx[j]];
          pos.push(p[0], p[1], p[2]);
          nor.push(f.n[0], f.n[1], f.n[2]);
          uv.push(tuv[j][0], tuv[j][1]);
        });
      }
    });
    var geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    var tex = new T.CanvasTexture(cv);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 4;
    var mat = new T.MeshStandardMaterial({ map: tex, roughness: 0.38, metalness: 0.0 });
    return { geo: geo, mat: mat };
  }

  /** A felt texture: a little noise, so the cloth reads. */
  function felt() {
    var cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    var g = cv.getContext('2d');
    g.fillStyle = '#35553f';
    g.fillRect(0, 0, 128, 128);
    for (var i = 0; i < 2600; i++) {
      var l = Math.random() * 0.16 - 0.08;
      g.fillStyle = l > 0 ? 'rgba(255,255,255,' + l + ')' : 'rgba(0,0,0,' + -l + ')';
      g.fillRect(Math.random() * 128, Math.random() * 128, 1.5, 1.5);
    }
    var tex = new T.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }

  function Tray(box, opts) {
    this.box = box;
    this.over = !!(opts && opts.overlay);
    this.ok = false;
    this.meshes = [];
    this.kinds = {};
    try {
      this.renderer = new T.WebGLRenderer({ antialias: true, alpha: this.over, powerPreference: 'low-power' });
    } catch (e) {
      return;
    }
    this.ok = true;
    var r = this.renderer;
    // (Over the whole map, fewer pixels: the dice are larger there.)
    r.setPixelRatio(Math.min(root.devicePixelRatio || 1, this.over ? 1.5 : 1.75));
    r.shadowMap.enabled = true;
    // (THREE.PCFShadowMap, which the trimmed build doesn't export; this three.js has no other soft kind.)
    r.shadowMap.type = 1;
    r.toneMapping = T.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    box.appendChild(r.domElement);
    this.scene = new T.Scene();
    if (this.over) r.setClearColor(0x000000, 0);
    else this.scene.background = new T.Color('#4a3524');
    // (Over the map: straight down, its screen-up the tray's -z, as the pane's tilted view has it.)
    this.camera = new T.PerspectiveCamera(this.over ? FOV_OVER : FOV, 1, 0.5, 200);
    if (this.over) this.camera.up.set(0, 0, -1);
    this.scene.add(new T.HemisphereLight('#fff6e4', '#3a2a1c', 1.1));
    var sun = new T.DirectionalLight('#fff3dc', 2.0);
    // (From the NW, as the map's light: dx = dz, so shadows fall at 45° to the lower right.)
    sun.position.set(-7, 16, -7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.02;
    this.sun = sun;
    this.scene.add(sun);
    this.scene.add(sun.target);
    this.feltTex = this.over ? null : felt();
    var floorMat = this.over ? new T.ShadowMaterial({ opacity: 0.3 }) : new T.MeshStandardMaterial({ map: this.feltTex, roughness: 0.95 });
    this.floor = new T.Mesh(new T.PlaneGeometry(1, 1), floorMat);
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);
    this.wood = new T.MeshStandardMaterial({ color: '#7a5434', roughness: 0.6 });
    this.walls = [];
    this.tray = null;
    this.resize();
  }

  /** Width over height of the pane's tray. */
  Tray.prototype.aspect = function () {
    var w = this.box.clientWidth || 300;
    var h = this.box.clientHeight || 200;
    return w / h;
  };

  Tray.prototype.setTray = function (tray) {
    if (!this.ok) return;
    if (this.tray && this.tray[0] === tray[0] && this.tray[1] === tray[1]) return;
    this.tray = tray.slice();
    var hx = tray[0];
    var hz = tray[1];
    var self = this;
    this.floor.scale.set(hx * 2 + 2, hz * 2 + 2, 1);
    if (this.feltTex) this.feltTex.repeat.set((hx * 2 + 2) / 3, (hz * 2 + 2) / 3);
    this.walls.forEach(function (m) {
      self.scene.remove(m);
      m.geometry.dispose();
    });
    this.walls = [];
    var t = 0.5;
    var h = 0.9;
    [
      [hx + t / 2, 0, t, hz * 2 + t * 2],
      [-hx - t / 2, 0, t, hz * 2 + t * 2],
      [0, hz + t / 2, hx * 2, t],
      [0, -hz - t / 2, hx * 2, t],
    ].forEach(function (w) {
      if (self.over) return;
      var m = new T.Mesh(new T.BoxGeometry(w[2], h, w[3]), self.wood);
      m.position.set(w[0], h / 2, w[1]);
      m.castShadow = true;
      m.receiveShadow = true;
      self.scene.add(m);
      self.walls.push(m);
    });
    var cam = this.sun.shadow.camera;
    var e = Math.max(hx, hz) + 2;
    cam.left = -e;
    cam.right = e;
    cam.top = e;
    cam.bottom = -e;
    cam.near = 1;
    cam.far = 50;
    cam.updateProjectionMatrix();
    this.fit();
  };

  /** Frame the tray (walls included) in the pane. */
  Tray.prototype.fit = function () {
    if (!this.tray) return;
    var a = this.aspect();
    var cam = this.camera;
    if (this.over) {
      // The whole tray in the frame (the floor's), at its edges when their shapes agree.
      var to = Math.tan(((FOV_OVER / 2) * Math.PI) / 180);
      var d = Math.max(this.tray[1], this.tray[0] / a) / to;
      cam.aspect = a;
      cam.near = Math.max(1, d - 60);
      cam.far = d + 5;
      cam.position.set(0, d, 0);
      cam.lookAt(0, 0, 0);
      cam.updateProjectionMatrix();
      return;
    }
    var hx = this.tray[0] + 0.6;
    var hz = this.tray[1] + 0.6;
    var tv = Math.tan(((FOV / 2) * Math.PI) / 180);
    // Seen tilted, the tray's depth looks shorter by cos(tilt).
    var dist = Math.max((hz * Math.cos(TILT)) / tv, hx / (tv * a)) * 1.04 + 1;
    cam.aspect = a;
    cam.position.set(0, dist * Math.cos(TILT), dist * Math.sin(TILT));
    cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix();
  };

  Tray.prototype.resize = function () {
    if (!this.ok) return;
    var w = this.box.clientWidth || 300;
    var h = this.box.clientHeight || 200;
    this.renderer.setSize(w, h, false);
    this.fit();
  };

  Tray.prototype.setDice = function (dice) {
    if (!this.ok) return;
    var self = this;
    this.meshes.forEach(function (m) {
      self.scene.remove(m);
    });
    this.meshes = dice.map(function (d) {
      var k = self.kinds[d.kind] || (self.kinds[d.kind] = build(d.shape));
      var m = new T.Mesh(k.geo, k.mat);
      m.castShadow = true;
      m.receiveShadow = true;
      self.scene.add(m);
      return m;
    });
    this.sync(dice);
  };

  Tray.prototype.sync = function (dice) {
    for (var i = 0; i < dice.length && i < this.meshes.length; i++) {
      var b = dice[i].body;
      this.meshes[i].position.set(b.position.x, b.position.y, b.position.z);
      this.meshes[i].quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    }
  };

  Tray.prototype.render = function () {
    if (this.ok) this.renderer.render(this.scene, this.camera);
  };

  root.DiceTray = Tray;
})(this);
