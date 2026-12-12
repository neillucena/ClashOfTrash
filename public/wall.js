/* Level 1 wall: a wooden palisade drawn with canvas shapes (no sprite sheet needed).
   Each wall tile is a log post plus a plank rail toward every neighbouring wall tile, so a row of
   walls joins into one fence like in Clash of Clans. Used by game.js (base + battle) and by the
   tool that renders images/buildings/wall.png. */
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

  /* One rail from the post towards a neighbour. dir: 'nx' | 'ny' (behind the post) or 'px' | 'py' (in front). */
  function rail(c, cx, cy, dir) {
    var w = RAIL_W, u0, u1, v0, v1;
    if (dir === 'px') { u0 = POST_W; u1 = 0.5; v0 = -w; v1 = w; }
    else if (dir === 'nx') { u0 = -0.5; u1 = -POST_W; v0 = -w; v1 = w; }
    else if (dir === 'py') { u0 = -w; u1 = w; v0 = POST_W; v1 = 0.5; }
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

  /* Draw one wall tile centred on the ground diamond (cx, cy).
     links: { px, nx, py, ny } are true when a wall stands on the tile at +x, -x, +y, -y. */
  function drawRaw(c, cx, cy, links, alpha) {
    links = links || {};
    c.save();
    if (alpha != null) c.globalAlpha = alpha;
    c.lineJoin = 'round';
    shadow(c, cx, cy, -POST_W, POST_W, -POST_W, POST_W);
    if (links.nx) shadow(c, cx, cy, -0.5, -POST_W, -RAIL_W, RAIL_W);
    if (links.ny) shadow(c, cx, cy, -RAIL_W, RAIL_W, -0.5, -POST_W);
    if (links.px) shadow(c, cx, cy, POST_W, 0.5, -RAIL_W, RAIL_W);
    if (links.py) shadow(c, cx, cy, -RAIL_W, RAIL_W, POST_W, 0.5);
    if (links.nx) rail(c, cx, cy, 'nx');
    if (links.ny) rail(c, cx, cy, 'ny');
    post(c, cx, cy);
    if (links.px) rail(c, cx, cy, 'px');
    if (links.py) rail(c, cx, cy, 'py');
    c.restore();
  }

  /* Speed: a wall only looks one of 16 ways (which of its 4 neighbours are walls), but drawing it takes
     dozens of path operations. Each look is drawn once into a small canvas and then stamped with drawImage,
     so a base with 100+ walls costs 100+ cheap blits per frame instead of thousands of paths.
     The sprite is anchored at (SPR_AX, SPR_AY) = the tile centre; it covers x -23..23, y -44..17 plus padding. */
  var SPR_W = 64, SPR_H = 72, SPR_AX = 32, SPR_AY = 52;
  var cache = [];
  function sprite(links) {
    var mask = (links.px ? 1 : 0) | (links.nx ? 2 : 0) | (links.py ? 4 : 0) | (links.ny ? 8 : 0);
    var cv = cache[mask];
    if (cv) return cv;
    cv = document.createElement('canvas');
    cv.width = SPR_W; cv.height = SPR_H;
    drawRaw(cv.getContext('2d'), SPR_AX, SPR_AY, links, null);
    cache[mask] = cv;
    return cv;
  }

  function draw(c, cx, cy, links, alpha) {
    links = links || {};
    /* Ghost walls (alpha < 1, shown while dragging) and non-browser callers keep the original path drawing. */
    if ((alpha != null && alpha < 1) || typeof document === 'undefined') { drawRaw(c, cx, cy, links, alpha); return; }
    c.drawImage(sprite(links), cx - SPR_AX, cy - SPR_AY);
  }

  return { draw: draw, HEIGHT: POST_H };
})();
