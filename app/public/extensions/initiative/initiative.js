// An initiative tracker. The order lives in the room's data for this extension (every player sees
// it): { order: [{ id, n }], turn, round }, token ids only. Names come from the tokens this window
// has, so a player never sees a hidden token listed. Rolls go round as messages, not kept.
(function () {
  'use strict';
  var W = window.Worldspring;
  var $ = function (id) {
    return document.getElementById(id);
  };
  var me = null;
  var tokens = [];
  var data = { order: [], turn: 0, round: 1 };
  var rolls = [];

  function clean(v) {
    var d = v && typeof v === 'object' ? v : {};
    return {
      order: Array.isArray(d.order) ? d.order.filter(function (e) { return e && typeof e.id === 'string'; }) : [],
      turn: Number(d.turn) || 0,
      round: Number(d.round) || 1,
    };
  }

  function byId(id) {
    for (var i = 0; i < tokens.length; i++) if (tokens[i].id === id) return tokens[i];
    return null;
  }

  function save() {
    W.room.setMeta(data).catch(function (e) {
      W.notify(e.message);
    });
    render();
  }

  function render() {
    var gm = me && me.role === 'gm';
    document.querySelector('.gm').hidden = !gm;
    $('round').textContent = 'Round ' + data.round;
    var list = $('order');
    list.textContent = '';
    var current = data.order[data.turn];
    var shown = 0;
    data.order.forEach(function (e, i) {
      var t = byId(e.id);
      // (A token this window lacks: hidden from the players, or gone.)
      if (!t && !gm) return;
      shown++;
      var li = document.createElement('li');
      if (i === data.turn) li.className = 'on';
      var name = document.createElement('span');
      name.className = 'name';
      name.textContent = t ? t.name || 'Token' : '(gone)';
      if (t && t.hidden) name.textContent += ' (hidden)';
      li.appendChild(name);
      if (gm) {
        var n = document.createElement('input');
        n.type = 'number';
        n.value = e.n;
        n.setAttribute('aria-label', 'Initiative');
        n.onchange = function () {
          e.n = Number(n.value) || 0;
          save();
        };
        li.appendChild(n);
        var x = document.createElement('button');
        x.textContent = '×';
        x.title = 'Take out of the order';
        x.onclick = function () {
          data.order.splice(i, 1);
          if (data.turn >= data.order.length) data.turn = 0;
          save();
        };
        li.appendChild(x);
      } else {
        var num = document.createElement('span');
        num.className = 'muted';
        num.textContent = e.n;
        li.appendChild(num);
      }
      list.appendChild(li);
    });
    $('empty').hidden = shown > 0;
    var ct = current && byId(current.id);
    $('who').textContent = ct ? '· ' + (ct.name || 'Token') + '’s turn' : '';
    ['sort', 'next', 'clear'].forEach(function (id) {
      $(id).disabled = !data.order.length;
    });
    var rl = $('rolls');
    rl.textContent = '';
    rolls.slice(-6).reverse().forEach(function (r) {
      var li = document.createElement('li');
      li.textContent = r.who + ' rolled ' + r.roll;
      rl.appendChild(li);
    });
  }

  $('add').onclick = function () {
    W.scene().then(function (s) {
      tokens.forEach(function (t) {
        if (t.hidden || t.kind !== 'character' || t.loc !== s.loc) return;
        if (data.order.some(function (e) { return e.id === t.id; })) return;
        data.order.push({ id: t.id, n: 0 });
      });
      save();
    });
  };
  $('sort').onclick = function () {
    var cur = data.order[data.turn];
    data.order.sort(function (a, b) {
      return b.n - a.n;
    });
    data.turn = Math.max(0, data.order.indexOf(cur));
    save();
  };
  $('next').onclick = function () {
    if (!data.order.length) return;
    data.turn++;
    if (data.turn >= data.order.length) {
      data.turn = 0;
      data.round++;
    }
    save();
  };
  $('clear').onclick = function () {
    data = { order: [], turn: 0, round: 1 };
    save();
  };
  $('roll').onclick = function () {
    var roll = 1 + Math.floor(Math.random() * 20);
    var who = me && me.role === 'gm' ? 'GM' : (me && me.player && me.player.name) || 'Player';
    rolls.push({ who: 'You', roll: roll });
    render();
    W.broadcast({ roll: roll, who: who }).catch(function (e) {
      W.notify(e.message);
    });
  };

  W.on('tokens', function (list) {
    tokens = list;
    render();
  });
  W.on('meta', function (m) {
    if (m.token || m.shape) return;
    data = clean(m.value);
    render();
  });
  W.on('message', function (m) {
    var d = m.data || {};
    if (typeof d.roll !== 'number') return;
    var who = m.from.name || (m.from.role === 'dm' ? 'GM' : String(d.who || 'Someone'));
    rolls.push({ who: who, roll: d.roll });
    render();
  });

  W.ready()
    .then(function (r) {
      me = r;
      return Promise.all([W.tokens.list(), W.room.getMeta()]);
    })
    .then(function (got) {
      tokens = got[0];
      data = clean(got[1]);
      render();
    })
    .catch(function (e) {
      document.body.textContent = 'Open this inside Worldspring. (' + e.message + ')';
    });
})();
