/* Troops: bonfire camps, walking (BFS around buildings/trees) and sprites. */
window.createArmy = function (api) {
  'use strict';
  var G = window.IsoMap, N = G.SIZE, units = [], defs = {}, imgs = {};

  function key(x, y) { return x + ',' + y; }
  function free(g, x, y) { return x >= 0 && y >= 0 && x < N && y < N && !g[key(x, y)]; }

  /* Nearest free, untaken tile around (x, y), ring by ring. */
  function near(g, taken, x, y) {
    for (var r = 0; r < N; r++)
      for (var dy = -r; dy <= r; dy++)
        for (var dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (free(g, x + dx, y + dy) && !taken[key(x + dx, y + dy)]) return { x: x + dx, y: y + dy };
        }
    return { x: x, y: y };
  }

  function path(g, from, to) {
    var q = [from], prev = {};
    prev[key(from.x, from.y)] = from;
    for (var i = 0; i < q.length; i++) {
      var c = q[i];
      if (c.x === to.x && c.y === to.y) {
        var out = [];
        while (c !== from) { out.unshift(c); c = prev[key(c.x, c.y)]; }
        return out;
      }
      [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]].forEach(function (d) {
        var x = c.x + d[0], y = c.y + d[1];
        if (!free(g, x, y) || prev[key(x, y)]) return;
        if (d[0] && d[1] && (!free(g, c.x, y) || !free(g, x, c.y))) return; // no corner cutting
        prev[key(x, y)] = c;
        q.push({ x: x, y: y });
      });
    }
    return [to]; // walled in: go straight
  }

  function home(type) { return api.placed().filter(function (b) { var d = api.byId(b.id); return d && d.train && d.train.unit === type; })[0]; }
  /* Placed bonfires; each takes the next troops in turn, as many as its level holds. */
  function fires() { return api.placed().filter(function (b) { var d = api.byId(b.id); return d && d.troops; }); }
  function campOf(i) {
    var f = fires(), end = 0;
    for (var n = 0; n < f.length; n++) {
      end += api.troopsOf(f[n]);
      if (i < end) return f[n];
    }
    return undefined;
  }
  function door(g, b) { return near(g, {}, b.x + 3, b.y + 1); }

  /* Send every unit to its bonfire; with no bonfire room it waits by its training building. */
  function refresh(instant) {
    var g = api.blocked(), taken = {};
    units.forEach(function (u, i) {
      var camp = campOf(i), b = camp || home(u.type), at;
      at = camp ? { x: camp.x + 1, y: camp.y + 3 } : b ? door(g, b) : { x: Math.round(u.x), y: Math.round(u.y) };
      var goal = near(g, taken, at.x, at.y);
      taken[key(goal.x, goal.y)] = true;
      if (instant) { u.x = goal.x; u.y = goal.y; u.path = []; }
      else if (!u.goal || u.goal.x !== goal.x || u.goal.y !== goal.y || (u.roamed && !camp))
        u.roamed = u.stroll = false, u.path = path(g, { x: Math.round(u.x), y: Math.round(u.y) }, goal);
      u.goal = goal;
    });
  }

  /* Idle troops stroll to random free tiles in the ring around their bonfire. */
  function roam(u, dt) {
    var camp = campOf(units.indexOf(u));
    if (!camp) return;
    u.wait = (u.wait === undefined ? Math.random() * 3 : u.wait) - dt;
    if (u.wait > 0) return;
    u.wait = 1 + Math.random() * 3; // pause before the next stroll
    var g = api.blocked(), taken = {}, spots = [];
    units.forEach(function (o) {
      if (o === u) return;
      var end = o.path[o.path.length - 1] || o;
      taken[key(Math.round(end.x), Math.round(end.y))] = true;
    });
    for (var dx = -1; dx <= 3; dx++)
      for (var dy = -1; dy <= 3; dy++) {
        var x = camp.x + dx, y = camp.y + dy; // the 3x3 fire itself is blocked
        if (free(g, x, y) && !taken[key(x, y)]) spots.push({ x: x, y: y });
      }
    if (!spots.length) return;
    var to = spots[Math.floor(Math.random() * spots.length)];
    u.path = path(g, { x: Math.round(u.x), y: Math.round(u.y) }, to);
    u.roamed = u.stroll = true;
  }

  /* Sprite sheets: 8 columns = 8 directions. 24-row sheets: rows 0-7 walk, 9-18 attack, 23 dead.
     12-row sheets: row 0 idle, 1-4 walk, 5-8 attack, 11 dead.
     pose: 'attack' | 'dead' | undefined (idle/walk). alpha fades a dead unit out. */
  /* Skeleton (summoned by the Witch): its own 128 px grid, 8 columns, saved as images/units/skeleton.png.
     Row 0 rises out of the ground (pose 'spawn'), row 1 walks, row 2 attacks. The art faces right,
     so it is flipped for the left-facing directions (5 to 7). */
  var SKEL_F = 128, SKEL_RISE_S = 0.9;
  function drawSkeleton(c, x, y, dir, moving, t, pose, alpha) {
    var img = sheet('skeleton');
    if (!img || !img.naturalWidth) return;
    var row = 1, col = moving ? Math.floor(t * 10) % 8 : 0;
    if (pose === 'spawn') { row = 0; col = Math.min(7, Math.floor(t * 8 / SKEL_RISE_S)); }
    else if (pose === 'attack') { row = 2; col = Math.floor(t * 12) % 8; }
    var p = G.tileCenter(x, y), s = SKEL_F * 0.5, flip = dir >= 5 && dir <= 7; // small, like a Clash of Clans skeleton
    c.save();
    if (alpha != null) c.globalAlpha = alpha;
    c.imageSmoothingEnabled = false;
    c.translate(p.cx, p.cy);
    if (pose === 'dead') c.rotate(flip ? -1.45 : 1.45); // topples over
    if (flip) c.scale(-1, 1);
    c.drawImage(img, col * SKEL_F, row * SKEL_F, SKEL_F, SKEL_F, -s / 2, -s * 0.95, s, s);
    c.restore();
  }

  /* Draw size multiplier per troop (1 = normal). */
  var UNIT_SCALE = { sagebloom: 0.7, witch: 0.7, swordsMan: 0.7 };

  /* Witch walk: 4 frames in images/units/witch_walk.png (128 px cells, one row, art faces right, flipped for
     the left-facing directions 5 to 7). Used instead of the 8-direction sheet while she walks. */
  function drawWitchWalk(c, x, y, dir, t, alpha) {
    var img = sheet('witch_walk');
    if (!img || !img.naturalWidth) return false; // not loaded (or missing): the caller draws the old walk
    var F = 128 * (UNIT_SCALE.witch || 1), col = Math.floor(t * 8) % 4, p = G.tileCenter(x, y), flip = dir >= 5 && dir <= 7;
    c.save();
    if (alpha != null) c.globalAlpha = alpha;
    c.imageSmoothingEnabled = false;
    c.translate(p.cx, p.cy + 10 * (UNIT_SCALE.witch || 1));
    if (flip) c.scale(-1, 1);
    c.drawImage(img, col * 128, 0, 128, 128, -F / 2, -F * 0.95, F, F);
    c.restore();
    return true;
  }

  /* Strip units: one hand-made sheet instead of the 8-direction sheet. The art faces right and is flipped for the
     left-facing directions 5 to 7. Rows: idle, walk, attack (n frames each, played at fps). The old sheet is the
     fallback while the strip image has not loaded. */
  var STRIPS = {
    swordsMan: { img: 'swordsman_strip', F: 192, idle: { row: 0, n: 4, fps: 4 }, walk: { row: 1, n: 8, fps: 10 }, attack: { row: 2, n: 8, fps: 12 } }
  };
  function drawStrip(c, type, x, y, dir, moving, t, pose, alpha) {
    var d = STRIPS[type], img = sheet(d.img);
    if (!img || !img.naturalWidth) return false;
    var a = pose === 'attack' ? d.attack : moving ? d.walk : d.idle, F = d.F, sc = UNIT_SCALE[type] || 1, D = F * sc;
    var col = Math.floor(t * a.fps) % a.n, p = G.tileCenter(x, y), flip = dir >= 5 && dir <= 7;
    c.save();
    if (alpha != null) c.globalAlpha = alpha;
    c.imageSmoothingEnabled = false;
    c.translate(p.cx, p.cy + 10 * sc);
    if (pose === 'dead') { c.rotate(flip ? -1.45 : 1.45); col = 0; } // topples over
    if (flip) c.scale(-1, 1);
    c.drawImage(img, col * F, (pose === 'dead' ? d.idle.row : a.row) * F, F, F, -D / 2, -D * 0.958, D, D);
    c.restore();
    return true;
  }

  function drawUnit(c, type, x, y, dir, moving, t, pose, alpha) {
    if (type === 'skeleton') { drawSkeleton(c, x, y, dir, moving, t, pose, alpha); return; }
    if (STRIPS[type] && drawStrip(c, type, x, y, dir, moving, t, pose, alpha)) return;
    if (type === 'witch' && moving && !pose && drawWitchWalk(c, x, y, dir, t, alpha)) return;
    var img = sheet(type);
    if (!img || !img.naturalWidth) return;
    var f = img.naturalWidth / 8, rows = img.naturalHeight / f, big = rows >= 24, row;
    if (pose === 'dead') row = big ? 23 : 11;
    else if (pose === 'attack') row = big ? 9 + Math.floor(t * 14) % 10 : 5 + Math.floor(t * 9) % 4;
    else row = !moving ? 0 : big ? Math.floor(t * 12) % 8 : 1 + Math.floor(t * 8) % 4;
    var p = G.tileCenter(x, y), s = f * 1.4 * (UNIT_SCALE[type] || 1), lift = 0, lean = 0;
    /* Witch walk: the sheet's walk rows barely change, so she looked like she was gliding. A tiny hop on each
       step (two per 4-frame cycle) keeps her feet in step with the ground. No sway: it made her look drunk. */
    if (type === 'witch' && moving && !pose) lift = Math.abs(Math.sin(t * Math.PI * 4)) * 2;
    c.save();
    if (alpha != null) c.globalAlpha = alpha;
    c.imageSmoothingEnabled = false;
    c.translate(p.cx, p.cy - lift);
    if (lean) c.rotate(lean);
    c.drawImage(img, dir * f, row * f, f, f, -s / 2, -s * 0.74, s, s);
    c.restore();
  }

  /* Unit sprites load on demand: only types the player has trained (or sends to battle) are downloaded. */
  function sheet(type) {
    if (imgs[type] || (!defs[type] && type !== 'peasant' && type !== 'skeleton' && type !== 'witch_walk' && type !== 'swordsman_strip')) return imgs[type];
    var img = new Image();
    img.onload = function () { api.redraw(); };
    img.src = (window.assetUrl || function (p) { return p; })('/images/units/' + type + '.png');
    imgs[type] = img;
    return img;
  }

  function add(type, x, y) { units.push({ type: type, x: x, y: y, dir: 0, path: [], t: 0 }); }

  return {
    setDefs: function (catalog) {
      catalog.forEach(function (b) {
        if (!b.train) return;
        defs[b.train.unit] = b.train; // the sprite itself is fetched the first time it is drawn (see sheet())
      });
    },
    refresh: refresh,
    load: function (types) {
      units = [];
      (types || []).forEach(function (t) { if (defs[t]) add(t, 14, 18); });
      refresh(true);
    },
    spawn: function (b) {
      var d = door(api.blocked(), b);
      add(api.byId(b.id).train.unit, d.x, d.y);
      refresh();
    },
    /* Put a trained troop back (a guild donation that did not go through). */
    give: function (type) { add(type, 14, 18); refresh(); },
    save: function () { return units.map(function (u) { return u.type; }); },
    total: function () { return units.length; },
    spaceOf: function (type) { return (defs[type] && defs[type].space) || 1; },
    usedSpace: function () { return units.reduce(function (n, u) { return n + ((defs[u.type] && defs[u.type].space) || 1); }, 0); },
    count: function (type) { return units.filter(function (u) { return u.type === type; }).length; },
    /* Advance walkers by dt seconds; returns true if anything moved. */
    step: function (dt) {
      var moved = false;
      units.forEach(function (u) {
        if (!u.path.length) { u.stroll = false; roam(u, dt); return; }
        moved = true;
        u.t += dt;
        var left = defs[u.type].speed * (u.stroll ? 0.5 : 1) * dt; // strolling is slower
        while (left > 0 && u.path.length) {
          var n = u.path[0], dx = n.x - u.x, dy = n.y - u.y, d = Math.hypot(dx, dy);
          if (d > 0) u.dir = (Math.round(Math.atan2((dx - dy) * 2, dx + dy) / (Math.PI / 4)) + 8) % 8;
          if (d <= left) { u.x = n.x; u.y = n.y; u.path.shift(); left -= d; }
          else { u.x += dx / d * left; u.y += dy / d * left; left = 0; }
        }
      });
      return moved;
    },
    /* Type of the troop drawn at canvas point (px, py), or null. The front-most one wins. */
    unitAt: function (px, py) {
      var hit = null, depth = -Infinity;
      units.forEach(function (u) {
        var p = G.tileCenter(u.x, u.y);
        if (Math.abs(px - p.cx) <= 22 && py >= p.cy - 48 && py <= p.cy + 10 && u.x + u.y > depth) { hit = u.type; depth = u.x + u.y; }
      });
      return hit;
    },
    drawables: function () {
      return units.map(function (u) {
        return { x: u.x, y: u.y, draw: function (c) { drawUnit(c, u.type, u.x, u.y, u.dir, u.path.length > 0, u.t); } };
      });
    },
    /* ---- used by battles ---- */
    /* Seconds one attack animation takes (matches the frame timing in drawUnit). */
    attackPeriod: function (type) {
      if (type === 'skeleton') return 8 / 12;
      if (type === 'swordsMan') { var si = sheet('swordsman_strip'); if (si && si.naturalWidth) return 8 / 12; }
      var img = sheet(type);
      return img && img.naturalWidth && img.naturalHeight / (img.naturalWidth / 8) >= 24 ? 10 / 14 : 4 / 9;
    },
    drawUnit: drawUnit,
    /* Recruit / tray icon: for troops with a hand-made strip, paints its idle pose over the canvas (the old
       sheet's first frame stays as the fallback until the strip has loaded). Returns true when painted now. */
    drawIcon: function (cv, type) {
      var d = STRIPS[type];
      if (!d) return false;
      var img = sheet(d.img), n = cv.width;
      function paint() {
        var cx = cv.getContext('2d'), F = d.F, crop = F * 0.68; // the art fills the lower middle of its cell
        cx.clearRect(0, 0, n, n);
        cx.imageSmoothingEnabled = false;
        cx.drawImage(img, (F - crop) / 2, F - crop - 6, crop, crop, 0, 0, n, n);
      }
      if (img.complete && img.naturalWidth) { paint(); return true; }
      img.addEventListener('load', paint, { once: true });
      return false;
    },
    def: function (type) { return defs[type]; },
    sprite: function (type) { return sheet(type); },
    counts: function () { var o = {}; units.forEach(function (u) { o[u.type] = (o[u.type] || 0) + 1; }); return o; },
    /* Remove one trained unit of this type (it was sent to battle). Returns true if one was removed. */
    take: function (type) {
      for (var i = units.length - 1; i >= 0; i--) {
        if (units[i].type === type) { units.splice(i, 1); refresh(); return true; }
      }
      return false;
    }
  };
};
