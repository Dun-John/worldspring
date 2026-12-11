// An initiative tracker. Each token in the order keeps its number on itself, in this extension's data
// on the token: { n, cur } (cur: its turn now). A token's data travels only with the token, so a
// player never learns a hidden token is in the order, or whose hidden turn it is. The room's data
// holds only { round }. Rolls go round as messages, not kept.
(function () {
  'use strict';
  var W = window.Worldspring;
  var $ = function (id) {
    return document.getElementById(id);
  };
  var me = null;
  var tokens = [];
  var round = 1;
  var rolls = [];

  var inOrder = function (t) {
    return !!t.meta && typeof t.meta.n === 'number';
  };
  /** Highest first; ties by name, then id, so every window agrees. */
  function order() {
    return tokens.filter(inOrder).sort(function (a, b) {
      return b.meta.n - a.meta.n || String(a.name).localeCompare(String(b.name)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    });
  }
  function fail(e) {
    W.notify(e.message);
  }
  // Meta calls wait in a queue (the host allows 20 a second): a token's number shows once its call went through.
  var queue = [];
  var failed = null;
  var pump = null;
  function setMeta(t, v) {
    // (Set here at once, so the next click reads it; put back if the host refuses.)
    queue.push({ t: t, v: v, was: t.meta });
    t.meta = v;
    if (!pump) pump = setInterval(step, 70);
  }
  function step() {
    var q = queue.shift();
    if (!q) {
      clearInterval(pump);
      pump = null;
      if (failed) fail(failed);
      failed = null;
      return;
    }
    W.tokens.setMeta(q.t.id, q.v).then(
      function () {
        q.t.meta = q.v;
        render();
      },
      function (e) {
        q.t.meta = q.was;
        failed = e;
        render();
      },
    );
  }
  function setRound(r) {
    round = r;
    W.room.setMeta({ round: r }).catch(fail);
  }

  var listStale = false;
  function render() {
    var gm = me && me.role === 'gm';
    document.querySelector('.gm').hidden = !gm;
    $('round').textContent = 'Round ' + round;
    var list = $('order');
    var all = order();
    var current = null;
    // (Typing in a number: the list is left as it is until it loses focus.)
    var typing = list.contains(document.activeElement) && document.activeElement.tagName === 'INPUT';
    if (!typing) list.textContent = '';
    listStale = typing;
    all.forEach(function (t) {
      if (typing) {
        if (t.meta.cur) current = t;
        return;
      }
      var li = document.createElement('li');
      if (t.meta.cur) {
        li.className = 'on';
        current = t;
      }
      var name = document.createElement('span');
      name.className = 'name';
      name.textContent = (t.name || 'Token') + (t.hidden ? ' (hidden)' : '');
      li.appendChild(name);
      if (gm) {
        var n = document.createElement('input');
        n.type = 'number';
        n.value = t.meta.n;
        n.setAttribute('aria-label', 'Initiative');
        n.onchange = function () {
          setMeta(t, { n: Number(n.value) || 0, cur: !!t.meta.cur });
          render();
        };
        li.appendChild(n);
        var x = document.createElement('button');
        x.textContent = '×';
        x.title = 'Take out of the order';
        x.onclick = function () {
          setMeta(t, null);
          render();
        };
        li.appendChild(x);
      } else {
        var num = document.createElement('span');
        num.className = 'muted';
        num.textContent = t.meta.n;
        li.appendChild(num);
      }
      list.appendChild(li);
    });
    $('empty').hidden = all.length > 0;
    $('who').textContent = current ? '· ' + (current.name || 'Token') + '’s turn' : '';
    ['next', 'clear'].forEach(function (id) {
      $(id).disabled = !all.length;
    });
    var rl = $('rolls');
    rl.textContent = '';
    rolls.slice(-6).reverse().forEach(function (r) {
      var li = document.createElement('li');
      li.textContent = r.who + ' rolled ' + r.roll;
      rl.appendChild(li);
    });
  }

  $('order').addEventListener('focusout', function () {
    setTimeout(function () {
      if (listStale) render();
    }, 0);
  });
  $('add').onclick = function () {
    W.scene().then(function (s) {
      tokens.forEach(function (t) {
        if (t.kind !== 'character' || t.loc !== s.loc || inOrder(t)) return;
        setMeta(t, { n: 0 });
      });
      render();
    });
  };
  $('next').onclick = function () {
    var all = order();
    if (!all.length) return;
    var i = -1;
    for (var k = 0; k < all.length; k++) if (all[k].meta.cur) i = k;
    if (i >= 0) setMeta(all[i], { n: all[i].meta.n });
    var j = i + 1;
    if (j >= all.length) {
      j = 0;
      if (i >= 0) setRound(round + 1);
    }
    setMeta(all[j], { n: all[j].meta.n, cur: true });
    render();
  };
  $('clear').onclick = function () {
    order().forEach(function (t) {
      setMeta(t, null);
    });
    setRound(1);
    render();
  };
  $('roll').onclick = function () {
    var roll = 1 + Math.floor(Math.random() * 20);
    var who = me && me.role === 'gm' ? 'GM' : (me && me.player && me.player.name) || 'Player';
    rolls.push({ who: 'You', roll: roll });
    render();
    W.broadcast({ roll: roll, who: who }).catch(fail);
  };

  W.on('tokens', function (list) {
    tokens = list;
    render();
  });
  W.on('meta', function (m) {
    if (m.shape) return;
    if (m.token) {
      for (var i = 0; i < tokens.length; i++) if (tokens[i].id === m.token) tokens[i].meta = m.value;
    } else round = Number(m.value && m.value.round) || 1;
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
      round = Number(got[1] && got[1].round) || 1;
      render();
    })
    .catch(function (e) {
      document.body.textContent = 'Open this inside Worldspring. (' + e.message + ')';
    });
})();
