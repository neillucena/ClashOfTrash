/* Global announcements from the admin panel (supabase/schema.sql -> public.announcements).

   The newest announcement arrives live over Supabase Realtime. Players who were offline also see the
   latest one once when they next load the game (if it is less than two weeks old), so a message is not
   lost just because nobody was online. The last id shown is remembered in this browser, so reloading
   does not repeat it. Clicking the banner (or the x) dismisses it. */
window.Announce = (function () {
  'use strict';

  var SHOW_MS = 25000;                 // how long the banner stays up
  var FRESH_MS = 14 * 24 * 60 * 60 * 1000; // show an unseen announcement on load if it is this recent
  var LAST_KEY = 'clashoftrash.announce.last';

  var el = document.getElementById('announce');
  var bodyEl = document.getElementById('announceBody');
  var whoEl = document.getElementById('announceWho');
  var closeEl = document.getElementById('announceClose');
  if (!el || !bodyEl) return { start: function () {} };

  var seen = {};
  var shownId = null; // the announcement in the banner, so it can be taken down if an admin deletes it
  var hideTimer = null;
  var lastSeen = 0;
  var lastKey = LAST_KEY;

  function markSeen(id) {
    if (!(id > lastSeen)) return;
    lastSeen = id;
    try { localStorage.setItem(lastKey, String(id)); } catch (e) { /* storage blocked */ }
  }

  function hide() {
    clearTimeout(hideTimer);
    el.classList.remove('show');
    el.hidden = true;
  }

  function show(a) {
    if (!a || a.id == null || seen[a.id] || (lastSeen && a.id <= lastSeen)) return;
    seen[a.id] = true;
    markSeen(a.id);
    shownId = a.id;
    bodyEl.textContent = a.body || '';
    if (whoEl) {
      whoEl.textContent = a.username ? '- ' + a.username : '';
      whoEl.hidden = !a.username;
    }
    el.hidden = false;
    void el.offsetWidth; // restart the slide-in even when two announcements arrive together
    el.classList.add('show');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hide, SHOW_MS);
  }

  closeEl.addEventListener('click', hide);
  el.addEventListener('click', function (e) { if (e.target !== closeEl) hide(); });

  function start(sb, user) {
    lastKey = LAST_KEY + '.' + (user && user.id ? user.id : 'guest');
    try { lastSeen = Number(localStorage.getItem(lastKey)) || 0; } catch (e) { lastSeen = 0; }

    sb.from('announcements').select('id, username, body, created_at')
      .order('created_at', { ascending: false }).limit(1)
      .then(function (r) {
        var a = r.data && r.data[0];
        if (!a || !(a.id > lastSeen)) return;
        if (Date.now() - Date.parse(a.created_at) < FRESH_MS) show(a);
        else markSeen(a.id); // too old to pop up; just remember it
      });

    sb.channel('global-announcements')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'announcements' }, function (p) { show(p.new); })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'announcements' }, function (p) {
        if (p.old && p.old.id === shownId) hide();
      })
      .subscribe();
  }

  return { start: start };
})();
