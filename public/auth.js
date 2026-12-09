/* Accounts + cloud save with Supabase. Needs SUPABASE_URL / SUPABASE_ANON_KEY (see .env.example). */
(function () {
  'use strict';

  var modal = document.getElementById('auth');
  var btn = document.getElementById('accountBtn');
  var outEl = document.getElementById('authOut');
  var inEl = document.getElementById('authIn');
  var msg = document.getElementById('authMsg');
  var who = document.getElementById('authWho');
  var title = document.getElementById('authTitle');
  var fUser = document.getElementById('authUser');
  var fEmail = document.getElementById('authEmail');
  var fPass = document.getElementById('authPass');
  var submit = document.getElementById('authSubmit');
  var tabSignup = document.getElementById('tabSignup');
  var tabLogin = document.getElementById('tabLogin');
  var toastEl = document.getElementById('toast');

  var sb = null;          // supabase client (null = not configured)
  var user = null;
  var mode = 'signup';
  var pushTimer = null;

  function toast(t) {
    toastEl.textContent = t;
    toastEl.classList.add('show');
    setTimeout(function () { toastEl.classList.remove('show'); }, 2200);
  }

  function say(text, isErr) {
    msg.textContent = text || '';
    msg.classList.toggle('err', !!isErr);
  }

  function setMode(m) {
    mode = m;
    var signup = m === 'signup';
    tabSignup.classList.toggle('active', signup);
    tabLogin.classList.toggle('active', !signup);
    fUser.style.display = signup ? '' : 'none';
    fPass.autocomplete = signup ? 'new-password' : 'current-password';
    submit.textContent = signup ? 'Create account' : 'Log in';
    say('');
  }

  function render() {
    btn.textContent = user ? (user.user_metadata && user.user_metadata.username) || 'Account' : 'Account';
    outEl.hidden = !!user;
    inEl.hidden = !user;
    title.textContent = user ? 'Your account' : 'Account';
    if (user) who.textContent = 'Signed in as ' + user.email;
  }

  /* ---------- cloud save ---------- */

  function pull() {
    if (!sb || !user) return Promise.resolve();
    return sb.from('saves').select('gold, inv, placed').eq('user_id', user.id).maybeSingle()
      .then(function (r) {
        if (r.error) { toast('Could not load cloud save'); return; }
        var row = r.data;
        var fresh = !row || (!row.placed || !row.placed.length);
        if (fresh) { push(window.Game.snapshot()); return; }   // first login: upload local progress
        window.Game.load({ gold: row.gold, inv: row.inv, placed: row.placed });
        toast('Cloud save loaded');
      });
  }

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

  function schedulePush(data) {
    clearTimeout(pushTimer);
    pushTimer = setTimeout(function () { push(data); }, 1500);
  }

  function hookGame() {
    window.Game.onSave = schedulePush;
    if (user) pull();
  }

  /* ---------- UI ---------- */

  function open() {
    if (!sb) {
      toast('Supabase is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY.');
      return;
    }
    modal.hidden = false;
    render();
  }
  function close() { modal.hidden = true; }

  btn.addEventListener('click', open);
  document.getElementById('authClose').addEventListener('click', close);
  modal.addEventListener('pointerdown', function (e) { if (e.target === modal) close(); });
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !modal.hidden) close(); });
  tabSignup.addEventListener('click', function () { setMode('signup'); });
  tabLogin.addEventListener('click', function () { setMode('login'); });
  [fUser, fEmail, fPass].forEach(function (f) {
    f.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit.click(); });
  });

  submit.addEventListener('click', function () {
    var email = fEmail.value.trim();
    var pass = fPass.value;
    var name = fUser.value.trim();
    if (!email || pass.length < 6) { say('Enter an email and a password of at least 6 characters.', true); return; }
    if (mode === 'signup' && !name) { say('Choose a username.', true); return; }
    submit.disabled = true;
    say('Please wait...');

    var req = mode === 'signup'
      ? sb.auth.signUp({ email: email, password: pass, options: { data: { username: name } } })
      : sb.auth.signInWithPassword({ email: email, password: pass });

    req.then(function (r) {
      submit.disabled = false;
      if (r.error) { say(r.error.message, true); return; }
      if (mode === 'signup' && !r.data.session) {
        say('Account created. Check your email to confirm it, then log in.');
        setMode('login');
        say('Account created. Check your email to confirm it, then log in.');
        return;
      }
      fPass.value = '';
      say('');
      close();
    }).catch(function (err) {
      submit.disabled = false;
      say(String(err && err.message || err), true);
    });
  });

  document.getElementById('authLogout').addEventListener('click', function () {
    sb.auth.signOut().then(close);
  });

  /* ---------- boot ---------- */

  fetch('/api/config')
    .then(function (r) { return r.json(); })
    .then(function (c) {
      if (!c.supabaseUrl || !c.supabaseAnonKey || !window.supabase) return;
      sb = window.supabase.createClient(c.supabaseUrl, c.supabaseAnonKey);
      sb.auth.onAuthStateChange(function (event, session) {
        var was = user;
        user = session ? session.user : null;
        render();
        if (user && (!was || was.id !== user.id) && window.Game.ready) pull();
      });
      sb.auth.getSession().then(function (r) {
        user = r.data.session ? r.data.session.user : null;
        render();
      });
      if (window.Game.ready) hookGame();
      else window.Game.onReady = hookGame;
    })
    .catch(function () { /* offline / not configured: game still works locally */ });

  setMode('signup');
  render();
})();
