/* Game page: requires a Supabase login (redirects to /login.html) and syncs the cloud save. */
(function () {
  'use strict';

  var gate = document.getElementById('auth-gate');
  var whoEl = document.getElementById('who');
  var logoutBtn = document.getElementById('logoutBtn');
  var toastEl = document.getElementById('toast');

  var sb = null;
  var user = null;
  var pushTimer = null;
  var synced = false; // only upload after this account's cloud save has been loaded

  /* Not logged in / not configured: play locally with the shared local save. */
  function playLocal() {
    function go() { window.Game.setUser(null); show(); }
    if (window.Game.ready) go(); else window.Game.onReady = go;
  }

  function show() { if (gate) { gate.remove(); gate = null; } }
  setTimeout(show, 6000); // never leave the page blank

  function toast(t) {
    toastEl.textContent = t;
    toastEl.classList.add('show');
    setTimeout(function () { toastEl.classList.remove('show'); }, 2200);
  }

  function toLogin() { location.replace('/login.html'); }

  function render() {
    var on = !!user;
    whoEl.hidden = !on;
    logoutBtn.hidden = !on;
    if (on) whoEl.textContent = (user.user_metadata && user.user_metadata.username) || user.email;
    if (on && window.Game && window.Game.setName) {
      window.Game.setName((user.user_metadata && user.user_metadata.username) || (user.email || '').split('@')[0]);
    }
  }

  /* ---------- cloud save ---------- */

  function push(data) {
    if (!sb || !user || !synced) return;
    sb.from('saves').upsert({
      user_id: user.id,
      username: (user.user_metadata && user.user_metadata.username) || null,
      gold: Math.floor(data.gold),
      grains: Math.floor(data.grains || 0),
      inv: data.inv,
      placed: data.placed
    }).then(function (r) { if (r.error) console.warn('Cloud save failed', r.error.message); });
  }

  function pull() {
    if (!sb || !user) return;
    sb.from('saves').select('gold, grains, inv, placed, updated_at').eq('user_id', user.id).maybeSingle()
      .then(function (r) {
        if (r.error) { toast('Could not load cloud save'); show(); return; } // stay un-synced so we never overwrite it
        var row = r.data;
        synced = true;
        if (!row || !row.placed || !row.placed.length) {
          window.Game.reset(); // brand-new account: start a fresh world
          push(window.Game.snapshot());
        } else {
          window.Game.load({ gold: row.gold, grains: row.grains, inv: row.inv, placed: row.placed, savedAt: Date.parse(row.updated_at) || 0 });
        }
        show();
      });
  }

  function hookGame() {
    synced = false;
    window.Game.setUser(user.id, true); // separate local slot per account (starts empty until the cloud save loads)
    window.Game.onSave = function (data) {
      clearTimeout(pushTimer);
      pushTimer = setTimeout(function () { push(data); }, 1500);
    };
    pull();
  }

  logoutBtn.addEventListener('click', function () {
    if (!sb) return;
    sb.auth.signOut().then(toLogin);
  });

  /* ---------- boot ---------- */

  fetch('/api/config')
    .then(function (r) { return r.json(); })
    .then(function (c) {
      if (!c.supabaseUrl || !c.supabaseAnonKey || !window.supabase) { playLocal(); return; } // not configured: play locally
      sb = window.supabase.createClient(c.supabaseUrl, c.supabaseAnonKey);
      return sb.auth.getSession().then(function (r) {
        if (!r.data.session) { toLogin(); return; }
        user = r.data.session.user;
        render(); // the game stays hidden behind the gate until this account's save is loaded
        sb.auth.onAuthStateChange(function (event) { if (event === 'SIGNED_OUT') toLogin(); });
        if (window.Chat) window.Chat.start(sb, user);
        /* Battles: ask the database for another player's base (see find_opponent in supabase/schema.sql). */
        window.Game.findOpponent = function () {
          return sb.rpc('find_opponent').then(function (r) { return r.error || !r.data || !r.data.length ? null : r.data[0]; });
        };
        if (window.Game.ready) hookGame();
        else window.Game.onReady = hookGame;
      });
    })
    .catch(playLocal);
})();
