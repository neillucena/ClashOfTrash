(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var tabLogin = $('tabLogin'), tabSignup = $('tabSignup'), userRow = $('userRow');
  var fUser = $('user'), fEmail = $('email'), fPass = $('pass');
  var msg = $('msg'), submit = $('submit');
  var remember = $('remember'), savedList = $('savedList'), savedEmpty = $('savedEmpty');
  var mode = 'login';
  var sb = null;
  var reason = '';
  try { reason = new URLSearchParams(location.search).get('reason') || ''; } catch (e) { /* very old browser */ }

  function say(t, err) { msg.textContent = t || ''; msg.classList.toggle('err', !!err); }

  /* Turn the browser's vague network errors into something a player can act on. */
  function friendly(err) {
    var m = String((err && err.message) || err || '');
    if (/failed to fetch|networkerror|load failed|network request failed|timed out|timeout/i.test(m)) {
      return 'Cannot reach the account server. Check your internet connection and try again. (If it keeps happening, the Supabase project may be paused.)';
    }
    return m;
  }

  /* Saved accounts live in this device's localStorage as { email, password, name }.
     The list on the right shows only the display name (name), never the email or password. */
  var SAVED_KEY = 'cot.savedAccounts';

  function loadSaved() {
    try {
      var list = JSON.parse(localStorage.getItem(SAVED_KEY) || '[]');
      return Array.isArray(list) ? list.filter(function (a) { return a && a.email && a.password; }) : [];
    } catch (e) { return []; }
  }
  function storeSaved(list) {
    try { localStorage.setItem(SAVED_KEY, JSON.stringify(list)); } catch (e) { /* storage blocked or full */ }
  }
  function rememberAccount(email, password, name) {
    var list = loadSaved(), key = email.toLowerCase(), i;
    for (i = 0; i < list.length; i++) if (list[i].email.toLowerCase() === key) break;
    var old = list[i];
    var entry = { email: email, password: password, name: name || (old && old.name) || '' };
    if (old) list[i] = entry; else list.push(entry);
    storeSaved(list);
    renderSaved();
  }
  function forgetAccount(email) {
    var key = email.toLowerCase();
    storeSaved(loadSaved().filter(function (a) { return a.email.toLowerCase() !== key; }));
    renderSaved();
  }
  function renderSaved() {
    var list = loadSaved();
    savedList.textContent = '';
    savedEmpty.hidden = list.length > 0;
    list.forEach(function (a) {
      var li = document.createElement('li');
      li.className = 'saved-item';
      var pick = document.createElement('button');
      pick.type = 'button';
      pick.className = 'pick';
      pick.textContent = a.name || 'Unnamed chief';
      pick.addEventListener('click', function () {
        setMode('login');
        fEmail.value = a.email;
        fPass.value = a.password;
        remember.checked = true;
        say('');
        submit.focus();
      });
      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'del';
      del.textContent = '\u00d7';
      del.title = 'Remove this saved account';
      del.setAttribute('aria-label', 'Remove ' + (a.name || 'saved account'));
      del.addEventListener('click', function () { forgetAccount(a.email); });
      li.appendChild(pick);
      li.appendChild(del);
      savedList.appendChild(li);
    });
  }

  /* Where to go after logging in: /admin passes ?next=/admin. Only same-site paths are allowed. */
  function nextUrl() {
    var next = '';
    try { next = new URLSearchParams(location.search).get('next') || ''; } catch (e) { /* very old browser */ }
    return next.charAt(0) === '/' && next.charAt(1) !== '/' && next.indexOf('\\') === -1 ? next : '/';
  }

  function setMode(m) {
    mode = m;
    var signup = m === 'signup';
    tabLogin.classList.toggle('active', !signup);
    tabSignup.classList.toggle('active', signup);
    userRow.hidden = !signup;
    fPass.autocomplete = signup ? 'new-password' : 'current-password';
    submit.textContent = signup ? 'Found my village' : 'Enter village';
    say('');
  }

  tabLogin.addEventListener('click', function () { setMode('login'); });
  tabSignup.addEventListener('click', function () { setMode('signup'); });
  [fUser, fEmail, fPass].forEach(function (f) {
    f.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit.click(); });
  });

  submit.addEventListener('click', function () {
    if (!sb) { say('Accounts are not set up on this server yet.', true); return; }
    var email = fEmail.value.trim(), pass = fPass.value, name = fUser.value.trim();
    var saveIt = remember.checked;
    if (!email || pass.length < 6) { say('Enter an email and a password of at least 6 characters.', true); return; }
    if (mode === 'signup' && !name) { say('Choose a username.', true); return; }

    submit.disabled = true;
    say('Opening the gates…');
    var req = mode === 'signup'
      ? sb.auth.signUp({ email: email, password: pass, options: { data: { username: name } } })
      : sb.auth.signInWithPassword({ email: email, password: pass });

    /* Never leave the button stuck: a sign-in that gets no answer in 20 s counts as a network failure. */
    req = Promise.race([req, new Promise(function (resolve, reject) {
      setTimeout(function () { reject(new Error('timed out')); }, 20000);
    })]);

    req.then(function (r) {
      submit.disabled = false;
      if (r.error) { say(friendly(r.error), true); return; }
      if (mode === 'signup' && !r.data.session) {
        if (saveIt) rememberAccount(email, pass, name);
        setMode('login');
        say('Village founded! Confirm the link we emailed you, then log in.');
        return;
      }
      var u = r.data.user || (r.data.session && r.data.session.user);
      if (saveIt) rememberAccount(email, pass, (u && u.user_metadata && u.user_metadata.username) || (mode === 'signup' ? name : ''));
      if (!u) { location.replace(nextUrl()); return; }
      /* Claim this login as the account's only active session. The next login replaces the
         id in user metadata, and the older device sees the change and signs itself out. */
      var sid = window.DeviceSession.newId();
      var meta = Object.assign({}, u.user_metadata || {});
      meta.active_session = sid;
      meta.active_device = window.DeviceSession.deviceId();
      meta.active_at = new Date().toISOString();
      submit.disabled = true;
      say('Entering your village…');
      sb.auth.updateUser({ data: meta }).then(function (up) {
        if (up.error) { submit.disabled = false; say(friendly(up.error), true); return; }
        window.DeviceSession.start(u.id, sid);
        var done = false;
        var go = function () { if (done) return; done = true; location.replace(nextUrl()); };
        var others = sb.auth.signOut({ scope: 'others' }); // revoke the old device's refresh token
        if (others && others.then) others.then(go, go); else go();
        setTimeout(go, 1500); // never leave the login button stuck if the server is slow
      }, function (err) {
        submit.disabled = false;
        say(String((err && err.message) || err), true);
      });
    }).catch(function (err) {
      submit.disabled = false;
      say(friendly(err), true);
    });
  });

  /* Wait while the Android app is downloading a game update (it reloads this page when done), see session.js. */
  (window.waitForUpdate ? window.waitForUpdate() : Promise.resolve())
    .then(function () {
      return window.__CONFIG__ ? window.__CONFIG__ : fetch('/api/config').then(function (r) { return r.json(); });
    })
    .then(function (c) {
      if (!c.supabaseUrl || !c.supabaseAnonKey || !window.supabase) {
        msg.innerHTML = 'Accounts are not set up on this server yet. <a href="/">Play offline instead</a>';
        msg.classList.add('err');
        return;
      }
      /* lock: see noLock in auth.js (a stuck navigator.locks lock freezes login in phone web views). */
      sb = window.supabase.createClient(c.supabaseUrl, c.supabaseAnonKey, { auth: { lock: function (name, acquireTimeout, fn) { return fn(); } } });
      sb.auth.getSession().then(function (r) {
        if (!r.data.session) return;
        if (reason) { sb.auth.signOut({ scope: 'local' }); return; } // a stale device: require a fresh login
        location.replace(nextUrl());
      });
    })
    .catch(function () { say('Could not reach the server.', true); });

  setMode('login');
  renderSaved();
  if (reason) say('This account was opened on another device, so this one was signed out. Log in here to continue.', true);
})();
