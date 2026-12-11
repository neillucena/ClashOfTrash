/* Guild troops: ask your guild for troops, donate your own trained troops, and keep the donated ones
   (up to 10 population, separate from your own army) in your Guild Hall. They come out to defend your
   village when someone attacks it, and you can also deploy them in your own attacks.
   Needs supabase/guild_troops.sql; the database enforces the rules. */
window.GuildTroops = (function () {
  'use strict';

  var MAX = 10;
  var SETUP = 'Troop requests are not set up yet. Run supabase/guild_troops.sql.';
  var box = document.getElementById('guildTroops');
  var sb = null, me = null, guild = null, sub = null, mine = null;
  var visible = false, busy = false, error = '';
  var reserve = [];   // [{id, unit, donor_name}] donated to me, not used yet
  var used = {};      // reserve ids deployed in battle (the server may not have caught up)
  var requests = [];  // open requests in my guild
  var ask = 0, askReserve = 0;
  var COOLDOWN_S = 300;     // 5 minutes between troop requests (the database enforces it too)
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

  /* Open requests from people who are still in the guild. */
  function loadRequests() {
    if (!sb || !guild) return;
    var n = ++ask, gid = guild.id;
    Promise.all([
      sb.from('guild_troop_requests').select('user_id, username, filled').eq('guild_id', String(gid)).eq('open', true).order('updated_at'),
      sb.rpc('my_guild')
    ]).then(function (res) {
      if (n !== ask || !guild || guild.id !== gid) return;
      if (res[0].error) { error = msgOf(res[0].error); paint(); return; }
      var members = {};
      (res[1].data || []).forEach(function (m) { members[m.user_id] = true; });
      requests = (res[0].data || []).filter(function (q) { return members[q.user_id]; });
      paint();
    });
  }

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
      else if (name === 'request_guild_troops') coolUntil = Date.now() + COOLDOWN_S * 1000;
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

  function paint() {
    box.hidden = !visible || !guild;
    if (box.hidden) return;
    box.innerHTML = '';

    var have = counts(), total = filled();
    var list = Object.keys(have).map(function (u) { return window.Game.troopInfo(u).name + ' x' + have[u]; });
    var asking = requests.some(function (q) { return q.user_id === me.id; });
    var head = h('div', 'friend-row');
    coolBtn = null;
    head.appendChild(h('span', '', 'Guild troops ' + total + '/' + MAX));
    if (asking) head.appendChild(btn('Cancel request', '', function () { call('cancel_guild_request'); }));
    else {
      var wait = coolLeft();
      var request = btn(total >= MAX ? 'Full' : wait ? 'Request in ' + clock(wait) : 'Request troops', 'primary', function () { call('request_guild_troops'); });
      if (total >= MAX || wait) request.disabled = true;
      if (wait && total < MAX) coolBtn = request;
      head.appendChild(request);
    }
    box.appendChild(head);
    if (list.length) box.appendChild(h('div', 'chat-note', list.join(', ') + ' \u2014 waiting in your Guild Hall to defend your village.'));

    var army = window.Game.armyCounts();
    requests.forEach(function (q) {
      var own = q.user_id === me.id;
      var card = h('div', 'troop-request');
      card.appendChild(h('div', '', (own ? 'You are' : q.username + ' is') + ' asking for troops (' + q.filled + '/' + MAX + ')'));
      if (!own) {
        var row = h('div', 'troop-give');
        Object.keys(army).forEach(function (unit) {
          var info = window.Game.troopInfo(unit);
          if (q.filled + info.space > MAX) return;
          row.appendChild(btn('Give ' + info.name + ' (' + info.space + ') x' + army[unit], 'blue', function () { donate(q.user_id, unit); }));
        });
        if (!row.children.length) row.appendChild(h('span', 'chat-note', Object.keys(army).length ? 'Your troops are too big for the space left.' : 'Train troops to donate.'));
        card.appendChild(row);
      }
      box.appendChild(card);
    });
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
    received: received, filled: filled, reload: loadReserve, capacity: MAX };
})();
