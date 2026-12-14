/* Game page: requires a Supabase login (redirects to /login.html) and syncs the cloud save.

   Cloud-save traffic is kept small:
   - the game saves locally every 5 s, but the cloud only gets a write when something that matters changed
     (gold, grains, buildings, army, trees...). Grains only move when the player collects a Farm, sells or
     loots (a Farm's uncollected pile is rebuilt from its saved grainAt), so this does not churn.
   - at most one write every MIN_PUSH_MS.
   - when the tab is hidden or closed, the latest save is sent at once with fetch({ keepalive }) so it
     still arrives while the page is going away. */
(function () {
  'use strict';

  var MIN_PUSH_MS = 10000;

  var gate = document.getElementById('auth-gate');
  var whoEl = document.getElementById('who');
  var logoutBtn = document.getElementById('logoutBtn');
  var adminLink = document.getElementById('adminLink');
  var toastEl = document.getElementById('toast');

  var cfg = null;
  var sb = null;
  var user = null;
  var token = null;        // current access token, for keepalive writes
  var synced = false;      // only upload after this account's cloud save has been loaded
  var pending = null;      // newest snapshot not yet uploaded
  var lastKey = '';        // fingerprint of the last uploaded snapshot
  var lastPushAt = 0;
  var pushTimer = null;
  var inFlight = false;
  var epoch = null;        // saves.epoch as loaded (null on a database without that column)
  var hasTrophies = false; // true when saves.trophies column exists in the database
  var hasRankRpc = true;   // flipped to false once if find_opponent(my_trophies) is not in the DB yet
  var hasHistoryRpc = true; // flipped to false once if battle_logs RPCs are not in the DB yet
  var kicked = false;       // true once another device took over this account
  var sessionCh = null;     // realtime hint channel for new logins
  var sessionTimer = null;
  var mySession = '';       // this device's login id (see public/session.js)

  /* Not logged in / not configured / could not reach the account server: play locally with the shared local save.
     `why` says what went wrong. It is shown, so a phone that falls back to offline play never does it silently,
     and the button in the corner becomes "Log in" so the player can always get to the login page. */
  function playLocal(why) {
    if (why && typeof why !== 'string') why = why.message || String(why);
    console.warn('Playing offline:', why || 'accounts are not set up');
    function go() {
      window.Game.setUser(null);
      show();
      if (logoutBtn) { logoutBtn.hidden = false; logoutBtn.textContent = 'Log in'; }
      if (why) toast('Not signed in: ' + why, 12000);
    }
    if (window.Game.ready) go(); else window.Game.onReady = go;
  }

  /* Reject if a promise has not answered after ms (auth calls on a bad connection can hang forever). */
  function withTimeout(p, ms, msg) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { reject(new Error(msg)); }, ms);
      p.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
    });
  }

  /* supabase-js normally serialises auth calls with navigator.locks. In Android/iOS web views a lock can get stuck
     (after the app is suspended or killed) and then every login, logout and session check waits forever.
     This game has one page and one client, so the lock is not needed. */
  function noLock(name, acquireTimeout, fn) { return fn(); }

  function show() {
    if (gate) { gate.remove(); gate = null; }
    document.body.classList.add('ready');
  }
  setTimeout(show, 6000); // never leave the page blank

  var toastTimer = null;
  function toast(t, ms) {
    toastEl.textContent = t;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, ms || 2200);
  }

  function toLogin() { location.replace('/login.html'); }

  function displayName() {
    return (user.user_metadata && user.user_metadata.username) || (user.email || '').split('@')[0];
  }

  function render() {
    var on = !!user;
    whoEl.hidden = !on;
    logoutBtn.hidden = !on;
    if (adminLink) adminLink.hidden = true; // shown again below only for admin accounts
    if (on) whoEl.textContent = displayName();
    if (on && window.Game && window.Game.setName) window.Game.setName(displayName());
  }

  /* ---------- cloud save ---------- */

  function row(data) {
    var out = {
      user_id: user.id,
      username: (user.user_metadata && user.user_metadata.username) || null,
      gold: Math.max(0, Math.floor(data.gold)),
      grains: Math.max(0, Math.floor(data.grains || 0)),
      inv: data.inv,
      placed: data.placed
    };
    if (epoch !== null) out.epoch = epoch;
    if (hasTrophies) out.trophies = Math.max(0, Math.floor((data.inv && data.inv._trophies) || 0));
    return out;
  }

  /* Everything except the clock. */
  function fingerprint(data) {
    return JSON.stringify([Math.floor(data.gold), Math.floor(data.grains || 0), data.inv, data.placed]);
  }

  function upload(data) {
    if (!sb || !user || !synced || inFlight) return;
    inFlight = true;
    lastPushAt = Date.now();
    var key = fingerprint(data);
    sb.from('saves').upsert(row(data)).then(function (r) {
      inFlight = false;
      if (r.error && /save was reset/.test(r.error.message)) { // an admin deleted this village: start over
        synced = false;
        location.reload();
        return;
      }
      if (r.error) { console.warn('Cloud save failed', r.error.message); return; }
      lastKey = key;
      if (pending && fingerprint(pending) !== lastKey) schedule();
    }, function () { inFlight = false; });
  }

  function schedule() {
    if (pushTimer) return;
    var wait = Math.max(1500, MIN_PUSH_MS - (Date.now() - lastPushAt));
    pushTimer = setTimeout(function () {
      pushTimer = null;
      if (pending && fingerprint(pending) !== lastKey) upload(pending);
    }, wait);
  }

  /* Page is being hidden or closed: send the newest save right now, even if the page unloads. */
  function flush() {
    if (!synced || !pending || !token || !cfg) return;
    if (fingerprint(pending) === lastKey) return;
    clearTimeout(pushTimer); pushTimer = null;
    try {
      fetch(cfg.supabaseUrl + '/rest/v1/saves?on_conflict=user_id', {
        method: 'POST',
        keepalive: true,
        headers: {
          'Content-Type': 'application/json',
          apikey: cfg.supabaseAnonKey,
          Authorization: 'Bearer ' + token,
          Prefer: 'resolution=merge-duplicates,return=minimal'
        },
        body: JSON.stringify(row(pending))
      });
      lastKey = fingerprint(pending);
      lastPushAt = Date.now();
    } catch (e) { /* the regular push will retry next time */ }
  }
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', function () { if (document.hidden) flush(); });

  /* Loading the cloud save can fail (bad signal, app just woke up...). Show the real reason, then retry a few
     times. Until a load succeeds the game stays un-synced, so an empty local village never overwrites the cloud. */
  var pullTries = 0;
  function pullFailed(why) {
    pullTries++;
    console.warn('Cloud load failed:', why);
    show();
    if (pullTries < 4) {
      toast('Could not load your village (' + why + '). Retrying...', 5000);
      setTimeout(pull, 3000 * pullTries);
    } else {
      toast('Could not load your village: ' + why + '. Close and reopen the app to try again.', 20000);
    }
  }

  function pull() {
    if (!sb || !user || synced) return;
    var slow = setTimeout(function () { toast('Still loading your village...', 5000); }, 10000);
    sb.from('saves').select('*').eq('user_id', user.id).maybeSingle()
      .then(function (r) {
        clearTimeout(slow);
        if (r.error) { pullFailed(r.error.message || r.error.code || 'unknown error'); return; } // stay un-synced so we never overwrite it
        var data = r.data;
        synced = true;
        epoch = data && typeof data.epoch === 'number' ? data.epoch : null;
        hasTrophies = !!(data && typeof data.trophies === 'number');
        if (!data || !data.placed || !data.placed.length) {
          window.Game.reset(); // brand-new account: start a fresh world
          pending = window.Game.snapshot();
          upload(pending);
        } else {
          window.Game.load({ gold: data.gold, grains: data.grains, trophies: hasTrophies ? data.trophies : undefined, inv: data.inv, placed: data.placed, savedAt: Date.parse(data.updated_at) || 0 });
          lastKey = fingerprint(window.Game.snapshot()); // what we just loaded is already in the cloud
        }
        show();
      }, function (e) { clearTimeout(slow); pullFailed(String((e && e.message) || e)); });
  }

  function hookGame() {
    synced = false;
    window.Game.setUser(user.id, true); // separate local slot per account (starts empty until the cloud save loads)
    window.Game.onSave = function (data) {
      pending = data;
      if (synced && fingerprint(data) !== lastKey) schedule();
    };
    pull();
  }

  /* Log out. Works even with no signal: the sign-out is local (no server round trip), the saved tokens are
     wiped by hand, and the login page opens after 1.5 s at the latest whatever the server does. */
  logoutBtn.addEventListener('click', function () {
    if (!sb || !user) { toLogin(); return; } // offline play: the button says "Log in"
    flush();
    if (window.DeviceSession) window.DeviceSession.clear();
    var done = false;
    function go() { if (done) return; done = true; toLogin(); }
    try {
      Object.keys(localStorage).forEach(function (k) { if (/^sb-.+-auth-token/.test(k)) localStorage.removeItem(k); });
    } catch (e) { /* storage blocked */ }
    try {
      var p = sb.auth.signOut({ scope: 'local' });
      if (p && p.then) p.then(go, go); else go();
    } catch (e) { go(); }
    setTimeout(go, 1500);
  });

  /* ---------- one active device per account ----------
     login.js stores a fresh session id in user metadata on every login. This device checks
     that id now and then (plus a realtime hint when another login happens) and signs itself
     out if the account was opened somewhere else. No database table is needed. */

  function away(reason) {
    if (kicked) return;
    kicked = true;
    if (sessionTimer) { clearInterval(sessionTimer); sessionTimer = null; }
    if (sessionCh && sb) { try { sb.removeChannel(sessionCh); } catch (e) { /* ignore */ } sessionCh = null; }
    if (window.DeviceSession) window.DeviceSession.clear();
    var go = function () { location.replace('/login.html?reason=' + encodeURIComponent(reason || 'other-device')); };
    try {
      var p = sb && sb.auth.signOut({ scope: 'local' });
      if (p && p.then) p.then(go, go); else go();
    } catch (e) { go(); }
    setTimeout(go, 2000); // do not stay on this page if sign-out hangs
  }

  function meta() { return (user && user.user_metadata) || {}; }

  function claim(id) {
    var data = Object.assign({}, (user && user.user_metadata) || {});
    data.active_session = id;
    data.active_device = window.DeviceSession.deviceId();
    data.active_at = new Date().toISOString();
    return sb.auth.updateUser({ data: data }).then(function (r) {
      if (r.error) return false;
      if (r.data && r.data.user) user = r.data.user;
      return true;
    }, function () { return false; });
  }

  /* Ask the auth server for this account's current login id. */
  function checkDevice() {
    if (kicked || !sb || !user) return Promise.resolve(true);
    return sb.auth.getUser().then(function (r) {
      if (kicked) return false;
      if (r.error) {
        var code = r.error.status || (r.error.cause && r.error.cause.status);
        if (code === 401 || code === 403) { away('session'); return false; }
        return true; // offline: keep playing, try again later
      }
      if (r.data && r.data.user) user = r.data.user;
      var active = meta().active_session;
      if (!mySession) {
        if (active) { away('other-device'); return false; } // stale session without a login id
        return true;
      }
      if (active && active !== mySession) { away('other-device'); return false; }
      return true;
    }, function () { return true; });
  }

  function startDeviceGuard() {
    mySession = window.DeviceSession.current(user.id);
    return checkDevice().then(function (ok) {
      if (!ok) return false;
      if (!mySession) { // first run on this device (or after clearing storage): take the account
        mySession = window.DeviceSession.start(user.id);
        return claim(mySession).then(function () { return true; });
      }
      if (!meta().active_session) return claim(mySession).then(function () { return true; });
      return true;
    }).then(function (ok) {
      if (!ok) return false;
      try { var othersOut = sb.auth.signOut({ scope: 'others' }); if (othersOut && othersOut.catch) othersOut.catch(function () {}); } catch (e) { /* older auth server: ignore */ }
      sessionCh = sb.channel('account:' + user.id);
      sessionCh.on('broadcast', { event: 'session' }, function (msg) {
        var sid = msg && msg.payload && msg.payload.session;
        if (sid && sid !== mySession) checkDevice(); // let the server decide which login won
      }).subscribe(function (status) {
        if (status === 'SUBSCRIBED' && mySession) {
          sessionCh.send({ type: 'broadcast', event: 'session', payload: { session: mySession } });
        }
      });
      sessionTimer = setInterval(function () { if (!document.hidden) checkDevice(); }, 300000); // backup only: the broadcast above is instant
      document.addEventListener('visibilitychange', function () { if (!document.hidden) checkDevice(); });
      window.addEventListener('online', checkDevice);
      return true;
    });
  }

  /* ---------- boot ---------- */

  function getConfig() {
    if (window.__CONFIG__) return Promise.resolve(window.__CONFIG__); // set by /config.js, no extra request
    return fetch('/api/config').then(function (r) { return r.json(); });
  }

  /* On Android the app may be downloading a game update and about to reload this page: do not sign in or open
     the login screen until it is done (see waitForUpdate in session.js). */
  (window.waitForUpdate ? window.waitForUpdate() : Promise.resolve())
    .then(getConfig)
    .then(function (c) {
      cfg = c;
      if (!c.supabaseUrl || !c.supabaseAnonKey) { playLocal('this build has no Supabase settings'); return; }
      if (!window.supabase) { playLocal('the Supabase library did not load'); return; }
      sb = window.supabase.createClient(c.supabaseUrl, c.supabaseAnonKey, {
        auth: { persistSession: true, autoRefreshToken: true, lock: noLock },
        realtime: { params: { eventsPerSecond: 5 } }
      });
      window.SB = sb; // shared client (chat uses the same connection)
      return withTimeout(sb.auth.getSession(), 12000, 'the account server did not answer (check your internet connection)').then(function (r) {
        if (!r.data.session) { toLogin(); return; }
        user = r.data.session.user;
        token = r.data.session.access_token;
        render(); // the game stays hidden behind the gate until this account's save is loaded
        sb.auth.onAuthStateChange(function (event, session) {
          if (session) token = session.access_token;
          if (event === 'SIGNED_OUT' && !kicked) toLogin();
        });
        if (window.GuildTroops) window.GuildTroops.start(sb, user); // guild troop requests and donations
        if (window.Chat) window.Chat.start(sb, user);
        if (window.Guild) window.Guild.start(sb, user); // Guild Hall: create / join a guild
        if (window.Announce) window.Announce.start(sb, user); // global messages from the admin panel
        /* Show the admin-panel link only for admin accounts (see supabase/schema.sql). */
        sb.rpc('is_admin', { uid: user.id }).then(function (r) {
          if (adminLink && !r.error && r.data) adminLink.hidden = false;
        }, function () { /* older database without the admin functions: no link */ });
        /* Battles: ask the database for another player's base in the same rank (see find_opponent in supabase/schema.sql). */
        /* Players with a Protection shield (and admins, supabase/hide_admin.sql) are skipped. Eight tries, then a bot. */
        function findUnshielded(tries) {
          return findAny().then(function (row) {
            if (!row || !row.user_id) return row;
            return sb.rpc('is_shielded', { uid: row.user_id }).then(function (s) {
              if (s.error) { console.warn('Shield check failed (run supabase/shield.sql)', s.error.message); return row; }
              if (!s.data) return row;
              return tries > 1 ? findUnshielded(tries - 1) : null;
            });
          });
        }
        window.Game.findOpponent = function () { return findUnshielded(8); };
        function findAny() {
          var myTrophies = window.Game.getTrophies ? window.Game.getTrophies() : 0;
          if (!hasRankRpc) {
            return sb.rpc('find_opponent').then(function (r2) { return r2.error || !r2.data || !r2.data.length ? null : r2.data[0]; });
          }
          return sb.rpc('find_opponent', { my_trophies: myTrophies }).then(function (r) {
            if (!r.error) return !r.data || !r.data.length ? null : r.data[0];
            hasRankRpc = false;
            return sb.rpc('find_opponent').then(function (r2) { return r2.error || !r2.data || !r2.data.length ? null : r2.data[0]; });
          });
        }
        /* Live raid spectating: subscribe to incoming attacks on this user's channel and emit outbound raid events. */
        var outRaidCh = null, outRaidTarget = null;
        function countSpecs(ch) {
          if (!ch || !ch.presenceState) return 0;
          var st = ch.presenceState(), n = 0;
          Object.keys(st).forEach(function (k) {
            (st[k] || []).forEach(function (p) { if (p && p.spectating) n++; });
          });
          return n;
        }
        var myRaidCh = sb.channel('raid:' + user.id);
        myRaidCh
          .on('broadcast', { event: 'raid' }, function (msg) {
            if (window.Game && window.Game.onIncomingRaid && msg && msg.payload) {
              window.Game.onIncomingRaid(msg.payload);
            }
          })
          .on('presence', { event: 'sync' }, function () {
            if (window.Game && window.Game.onSpectatorCount) window.Game.onSpectatorCount(countSpecs(myRaidCh));
          })
          .subscribe();
        window.Game.myName = displayName;
        window.Game.setSpectating = function (on, raidId) {
          if (!myRaidCh) return;
          if (on) myRaidCh.track({ spectating: raidId || true });
          else myRaidCh.untrack();
        };
        window.Game.emitRaid = function (defenderId, payload) {
          if (!sb || !defenderId) return;
          if (outRaidTarget !== defenderId) {
            if (outRaidCh) { try { sb.removeChannel(outRaidCh); } catch (e) {} }
            outRaidTarget = defenderId;
            outRaidCh = sb.channel('raid:' + defenderId);
            outRaidCh
              .on('presence', { event: 'sync' }, function () {
                if (window.Game && window.Game.onSpectatorCount) window.Game.onSpectatorCount(countSpecs(outRaidCh));
              })
              .subscribe(function (status) {
                if (status === 'SUBSCRIBED') outRaidCh.send({ type: 'broadcast', event: 'raid', payload: payload });
              });
            return;
          }
          if (outRaidCh) outRaidCh.send({ type: 'broadcast', event: 'raid', payload: payload });
        };

        window.Game.recordBattle = function (entry) {
          if (!hasHistoryRpc) return;
          sb.rpc('record_battle', {
            defender_id: entry.defender_id || null,
            defender_name: entry.defender_name || 'Player',
            defender_trophies: entry.defender_trophies || 0,
            attacker_trophies: entry.attacker_trophies || 0,
            is_bot: !!entry.is_bot,
            stars: entry.stars || 0,
            pct: entry.pct || 0,
            gold_looted: entry.gold_looted || 0,
            grains_looted: entry.grains_looted || 0,
            trophy_delta: entry.trophy_delta || 0,
            events: entry.events || [],
            defender_placed: entry.defender_placed || []
          }).then(function (r) { if (r.error) hasHistoryRpc = false; }, function () {});
        };
        window.Game.getBattleHistory = function () {
          if (!hasHistoryRpc) return Promise.resolve(null);
          // The database keeps the newest 5 attacks + 5 defenses; 30 is just "give me all of them".
          return sb.rpc('get_battle_history', { lim: 30 }).then(function (r) {
            if (r.error) { hasHistoryRpc = false; return null; }
            return r.data || [];
          }, function () { return null; });
        };
        startDeviceGuard().then(function (ok) {
          if (!ok) return; // another device is active: away() is sending this one to login
          if (window.Game.ready) hookGame();
          else window.Game.onReady = hookGame;
        });
      });
    })
    .catch(function (e) {
      console.error('Account start-up failed:', e);
      var why = (e && e.message) || String(e);
      if (user) { // signed in, but a later step threw: do not silently switch to the offline village
        show();
        toast('Signed in, but part of the game failed to start (' + why + '). Close and reopen the app.', 15000);
        return;
      }
      playLocal(why);
    });
})();
