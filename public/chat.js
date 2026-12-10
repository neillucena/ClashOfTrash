/* Global chat (left sidebar) + add-friend button. Needs the Supabase tables from supabase/schema.sql. */
window.Chat = (function () {
  'use strict';

  var MAX_LEN = 300, KEEP = 100, COOLDOWN_MS = 1000;
  var logEl = document.getElementById('chatLog');
  var formEl = document.getElementById('chatForm');
  var inputEl = document.getElementById('chatInput');
  var statusEl = document.getElementById('chatStatus');
  var friendsPane = document.getElementById('friendsPane');
  var tabGlobal = document.getElementById('chatTabGlobal');
  var tabFriends = document.getElementById('chatTabFriends');
  var addBtn = document.getElementById('addFriendBtn');
  var addRow = document.getElementById('addFriendRow');
  var addInput = document.getElementById('addFriendInput');
  var addSend = document.getElementById('addFriendSend');
  var addMsg = document.getElementById('addFriendMsg');
  var reqBadge = document.getElementById('friendBadge');

  var sb = null, me = null, myName = '', seen = {}, lastSend = 0, pollTimer = null;

  function setStatus(t) { statusEl.textContent = t || ''; statusEl.hidden = !t; }
  function say(t, bad) { addMsg.textContent = t || ''; addMsg.className = 'chat-note' + (bad ? ' err' : ''); }

  /* ---------- messages ---------- */

  function addMessage(m) {
    if (!m || seen[m.id]) return;
    seen[m.id] = true;
    var stick = logEl.scrollTop + logEl.clientHeight >= logEl.scrollHeight - 30;
    var row = document.createElement('div');
    row.className = 'chat-msg' + (m.user_id === me.id ? ' mine' : '');
    var who = document.createElement('button');
    who.type = 'button';
    who.className = 'chat-who';
    who.textContent = m.username;
    who.title = m.user_id === me.id ? 'You' : 'Click to add ' + m.username + ' as a friend';
    if (m.user_id !== me.id) who.addEventListener('click', function () { openAdd(m.username); });
    var body = document.createElement('span');
    body.className = 'chat-body';
    body.textContent = ' ' + m.body; // textContent: never HTML
    row.appendChild(who);
    row.appendChild(body);
    logEl.appendChild(row);
    while (logEl.children.length > KEEP) logEl.removeChild(logEl.firstChild);
    if (stick || m.user_id === me.id) logEl.scrollTop = logEl.scrollHeight;
  }

  /* Going offline (closing or reloading the page, logging out, losing the connection) empties this
     player's chat. Older messages are not loaded again; other players keep theirs. */
  function clearChat() {
    logEl.textContent = '';
    seen = {};
  }
  window.addEventListener('offline', function () { clearChat(); setStatus('You are offline.'); });
  window.addEventListener('online', function () { if (sb) setStatus(''); });
  window.addEventListener('pagehide', clearChat); // so the Back button cannot bring old messages back

  /* Show only messages sent from now on. */
  function listen() {
    sb.from('messages').select('id').limit(1).then(function (r) {
      setStatus(r.error ? 'Chat is not set up yet. Run supabase/schema.sql.' : '');
    });
    sb.channel('global-chat')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, function (p) { addMessage(p.new); })
      .subscribe();
  }

  formEl.addEventListener('submit', function (e) {
    e.preventDefault();
    var text = inputEl.value.trim().slice(0, MAX_LEN);
    if (!text || !sb) return;
    if (Date.now() - lastSend < COOLDOWN_MS) return;
    lastSend = Date.now();
    inputEl.value = '';
    sb.from('messages').insert({ user_id: me.id, username: myName, body: text }).select().single()
      .then(function (r) {
        if (r.error) {
          setStatus(/slow down/i.test(r.error.message) ? 'Easy, chief! One message per second.' : 'Could not send: ' + r.error.message);
          inputEl.value = text; return;
        }
        setStatus('');
        addMessage(r.data);
      });
  });

  /* ---------- who is online (Supabase Realtime Presence) ---------- */

  var online = {}; // user id -> true while that player has the game open

  function paintDot(dot) {
    var on = !!online[dot.dataset.user];
    dot.classList.toggle('on', on);
    dot.title = on ? 'Online' : '';
    if (on) { dot.setAttribute('role', 'img'); dot.setAttribute('aria-label', 'Online'); }
    else { dot.removeAttribute('role'); dot.removeAttribute('aria-label'); }
  }
  function paintDots() { Array.prototype.forEach.call(friendsPane.querySelectorAll('.online-dot'), paintDot); }

  /* Announce that this player is here, and keep track of everyone else who is. */
  function watchOnline() {
    var room = sb.channel('online-players', { config: { presence: { key: me.id } } });
    room.on('presence', { event: 'sync' }, function () {
      online = {};
      Object.keys(room.presenceState()).forEach(function (id) { online[id] = true; });
      paintDots();
    }).subscribe(function (status) {
      if (status === 'SUBSCRIBED') room.track({}); // also runs again after a reconnect
    });
  }
  window.addEventListener('offline', function () { online = {}; paintDots(); }); // we can no longer tell

  /* ---------- friends ---------- */

  function tab(which) {
    var friends = which === 'friends';
    tabGlobal.classList.toggle('on', !friends);
    tabFriends.classList.toggle('on', friends);
    logEl.hidden = friends;
    formEl.hidden = friends;
    friendsPane.hidden = !friends;
    if (friends) refreshFriends(); else logEl.scrollTop = logEl.scrollHeight;
  }
  tabGlobal.addEventListener('click', function () { tab('global'); });
  tabFriends.addEventListener('click', function () { tab('friends'); });

  function openAdd(name) {
    addRow.hidden = false;
    if (name) addInput.value = name;
    addInput.focus();
    say('');
  }

  addBtn.addEventListener('click', function () {
    if (addRow.hidden) openAdd(); else addRow.hidden = true;
  });

  function escLike(s) { return s.replace(/[\\%_]/g, '\\$&'); }

  function sendRequest() {
    var name = addInput.value.trim();
    if (!name || !sb) return;
    addSend.disabled = true;
    say('Looking up ' + name + '...');
    sb.from('profiles').select('user_id, username').ilike('username', escLike(name)).maybeSingle()
      .then(function (r) {
        if (r.error || !r.data) { say(r.error ? r.error.message : 'No player named "' + name + '".', true); return null; }
        var them = r.data;
        if (them.user_id === me.id) { say('That is you!', true); return null; }
        return sb.from('friend_requests').select('id, from_user, to_user, status')
          .or('and(from_user.eq.' + me.id + ',to_user.eq.' + them.user_id + '),and(from_user.eq.' + them.user_id + ',to_user.eq.' + me.id + ')')
          .then(function (x) {
            var ex = (x.data || [])[0];
            if (ex && ex.status === 'accepted') { say('You are already friends with ' + them.username + '.', true); return; }
            if (ex && ex.from_user === me.id) { say('Request to ' + them.username + ' already sent.', true); return; }
            if (ex) { // they already asked us: accept it
              return sb.from('friend_requests').update({ status: 'accepted' }).eq('id', ex.id).then(function (u) {
                if (u.error) say(u.error.message, true); else { say('You and ' + them.username + ' are now friends!'); addInput.value = ''; refreshFriends(); }
              });
            }
            return sb.from('friend_requests').insert({ from_user: me.id, to_user: them.user_id }).then(function (i) {
              if (i.error) say(i.error.message, true);
              else { say('Friend request sent to ' + them.username + '.'); addInput.value = ''; }
            });
          });
      })
      .then(function () { addSend.disabled = false; }, function () { addSend.disabled = false; say('Something went wrong.', true); });
  }
  addSend.addEventListener('click', sendRequest);
  addInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') sendRequest(); });

  function nameMap(ids) {
    if (!ids.length) return Promise.resolve({});
    return sb.from('profiles').select('user_id, username').in('user_id', ids).then(function (r) {
      var m = {};
      (r.data || []).forEach(function (p) { m[p.user_id] = p.username; });
      return m;
    });
  }

  function mkBtn(text, cls, fn) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'btn small ' + cls; b.textContent = text;
    b.addEventListener('click', fn);
    return b;
  }

  function viewBase(id, name, btn) {
    btn.disabled = true;
    sb.rpc('view_friend_base', { friend: id }).then(function (r) {
      btn.disabled = false;
      if (r.error) {
        window.Game.notify(/view_friend_base/.test(r.error.message)
          ? 'Viewing is not set up yet. Run supabase/schema.sql.' : 'Could not open that base. Try again.');
        return;
      }
      var row = r.data && r.data[0];
      if (!row) { window.Game.notify(name + '\u2019s base is not available'); return; }
      window.Game.visit(name, row.placed);
    }, function () { btn.disabled = false; window.Game.notify('Could not open that base. Try again.'); });
  }

  function refreshFriends() {
    if (!sb) return;
    sb.from('friend_requests').select('id, from_user, to_user, status').then(function (r) {
      if (r.error) { friendsPane.textContent = 'Friends are not set up yet. Run supabase/schema.sql.'; return; }
      var rows = r.data || [];
      var incoming = rows.filter(function (x) { return x.status === 'pending' && x.to_user === me.id; });
      var friends = rows.filter(function (x) { return x.status === 'accepted'; });
      var sent = rows.filter(function (x) { return x.status === 'pending' && x.from_user === me.id; });
      reqBadge.textContent = incoming.length;
      reqBadge.hidden = !incoming.length;
      var ids = {};
      rows.forEach(function (x) { ids[x.from_user === me.id ? x.to_user : x.from_user] = 1; });
      nameMap(Object.keys(ids)).then(function (names) {
        friendsPane.innerHTML = '';
        function section(title, list, build) {
          var h = document.createElement('div'); h.className = 'chat-h'; h.textContent = title + ' (' + list.length + ')';
          friendsPane.appendChild(h);
          list.forEach(function (x) {
            var other = x.from_user === me.id ? x.to_user : x.from_user;
            var row = document.createElement('div'); row.className = 'friend-row';
            var n = document.createElement('span'); n.textContent = names[other] || 'Player';
            row.appendChild(n);
            build(row, x);
            friendsPane.appendChild(row);
          });
        }
        if (incoming.length) section('Requests', incoming, function (row, x) {
          row.appendChild(mkBtn('Accept', 'primary', function () {
            sb.from('friend_requests').update({ status: 'accepted' }).eq('id', x.id).then(refreshFriends);
          }));
          row.appendChild(mkBtn('Decline', '', function () { sb.from('friend_requests').delete().eq('id', x.id).then(refreshFriends); }));
        });
        section('Friends', friends, function (row, x) {
          var dot = document.createElement('i');
          dot.className = 'online-dot';
          dot.dataset.user = x.from_user === me.id ? x.to_user : x.from_user;
          paintDot(dot);
          row.insertBefore(dot, row.firstChild);
          var view = mkBtn('View', 'blue', function () { viewBase(dot.dataset.user, names[dot.dataset.user] || 'Player', view); });
          row.appendChild(view);
          row.appendChild(mkBtn('Remove', '', function () {
            if (confirm('Remove this friend?')) sb.from('friend_requests').delete().eq('id', x.id).then(refreshFriends);
          }));
        });
        if (sent.length) section('Sent', sent, function (row, x) {
          row.appendChild(mkBtn('Cancel', '', function () { sb.from('friend_requests').delete().eq('id', x.id).then(refreshFriends); }));
        });
        if (!friends.length && !incoming.length && !sent.length) {
          var e = document.createElement('div'); e.className = 'chat-note';
          e.textContent = 'No friends yet. Click a name in the chat or use Add Friend below.';
          friendsPane.appendChild(e);
        }
      });
    });
  }

  /* ---------- start (called by auth.js after login) ---------- */

  function start(client, user) {
    if (sb) return;
    sb = client; me = user;
    myName = (user.user_metadata && user.user_metadata.username) || (user.email || 'player').split('@')[0];
    myName = myName.slice(0, 32);
    inputEl.disabled = false; addBtn.disabled = false;
    inputEl.placeholder = 'Message all chiefs…';
    sb.from('profiles').upsert({ user_id: me.id, username: myName }, { onConflict: 'user_id' }).then(function () {});
    listen();
    watchOnline();
    refreshFriends();
    /* Friend requests arrive live through Realtime; a slow poll is only a safety net. */
    var frTimer = null;
    function soonRefresh() { clearTimeout(frTimer); frTimer = setTimeout(refreshFriends, 400); }
    sb.channel('friend-requests-' + me.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'friend_requests', filter: 'to_user=eq.' + me.id }, soonRefresh)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'friend_requests', filter: 'from_user=eq.' + me.id }, soonRefresh)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'friend_requests' }, soonRefresh)
      .subscribe();
    pollTimer = setInterval(function () { if (!document.hidden) refreshFriends(); }, 300000);
  }

  setStatus('Log in to chat with other chiefs.');
  return { start: start };
})();
