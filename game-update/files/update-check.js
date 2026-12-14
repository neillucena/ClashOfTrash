/* "Update required" pop-up (Windows and Android apps).

   Both apps download updates when they open. This covers a game that is running an older copy: shortly after
   start, and then every few minutes, it reads the update feed on GitHub and compares its version with the
   version of this copy of the game (update-stamp.json, written by electron/make-manifest.js).
   If a newer one was published, a pop-up asks the player to close the game and open it again. It waits for a
   battle to end first. If the same update is still missing after a restart (the download failed), the player
   also gets a "Play for now" button, so a bad connection never locks anyone out. */
(function () {
  'use strict';

  var android = !!(window.Capacitor && window.Capacitor.getPlatform && window.Capacitor.getPlatform() === 'android');
  if (location.protocol !== 'app:' && !android) return; // only the installed apps update themselves from GitHub

  /* Same address as manifestUrl in electron/update-config.json. */
  var MANIFEST_URL = 'https://raw.githubusercontent.com/neillucena/ClashOfTrash/main/game-update/manifest.json';
  var CHECK_MS = 5 * 60 * 1000;
  var ASKED_KEY = 'update-asked'; // newest version this device was already asked to restart for

  /* Windows closes with window.close(). Android needs the GameApp bridge from MainActivity.java, which only
     newer APKs have; on older ones the pop-up explains how to close the game by hand. */
  var canClose = !android || !!(window.GameApp && window.GameApp.close);

  var askedBefore = '';
  try { askedBefore = localStorage.getItem(ASKED_KEY) || ''; } catch (e) { /* storage blocked */ }

  var mine = null;       // version this copy of the game was built from
  var dismissed = '';    // version the player chose to keep playing without
  var busy = false;
  var box = null;
  var waitTimer = null;

  function readStamp() {
    return fetch('/update-stamp.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (s) { return s && typeof s.version === 'string' ? s.version : null; })
      .catch(function () { return null; });
  }

  /* Save first (this device and the cloud both save on "pagehide"), then close. */
  function closeGame(button) {
    button.disabled = true;
    button.textContent = 'Saving...';
    // twice: the cloud listener may run before the game has written its newest save
    window.dispatchEvent(new Event('pagehide'));
    window.dispatchEvent(new Event('pagehide'));
    setTimeout(function () {
      if (android) window.GameApp.close();
      else window.close();
    }, 1500);
  }

  function addCss() {
    var css = document.createElement('style');
    css.textContent =
      '#updateNotice{position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;' +
      'padding:16px;background:rgba(0,0,0,.7)}' +
      '#updateNotice .card{max-width:360px;width:100%;max-height:100%;overflow-y:auto;text-align:center;padding:20px;' +
      'background:var(--parch,#f6e6c2);color:var(--ink,#3b2410);border:3px solid var(--outline,#4a2a0a);border-radius:16px;' +
      'box-shadow:0 10px 30px rgba(0,0,0,.5);font:600 15px/1.4 var(--body,system-ui,sans-serif)}' +
      '#updateNotice h2{margin:0 0 8px;font:400 24px/1.2 var(--display,inherit)}' +
      '#updateNotice p{margin:8px 0}' +
      '#updateNotice button{cursor:pointer;margin:8px 4px 0;font:400 18px var(--display,inherit);padding:10px 22px;color:#fff;' +
      'background:var(--wood-700,#6b3d17);border:2px solid var(--outline,#4a2a0a);border-radius:10px}' +
      '#updateNotice button:disabled{opacity:.6}';
    document.head.appendChild(css);
  }

  function add(parent, tag, text) {
    var el = document.createElement(tag);
    if (text) el.textContent = text;
    parent.appendChild(el);
    return el;
  }

  function show(version, title) {
    if (box) return;
    var failedBefore = askedBefore === version;
    try { localStorage.setItem(ASKED_KEY, version); } catch (e) { /* storage blocked */ }

    addCss();
    box = document.createElement('div');
    box.id = 'updateNotice';
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'Update required');
    var card = add(box, 'div');
    card.className = 'card';
    add(card, 'h2', 'Update required');
    add(card, 'p', 'You are playing an old version of Clash of Trash.');
    if (title) add(card, 'p', 'What’s new: ' + title);
    add(card, 'p', canClose
      ? 'Close the game, then open it again to install the update.'
      : 'Close the game (swipe it away from your recent apps), then open it again to install the update.');
    if (failedBefore) add(card, 'p', 'Still seeing this? The download may have failed. Check your internet connection.');

    var close = null;
    if (canClose) {
      close = add(card, 'button', 'Close game');
      close.type = 'button';
      close.addEventListener('click', function () { closeGame(close); });
    }
    if (failedBefore) {
      var later = add(card, 'button', 'Play for now');
      later.type = 'button';
      later.addEventListener('click', function () {
        dismissed = version;
        box.remove();
        box = null;
      });
    }
    document.body.appendChild(box);
    if (close) close.focus();
  }

  /* Never cover a battle: troops already sent would be lost. */
  function showWhenSafe(version, title) {
    clearTimeout(waitTimer);
    if (document.body.classList.contains('battle')) {
      waitTimer = setTimeout(function () { showWhenSafe(version, title); }, 3000);
      return;
    }
    show(version, title);
  }

  function check() {
    if (busy || box || !navigator.onLine) return;
    // the Android app is still downloading an update itself and reloads the page when it is done
    try { if (window.GameApp && window.GameApp.isUpdating && window.GameApp.isUpdating()) return; } catch (e) { /* no bridge */ }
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
        showWhenSafe(m.version, typeof m.title === 'string' ? m.title : '');
      })
      .catch(function () { /* offline or GitHub unreachable: try again later */ })
      .then(function () { busy = false; });
  }

  setTimeout(check, 8000); // shortly after start-up
  setInterval(check, CHECK_MS);
  window.addEventListener('online', check);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
})();
