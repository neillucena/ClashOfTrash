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

  function show() { if (gate) { gate.remove(); gate = null; } }
  setTimeout(show, 4000); // never leave the page blank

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
  }

  /* ---------- cloud save ---------- */

  function push(data) {
    if (!sb || !user) return;
    sb.from('saves').upsert({
      user_id: user.id,
      username: (user.user_metadata && user.user_metadata.username) || null,
      gold: Math.floor(data.gold),
      inv: data.inv,
      placed: data.placed
    }).then(function (r) { if (r.error) console.warn('Cloud save failed', r.error.message); });
  }

  function pull() {
    if (!sb || !user) return;
    sb.from('saves').select('gold, inv, placed').eq('user_id', user.id).maybeSingle()
      .then(function (r) {
        if (r.error) { toast('Could not load cloud save'); return; }
        var row = r.data;
        if (!row || !row.placed || !row.placed.length) { push(window.Game.snapshot()); return; }
        window.Game.load({ gold: row.gold, inv: row.inv, placed: row.placed });
        toast('Cloud save loaded');
      });
  }

  function hookGame() {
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
      if (!c.supabaseUrl || !c.supabaseAnonKey || !window.supabase) { show(); return; } // not configured: play locally
      sb = window.supabase.createClient(c.supabaseUrl, c.supabaseAnonKey);
      return sb.auth.getSession().then(function (r) {
        if (!r.data.session) { toLogin(); return; }
        user = r.data.session.user;
        render();
        show();
        sb.auth.onAuthStateChange(function (event) { if (event === 'SIGNED_OUT') toLogin(); });
        if (window.Game.ready) hookGame();
        else window.Game.onReady = hookGame;
      });
    })
    .catch(show);
})();
