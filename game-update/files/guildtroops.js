/* Guild troops: ask your guild for troops, donate your own trained troops, and keep the donated ones
   (up to 10 population, separate from your own army) in your Guild Hall. They come out to defend your
   village when someone attacks it, and you can also deploy them in your own attacks.
   Needs supabase/guild_troops.sql; the database enforces the rules. */
window.GuildTroops = (function () {
  'use strict';

  /* How much donated-troop population my Guild Hall holds: set per level by troopCapacity in game-config.js (10 at level 1, 15 at level 2). */
  function cap() {
    var n = window.Game && window.Game.guildTroopCapacity ? window.Game.guildTroopCapacity() : 10;
    return n > 0 ? n : 10;
  }
  /* The capacity stored on someone else's request (their Guild Hall level, not mine). */
  function capOf(q) { return (q && q.capacity > 0) ? q.capacity : 10; }
  var SETUP = 'Troop requests are not set up yet. Run supabase/guild_troops.sql.';
  var box = document.getElementById('guildTroops');
  var sb = null, me = null, guild = null, sub = null, mine = null;
  var visible = false, busy = false, error = '';
  var reserve = [];   // [{id, unit, donor_name}] donated to me, not used yet
  var used = {};      // reserve ids deployed in battle (the server may not have caught up)
  var requests = [];  // open requests in my guild
  var ask = 0, askReserve = 0;
  var REQUEST_S = 300;      // a request stays open for 5 minutes (the database enforces both)
  var COOLDOWN_S = 300;     // then 5 minutes before the next one
  var timers = [];          // countdown labels on the requests in the chat
  var coolUntil = 0;        // Date.now() time when I may request again (from the server's countdown, so clocks cannot drift)
  var coolBtn = null;       // the Request button while it is counting down

  function h(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function btn(text, cls, onClick) {
    var b = h('button', 'btn small' + (cls ? ' ' + cls : ''), text);
    b.type = 'button';
    b.disabled = busy;
    b.addEventListener('click', onClick);
    return b;
  }
  function msgOf(err) {
    var m = (err && err.message) || 'Something went wrong. Try again.';
    return /does not exist|Could not find/i.test(m) ? SETUP : m;
  }

  function ready() { return reserve.filter(function (t) { return !used[t.id]; }); }
  function counts() {
    var o = {};
    ready().forEach(function (t) { o[t.unit] = (o[t.unit] || 0) + 1; });
    return o;
  }
  function filled() {
    return ready().reduce(function (n, t) { return n + window.Game.troopInfo(t.unit).space; }, 0);
  }

  function loadReserve() {
    if (!sb) return Promise.resolve();
    var n = ++askReserve;
    return Promise.resolve(sb.from('guild_reserve').select('id, unit, donor_name').order('id')).then(function (r) {
      if (n !== askReserve || r.error) return;
      reserve = r.data || [];
      paint();
    }, function () {});
  }

  /* For the Guild Hall window: the donated troops waiting for me, as [{unit, name, space, donor}]. */
  function received() {
    return ready().map(function (t) {
      var info = window.Game.troopInfo(t.unit);
      return { unit: t.unit, name: info.name, space: info.space, donor: t.donor_name || 'A guild member' };
    });
  }

  function mineOpen() { return !!me && requests.some(function (q) { return q.user_id === me.id; }); }

  /* Requests still running from people who are still in the guild. */
  function loadRequests() {
    if (!sb || !guild) return;
    var n = ++ask, gid = guild.id;
    Promise.resolve(sb.rpc('guild_open_requests')).then(function (r) {
      if (n !== ask || !guild || guild.id !== gid) return;
      if (r.error) { error = msgOf(r.error); paint(); return; }
      var had = mineOpen();
      requests = r.data || [];
      requests.forEach(function (q) { q.until = Date.now() + q.seconds_left * 1000; });
      if (had && !mineOpen()) loadCooldown(); // filled or cancelled: the cooldown starts now
      paint();
    }, function () {});
  }

  function secondsLeft(q) { return Math.max(0, Math.ceil((q.until - Date.now()) / 1000)); }

  /* Once a second: count the requests down and take the ones that ran out off the chat. */
  setInterval(function () {
    var had = mineOpen(), n = requests.length;
    requests = requests.filter(function (q) { return secondsLeft(q) > 0; });
    if (requests.length !== n) {
      paint();
      if (had && !mineOpen()) loadCooldown();
      return;
    }
    timers.forEach(function (t) { t.el.textContent = clock(secondsLeft(t.q)); });
  }, 1000);

  function coolLeft() { return Math.max(0, Math.ceil((coolUntil - Date.now()) / 1000)); }
  function clock(s) { return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }

  function loadCooldown() {
    if (!sb) return;
    Promise.resolve(sb.rpc('guild_request_cooldown')).then(function (r) {
      if (!r || r.error || typeof r.data !== 'number') return;
      coolUntil = Date.now() + r.data * 1000;
      paint();
    }, function () {});
  }

  /* Ticks the countdown on the Request button once a second, without rebuilding the panel. */
  setInterval(function () {
    if (!coolBtn || !visible) return;
    var s = coolLeft();
    if (s > 0) coolBtn.textContent = 'Request in ' + clock(s);
    else { coolBtn = null; paint(); }
  }, 1000);

  function refresh() { loadReserve(); loadRequests(); loadCooldown(); }

  /* For the Guild Hall window: the same request state and actions as the Guild chat tab. */
  var onChange = null;
  function status() {
    return {
      asking: !!me && requests.some(function (q) { return q.user_id === me.id; }),
      wait: coolLeft(), full: filled() >= cap(), busy: busy
    };
  }
  function requestTroops() { if (sb && !busy) call('request_guild_troops', { p_capacity: cap() }); }
  function cancelRequest() { if (sb && !busy) call('cancel_guild_request'); }

  /* For an attacker: the troops waiting in another player's Guild Hall, as [{id, unit}]. Never fails. */
  function defendersOf(userId) {
    if (!sb || !userId) return Promise.resolve([]);
    return Promise.resolve(sb.rpc('guild_hall_troops', { target: userId }))
      .then(function (r) { return r && !r.error && Array.isArray(r.data) ? r.data : []; }, function () { return []; });
  }

  /* For an attacker: the defenders that were killed are gone from that player's Guild Hall. */
  function spendDefenders(userId, ids) {
    if (!sb || !userId || !ids || !ids.length) return;
    Promise.resolve(sb.rpc('spend_guild_defenders', { target: userId, troop_ids: ids })).catch(function () {});
  }

  function call(name, args) {
    if (busy) return;
    busy = true; error = ''; paint();
    sb.rpc(name, args).then(function (r) {
      busy = false;
      if (r.error) error = msgOf(r.error);
      else if (name === 'request_guild_troops') coolUntil = Date.now() + (REQUEST_S + COOLDOWN_S) * 1000;
      paint(); refresh();
    }, function () { busy = false; error = 'Could not reach the server. Try again.'; paint(); });
  }

  /* The troop leaves my army first, and comes back if the server says no. */
  function donate(target, unit) {
    if (busy || !window.Game.takeTroop(unit)) return;
    busy = true; error = ''; paint();
    function failed(text) { window.Game.returnTroop(unit); busy = false; error = text; paint(); refresh(); }
    sb.rpc('donate_guild_troop', { target: target, p_unit: unit }).then(function (r) {
      if (r.error) { failed(msgOf(r.error)); return; }
      busy = false;
      window.Game.notify('Donated 1 ' + window.Game.troopInfo(unit).name);
      paint(); refresh();
    }, function () { failed('Could not reach the server. Try again.'); });
  }

  /* Deploy one donated troop of this type. Returns false when there is none. */
  function use(unit) {
    var t = ready().filter(function (x) { return x.unit === unit; })[0];
    if (!t || !sb) return false;
    used[t.id] = true;
    sb.rpc('use_guild_troop', { troop_id: t.id }).then(function (r) {
      if (r.error) delete used[t.id];
      refresh();
    }, function () { delete used[t.id]; });
    paint();
    return true;
  }

  /* ----- troop requests inside the guild chat, and the Donate window ----- */

  var guildLog = document.getElementById('guildLog');
  var guildPane = document.getElementById('guildPane');
  var feed = h('div', 'troop-feed'); // the open requests, kept at the bottom of the guild chat
  var donateEl = document.getElementById('donateModal');
  var donateBody = document.getElementById('donateBody');
  var donateTitle = document.getElementById('donateTitle');
  var donateFor = null; // user id of the request the Donate window is open for

  function paintFeed() {
    if (!guildLog) return;
    feed.innerHTML = '';
    timers = [];
    if (guild) requests.forEach(function (q) {
      var own = !!me && q.user_id === me.id;
      var row = h('div', 'chat-msg troop-ask');
      row.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:6px 0;padding:6px 8px;border-left:3px solid #f2c14e;background:rgba(242,193,78,.12);border-radius:6px;';
      row.appendChild(h('span', 'chat-who', own ? 'You' : q.username));
      row.appendChild(h('span', 'chat-body', (own ? 'are' : 'is') + ' asking for troops (' + q.filled + '/' + capOf(q) + ')'));
      var time = h('small', '', clock(secondsLeft(q)));
      timers.push({ el: time, q: q });
      row.appendChild(time);
      if (own) row.appendChild(btn('Cancel request', '', function () { call('cancel_guild_request'); }));
      else {
        var give = btn(q.filled >= capOf(q) ? 'Full' : 'Donate', 'blue', function () { openDonate(q.user_id); });
        if (q.filled >= capOf(q)) give.disabled = true;
        row.appendChild(give);
      }
      feed.appendChild(row);
    });
    placeFeed();
  }
  /* Keep the requests at the end of the chat log, and keep the chat scrolled down if it was. */
  function placeFeed() {
    if (!guildLog || !feed.children.length || guildLog.lastChild === feed) return;
    var stick = !guildPane || guildPane.scrollTop + guildPane.clientHeight >= guildPane.scrollHeight - 30;
    guildLog.appendChild(feed);
    if (stick && guildPane) guildPane.scrollTop = guildPane.scrollHeight;
  }
  if (guildLog) new MutationObserver(placeFeed).observe(guildLog, { childList: true }); // new chat messages go above the requests

  function openDonate(userId) {
    if (!donateEl) return;
    donateFor = userId;
    donateEl.hidden = false;
    paintDonate();
  }
  function closeDonate() { donateFor = null; if (donateEl) donateEl.hidden = true; }

  /* Every trained troop the player could give, with how much space it takes in the asker's Guild Hall. */
  function paintDonate() {
    if (!donateEl || donateEl.hidden || !donateFor) return;
    var q = requests.filter(function (x) { return x.user_id === donateFor; })[0];
    donateBody.innerHTML = '';
    if (!q) { donateTitle.textContent = 'Donate troops'; donateBody.appendChild(h('p', 'hint', 'This request is closed.')); return; }
    donateTitle.textContent = 'Donate to ' + q.username;
    donateBody.appendChild(h('p', 'hint', q.username + ' has ' + q.filled + ' of ' + capOf(q) + ' spaces filled (' + (capOf(q) - q.filled) + ' left).'));
    var army = window.Game.armyCounts(), units = Object.keys(army);
    var list = h('div', 'guild-list');
    if (!units.length) list.appendChild(h('p', 'hint', 'You have no trained troops yet. Train some first.'));
    units.forEach(function (unit) {
      var info = window.Game.troopInfo(unit), fits = q.filled + info.space <= capOf(q);
      var row = h('div', 'friend-row');
      var label = h('span', '', info.name + ' x' + army[unit]);
      label.appendChild(h('small', '', info.space + ' space each'));
      row.appendChild(label);
      var give = btn(fits ? 'Give 1' : 'No space', 'blue', function () { donate(q.user_id, unit); });
      give.disabled = busy || !fits;
      row.appendChild(give);
      list.appendChild(row);
    });
    donateBody.appendChild(list);
    if (error) donateBody.appendChild(h('div', 'guild-error', error));
  }
  if (donateEl) {
    document.getElementById('donateClose').addEventListener('click', closeDonate);
    donateEl.addEventListener('pointerdown', function (e) { if (e.target === donateEl) closeDonate(); });
    window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !donateEl.hidden) closeDonate(); });
  }

  function paint() {
    if (onChange) onChange(); // the Guild Hall window repaints its own copy of the Request button
    paintFeed();
    paintDonate();
    box.hidden = !visible || !guild;
    if (box.hidden) return;
    box.innerHTML = '';

    var have = counts(), total = filled(), MAX = cap();
    var list = Object.keys(have).map(function (u) { return window.Game.troopInfo(u).name + ' x' + have[u]; });
    var asking = requests.some(function (q) { return q.user_id === me.id; });
    var head = h('div', 'friend-row');
    coolBtn = null;
    head.appendChild(h('span', '', 'Guild troops ' + total + '/' + MAX));
    if (asking) head.appendChild(btn('Cancel request', '', function () { call('cancel_guild_request'); }));
    else {
      var wait = coolLeft();
      var request = btn(total >= MAX ? 'Full' : wait ? 'Request in ' + clock(wait) : 'Request troops', 'primary', function () { call('request_guild_troops', { p_capacity: cap() }); });
      if (total >= MAX || wait) request.disabled = true;
      if (wait && total < MAX) coolBtn = request;
      head.appendChild(request);
    }
    box.appendChild(head);
    if (list.length) box.appendChild(h('div', 'chat-note', list.join(', ') + ' \u2014 waiting in your Guild Hall to defend your village.'));

    if (error) box.appendChild(h('div', 'guild-error', error));
  }

  /* chat.js tells us which guild the player is in, and when the Guild tab is showing. */
  function setGuild(g) {
    if ((guild && guild.id) === (g && g.id)) return;
    if (sub) { sb.removeChannel(sub); sub = null; }
    guild = g; requests = []; error = ''; ask++;
    paint();
    if (!g || !sb) return;
    sub = sb.channel('guild-troops-' + g.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'guild_troop_requests', filter: 'guild_id=eq.' + g.id }, loadRequests)
      .subscribe();
    refresh();
  }

  function setVisible(on) {
    visible = on;
    paint();
    if (on) refresh();
  }

  /* Called by auth.js after login. Donations are watched even while the chat is closed. */
  function start(client, user) {
    if (mine) return;
    sb = client; me = user;
    mine = sb.channel('my-guild-troops-' + me.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'guild_troop_requests', filter: 'user_id=eq.' + me.id }, loadReserve)
      .subscribe();
    loadReserve();
    loadCooldown();
  }

  return { start: start, setGuild: setGuild, setVisible: setVisible, counts: counts, use: use,
    defendersOf: defendersOf, spendDefenders: spendDefenders,
    received: received, filled: filled, reload: loadReserve, get capacity() { return cap(); },
    status: status, request: requestTroops, cancel: cancelRequest, reloadAll: refresh,
    onChange: function (fn) { onChange = fn; } };
})();
