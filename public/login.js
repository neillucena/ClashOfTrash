(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var tabLogin = $('tabLogin'), tabSignup = $('tabSignup'), userRow = $('userRow');
  var fUser = $('user'), fEmail = $('email'), fPass = $('pass');
  var msg = $('msg'), submit = $('submit');
  var mode = 'login';
  var sb = null;

  function say(t, err) { msg.textContent = t || ''; msg.classList.toggle('err', !!err); }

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
    if (!email || pass.length < 6) { say('Enter an email and a password of at least 6 characters.', true); return; }
    if (mode === 'signup' && !name) { say('Choose a username.', true); return; }

    submit.disabled = true;
    say('Opening the gates…');
    var req = mode === 'signup'
      ? sb.auth.signUp({ email: email, password: pass, options: { data: { username: name } } })
      : sb.auth.signInWithPassword({ email: email, password: pass });

    req.then(function (r) {
      submit.disabled = false;
      if (r.error) { say(r.error.message, true); return; }
      if (mode === 'signup' && !r.data.session) {
        setMode('login');
        say('Village founded! Confirm the link we emailed you, then log in.');
        return;
      }
      location.replace('/');
    }).catch(function (err) {
      submit.disabled = false;
      say(String((err && err.message) || err), true);
    });
  });

  (window.__CONFIG__ ? Promise.resolve(window.__CONFIG__) : fetch('/api/config').then(function (r) { return r.json(); }))
    .then(function (c) {
      if (!c.supabaseUrl || !c.supabaseAnonKey || !window.supabase) {
        msg.innerHTML = 'Accounts are not set up on this server yet. <a href="/">Play offline instead</a>';
        msg.classList.add('err');
        return;
      }
      sb = window.supabase.createClient(c.supabaseUrl, c.supabaseAnonKey);
      sb.auth.getSession().then(function (r) { if (r.data.session) location.replace('/'); });
    })
    .catch(function () { say('Could not reach the server.', true); });

  setMode('login');
})();
