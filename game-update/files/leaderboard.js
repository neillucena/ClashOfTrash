/* Leaderboard inside the rank button's window: tabs for the trophy ranks, then the top players by level,
   trophies and games won. Data comes from get_leaderboard() in supabase/leaderboard.sql. */
(function () {
  'use strict';

  var modal = document.getElementById('ranksModal');
  var rankBtn = document.getElementById('hudRank');
  if (!modal || !rankBtn) return;

  /* Keep in step with xpNeeded() and RANKS in game.js. */
  function levelFor(xp) {
    var level = 1, left = Math.floor(xp);
    while (left >= 100 + (level - 1) * 50) { left -= 100 + (level - 1) * 50; level++; }
    return level;
  }
  var RANKS = [[0, 'Thatch'], [2000, 'Root'], [3000, 'Scrap'], [4000, 'Stone'], [5000, 'Iron'],
    [6000, 'Fort'], [7000, 'Grain'], [8000, 'Gear'], [9000, 'Royal'], [10000, 'Crown']];
  function rankIndex(t) {
    for (var i = RANKS.length - 1; i > 0; i--) if (t >= RANKS[i][0]) return i;
    return 0;
  }

  function make(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  var ranksBody = modal.querySelector('.ranks-body');
  var title = modal.querySelector('h2');
  rankBtn.title = 'Trophy ranks and leaderboard';

  var bar = make('div', 'history-tabs');
  [['ranks', 'Ranks'], ['level', 'Level'], ['trophies', 'Trophies'], ['wins', 'Wins']].forEach(function (t) {
    var b = make('button', 'btn small', t[1]);
    b.type = 'button';
    b.dataset.cat = t[0];
    bar.appendChild(b);
  });
  ranksBody.parentNode.insertBefore(bar, ranksBody);
  var list = make('div', 'history-body');
  ranksBody.parentNode.insertBefore(list, ranksBody.nextSibling);

  var tabs = bar.querySelectorAll('[data-cat]');
  var seq = 0;

  function message(text) {
    list.textContent = '';
    list.appendChild(make('div', 'history-empty', text));
  }

  function row(r, category) {
    var el = make('div', 'history-row' + (r.is_me ? ' def' : ''));
    el.appendChild(make('b', null, '#' + r.place));
    var main = make('div', 'history-main');
    main.appendChild(make('div', 'history-who', r.username + (r.is_me ? ' (you)' : '')));
    el.appendChild(main);
    var right = make('div', 'history-right history-trophies');
    var value = Number(r.value) || 0;
    if (category === 'level') {
      right.textContent = 'Level ' + levelFor(value) + ' (' + Math.floor(value).toLocaleString() + ' XP)';
    } else if (category === 'trophies') {
      var i = rankIndex(value);
      var ico = make('span', 'rank-ico');
      ico.style.setProperty('--rank-idx', i);
      ico.style.backgroundImage = 'url("' + (window.assetUrl || function (p) { return p; })('/images/ranks.png') + '")';
      var line = make('span', 'rank-inline');
      line.appendChild(ico);
      line.appendChild(make('span', null, RANKS[i][1] + ' ' + value.toLocaleString()));
      right.appendChild(line);
    } else {
      right.textContent = value.toLocaleString() + (value === 1 ? ' win' : ' wins');
    }
    el.appendChild(right);
    return el;
  }

  function show(category) {
    var mine = ++seq; // a slow answer for another tab must not replace this one
    Array.prototype.forEach.call(tabs, function (t) { t.classList.toggle('active', t.dataset.cat === category); });
    var ranks = category === 'ranks';
    ranksBody.style.display = ranks ? '' : 'none'; // style, not [hidden]: game.css gives these a display of their own
    list.style.display = ranks ? 'none' : '';
    title.textContent = ranks ? 'Trophy Ranks' : 'Leaderboard';
    if (ranks) return;
    if (!window.SB) { message('Log in to see the leaderboard.'); return; }
    message('Loading...');
    window.SB.rpc('get_leaderboard', { category: category }).then(function (r) {
      if (mine !== seq) return;
      if (r.error) { console.warn('Leaderboard failed (run supabase/leaderboard.sql)', r.error.message); message('The leaderboard is not available right now.'); return; }
      if (!r.data || !r.data.length) { message('No players yet.'); return; }
      list.textContent = '';
      r.data.forEach(function (x) { list.appendChild(row(x, category)); });
    }, function () { if (mine === seq) message('Could not reach the server.'); });
  }

  rankBtn.addEventListener('click', function () { show('ranks'); }); // game.js opens the window itself
  Array.prototype.forEach.call(tabs, function (t) { t.addEventListener('click', function () { show(t.dataset.cat); }); });
  show('ranks');
})();
