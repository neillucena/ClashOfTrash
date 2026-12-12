/* Guild Hall panel: create or join a guild, see members, leave.
   Opened by game.js when the player taps their repaired Guild Hall. Needs the guild tables and
   functions from supabase/schema.sql; the database checks the Guild Hall and every rule again. */
window.Guild = (function () {
  'use strict';

  var sb = null, me = null;
  var modal = document.getElementById('guild');
  var body = document.getElementById('guildBody');
  var busy = false;
  var reqTimer = null; // ticks the Request countdown while the window is open

  function h(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function btn(text, cls, onClick) {
    var b = h('button', 'btn small' + (cls ? ' ' + cls : ''), text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }
  function msgOf(err) {
    var m = (err && err.message) || 'Something went wrong. Try again.';
    return /function .* does not exist|relation .* does not exist|Could not find the function/i.test(m)
      ? 'Guilds are not set up yet. Run supabase/schema.sql.' : m;
  }
  function show(nodes) {
    body.innerHTML = '';
    nodes.forEach(function (n) { if (n) body.appendChild(n); });
  }

  function refresh() {
    if (!sb || !me) { show([h('p', 'hint', 'Guilds need an online account. Log in to create or join one.')]); return; }
    show([h('p', 'hint', 'Loading\u2026')]);
    sb.rpc('my_guild').then(function (r) {
      if (r.error) { show([h('p', 'guild-error', msgOf(r.error))]); return; }
      if (r.data && r.data.length) showMine(r.data); else showJoin();
    }, function () { show([h('p', 'guild-error', 'Could not reach the server. Try again.')]); });
  }

  /* ----- already in a guild ----- */
  function showMine(rows) {
    var list = h('div', 'guild-list');
    rows.forEach(function (m) {
      var row = h('div', 'friend-row');
      var name = h('span', '', m.username);
      if (m.role === 'leader') name.appendChild(h('small', '', 'Leader'));
      if (m.user_id === me.id) name.appendChild(h('small', '', 'You'));
      row.appendChild(name);
      list.appendChild(row);
    });
    var err = h('div', 'guild-error');
    var leave = btn('Leave guild', '', function () {
      if (busy || !confirm('Leave ' + rows[0].guild_name + '?')) return;
      run(sb.rpc('leave_guild'), err, refresh);
    });

    /* Troops that guild mates donated to me: they wait in the Guild Hall to defend the village or join my attacks. */
    var GT = window.GuildTroops;
    var troopsTitle = h('h3', '', 'Troops received');
    var troopsList = h('div', 'guild-list');
    var reqBtn = btn('Request troops', 'primary', function () {
      if (!GT || !GT.status) return;
      if (GT.status().asking) GT.cancel(); else GT.request();
    });
    function mmss(s) { return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
    function paintReq() {
      if (!GT || !GT.status) { reqBtn.hidden = true; return; }
      var s = GT.status();
      reqBtn.textContent = s.asking ? 'Cancel request' : s.full ? 'Full' : s.wait > 0 ? 'Request in ' + mmss(s.wait) : 'Request troops';
      reqBtn.disabled = s.busy || (!s.asking && (s.full || s.wait > 0));
    }
    function paintTroops() {
      paintReq();
      var got = GT && GT.received ? GT.received() : [];
      troopsTitle.textContent = 'Troops received (' + (GT && GT.filled ? GT.filled() : 0) + '/' + (GT ? GT.capacity : 10) + ')';
      troopsList.innerHTML = '';
      if (!got.length) {
        troopsList.appendChild(h('p', 'hint', 'No donated troops yet. Ask your guild for troops in the Guild chat tab.'));
        return;
      }
      var groups = {}, order = [];
      got.forEach(function (t) { // one row per donor and troop type
        var key = t.donor + '|' + t.unit;
        if (!groups[key]) { groups[key] = { name: t.name, donor: t.donor, n: 0 }; order.push(key); }
        groups[key].n++;
      });
      order.forEach(function (key) {
        var g = groups[key];
        var row = h('div', 'friend-row');
        var label = h('span', '', g.name + ' x' + g.n);
        label.appendChild(h('small', '', 'from ' + g.donor));
        row.appendChild(label);
        troopsList.appendChild(row);
      });
    }
    paintTroops();
    if (GT && GT.onChange) GT.onChange(function () { if (!modal.hidden) paintTroops(); }); // follows requests, donations and the countdown
    if (GT && GT.reloadAll) GT.reloadAll(); // fetch the latest donations, requests and cooldown
    clearInterval(reqTimer);
    reqTimer = setInterval(function () { if (modal.hidden) clearInterval(reqTimer); else paintReq(); }, 1000);

    /* "Upgrade to lvl N": opens the upgrade popup (cost, time, what you get) for the Guild Hall. */
    var up = window.Game && window.Game.hallUpgrade ? window.Game.hallUpgrade('guild') : null;
    var upBtn = up ? btn(up.text, 'blue', function () { close(); up.open(); }) : null;

    show([h('h3', '', rows[0].guild_name), h('p', 'hint', rows.length + ' / 30 members'), upBtn, list, troopsTitle, reqBtn, troopsList, err, leave]);
  }

  /* ----- not in a guild: create one or pick one to join ----- */
  function showJoin() {
    var err = h('div', 'guild-error');

    var nameIn = h('input', 'field');
    nameIn.maxLength = 24; nameIn.placeholder = 'Guild name (3 to 24 characters)';
    var create = btn('Create', 'primary', function () {
      var n = nameIn.value.trim();
      if (n.length < 3) { err.textContent = 'Guild names are 3 to 24 characters'; return; }
      run(sb.rpc('create_guild', { guild_name: n }), err, refresh);
    });
    nameIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') create.click(); });
    var createRow = h('div', 'market-row'); createRow.appendChild(nameIn); createRow.appendChild(create);

    var searchIn = h('input', 'field');
    searchIn.maxLength = 24; searchIn.placeholder = 'Search guilds';
    var list = h('div', 'guild-list');
    var timer = null;
    searchIn.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(load, 300); });

    function load() {
      list.innerHTML = '';
      list.appendChild(h('p', 'hint', 'Loading\u2026'));
      sb.rpc('list_guilds', { search: searchIn.value.trim() }).then(function (r) {
        list.innerHTML = '';
        if (r.error) { list.appendChild(h('p', 'guild-error', msgOf(r.error))); return; }
        if (!r.data || !r.data.length) { list.appendChild(h('p', 'hint', searchIn.value.trim() ? 'No guild with that name.' : 'No guilds yet. Be the first to create one!')); return; }
        r.data.forEach(function (g) {
          var row = h('div', 'friend-row');
          var name = h('span', '', g.name);
          name.appendChild(h('small', '', g.members + '/30 \u00b7 ' + g.leader_name));
          row.appendChild(name);
          var join = btn(g.members >= 30 ? 'Full' : 'Join', 'primary', function () { run(sb.rpc('join_guild', { gid: g.id }), err, refresh); });
          join.disabled = g.members >= 30;
          row.appendChild(join);
          list.appendChild(row);
        });
      });
    }

    var up = window.Game && window.Game.hallUpgrade ? window.Game.hallUpgrade('guild') : null;
    var upBtn = up ? btn(up.text, 'blue', function () { close(); up.open(); }) : null;

    show([upBtn, h('h3', '', 'Create a guild'), createRow, h('h3', '', 'Join a guild'), searchIn, list, err]);
    load();
  }

  function run(promise, errEl, then) {
    if (busy) return;
    busy = true;
    errEl.textContent = '';
    promise.then(function (r) {
      busy = false;
      if (r.error) { errEl.textContent = msgOf(r.error); return; }
      if (window.Chat && window.Chat.refreshGuild) window.Chat.refreshGuild(); // Guild chat tab follows the change
      then();
    }, function () { busy = false; errEl.textContent = 'Could not reach the server. Try again.'; });
  }

  function open() { modal.hidden = false; refresh(); }
  function close() { modal.hidden = true; }

  document.getElementById('guildClose').addEventListener('click', close);
  modal.addEventListener('pointerdown', function (e) { if (e.target === modal) close(); });
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !modal.hidden) close(); });

  return {
    start: function (client, user) { sb = client; me = user; },
    open: open
  };
})();
