// Dice: the overlay over the map. It only draws what the panel (dice.js) sends it by `peer`:
// { t: 'tray', tray } the tray's half sizes, { t: 'dice', kinds } the shapes thrown, and each frame
// { t: 'pose', p } every die's position and turn (x, y, z, qx, qy, qz, qw). It answers
// { t: 'hello', w, h } with its size when it loads or resizes, so the panel sizes its throws to it.
(function () {
  'use strict';
  var W = window.Worldspring;
  var S = window.DiceShapes;
  var box = document.getElementById('tray');
  var tray = new window.DiceTray(box, { overlay: true });
  var dice = [];
  var dirty = false;

  function hello() {
    W.peer({ t: 'hello', w: box.clientWidth, h: box.clientHeight, ok: tray.ok }).catch(function () {});
  }

  function draw() {
    dirty = false;
    tray.render();
  }
  function later() {
    if (dirty) return;
    dirty = true;
    requestAnimationFrame(draw);
  }

  W.on('peer', function (m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hi') return hello();
    if (!tray.ok) return;
    if (m.t === 'tray' && Array.isArray(m.tray) && m.tray.length === 2) {
      tray.setTray(m.tray);
    } else if (m.t === 'dice' && Array.isArray(m.kinds)) {
      dice = m.kinds
        .filter(function (k) {
          return S.SHAPES[k];
        })
        .map(function (k) {
          return { kind: k, shape: S.SHAPES[k], body: { position: { x: 0, y: -5, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 } } };
        });
      tray.setDice(dice);
    } else if (m.t === 'pose' && Array.isArray(m.p)) {
      for (var i = 0; i < dice.length && i * 7 + 6 < m.p.length; i++) {
        var b = dice[i].body;
        var o = i * 7;
        b.position.x = m.p[o];
        b.position.y = m.p[o + 1];
        b.position.z = m.p[o + 2];
        b.quaternion.x = m.p[o + 3];
        b.quaternion.y = m.p[o + 4];
        b.quaternion.z = m.p[o + 5];
        b.quaternion.w = m.p[o + 6];
      }
      tray.sync(dice);
    } else return;
    later();
  });

  if ('ResizeObserver' in window) {
    new ResizeObserver(function () {
      tray.resize();
      hello();
      later();
    }).observe(box);
  }
  if (tray.ok) tray.renderer.domElement.addEventListener('webglcontextrestored', later);
  hello();
})();
