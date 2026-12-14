/* Base layouts: save where your buildings stand, then put them back later.
   game.js does the work (window.Game.layout, saved with the village and synced to the account); this file is the
   Layout button's window: save the current base, use / update / rename / delete a saved one, and undo a change. */
(function () {
  'use strict';

  var btn = document.getElementById('layoutBtn');
  var modal = document.getElementById('layoutModal');
  var body = document.getElementById('layoutBody');
  if (!btn || !modal || !body) return;

  var COLORS = { wall: '#d8d2c4', other: '#b07a3e', camp: '#4aa3df', farm: '#7bd24f', defense: '#e8452c', hall: '#f2c14e' };
  var ORDER = ['wall', 'other', 'camp', 'farm', 'defense', 'hall']; // drawn in this order, so halls end up on top
  var LEGEND = [['hall', 'Halls'], ['defense', 'Defences'], ['camp', 'Troops and homes'], ['farm', 'Farms and banks'], ['wall', 'Walls'], ['other', 'Other']];

  var status = '';       // message shown at the top of the window
  var statusErr = false;
  var keepStatus = false; // the next time the window opens, keep the message from the last Use (it closed the window)
  var renaming = '';     // id of the layout whose name is being edited
  var asking = '';       // id of the layout whose Delete button was tapped once

  function api() { return window.Game && window.Game.layout; }

  function make(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function button(label, cls, onClick, disabled) {
    var b = make('button', 'btn small' + (cls ? ' ' + cls : ''), label);
    b.type = 'button';
    if (disabled) b.disabled = true;
    b.addEventListener('click', onClick);
    return b;
  }

  function countOf(g) {
    return Object.keys(g).reduce(function (n, id) { return n + g[id].length / 2; }, 0);
  }

  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  function dateOf(at) {
    if (!at) return '';
    try { return new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); } catch (e) { return ''; }
  }

  /* A small top-down map of a layout: one coloured square per building footprint. */
  function thumb(g) {
    var game = api(), size = game.size, px = Math.max(1, Math.floor(144 / size));
    var cv = make('canvas', 'layout-thumb');
    cv.width = cv.height = size * px;
    var c = cv.getContext('2d');
    c.fillStyle = '#4c8a2e';
    c.fillRect(0, 0, cv.width, cv.height);
    var items = [];
    Object.keys(g).forEach(function (id) {
      var m = game.meta(id), pts = g[id];
      for (var i = 0; i + 1 < pts.length; i += 2) items.push({ k: Math.max(0, ORDER.indexOf(m.kind)), kind: m.kind, x: pts[i], y: pts[i + 1], n: m.size });
    });
    items.sort(function (a, b) { return a.k - b.k; });
    items.forEach(function (it) {
      c.fillStyle = COLORS[it.kind] || COLORS.other;
      c.fillRect(it.x * px, it.y * px, it.n * px, it.n * px);
      if (it.kind !== 'wall' && px >= 2) {
        c.strokeStyle = 'rgba(0, 0, 0, 0.55)';
        c.lineWidth = 1;
        c.strokeRect(it.x * px + 0.5, it.y * px + 0.5, it.n * px - 1, it.n * px - 1);
      }
    });
    cv.setAttribute('aria-hidden', 'true');
    return cv;
  }

  function setStatus(text, isErr) { status = text || ''; statusErr = !!isErr; }

  /* What happened, in words a player can use. */
  function describe(r) {
    var parts = [];
    parts.push(r.moved ? 'Moved ' + plural(r.moved, 'building', 'buildings') + '.' : 'Your base already matches this layout.');
    if (r.missing) parts.push(plural(r.missing, 'saved spot was', 'saved spots were') + ' left empty because that building is in storage or gone.');
    if (r.blocked) parts.push(plural(r.blocked, 'building', 'buildings') + ' could not move because a tree is in the way. Cut the tree and use the layout again.');
    return parts.join(' ');
  }

  /* Run Use / Undo. A successful Use closes the window so the player sees the base; the details wait inside. */
  function run(r, name, closeAfter) {
    if (!r.ok) { setStatus(r.error, true); render(); return; }
    var text = describe(r);
    setStatus((name ? '"' + name + '": ' : '') + text);
    if (closeAfter) {
      keepStatus = true;
      closeModal();
      var short = r.moved ? (name ? '"' + name + '" is in place. ' : '') + 'Moved ' + plural(r.moved, 'building', 'buildings') + (r.missing || r.blocked ? ' (open Layout for details)' : '') + '.' : 'Your base already matches this layout.';
      if (window.Game && window.Game.notify) window.Game.notify(short);
      return;
    }
    render();
  }

  function card(l) {
    var game = api();
    var c = make('div', 'layout-card');
    c.appendChild(thumb(l.g));
    var info = make('div', 'layout-info');
    var row = make('div', 'layout-btns');

    if (renaming === l.id) {
      var inp = make('input', 'field');
      inp.type = 'text';
      inp.maxLength = 24;
      inp.value = l.name;
      inp.autocomplete = 'off';
      inp.setAttribute('aria-label', 'Layout name');
      var done = function () {
        if (inp.value.trim()) game.rename(l.id, inp.value);
        renaming = '';
        render();
      };
      inp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') done();
        else if (e.key === 'Escape') { e.stopPropagation(); renaming = ''; render(); }
      });
      info.appendChild(inp);
      row.appendChild(button('OK', 'primary', done));
      row.appendChild(button('Cancel', '', function () { renaming = ''; render(); }));
      setTimeout(function () { inp.focus(); inp.select(); }, 0);
    } else {
      var name = make('div', 'layout-name', l.name);
      name.title = l.name;
      info.appendChild(name);
      var when = dateOf(l.at);
      info.appendChild(make('div', 'layout-meta', plural(l.count, 'building', 'buildings') + (when ? ' \u00b7 saved ' + when : '')));
      row.appendChild(button('Use', 'primary', function () { asking = ''; run(game.apply(l.id), l.name, true); }));
      row.appendChild(button('Update', '', function () {
        asking = '';
        var r = game.save('', l.id);
        setStatus(r ? '"' + r.name + '" now matches your base as it is.' : 'Could not update that layout.', !r);
        render();
      }));
      row.appendChild(button('Rename', '', function () { asking = ''; renaming = l.id; render(); }));
      row.appendChild(button(asking === l.id ? 'Tap again to delete' : 'Delete', 'danger', function () {
        if (asking !== l.id) { asking = l.id; render(); return; }
        asking = '';
        game.remove(l.id);
        setStatus('Deleted "' + l.name + '".');
        render();
      }));
    }
    info.appendChild(row);
    c.appendChild(info);
    return c;
  }

  function render() {
    var game = api();
    body.textContent = '';
    if (!game) { body.appendChild(make('p', 'layout-empty', 'Layouts are not ready yet. Try again in a moment.')); return; }
    var list = game.list();

    body.appendChild(make('p', 'layout-note', 'Save how your buildings are arranged and switch back any time. A layout only remembers where things stand: nothing is bought, sold or upgraded, and buildings in storage stay in storage.'));
    if (status) {
      var s = make('div', 'layout-status' + (statusErr ? ' err' : ''), status);
      s.setAttribute('role', 'status');
      body.appendChild(s);
    }

    /* your base as it is now, with the Save form */
    var now = game.current();
    var cur = make('div', 'layout-card current');
    cur.appendChild(thumb(now));
    var info = make('div', 'layout-info');
    info.appendChild(make('div', 'layout-name', 'Your base now'));
    info.appendChild(make('div', 'layout-meta', plural(countOf(now), 'building', 'buildings') + ' \u00b7 ' + list.length + ' / ' + game.max + ' layouts saved'));
    var full = list.length >= game.max;
    var input = make('input', 'field');
    input.type = 'text';
    input.maxLength = 24;
    input.autocomplete = 'off';
    input.placeholder = 'Name (optional)';
    input.setAttribute('aria-label', 'Name for the new layout');
    input.disabled = full;
    var doSave = function () {
      var r = game.save(input.value);
      if (!r) { setStatus('You can keep ' + game.max + ' layouts. Delete one to make room.', true); render(); return; }
      asking = '';
      setStatus('Saved "' + r.name + '".');
      render();
    };
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') doSave(); });
    info.appendChild(input);
    var saveRow = make('div', 'layout-btns');
    saveRow.appendChild(button(full ? 'Full: delete one first' : 'Save this layout', 'primary', doSave, full));
    if (game.canUndo()) saveRow.appendChild(button('Undo last change', 'blue', function () { asking = ''; run(game.undo(), '', false); }));
    info.appendChild(saveRow);
    cur.appendChild(info);
    body.appendChild(cur);

    if (!list.length) body.appendChild(make('p', 'layout-empty', 'No saved layouts yet. Arrange your base, then tap \u201cSave this layout\u201d.'));
    list.forEach(function (l) { body.appendChild(card(l)); });

    var legend = make('div', 'layout-legend');
    LEGEND.forEach(function (k) {
      var item = make('span', '', k[1]);
      var chip = make('i');
      chip.style.background = COLORS[k[0]];
      item.insertBefore(chip, item.firstChild);
      legend.appendChild(item);
    });
    body.appendChild(legend);
  }

  function openModal() {
    if (!keepStatus) { status = ''; statusErr = false; }
    keepStatus = false;
    renaming = ''; asking = '';
    render();
    modal.hidden = false;
  }
  function closeModal() { modal.hidden = true; renaming = ''; asking = ''; }

  btn.addEventListener('click', openModal);
  document.getElementById('layoutClose').addEventListener('click', closeModal);
  modal.addEventListener('pointerdown', function (e) { if (e.target === modal) closeModal(); });
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !modal.hidden) closeModal(); });
})();
