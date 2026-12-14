/* Per-account login session. A new login on another device replaces this id, and the old
   device signs itself out (see auth.js). The device id is only used to tell devices apart. */
window.DeviceSession = (function () {
  'use strict';
  var KEY = 'clashoftrash.session', DEVICE_KEY = 'clashoftrash.device';

  function read() {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; }
  }
  function write(v) {
    try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* storage blocked */ }
  }
  function newId() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
  function deviceId() {
    var d = null;
    try { d = localStorage.getItem(DEVICE_KEY); } catch (e) { /* ignore */ }
    if (!d) {
      d = newId();
      try { localStorage.setItem(DEVICE_KEY, d); } catch (e) { /* ignore */ }
    }
    return d;
  }

  return {
    newId: newId,
    deviceId: deviceId,
    current: function (userId) {
      var s = read();
      return s && s.userId === userId ? s.id : '';
    },
    start: function (userId, id) {
      var s = { userId: userId, id: id || newId(), at: Date.now() };
      write(s);
      return s.id;
    },
    clear: function () {
      try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
    }
  };
})();

/* Android app: resolves once the app has finished checking for / downloading a game update.
   While it is updating (GameApp.isUpdating comes from MainActivity.java) the page must not sign in, load the
   save or open the login screen, because the app is about to reload the page from the new files. Resolves at
   once on the web, on Windows and on older APKs that have no GameApp.isUpdating. */
window.waitForUpdate = function () {
  return new Promise(function (resolve) {
    var waited = 0;
    (function poll() {
      var busy = false;
      try { busy = !!(window.GameApp && window.GameApp.isUpdating && window.GameApp.isUpdating()); } catch (e) { /* no bridge */ }
      if (!busy || waited >= 120000) { resolve(); return; } // never wait forever
      waited += 200;
      setTimeout(poll, 200);
    })();
  });
};
