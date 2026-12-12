/* Walls.
   Level 1: a wooden palisade drawn with canvas shapes (no sprite sheet needed). Each wall tile is a log post plus a
   plank rail toward every neighbouring wall tile, so a row of walls joins into one fence like in Clash of Clans.
   Level 2: a stone pillar with a wooden cap and spiked, iron-banded plank panels. The art comes from wall_lvl2.png,
   cut into three pieces (pillar, panel toward +x, panel toward +y) that are embedded below as small PNGs, so no
   extra files are needed. A level 2 tile draws its pillar and then the panels toward the walls at +x and +y; the
   neighbour's pillar (drawn later, it is nearer the camera) covers the end of each panel.
   Used by game.js (base + battle) and by the tool that renders images/buildings/wall.png. */
window.Wall = (function () {
  'use strict';

  var TW = 64, TH = 32;             // tile footprint (2:1 isometric)
  var POST_W = 0.2, POST_H = 36;    // half thickness (in tiles) and height (px) of the corner post
  var RAIL_W = 0.12, RAIL_H = 26;   // same for the rails between posts
  var COL = {
    top: '#dba96a', topPost: '#e8bd80',
    left: '#a96f38', right: '#7f4f29',
    line: 'rgba(40,20,6,0.45)', edge: 'rgba(40,20,6,0.7)',
    band: '#5b3a1c'
  };

  /* Screen point of tile-space (u, v) and height z, relative to the tile centre. */
  function pt(cx, cy, u, v, z) { return [cx + (u - v) * TW / 2, cy + (u + v) * TH / 2 - z]; }

  function fillPoly(c, pts, fill, stroke) {
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = 1; c.stroke(); }
  }

  /* Vertical side face from (u0,v0) to (u1,v1), height h, with n plank lines. */
  function face(c, cx, cy, u0, v0, u1, v1, h, fill, n, edge) {
    fillPoly(c, [pt(cx, cy, u0, v0, 0), pt(cx, cy, u1, v1, 0), pt(cx, cy, u1, v1, h), pt(cx, cy, u0, v0, h)], fill, edge ? COL.edge : null);
    c.strokeStyle = COL.line;
    c.lineWidth = 1;
    c.beginPath();
    for (var i = 1; i <= n; i++) {
      var k = i / (n + 1), a = pt(cx, cy, u0 + (u1 - u0) * k, v0 + (v1 - v0) * k, 0), b = pt(cx, cy, u0 + (u1 - u0) * k, v0 + (v1 - v0) * k, h);
      c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]);
    }
    c.stroke();
  }

  function top(c, cx, cy, u0, u1, v0, v1, h, fill, edge) {
    fillPoly(c, [pt(cx, cy, u0, v0, h), pt(cx, cy, u1, v0, h), pt(cx, cy, u1, v1, h), pt(cx, cy, u0, v1, h)], fill, edge ? COL.edge : null);
  }

  function shadow(c, cx, cy, u0, u1, v0, v1) {
    var o = 0.16;
    fillPoly(c, [pt(cx, cy, u0 + o, v0 + o, 0), pt(cx, cy, u1 + o, v0 + o, 0), pt(cx, cy, u1 + o, v1 + o, 0), pt(cx, cy, u0 + o, v1 + o, 0)], 'rgba(0,0,0,0.2)');
  }

  /* One rail from the post towards a neighbour. dir: 'nx' | 'ny' (behind the post) or 'px' | 'py' (in front).
     len (px / py only): how far the rail reaches, 0.5 = the tile edge, 1 - POST_W = the next post's face. */
  function rail(c, cx, cy, dir, len) {
    var w = RAIL_W, u0, u1, v0, v1;
    if (dir === 'px') { u0 = POST_W; u1 = len || 0.5; v0 = -w; v1 = w; }
    else if (dir === 'nx') { u0 = -0.5; u1 = -POST_W; v0 = -w; v1 = w; }
    else if (dir === 'py') { u0 = -w; u1 = w; v0 = POST_W; v1 = len || 0.5; }
    else { u0 = -w; u1 = w; v0 = -0.5; v1 = -POST_W; }
    if (dir === 'px' || dir === 'nx') face(c, cx, cy, u0, v1, u1, v1, RAIL_H, COL.left, 3, false);   // long side facing the viewer (+y face)
    else face(c, cx, cy, u1, v0, u1, v1, RAIL_H, COL.right, 3, false);                              // long side facing the viewer (+x face)
    top(c, cx, cy, u0, u1, v0, v1, RAIL_H, COL.top, false);
    /* cross beam near the top */
    var h2 = RAIL_H - 7, a, b;
    c.strokeStyle = COL.band; c.lineWidth = 2;
    if (dir === 'px' || dir === 'nx') { a = pt(cx, cy, u0, v1, h2); b = pt(cx, cy, u1, v1, h2); }
    else { a = pt(cx, cy, u1, v0, h2); b = pt(cx, cy, u1, v1, h2); }
    c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
  }

  function post(c, cx, cy) {
    var w = POST_W, h = POST_H;
    face(c, cx, cy, -w, w, w, w, h, COL.left, 1, true);    // +y face
    face(c, cx, cy, w, -w, w, w, h, COL.right, 1, true);   // +x face
    top(c, cx, cy, -w, w, -w, w, h, COL.topPost, true);
    /* iron-ish band round the post */
    var bz = 9;
    fillPoly(c, [pt(cx, cy, -w, w, bz), pt(cx, cy, w, w, bz), pt(cx, cy, w, w, bz + 4), pt(cx, cy, -w, w, bz + 4)], COL.band);
    fillPoly(c, [pt(cx, cy, w, -w, bz), pt(cx, cy, w, w, bz), pt(cx, cy, w, w, bz + 4), pt(cx, cy, w, -w, bz + 4)], '#4a2e15');
  }

  /* How a neighbour counts for drawing: 0 = no wall there, 1 = a level 1 wall, 2 = a level 2 (or higher) wall.
     A true / false value from older callers means level 1 / none. */
  function st(v) { var n = typeof v === 'number' ? v : (v ? 1 : 0); return n >= 2 ? 2 : n > 0 ? 1 : 0; }

  /* Draw one level 1 wall tile centred on the ground diamond (cx, cy).
     L: { px, nx, py, ny } = st() of the wall on the tile at +x, -x, +y, -y.
     A level 2 neighbour at +x / +y is a taller pillar, so the rail reaches all the way to it; a level 2 neighbour
     at -x / -y draws the whole span itself, so this tile skips its half. */
  function drawRaw(c, cx, cy, L, alpha) {
    var EXT = 1 - POST_W;
    c.save();
    if (alpha != null) c.globalAlpha = alpha;
    c.lineJoin = 'round';
    shadow(c, cx, cy, -POST_W, POST_W, -POST_W, POST_W);
    if (L.nx === 1) shadow(c, cx, cy, -0.5, -POST_W, -RAIL_W, RAIL_W);
    if (L.ny === 1) shadow(c, cx, cy, -RAIL_W, RAIL_W, -0.5, -POST_W);
    if (L.px) shadow(c, cx, cy, POST_W, L.px === 2 ? EXT : 0.5, -RAIL_W, RAIL_W);
    if (L.py) shadow(c, cx, cy, -RAIL_W, RAIL_W, POST_W, L.py === 2 ? EXT : 0.5);
    if (L.nx === 1) rail(c, cx, cy, 'nx');
    if (L.ny === 1) rail(c, cx, cy, 'ny');
    post(c, cx, cy);
    if (L.px) rail(c, cx, cy, 'px', L.px === 2 ? EXT : 0.5);
    if (L.py) rail(c, cx, cy, 'py', L.py === 2 ? EXT : 0.5);
    c.restore();
  }

  /* ---------- level 2 art ----------
     Each piece: ox, oy = where its top-left corner sits relative to the tile centre, w, h = its size on screen (px).
     The PNGs are stored at twice that size so the walls stay sharp when the village is zoomed in. */
  var ART2 = {
    post: { ox: -18.06, oy: -35.75, w: 31.82, h: 56.85,
      src: 'data:image/png;base64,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' },
    px: { ox: 3.40, oy: -17.52, w: 20.02, h: 45.05,
      src: 'data:image/png;base64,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' },
    py: { ox: -20.02, oy: -18.59, w: 20.74, h: 50.77,
      src: 'data:image/png;base64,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' }
  };
  var art2Img = {}, art2Left = 0, art2Ready = false;

  function put2(c, cx, cy, k) { var a = ART2[k]; c.drawImage(art2Img[k], cx + a.ox, cy + a.oy, a.w, a.h); }

  /* Level 2 tile: the pillar, then the panels toward the walls at +x and +y (they sit over the pillar's front faces). */
  function drawRaw2(c, cx, cy, L, alpha) {
    c.save();
    if (alpha != null) c.globalAlpha = alpha;
    put2(c, cx, cy, 'post');
    if (L.px) put2(c, cx, cy, 'px');
    if (L.py) put2(c, cx, cy, 'py');
    c.restore();
  }

  /* ---------- sprite caches ----------
     Speed: a wall only looks one of a few ways (which of its 4 neighbours are walls, and of what level), but drawing it
     takes dozens of path operations. Each look is drawn once into a small canvas and then stamped with drawImage,
     so a base with 100+ walls costs 100+ cheap blits per frame instead of thousands of paths.
     The level 1 sprite is anchored at (SPR_AX, SPR_AY) = the tile centre; it covers x -32..32, y -52..20.
     The level 2 sprite is kept at twice the size (S2_K) and covers x -32..32, y -60..36. */
  var SPR_W = 64, SPR_H = 72, SPR_AX = 32, SPR_AY = 52;
  var cache = [];
  function sprite(L) {
    var key = L.px + 3 * L.nx + 9 * L.py + 27 * L.ny;
    var cv = cache[key];
    if (cv) return cv;
    cv = document.createElement('canvas');
    cv.width = SPR_W; cv.height = SPR_H;
    drawRaw(cv.getContext('2d'), SPR_AX, SPR_AY, L, null);
    cache[key] = cv;
    return cv;
  }

  var S2_W = 64, S2_H = 96, S2_AX = 32, S2_AY = 60, S2_K = 2;
  var cache2 = [];
  function sprite2(L) {
    var key = (L.px ? 1 : 0) | (L.py ? 2 : 0); // a level 2 tile only draws toward +x and +y
    var cv = cache2[key];
    if (cv) return cv;
    cv = document.createElement('canvas');
    cv.width = S2_W * S2_K; cv.height = S2_H * S2_K;
    var g = cv.getContext('2d');
    g.scale(S2_K, S2_K);
    drawRaw2(g, S2_AX, S2_AY, L, null);
    cache2[key] = cv;
    return cv;
  }

  /* Draw one wall tile centred on the ground diamond (cx, cy).
     links: { px, nx, py, ny } are the walls on the tiles at +x, -x, +y, -y: false / 0 for none, otherwise that wall's level
     (true counts as level 1). level: this wall's own level (1 when left out). */
  function draw(c, cx, cy, links, alpha, level) {
    links = links || {};
    var L = { px: st(links.px), nx: st(links.nx), py: st(links.py), ny: st(links.ny) };
    /* Ghost walls (alpha < 1, shown while dragging) and non-browser callers keep the direct drawing. */
    var ghost = (alpha != null && alpha < 1) || typeof document === 'undefined';
    if ((level | 0) >= 2 && art2Ready) { // until the level 2 art has decoded, a level 2 wall shows the level 1 look
      if (ghost) drawRaw2(c, cx, cy, L, alpha);
      else c.drawImage(sprite2(L), cx - S2_AX, cy - S2_AY, S2_W, S2_H);
      return;
    }
    if (ghost) { drawRaw(c, cx, cy, L, alpha); return; }
    c.drawImage(sprite(L), cx - SPR_AX, cy - SPR_AY);
  }

  var api = { draw: draw, HEIGHT: POST_H, onReady: null };

  /* Decode the level 2 art once; game.js sets Wall.onReady to redraw the village when it is ready. */
  if (typeof Image !== 'undefined') {
    Object.keys(ART2).forEach(function (k) {
      art2Left++;
      var im = new Image();
      im.onload = function () {
        art2Img[k] = im;
        if (--art2Left === 0) {
          art2Ready = true;
          cache2 = [];
          if (typeof api.onReady === 'function') { try { api.onReady(); } catch (e) { /* the game is not ready to draw yet */ } }
        }
      };
      im.src = ART2[k].src;
    });
  }

  return api;
})();
