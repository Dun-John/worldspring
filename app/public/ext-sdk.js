// Worldspring table extensions: the page's side of the link to the app (see docs/extensions.md).
// A classic script: <script src="https://<the app>/ext-sdk.js"></script> defines `window.Worldspring`.
(function () {
  'use strict';
  if (window.Worldspring) return;
  var TAG = 'worldspring';
  var TIMEOUT = 10000;
  var next = 1;
  var waiting = {};
  var handlers = { tokens: [], shapes: [], meta: [], message: [], scene: [], peer: [], theme: [] };

  window.addEventListener('message', function (e) {
    if (e.source !== window.parent) return;
    var m = e.data;
    if (!m || typeof m !== 'object' || m.ws !== TAG) return;
    if (typeof m.re === 'number') {
      var w = waiting[m.re];
      if (!w) return;
      delete waiting[m.re];
      clearTimeout(w.timer);
      if (m.ok) w.resolve(m.value);
      else w.reject(new Error(m.error || 'Failed'));
    } else if (typeof m.ev === 'string' && handlers[m.ev]) {
      handlers[m.ev].slice().forEach(function (cb) {
        try {
          cb(m.data);
        } catch (err) {
          console.error(err);
        }
      });
    }
  });

  function call(name, args) {
    return new Promise(function (resolve, reject) {
      if (window.parent === window) return reject(new Error('Not inside Worldspring'));
      var id = next++;
      waiting[id] = {
        resolve: resolve,
        reject: reject,
        timer: setTimeout(function () {
          delete waiting[id];
          reject(new Error('No answer from Worldspring'));
        }, TIMEOUT),
      };
      window.parent.postMessage({ ws: TAG, id: id, call: name, args: args || [] }, '*');
    });
  }

  window.Worldspring = {
    /** Resolves to { ext, role: 'gm' | 'player', player: { id, name } | null, online, theme: 'light' | 'dark' }.
     * Events start after it. */
    ready: function () {
      return call('ready');
    },
    tokens: {
      list: function () {
        return call('tokens.list');
      },
      get: function (id) {
        return call('tokens.get', [id]);
      },
      update: function (id, patch) {
        return call('tokens.update', [id, patch]);
      },
      setMeta: function (id, value) {
        return call('tokens.setMeta', [id, value === undefined ? null : value]);
      },
    },
    shapes: {
      list: function () {
        return call('shapes.list');
      },
      setMeta: function (id, value) {
        return call('shapes.setMeta', [id, value === undefined ? null : value]);
      },
    },
    room: {
      getMeta: function () {
        return call('room.getMeta');
      },
      setMeta: function (value) {
        return call('room.setMeta', [value === undefined ? null : value]);
      },
    },
    scene: function () {
      return call('scene');
    },
    broadcast: function (data) {
      return call('broadcast', [data === undefined ? null : data]);
    },
    notify: function (text) {
      return call('notify', [String(text)]);
    },
    /** To the extension's other page in this window (the panel's overlay, or the overlay's panel);
     * it hears a 'peer' event. The only call an overlay may make. */
    peer: function (data) {
      return call('peer', [data === undefined ? null : data]);
    },
    /** Show or hide the overlay over the map (from the panel). */
    overlay: function (on) {
      return call('overlay', [!!on]);
    },
    /** Events: 'tokens' (the list), 'shapes' (the list), 'meta' ({ token?, shape?, value }),
     * 'message' ({ data, from: { role, player?, name? } }), 'scene' ({ loc, name }), 'peer' (data),
     * 'theme' ('light' | 'dark'). */
    on: function (event, cb) {
      if (!handlers[event]) throw new Error('Unknown event: ' + event);
      handlers[event].push(cb);
    },
    off: function (event, cb) {
      var list = handlers[event];
      if (!list) return;
      var i = list.indexOf(cb);
      if (i >= 0) list.splice(i, 1);
    },
  };
})();
