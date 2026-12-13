/* Admin panel: watch players, hand out gold/grains and post global announcements.

   Everything goes through the SECURITY DEFINER functions in supabase/schema.sql, called with the
   admin's own Supabase login — no service key ever reaches the browser. Each function checks
   public.is_admin(auth.uid()) on the database side. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };

  var gateWrap = $('gateWrap'), gateMsg = $('gateMsg'), gateSpinner = $('gateSpinner'), gateActions = $('gateActions');
  var app = $('app'), whoEl = $('who'), logoutBtn = $('logout');
  var statPlayers = $('statPlayers'), statGold = $('statGold'), statGrains = $('statGrains'), statBuildings = $('statBuildings');
  var searchEl = $('search'), refreshBtn = $('refresh'), rowsEl = $('playerRows'), playerCount = $('playerCount'), emptyEl = $('empty');
  var pickHint = $('pickHint'), giveForm = $('giveForm'), pickedName = $('pickedName');
  var pickedGold = $('pickedGold'), pickedGrains = $('pickedGrains');
  var giveGold = $('giveGold'), giveGrains = $('giveGrains'), giveBtn = $('giveBtn'), giveWho = $('giveWho'), clearPick = $('clearPick');
  var announceText = $('announceText'), announceCount = $('announceCount'), sendAnnounce = $('sendAnnounce');
  var recentEl = $('recentAnnouncements'), noAnnouncements = $('noAnnouncements');

  var sb = null, me = null;
  var players = [], selected = null;
  var query = '', loadSeq = 0, searchTimer = null, refreshTimer = null, toastTimer = null;
  var started = false;

  /* ---------- helpers ---------- */

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function fmt(n) {
    var v = Number(n) || 0;
    return v.toLocaleString();
  }

  function when(ts) {
    var ms = Date.now() - Date.parse(ts);
    if (!isFinite(ms) || ms < 0) return { text: 'just now', stale: false };
    var s = Math.floor(ms / 1000);
    if (s < 60) return { text: s < 5 ? 'just now' : s + 's ago', stale: false };
    var m = Math.floor(s / 60);
    if (m < 60) return { text: m + 'm ago', stale: m >= 10 };
    var h = Math.floor(m / 60);
    if (h < 24) return { text: h + 'h ago', stale: true };
    return { text: Math.floor(h / 24) + 'd ago', stale: true };
  }

  function toast(text, bad) {
    var el = $('adminToast');
    el.textContent = text;
    el.className = bad ? 'err show' : 'show';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = ''; }, 3000);
  }

  /* ---------- gate (loading / sign-in / not allowed) ---------- */

  function gate(html, actions, opts) {
    opts = opts || {};
    gateWrap.hidden = false;
    gateSpinner.hidden = !opts.spinner;
    gateMsg.innerHTML = html;
    gateActions.textContent = '';
    (actions || []).forEach(function (a) {
      var el;
      if (a.href) {
        el = document.createElement('a');
        el.href = a.href;
      } else {
        el = document.createElement('button');
        el.type = 'button';
        el.addEventListener('click', a.onClick || function () { location.reload(); });
      }
      el.className = 'btn small ' + (a.cls || 'blue');
      el.textContent = a.label;
      gateActions.appendChild(el);
    });
  }

  function signOut() {
    if (!sb) { location.replace('/login.html'); return; }
    sb.auth.signOut().then(function () { location.replace('/login.html'); });
  }

  /* ---------- players ---------- */

  function updateStats() {
    var gold = 0, grains = 0, buildings = 0;
    players.forEach(function (p) { gold += p.gold || 0; grains += p.grains || 0; buildings += p.buildings || 0; });
    statPlayers.textContent = fmt(players.length);
    statGold.textContent = fmt(gold);
    statGrains.textContent = fmt(grains);
    statBuildings.textContent = fmt(buildings);
  }

  /* Level from XP. Keep in step with xpNeeded() in game.js. */
  function levelFor(xp) {
    var level = 1, left = Math.floor(Number(xp) || 0);
    while (left >= 100 + (level - 1) * 50) { left -= 100 + (level - 1) * 50; level++; }
    return level;
  }

  function showDetails() {
    var s = selected.stats, el = $('pickedDetails');
    if (!s) { el.textContent = ''; return; }
    var units = Object.keys(s.unit_levels || {}).map(function (t) { return t + ' lvl ' + s.unit_levels[t]; });
    var shield = Number(s.shield_until) > Date.now() ? 'until ' + new Date(Number(s.shield_until)).toLocaleString() : 'none';
    el.textContent = 'Level ' + levelFor(s.xp) + ' (' + fmt(s.xp) + ' XP), ' + fmt(s.trophies) + ' trophies, Town Hall ' + s.town_hall +
      '. Upgraded troops: ' + (units.join(', ') || 'none') + '. Shield: ' + shield + '.';
  }

  function syncGiveNumbers() {
    if (!selected) return;
    showDetails();
    pickedGold.textContent = fmt(selected.gold);
    pickedGrains.textContent = fmt(selected.grains);
  }

  function renderPlayers() {
    rowsEl.textContent = '';
    playerCount.textContent = players.length ? players.length + ' shown' : '';
    emptyEl.hidden = !!players.length;

    players.forEach(function (p) {
      var tr = document.createElement('tr');
      tr.dataset.id = p.user_id;
      tr.title = p.user_id;
      if (selected && selected.user_id === p.user_id) tr.className = 'sel';

      var name = document.createElement('td');
      name.className = 'name';
      name.textContent = p.username || 'Player';
      tr.appendChild(name);

      var s = p.stats;
      [s ? levelFor(s.xp) : null, s ? s.trophies : null, s ? s.town_hall : null, p.gold, p.grains, p.buildings, p.army].forEach(function (v) {
        var td = document.createElement('td');
        td.className = 'num';
        td.textContent = v == null ? '-' : fmt(v);
        tr.appendChild(td);
      });

      var seen = when(p.updated_at);
      var td = document.createElement('td');
      td.textContent = seen.text;
      if (seen.stale) td.className = 'stale';
      td.title = p.updated_at ? new Date(p.updated_at).toLocaleString() : '';
      tr.appendChild(td);

      tr.addEventListener('click', function () { selectPlayer(p); });
      rowsEl.appendChild(tr);
    });
  }

  function selectPlayer(p) {
    selected = p;
    pickHint.hidden = true;
    giveForm.hidden = false;
    pickedName.textContent = p.username || 'Player';
    giveWho.textContent = p.username || 'player';
    syncGiveNumbers();
    renderPlayers();
  }

  function dropSelection() {
    selected = null;
    pickHint.hidden = false;
    giveForm.hidden = true;
    giveGold.value = '';
    giveGrains.value = '';
    renderPlayers();
  }

  function loadPlayers() {
    var seq = ++loadSeq;
    sb.rpc('admin_list_players', { search: query }).then(function (r) {
      if (seq !== loadSeq) return;
      if (r.error) { toast('Could not load players: ' + r.error.message, true); return; }
      var list = r.data || [];
      sb.rpc('admin_player_stats', { ids: list.map(function (p) { return p.user_id; }) }).then(function (st) {
        if (seq !== loadSeq) return;
        if (st.error) toast('Levels not loaded. Run supabase/admin_player_stats.sql. ' + st.error.message, true);
        var byUser = {};
        (st.data || []).forEach(function (s) { byUser[s.user_id] = s; });
        list.forEach(function (p) { p.stats = byUser[p.user_id]; });
        players = list;
        if (selected) {
          var fresh = players.filter(function (p) { return p.user_id === selected.user_id; })[0];
          if (fresh) { selected = fresh; syncGiveNumbers(); }
        }
        renderPlayers();
        updateStats();
      });
    });
  }

  function give() {
    if (!selected) { toast('Pick a player first.', true); return; }
    var g = Math.round(Number(giveGold.value) || 0);
    var gr = Math.round(Number(giveGrains.value) || 0);
    if (!g && !gr) { toast('Enter gold or grains to give.', true); return; }

    var name = selected.username || 'player';
    giveBtn.disabled = true;
    sb.rpc('admin_grant', { target: selected.user_id, add_gold: g, add_grains: gr }).then(function (r) {
      giveBtn.disabled = false;
      if (r.error) { toast(r.error.message, true); return; }
      var row = r.data && r.data[0];
      if (row) {
        selected.gold = row.gold;
        selected.grains = row.grains;
        selected.updated_at = row.updated_at;
        var inList = players.filter(function (p) { return p.user_id === selected.user_id; })[0];
        if (inList) {
          inList.gold = row.gold;
          inList.grains = row.grains;
          inList.updated_at = row.updated_at;
        }
        renderPlayers();
        updateStats();
        syncGiveNumbers();
      }
      giveGold.value = '';
      giveGrains.value = '';
      toast('Updated ' + name + ': ' + fmt(selected.gold) + ' gold, ' + fmt(selected.grains) + ' grains.');
    });
  }

  function resetPlayer() {
    if (!selected) { toast('Pick a player first.', true); return; }
    var target = selected.user_id, name = selected.username || 'Player';
    if (!window.confirm('Delete all game data of "' + name + '"?\n\nTheir village, gold, grains, troops, XP and level, trophies, upgrades, shield, battle history and guild troops will be gone. This cannot be undone.')) return;
    var btn = $('resetBtn');
    btn.disabled = true;
    sb.rpc('admin_reset_player', { target: target }).then(function (r) {
      btn.disabled = false;
      if (r.error) {
        toast(/admin_reset_player/.test(r.error.message) ? 'Run supabase/schema.sql first, then try again.' : r.error.message, true);
        return;
      }
      toast('Deleted the game data of ' + name + '.');
      loadPlayers();
    });
  }

  function deleteAccount() {
    if (!selected) { toast('Pick a player first.', true); return; }
    var target = selected.user_id, name = selected.username || 'Player';
    if (!window.confirm('PERMANENTLY DELETE the account "' + name + '"?\n\nTheir login, profile, village, gold, grains, troops and friends will be erased forever. This cannot be undone.')) return;
    var btn = $('deleteAccountBtn');
    btn.disabled = true;
    sb.rpc('admin_delete_account', { target: target }).then(function (r) {
      btn.disabled = false;
      if (r.error) {
        toast(/admin_delete_account/.test(r.error.message) ? 'Run supabase/schema.sql first, then try again.' : r.error.message, true);
        return;
      }
      toast('Deleted account ' + name + '.');
      pickPlayer(null);
      loadPlayers();
    });
  }

  /* ---------- announcements ---------- */

  function updateAnnounceCount() {
    announceCount.textContent = announceText.value.length + ' / 500';
  }

  function loadAnnouncements() {
    sb.from('announcements').select('id, username, body, created_at').order('created_at', { ascending: false }).limit(100)
      .then(function (r) {
        recentEl.textContent = '';
        if (r.error) {
          noAnnouncements.hidden = false;
          noAnnouncements.textContent = 'Announcements are not set up yet. Run supabase/schema.sql.';
          return;
        }
        var list = r.data || [];
        noAnnouncements.hidden = !!list.length;
        noAnnouncements.textContent = 'Nothing announced yet.';
        list.forEach(function (a) {
          var li = document.createElement('li');
          var meta = document.createElement('div');
          meta.className = 'meta';
          var who = document.createElement('b');
          who.textContent = a.username || 'Admin';
          var time = document.createElement('span');
          time.textContent = when(a.created_at).text;
          time.title = a.created_at ? new Date(a.created_at).toLocaleString() : '';
          meta.appendChild(who);
          meta.appendChild(time);
          var del = document.createElement('button');
          del.type = 'button';
          del.className = 'btn small danger del';
          del.textContent = 'Delete';
          del.addEventListener('click', function () { deleteAnnouncement(a, del); });
          meta.appendChild(del);
          var body = document.createElement('div');
          body.className = 'body';
          body.textContent = a.body;
          li.appendChild(meta);
          li.appendChild(body);
          recentEl.appendChild(li);
        });
      });
  }

  function deleteAnnouncement(a, btn) {
    var preview = a.body.length > 80 ? a.body.slice(0, 80) + '...' : a.body;
    if (!window.confirm('Delete this announcement?\n\n"' + preview + '"')) return;
    btn.disabled = true;
    sb.rpc('admin_delete_announcement', { announcement_id: a.id }).then(function (r) {
      if (r.error) {
        btn.disabled = false;
        toast(/admin_delete_announcement/.test(r.error.message) ? 'Run supabase/delete_announcement.sql first, then try again.' : r.error.message, true);
        return;
      }
      toast('Announcement deleted.');
      loadAnnouncements();
    });
  }

  function announce() {
    var text = announceText.value.trim();
    if (!text) { toast('Write a message first.', true); announceText.focus(); return; }
    sendAnnounce.disabled = true;
    sb.rpc('admin_announce', { message: text }).then(function (r) {
      sendAnnounce.disabled = false;
      if (r.error) { toast(r.error.message, true); return; }
      announceText.value = '';
      updateAnnounceCount();
      toast('Announcement sent to every online player.');
      loadAnnouncements();
    });
  }

  /* ---------- start ---------- */

  function bindEvents() {
    searchEl.addEventListener('input', function () {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        query = searchEl.value.trim();
        loadPlayers();
      }, 250);
    });
    refreshBtn.addEventListener('click', loadPlayers);
    clearPick.addEventListener('click', dropSelection);
    giveGold.addEventListener('keydown', function (e) { if (e.key === 'Enter') giveGrains.focus(); });
    giveGrains.addEventListener('keydown', function (e) { if (e.key === 'Enter') give(); });
    giveBtn.addEventListener('click', give);
    $('resetBtn').addEventListener('click', resetPlayer);
    $('deleteAccountBtn').addEventListener('click', deleteAccount);
    Array.prototype.forEach.call(document.querySelectorAll('.give-quick [data-gold], .give-quick [data-grains]'), function (b) {
      b.addEventListener('click', function () {
        if (b.dataset.gold) giveGold.value = (Number(giveGold.value) || 0) + Number(b.dataset.gold);
        if (b.dataset.grains) giveGrains.value = (Number(giveGrains.value) || 0) + Number(b.dataset.grains);
      });
    });
    announceText.addEventListener('input', updateAnnounceCount);
    sendAnnounce.addEventListener('click', announce);
    logoutBtn.addEventListener('click', signOut);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) loadPlayers(); });
    refreshTimer = setInterval(function () { if (!document.hidden) loadPlayers(); }, 20000);
  }

  function start() {
    gateWrap.hidden = true;
    app.hidden = false;
    whoEl.hidden = false;
    logoutBtn.hidden = false;
    whoEl.textContent = (me.user_metadata && me.user_metadata.username) || me.email || 'Admin';
    whoEl.title = me.email || '';
    if (started) return;
    started = true;
    bindEvents();
    updateAnnounceCount();
    loadPlayers();
    loadAnnouncements();
  }

  /* ---------- boot ---------- */

  function checkAdmin() {
    sb.rpc('is_admin', { uid: me.id }).then(function (r) {
      if (r.error) {
        gate('The admin functions are missing from the database. Run <b>supabase/schema.sql</b> in the Supabase SQL editor, then reload this page.' +
          '<br><small>' + escapeHtml(r.error.message) + '</small>',
          [{ label: 'Back to game', href: '/', cls: 'blue' }, { label: 'Try again', onClick: function () { location.reload(); }, cls: '' }]);
        return;
      }
      if (!r.data) {
        gate('You are signed in as <b>' + escapeHtml(me.email || me.id) + '</b>, but this account is not an admin yet.' +
          '<br>Run this once in the Supabase SQL editor to make it one:' +
          '<code>insert into public.admins (user_id) values (\'' + escapeHtml(me.id) + '\') on conflict do nothing;</code>',
          [{ label: 'Back to game', href: '/', cls: 'blue' }, { label: 'Log out', onClick: signOut, cls: 'danger' }]);
        return;
      }
      start();
    });
  }

  function boot() {
    var cfgPromise = window.__CONFIG__ ? Promise.resolve(window.__CONFIG__) : fetch('/api/config').then(function (r) { return r.json(); });
    cfgPromise.then(function (c) {
      if (!c.supabaseUrl || !c.supabaseAnonKey || !window.supabase) {
        gate('Accounts are not set up on this server, so there are no players to manage.<br>' +
          'Start the server with <b>SUPABASE_URL</b> and <b>SUPABASE_ANON_KEY</b> to use the admin panel.',
          [{ label: 'Back to game', href: '/', cls: 'blue' }]);
        return;
      }
      sb = window.supabase.createClient(c.supabaseUrl, c.supabaseAnonKey, {
        auth: { persistSession: true, autoRefreshToken: true }
      });
      sb.auth.getSession().then(function (r) {
        if (!r.data.session) {
          gate('Log in with an admin account to open the panel.',
            [{ label: 'Log in', href: '/login.html?next=/admin.html', cls: 'primary' }, { label: 'Back to game', href: '/', cls: 'blue' }]);
          return;
        }
        me = r.data.session.user;
        sb.auth.onAuthStateChange(function (event) { if (event === 'SIGNED_OUT') location.replace('/login.html'); });
        checkAdmin();
      }, function () {
        gate('Could not reach the account server.', [{ label: 'Try again', onClick: function () { location.reload(); } }]);
      });
    }).catch(function () {
      gate('Could not reach the server.', [{ label: 'Try again', onClick: function () { location.reload(); } }]);
    });
  }

  boot();
})();
