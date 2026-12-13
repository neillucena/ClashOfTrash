/* "A new update is available" notice (Windows and Android apps).

   Both apps update the game when they open. This covers players who keep the game open for a long time:
   every few minutes, while the player is online, it reads the update feed on GitHub and compares its version
   with the version of this copy of the game (update-stamp.json, written by electron/make-manifest.js).
   If a newer one was published, a small banner says so and shows the title of your latest patch note
   (the top entry of public/news.js). Updating itself happens the next time the game is opened. */
(function () {
  'use strict';

  var android = !!(window.Capacitor && window.Capacitor.getPlatform && window.Capacitor.getPlatform() === 'android');
  if (location.protocol !== 'app:' && !android) return; // only the installed apps update themselves from GitHub

  /* Same address as manifestUrl in electron/update-config.json. */
  var MANIFEST_URL = 'https://raw.githubusercontent.com/neillucena/ClashOfTrash/main/game-update/manifest.json';
  var CHECK_MS = 5 * 60 * 1000;

  var mine = null;       // version this copy of the game was built from
  var dismissed = '';    // newest version the player already closed the notice for
  var busy = false;
  var box = null;
  var textEl = null;

  function readStamp() {
    return fetch('/update-stamp.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (s) { return s && typeof s.version === 'string' ? s.version : null; })
      .catch(function () { return null; });
  }

  function build() {
    var css = document.createElement('style');
    css.textContent =
      '#updateNotice{position:fixed;left:50%;top:calc(10px + env(safe-area-inset-top,0px));transform:translateX(-50%);' +
      'z-index:9999;display:flex;align-items:center;gap:12px;max-width:min(560px,calc(100vw - 24px));padding:10px 14px;' +
      'background:var(--parch,#f6e6c2);color:var(--ink,#3b2410);border:3px solid var(--outline,#4a2a0a);border-radius:14px;' +
      'box-shadow:0 6px 18px rgba(0,0,0,.4);font:600 14px/1.35 var(--body,system-ui,sans-serif)}' +
      '#updateNotice[hidden]{display:none}' +
      '#updateNotice b{display:block;font:400 17px/1.2 var(--display,inherit)}' +
      '#updateNotice span{display:block}' +
      '#updateNotice button{flex:none;cursor:pointer;font:400 15px var(--display,inherit);padding:7px 12px;color:#fff;' +
      'background:var(--wood-700,#6b3d17);border:2px solid var(--outline,#4a2a0a);border-radius:10px}';
    document.head.appendChild(css);

    box = document.createElement('div');
    box.id = 'updateNotice';
    box.hidden = true;
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');

    var icon = document.createElement('div');
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = '\u2B07\uFE0F';
    icon.style.fontSize = '24px';

    textEl = document.createElement('div');
    textEl.style.flex = '1';

    var later = document.createElement('button');
    later.type = 'button';
    later.textContent = 'Later';
    later.addEventListener('click', function () {
      dismissed = box.getAttribute('data-version') || '';
      box.hidden = true;
    });

    box.appendChild(icon);
    box.appendChild(textEl);
    box.appendChild(later);
    document.body.appendChild(box);
  }

  function show(version, title) {
    if (!box) build();
    textEl.textContent = '';
    var head = document.createElement('b');
    head.textContent = 'New update available!';
    textEl.appendChild(head);
    if (title) {
      var what = document.createElement('span');
      what.textContent = 'What\u2019s new: ' + title;
      textEl.appendChild(what);
    }
    var how = document.createElement('span');
    how.textContent = 'Close and reopen the game to install it.';
    textEl.appendChild(how);
    box.setAttribute('data-version', version);
    box.hidden = false;
  }

  function check() {
    if (busy || !navigator.onLine) return;
    busy = true;
    Promise.resolve(mine || readStamp())
      .then(function (v) {
        mine = v;
        if (!mine) return null; // this copy has no version stamp yet (it gets one with the next update)
        return fetch(MANIFEST_URL + '?t=' + Date.now(), { cache: 'no-store' })
          .then(function (r) { return r.ok ? r.json() : null; });
      })
      .then(function (m) {
        if (!m || typeof m.version !== 'string' || m.version === mine || m.version === dismissed) return;
        show(m.version, typeof m.title === 'string' ? m.title : '');
      })
      .catch(function () { /* offline or GitHub unreachable: try again later */ })
      .then(function () { busy = false; });
  }

  setTimeout(check, 20000); // not during start-up
  setInterval(check, CHECK_MS);
  window.addEventListener('online', check);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
})();
