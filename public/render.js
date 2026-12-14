/* Isometric canvas renderer for the plain 48x48 grassland.
 * Tile grid is projected 2:1 (64x32 px footprint per tile).
 */
(function () {
  'use strict';

  var SIZE = 48;
  var TW = 64; // tile width in backing pixels
  var TH = 32; // tile height in backing pixels
  var DEPTH = 18; // visible soil thickness under the grass
  var M = 32; // canvas margin

  var MAP_W = SIZE * TW;
  var MAP_H = SIZE * TH;
  var OX = M + MAP_W / 2;
  var OY = M + TH / 2;
  var W = MAP_W + M * 2;
  var H = MAP_H + M + DEPTH + 26;

  var SHOW_GRID = false;

  /* Low-end phones draw the three map canvases at a smaller size (about 60% fewer pixels) and redraw less often.
     Add ?perf=low or ?perf=high to the address to force a mode (remembered); ?perf=auto goes back to detection. */
  var LOW = (function () {
    var forced = (/[?&]perf=(low|high|auto)/.exec(location.search) || [])[1];
    try {
      if (forced) localStorage.setItem('clashoftrash.perf', forced);
      else forced = localStorage.getItem('clashoftrash.perf');
    } catch (e) { /* storage blocked: detect every time */ }
    if (forced === 'low') return true;
    if (forced === 'high') return false;
    var touch = !!window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    var mem = navigator.deviceMemory, cores = navigator.hardwareConcurrency; // deviceMemory is missing on iOS
    return touch && ((!!mem && mem <= 4) || (!!cores && cores <= 4));
  })();
  var RES = LOW ? 0.625 : 1; // backing pixels per drawing unit
  if (LOW) document.documentElement.classList.add('low-end');

  /* Graphics setting (gear menu), remembered in the browser. It controls how much grass is drawn:
     share = part of the swaying tufts, stubble = short blades per tile, flowers = chance of a clover flower,
     meadow = draw every Nth tuft around the village (0 = none). */
  var GFX_KEY = 'clashoftrash.graphics';
  var GFX_LEVELS = {
    low: { share: 0, stubble: 0, flowers: 0, meadow: 0 },
    medium: { share: 1 / 3, stubble: LOW ? 3 : 6, flowers: 0.06, meadow: 3 },
    high: { share: 1, stubble: LOW ? 8 : 18, flowers: 0.16, meadow: 1 }
  };
  var gfx = 'high';
  try {
    var savedGfx = localStorage.getItem(GFX_KEY);
    if (GFX_LEVELS.hasOwnProperty(savedGfx)) gfx = savedGfx;
  } catch (e) { /* storage blocked: stay on high */ }

  var PALETTE = {
    grass: ['#5eac41', '#5ba93e', '#58a63b'],
    soilLeft: '#6d4f2f',
    soilRight: '#7d5c38'
  };

  function hash(x, y, s) {
    var h =
      Math.imul(x | 0, 374761393) ^
      Math.imul(y | 0, 668265263) ^
      Math.imul(s | 0, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function tileCenter(x, y) {
    return {
      cx: OX + (x - y) * (TW / 2),
      cy: OY + (x + y) * (TH / 2)
    };
  }

  function diamondPath(ctx, cx, cy, inset) {
    inset = inset || 0;
    var hw = TW / 2 - inset;
    var hh = TH / 2 - inset / 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy - hh);
    ctx.lineTo(cx + hw, cy);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx - hw, cy);
    ctx.closePath();
  }

  function mapDiamondPath(ctx) {
    ctx.beginPath();
    ctx.moveTo(OX, OY - TH / 2);
    ctx.lineTo(OX + MAP_W / 2, OY + ((SIZE - 1) * TH) / 2);
    ctx.lineTo(OX, OY + (SIZE - 1) * TH + TH / 2);
    ctx.lineTo(OX - MAP_W / 2, OY + ((SIZE - 1) * TH) / 2);
    ctx.closePath();
  }

  function drawSlab(ctx) {
    var midY = OY + ((SIZE - 1) * TH) / 2;
    var botY = OY + (SIZE - 1) * TH + TH / 2;
    var leftX = OX - MAP_W / 2;
    var rightX = OX + MAP_W / 2;

    /* No drop shadow: the slab sits directly on the meadow so the village feels connected to the scenery. */

    /* Left soil face. */
    ctx.beginPath();
    ctx.moveTo(leftX, midY);
    ctx.lineTo(OX, botY);
    ctx.lineTo(OX, botY + DEPTH);
    ctx.lineTo(leftX, midY + DEPTH);
    ctx.closePath();
    ctx.fillStyle = PALETTE.soilLeft;
    ctx.fill();

    /* Right soil face. */
    ctx.beginPath();
    ctx.moveTo(rightX, midY);
    ctx.lineTo(OX, botY);
    ctx.lineTo(OX, botY + DEPTH);
    ctx.lineTo(rightX, midY + DEPTH);
    ctx.closePath();
    ctx.fillStyle = PALETTE.soilRight;
    ctx.fill();

    /* Soil strata. */
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 2;
    for (var i = 1; i < 3; i++) {
      var t = (DEPTH / 3) * i;
      ctx.beginPath();
      ctx.moveTo(leftX + 2, midY + t);
      ctx.lineTo(OX, botY + t);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(rightX - 2, midY + t);
      ctx.lineTo(OX, botY + t);
      ctx.stroke();
    }

    /* Grass base under every tile, so seams never show the page background. */
    mapDiamondPath(ctx);
    ctx.fillStyle = PALETTE.grass[1];
    ctx.fill();
  }

  /* A random point inside tile (x, y)'s diamond, a little in from the edges. i picks which point, s varies the pattern. */
  function tileSpot(c, x, y, i, s, seed) {
    var a = hash(x * 7 + i, y * 11 - i, seed + s), b = hash(x * 13 - i, y * 5 + i, seed + s + 4);
    return { px: c.cx + (a - b) * (TW / 2 * 0.8), py: c.cy + (a + b - 1) * (TH / 2 * 0.8) };
  }

  function drawTile(ctx, map, x, y) {
    var code = map.tiles[y][x];
    var variant = code % 4;
    var c = tileCenter(x, y);
    var seed = map.seed | 0;

    diamondPath(ctx, c.cx, c.cy, 0);
    ctx.fillStyle = PALETTE.grass[variant % PALETTE.grass.length];
    ctx.fill();

    /* Grass texture that stays still: soft mottling, short stubble and the odd clover flower. The taller grass tufts
       that sway in the wind are drawn on top of this every frame (see drawWind). Every position comes from hash(),
       so the lawn looks the same on each load. */
    function spot(i, s) { return tileSpot(c, x, y, i, s, seed); }

    /* Mottling: two faint light or dark blotches so the colour drifts across the lawn. */
    for (var m = 0; m < 2; m++) {
      var sp = spot(m + 40, 21);
      ctx.fillStyle = hash(x + m, y * 3, seed + 31) > 0.5 ? 'rgba(170,224,110,0.11)' : 'rgba(30,86,24,0.10)';
      ctx.beginPath();
      ctx.ellipse(sp.px, sp.py, 9 + hash(x, y + m, seed + 5) * 9, 4 + hash(x + m, y, seed + 6) * 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    /* Stubble: short, faint blades that fill in the lawn between the swaying tufts. */
    var stubDark = new Path2D(), stubLight = new Path2D();
    for (var i = 0; i < GFX_LEVELS[gfx].stubble; i++) {
      var t = spot(i + 20, 61);
      var sl = (hash(x * 3 + i, y * 7, seed + 63) - 0.5) * 2;
      (i % 2 ? stubLight : stubDark).moveTo(t.px, t.py);
      (i % 2 ? stubLight : stubDark).lineTo(t.px + sl, t.py - 2.2 - hash(x + i, y * 5, seed + 65) * 2.4);
    }
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = 'rgba(40,104,30,0.46)'; ctx.stroke(stubDark);
    ctx.strokeStyle = 'rgba(150,212,100,0.46)'; ctx.stroke(stubLight);
    /* A few tiles get a tiny clover flower. */
    if (hash(x * 17, y * 19, seed + 51) < GFX_LEVELS[gfx].flowers) {
      var f = spot(9, 55);
      var fc = ['#fff3bf', '#ffe27a', '#ffc2d6', '#e3f0ff'][Math.floor(hash(x, y, seed + 57) * 4)];
      ctx.strokeStyle = 'rgba(40,104,30,0.65)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(f.px, f.py + 3); ctx.lineTo(f.px, f.py); ctx.stroke();
      ctx.fillStyle = fc;
      ctx.beginPath(); ctx.arc(f.px, f.py - 0.5, 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,190,60,0.9)';
      ctx.beginPath(); ctx.arc(f.px, f.py - 0.5, 0.7, 0, Math.PI * 2); ctx.fill();
    }
  }

  /* Blend two '#rrggbb' colours: t = 0 gives a, t = 1 gives b. */
  function mixHex(a, b, t) {
    var pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
    function ch(sh) { return Math.round(((pa >> sh) & 255) * (1 - t) + ((pb >> sh) & 255) * t); }
    return 'rgb(' + ch(16) + ',' + ch(8) + ',' + ch(0) + ')';
  }

  /* ---------- tree model (shaded to look 3D) ----------
     One model for the village trees (game.js) and the painted meadow behind them.
     (x, y) is the foot of the trunk, u scales it (1 = village size), pine picks the conifer, and n makes each
     tree a little different (leaf colour, wobble of the leaf clumps). About 70 units wide, 72 (leafy) or 100 (pine) tall.
     The light comes from the top left: every leaf clump is a lit sphere, the trunk a round cylinder, every pine tier a cone,
     and the shadow falls to the lower right. */
  function drawTreeModel(c, x, y, u, pine, n) {
    n = n | 0;
    var G3 = [
      ['#1c4a24', '#37792f', '#5aae48', '#9ad96a'], // fresh green
      ['#17432a', '#2f6e3a', '#4fa264', '#88d098'], // cool, deep green
      ['#274f1c', '#487f2a', '#78b640', '#b9e06a']  // warm, golden green
    ][Math.floor(hash(n, 7, 91) * 3)];
    function j(i, k) { return (hash(n, i, 5 + (k || 0)) - 0.5) * 3; } // small wobble per clump
    c.save();
    c.translate(x, y);
    c.scale(u, u);

    /* Cast shadow: a soft pool thrown to the lower right, plus a darker contact shadow at the trunk. */
    c.save();
    c.translate(pine ? 9 : 8, 9);
    c.scale(1, 0.34);
    var sg = c.createRadialGradient(0, 0, 2, 0, 0, pine ? 30 : 34);
    sg.addColorStop(0, 'rgba(0,0,0,0.34)');
    sg.addColorStop(0.6, 'rgba(0,0,0,0.20)');
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = sg;
    c.beginPath(); c.arc(0, 0, pine ? 30 : 34, 0, Math.PI * 2); c.fill();
    c.restore();
    c.fillStyle = 'rgba(0,0,0,0.30)';
    c.beginPath(); c.ellipse(1, 8.5, 10, 3.4, 0, 0, Math.PI * 2); c.fill();

    /* Trunk: a rounded cylinder, bright on the left and dark on the right, with bark grooves and flared roots. */
    var tg = c.createLinearGradient(-8, 0, 8, 0);
    tg.addColorStop(0, '#b27a43');
    tg.addColorStop(0.32, '#85552b');
    tg.addColorStop(0.7, '#5a3719');
    tg.addColorStop(1, '#2f1c0d');
    c.fillStyle = tg;
    c.beginPath();
    c.moveTo(-9, 9); c.quadraticCurveTo(-4, 3, -3.6, -8); c.lineTo(-3.2, -30); c.lineTo(3.2, -30); c.lineTo(3.6, -8); c.quadraticCurveTo(4, 3, 9, 9);
    c.quadraticCurveTo(0, 12.5, -9, 9);
    c.closePath(); c.fill();
    c.strokeStyle = 'rgba(30,14,4,0.34)';
    c.lineWidth = 1; c.lineCap = 'round';
    c.beginPath();
    c.moveTo(-1, 6); c.lineTo(-1.4, -14); c.moveTo(1.6, 5); c.lineTo(1.4, -22); c.moveTo(-2.3, -16); c.lineTo(-2.2, -27);
    c.stroke();

    /* Soft shade where the leaves hang over the trunk. */
    var og = c.createLinearGradient(0, -30, 0, -8);
    og.addColorStop(0, 'rgba(0,0,0,0.45)');
    og.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = og;
    c.fillRect(-4, -30, 8, 22);

    var i, a, r;
    if (pine) {
      /* Conifer: four cone tiers, scalloped at the bottom. Each tier is lit on the left, dark on the right and
         darker towards its lower edge, and casts a shadow on the tier below. [bottom y, half width, tip y] */
      var tiers = [[-26, 25, -56], [-41, 21, -72], [-56, 16, -86], [-69, 11, -99]];
      for (i = 0; i < tiers.length; i++) {
        var by = tiers[i][0], hw = tiers[i][1], ty = tiers[i][2], mid = (ty + by) / 2, tone = 0.3 + i * 0.22;
        var tierPath = function () {
          c.beginPath();
          c.moveTo(0, ty);
          c.quadraticCurveTo(hw * 0.35, mid, hw, by);
          c.quadraticCurveTo(hw * 0.66, by + 5, hw * 0.33, by);
          c.quadraticCurveTo(0, by + 5, -hw * 0.33, by);
          c.quadraticCurveTo(-hw * 0.66, by + 5, -hw, by);
          c.quadraticCurveTo(-hw * 0.35, mid, 0, ty);
          c.closePath();
        };
        if (i > 0) { // shadow this tier throws on the one below it
          c.fillStyle = 'rgba(0,0,0,0.30)';
          c.beginPath(); c.ellipse(2, tiers[i][0] + 3, hw * 0.95, 6, 0, 0, Math.PI * 2); c.fill();
        }
        var cg = c.createLinearGradient(-hw, 0, hw, 0);
        cg.addColorStop(0, mixHex(G3[2], G3[3], tone));
        cg.addColorStop(0.42, mixHex(G3[1], G3[2], tone));
        cg.addColorStop(1, mixHex(G3[0], G3[1], tone * 0.5));
        tierPath();
        c.fillStyle = cg; c.fill();
        c.save();
        tierPath(); c.clip();
        var vg = c.createLinearGradient(0, ty, 0, by + 4);
        vg.addColorStop(0, 'rgba(0,0,0,0)');
        vg.addColorStop(0.55, 'rgba(0,0,0,0.06)');
        vg.addColorStop(1, 'rgba(0,0,0,0.38)');
        c.fillStyle = vg;
        c.fillRect(-hw, ty, hw * 2, by - ty + 6);
        c.strokeStyle = 'rgba(255,255,255,0.20)'; // light catching the left edge of the cone
        c.lineWidth = 1.6;
        c.beginPath(); c.moveTo(-0.5, ty + 1); c.quadraticCurveTo(-hw * 0.35, mid, -hw + 2, by - 1); c.stroke();
        c.restore();
        /* Needle clumps along the lower edge. */
        for (a = 0; a < 3; a++) {
          c.fillStyle = a === 1 ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.12)';
          c.beginPath();
          c.arc(-hw * (0.45 - a * 0.3) + j(i * 3 + a), by - 5 + (a === 1 ? 1 : -1) * 2, 2, 0, Math.PI * 2);
          c.fill();
        }
      }
    } else {
      /* Leafy tree: two limbs, then a ball of leaves built from lit spheres, drawn back to front. */
      c.strokeStyle = '#4a2d15';
      c.lineWidth = 3.4; c.lineCap = 'round';
      c.beginPath(); c.moveTo(0, -22); c.lineTo(-10, -35); c.moveTo(1, -25); c.lineTo(11, -37); c.stroke();

      var ball = function (bx, by2, br, tone) { // tone: 0 = in shade underneath, 1 = in full sun
        var g = c.createRadialGradient(bx - br * 0.38, by2 - br * 0.44, br * 0.06, bx, by2, br * 1.03);
        g.addColorStop(0, mixHex(G3[2], G3[3], tone));
        g.addColorStop(0.36, mixHex(G3[1], G3[2], tone));
        g.addColorStop(0.78, mixHex(G3[0], G3[1], tone * 0.7));
        g.addColorStop(1, G3[0]);
        c.fillStyle = g;
        c.beginPath(); c.arc(bx, by2, br, 0, Math.PI * 2); c.fill();
      };
      var balls = [ // [x, y, radius, tone]: back clumps first, sunlit crown last
        [-17, -40, 13, 0.30], [17, -41, 13, 0.18], [0, -52, 15, 0.55],
        [0, -35, 19, 0.12],
        [-12, -47, 15, 0.55], [12, -47, 14, 0.40],
        [0, -58, 14, 0.85],
        [-13, -57, 8, 1.00], [14, -56, 7, 0.65]
      ];
      for (i = 0; i < balls.length; i++) {
        ball(balls[i][0] + j(i), balls[i][1] + j(i, 9), balls[i][2], balls[i][3]);
      }
      /* Leaf flecks: bright on the sunny side, dark on the shaded side. */
      for (i = 0; i < 16; i++) {
        a = hash(n, i, 23) * Math.PI * 2;
        r = Math.sqrt(hash(n, i, 29)) * 0.82;
        var lx = Math.cos(a) * 23 * r, ly = -46 + Math.sin(a) * 18 * r;
        c.fillStyle = (lx + (ly + 46)) < -8 ? 'rgba(235,255,190,0.26)' : 'rgba(8,36,14,0.26)'; // upper left = sunny
        c.beginPath(); c.arc(lx, ly, 1.3 + hash(n, i, 31) * 1.3, 0, Math.PI * 2); c.fill();
      }
      /* Sun glint on the crown. */
      c.fillStyle = 'rgba(255,255,230,0.34)';
      c.beginPath(); c.ellipse(-9, -64, 4.5, 2.6, -0.5, 0, Math.PI * 2); c.fill();
    }
    c.restore();
  }

  /* The village trees never change shape, but drawTreeModel builds a dozen gradients per tree. Paint each tree once
     and stamp the picture on later redraws. */
  var treeCache = {}, treeCount = 0;
  var TREE_L = 44, TREE_T = 108, TREE_W = 92, TREE_H = 134; // picture size and where the trunk's foot sits, in map px
  function drawTreeSprite(c, x, y, pine, n) {
    var key = (pine ? 'p' : 't') + n, cv = treeCache[key];
    if (!cv) {
      if (treeCount >= 64) { treeCache = {}; treeCount = 0; }
      cv = treeCache[key] = document.createElement('canvas');
      treeCount++;
      cv.width = Math.ceil(TREE_W * RES);
      cv.height = Math.ceil(TREE_H * RES);
      var tc = cv.getContext('2d');
      tc.scale(cv.width / TREE_W, cv.height / TREE_H);
      drawTreeModel(tc, TREE_L, TREE_T, 1, pine, n);
    }
    c.drawImage(cv, x - TREE_L, y - TREE_T, TREE_W, TREE_H);
  }

  function drawLight(ctx) {
    ctx.save();
    mapDiamondPath(ctx);
    ctx.clip();
    var g = ctx.createLinearGradient(
      OX - MAP_W / 2,
      OY - TH / 2,
      OX + MAP_W / 2,
      OY + MAP_H / 2
    );
    g.addColorStop(0, 'rgba(255,255,255,0.07)');
    g.addColorStop(0.45, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.10)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function drawGrid(ctx) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    for (var s = 0; s < 2 * SIZE - 1; s++) {
      var x0 = Math.max(0, s - (SIZE - 1));
      var x1 = Math.min(SIZE - 1, s);
      for (var x = x0; x <= x1; x++) {
        var c = tileCenter(x, s - x);
        diamondPath(ctx, c.cx, c.cy, 0);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function render() {
    bctx.clearRect(0, 0, W, H);
    drawSlab(bctx);
    for (var s = 0; s < 2 * SIZE - 1; s++) {
      var x0 = Math.max(0, s - (SIZE - 1));
      var x1 = Math.min(SIZE - 1, s);
      for (var x = x0; x <= x1; x++) {
        drawTile(bctx, state.map, x, s - x);
      }
    }
    mapDiamondPath(bctx);
    bctx.strokeStyle = 'rgba(32,70,24,0.5)';
    bctx.lineWidth = 2;
    bctx.stroke();
    drawLight(bctx);
    if (SHOW_GRID) drawGrid(bctx);
    /* Keep a copy of the still lawn: every wind frame starts from it (see drawWind). */
    if (!staticCache) staticCache = document.createElement('canvas');
    if (staticCache.width !== base.width || staticCache.height !== base.height) { staticCache.width = base.width; staticCache.height = base.height; }
    var scx = staticCache.getContext('2d');
    scx.setTransform(1, 0, 0, 1, 0, 0);
    scx.clearRect(0, 0, staticCache.width, staticCache.height);
    scx.drawImage(base, 0, 0);
  }

  /* Screen point -> tile. Returns null outside the land. */
  function pickTile(px, py) {
    var u = (px - OX) / (TW / 2);
    var v = (py - OY) / (TH / 2);
    var fx = (u + v + 1) / 2;
    var fy = (v - u + 1) / 2;
    var x = Math.floor(fx);
    var y = Math.floor(fy);
    if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return null;
    return { x: x, y: y };
  }

  var state = { map: null };

  var base = document.getElementById('map');
  var overlay = document.getElementById('overlay');
  /* All drawing code keeps using W x H coordinates; the context transform shrinks it onto the canvas. */
  function sizeCanvas(cv) {
    cv.width = Math.round(W * RES);
    cv.height = Math.round(H * RES);
    var c = cv.getContext('2d');
    c.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
    return c;
  }
  var bctx = sizeCanvas(base);
  var octx = sizeCanvas(overlay);

  /* ---------- scenery backdrop ----------
     The village floats on a raised plateau; behind it this canvas paints the surrounding meadow, so the
     world does not stop at flat green. It is drawn once per load, sits behind #map and is transformed
     with it: panning and zooming reveal more of the same landscape at no per-frame cost. */
  var scenery = document.getElementById('scenery');
  var sctx = scenery ? scenery.getContext('2d') : null;
  var SCENERY_SCALE = 1.7;                    // the backdrop is 70% wider (and taller) than the land
  var SW = LOW ? 1200 : 2400;                 // backdrop pixels; kept lower than the map, it is only scenery
  var SH = Math.max(1, Math.round(SW * H / W));
  var SK = SW / (SCENERY_SCALE * W);          // backdrop pixels per map drawing unit

  if (sctx) { scenery.width = SW; scenery.height = SH; }

  /* Keep the backdrop centred behind the map when the fitted size changes (zoom.js calls this from layout). */
  function fitScenery() {
    if (!scenery || !base) return;
    var mw = base.clientWidth, mh = base.clientHeight;
    if (!mw || !mh) return;
    var w = mw * SCENERY_SCALE, h = mh * SCENERY_SCALE;
    scenery.style.width = w + 'px';
    scenery.style.height = h + 'px';
    scenery.style.left = ((mw - w) / 2) + 'px';
    scenery.style.top = ((mh - h) / 2) + 'px';
  }

  function seededRandom(seed) {
    var s = (seed >>> 0) || 1;
    return function () {
      s ^= s << 13; s >>>= 0;
      s ^= s >>> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  /* ---------- realistic forest ring ----------
     A CC0 aerial forest photo (Unsplash, via Wikimedia Commons) fades in around the painted meadow, so the
     village clearing melts into real treetops instead of a flat green field. It is decoded once and baked
     into a single faded layer, so panning and zooming stay free. If the image is missing, the meadow simply
     stays as it was. */
  /* Photo: "Aerial view of a forest 1" by Maria Mekht, CC0 (Unsplash, via Wikimedia Commons). */
  var FOREST_SRC = (window.assetUrl || function (p) { return p; })('/images/scenery/forest.jpg');
  var forestImg = new Image();
  var forestReady = false;
  var forestLayer = null;
  forestImg.onload = function () {
    forestReady = true;
    forestLayer = null;
    if (state.map) drawScenery(state.map.seed); // repaint once the photo is decoded
  };
  forestImg.src = FOREST_SRC;

  /* Cover-fit the photo and fade it out towards the village with an elliptical mask; grade it into the
     game's greens so the daylight and colours sit next to the map instead of clashing with it. */
  function buildForestLayer() {
    if (!forestReady || !forestImg.naturalWidth || !forestImg.naturalHeight) return null;
    var cv = document.createElement('canvas');
    cv.width = SW; cv.height = SH;
    var c = cv.getContext('2d');
    var s = Math.max(SW / forestImg.naturalWidth, SH / forestImg.naturalHeight);
    var iw = forestImg.naturalWidth * s, ih = forestImg.naturalHeight * s;
    c.drawImage(forestImg, (SW - iw) / 2, (SH - ih) / 2, iw, ih);
    c.globalCompositeOperation = 'source-atop';
    c.fillStyle = 'rgba(70,132,38,0.20)';
    c.fillRect(0, 0, SW, SH);
    c.fillStyle = 'rgba(210,235,160,0.07)';
    c.fillRect(0, 0, SW, SH);
    c.globalCompositeOperation = 'destination-in';
    var cx = SW / 2, cy = SH / 2, r = SH * 0.55;
    var mask = c.createRadialGradient(cx, cy, SH * 0.24, cx, cy, r);
    mask.addColorStop(0, 'rgba(0,0,0,0)');
    mask.addColorStop(0.45, 'rgba(0,0,0,0.05)');
    mask.addColorStop(0.62, 'rgba(0,0,0,0.55)');
    mask.addColorStop(0.85, 'rgba(0,0,0,0.95)');
    mask.addColorStop(1, 'rgba(0,0,0,1)');
    c.fillStyle = mask;
    c.fillRect(0, 0, SW, SH);
    return cv;
  }

  /* Paint the meadow around the village: rolling grass tones, bushes, boulders, flowers and trees.
     Positions are rejected inside the land itself, where the map would hide them anyway. */
  function drawScenery(seed) {
    if (!sctx) return;
    var sw = SW, sh = SH, k = SK;
    var rnd = seededRandom((seed >>> 0) ^ 0x9e3779b9);
    var islandCx = OX, islandCy = OY + MAP_H / 2 - TH / 2, islandHw = MAP_W / 2, islandHh = MAP_H / 2;
    var offX = (SCENERY_SCALE - 1) / 2 * W, offY = (SCENERY_SCALE - 1) / 2 * H;

    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.clearRect(0, 0, sw, sh);

    /* Ground: close to the village lawn at the centre and a little deeper at the edges, so the meadow
       flows out of the island instead of looking like a separate, sunken piece of ground. */
    var g = sctx.createLinearGradient(0, 0, sw * 0.24, sh);
    g.addColorStop(0, '#5aa23c');
    g.addColorStop(0.48, '#5eac41');
    g.addColorStop(1, '#4a8931');
    sctx.fillStyle = g;
    sctx.fillRect(0, 0, sw, sh);

    /* Warm clearing behind the village. */
    var glow = sctx.createRadialGradient(sw * 0.5, sh * 0.45, 0, sw * 0.5, sh * 0.45, sw * 0.55);
    glow.addColorStop(0, 'rgba(206,236,132,0.20)');
    glow.addColorStop(0.55, 'rgba(140,195,80,0.06)');
    glow.addColorStop(1, 'rgba(30,80,16,0)');
    sctx.fillStyle = glow;
    sctx.fillRect(0, 0, sw, sh);

    /* Broad, soft meadow patches. */
    for (var i = 0; i < 52; i++) {
      var px = rnd() * sw, py = rnd() * sh, pr = sw * (0.05 + rnd() * 0.20);
      var rg = sctx.createRadialGradient(px, py, 0, px, py, pr);
      rg.addColorStop(0, rnd() > 0.5 ? 'rgba(154,212,96,0.10)' : 'rgba(34,86,18,0.09)');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      sctx.fillStyle = rg;
      sctx.beginPath(); sctx.arc(px, py, pr, 0, Math.PI * 2); sctx.fill();
    }

    /* Fine grass speckles. */
    var specks = Math.round(sw * sh / 9000);
    for (i = 0; i < specks; i++) {
      sctx.fillStyle = rnd() > 0.5 ? 'rgba(160,220,110,0.22)' : 'rgba(38,90,22,0.24)';
      sctx.fillRect(rnd() * sw, rnd() * sh, 2, 2);
    }

    function outsideIsland(x, y, pad) {
      var mx = x / k - offX, my = y / k - offY;
      return Math.abs(mx - islandCx) / islandHw + Math.abs(my - islandCy) / islandHh > 1 + pad;
    }
    /* Normalised distance from the backdrop centre: keeps painted details in the clearing, off the photo. */
    function inClearing(x, y, d) {
      var nx = (x - sw / 2) / (sw / 2), ny = (y - sh / 2) / (sh / 2);
      return nx * nx + ny * ny < d * d;
    }

    /* Photo treetops around the clearing, under the painted details near the village. */
    if (forestReady) {
      if (!forestLayer) forestLayer = buildForestLayer();
      if (forestLayer) sctx.drawImage(forestLayer, 0, 0);
    }

    function shadow(x, y, rx, ry) {
      sctx.fillStyle = 'rgba(0,0,0,0.16)';
      sctx.beginPath(); sctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); sctx.fill();
    }
    function tree(x, y, s, pine) {
      drawTreeModel(sctx, x, y, k * s, pine, (x * 3 + y * 5) | 0); // same model as the village trees
    }
    function bush(x, y, s) {
      var u = k * s;
      shadow(x, y + 5 * u, 15 * u, 5 * u);
      sctx.fillStyle = '#2f6b2a';
      sctx.beginPath(); sctx.arc(x, y - 7 * u, 13 * u, 0, Math.PI * 2); sctx.fill();
      sctx.fillStyle = '#3f8a33';
      sctx.beginPath(); sctx.arc(x - 7 * u, y - 11 * u, 9 * u, 0, Math.PI * 2); sctx.fill();
      sctx.fillStyle = '#54a743';
      sctx.beginPath(); sctx.arc(x + 5 * u, y - 13 * u, 8 * u, 0, Math.PI * 2); sctx.fill();
      sctx.fillStyle = 'rgba(255,255,255,0.14)';
      sctx.beginPath(); sctx.arc(x + 7 * u, y - 16 * u, 3.4 * u, 0, Math.PI * 2); sctx.fill();
    }
    function boulder(x, y, s) {
      var u = k * s;
      shadow(x, y + 3 * u, 12 * u, 4.5 * u);
      sctx.beginPath();
      sctx.moveTo(x - 11 * u, y);
      sctx.lineTo(x - 8 * u, y - 9 * u);
      sctx.lineTo(x - 1 * u, y - 13 * u);
      sctx.lineTo(x + 8 * u, y - 9 * u);
      sctx.lineTo(x + 11 * u, y - 2 * u);
      sctx.lineTo(x + 5 * u, y + 2 * u);
      sctx.lineTo(x - 6 * u, y + 3 * u);
      sctx.closePath();
      sctx.fillStyle = '#8f9389';
      sctx.fill();
      sctx.beginPath();
      sctx.moveTo(x - 8 * u, y - 8 * u);
      sctx.lineTo(x - 1 * u, y - 13 * u);
      sctx.lineTo(x + 8 * u, y - 9 * u);
      sctx.lineTo(x + 1 * u, y - 6 * u);
      sctx.closePath();
      sctx.fillStyle = 'rgba(255,255,255,0.22)';
      sctx.fill();
    }
    function flowers(x, y) {
      var cols = ['#fff3bf', '#ffd75e', '#ff9fbd', '#d3e8ff'];
      for (var n = 0; n < 6; n++) {
        var fx = x + (rnd() - 0.5) * 20 * k, fy = y + (rnd() - 0.5) * 11 * k;
        sctx.strokeStyle = 'rgba(52,116,30,0.55)';
        sctx.lineWidth = Math.max(1, k);
        sctx.beginPath(); sctx.moveTo(fx, fy + 3.5 * k); sctx.lineTo(fx, fy); sctx.stroke();
        sctx.fillStyle = cols[(rnd() * cols.length) | 0];
        sctx.beginPath(); sctx.arc(fx, fy, 1.7 * k + 0.5, 0, Math.PI * 2); sctx.fill();
      }
    }
    function tuft(x, y) {
      for (var n = 0; n < 3; n++) {
        var tx = x + (n - 1) * 3.5 * k;
        sctx.strokeStyle = n === 1 ? 'rgba(34,88,24,0.55)' : 'rgba(126,196,82,0.5)';
        sctx.lineWidth = Math.max(1, 1.1 * k);
        sctx.beginPath(); sctx.moveTo(tx, y);
        sctx.quadraticCurveTo(tx - 2 * k, y - 6 * k, tx + (n - 1) * 2 * k, y - 11 * k);
        sctx.stroke();
      }
    }

    /* Ground-level details first. */
    for (i = 0; i < (LOW ? 90 : 240); i++) {
      var tx = rnd() * sw, ty = rnd() * sh;
      var every = GFX_LEVELS[gfx].meadow;
      if (every && i % every === 0 && outsideIsland(tx, ty, 0.01) && inClearing(tx, ty, 0.68)) tuft(tx, ty);
    }
    for (i = 0; i < (LOW ? 24 : 52); i++) {
      var fx = rnd() * sw, fy = rnd() * sh;
      if (outsideIsland(fx, fy, 0.02) && inClearing(fx, fy, 0.66)) flowers(fx, fy);
    }

    /* Then trees, bushes and boulders, depth-sorted so tall things overlap correctly. */
    var items = [], nTrees = LOW ? 34 : 74, nBushes = LOW ? 24 : 48, nRocks = LOW ? 12 : 26;
    /* The real forest brings its own treetops; the painted trees are only a fallback when the photo is missing.
       The random values are still drawn every time so bushes and rocks keep the same spots when the photo loads. */
    for (i = 0; i < nTrees; i++) {
      var x = rnd() * sw, y = rnd() * sh;
      var sc = 0.72 + rnd() * 0.8, kind = rnd() < 0.34 ? 'pine' : 'tree';
      if (!forestReady && outsideIsland(x, y, 0.045) && inClearing(x, y, 0.63)) items.push({ x: x, y: y, s: sc, t: kind });
    }
    for (i = 0; i < nBushes; i++) {
      var bx = rnd() * sw, by = rnd() * sh;
      if (outsideIsland(bx, by, 0.02) && inClearing(bx, by, 0.64)) items.push({ x: bx, y: by, s: 0.7 + rnd() * 0.7, t: 'bush' });
    }
    for (i = 0; i < nRocks; i++) {
      var rx = rnd() * sw, ry = rnd() * sh;
      if (outsideIsland(rx, ry, 0.02) && inClearing(rx, ry, 0.65)) items.push({ x: rx, y: ry, s: 0.55 + rnd() * 0.6, t: 'rock' });
    }
    items.sort(function (a, b) { return a.y - b.y; });
    items.forEach(function (it) {
      if (it.t === 'tree') tree(it.x, it.y, it.s, false);
      else if (it.t === 'pine') tree(it.x, it.y, it.s, true);
      else if (it.t === 'bush') bush(it.x, it.y, it.s);
      else boulder(it.x, it.y, it.s);
    });
  }

  /* ---------- wind in the grass ----------
     The still lawn lives in staticCache. About 30 times a second drawWind copies back the part of it that is on screen,
     then draws the grass tufts bent by a gust wave that rolls across the field in one direction (WIND.dx, WIND.dy),
     plus a faint light sheen that travels with the gusts. Only visible tiles are drawn, and the number of tufts is
     capped (windBudget, lowered automatically if frames get slow), so zooming in shows more tufts per tile.
     Set WIND.on = false to freeze the grass. People who ask their device for reduced motion get one still frame. */
  var staticCache = null;
  var tuftData = null;
  var TUFTS_PER_TILE = 12;              // swaying tufts a tile can hold when zoomed in (how thick the grass is)
  /* Tufts are drawn from a small picture sheet built once: VARIANTS_N shapes (columns of blade heights and leans),
     each pre-bent into SWAY_FRAMES poses. Stamping a picture is far cheaper than stroking three curves per tuft. */
  var VARIANTS_N = 8, SWAY_FRAMES = 20;
  var SPR_W = 24, SPR_H = 14, SPR_OX = 8, SPR_OY = 12; // one picture, in map px; (OX, OY) is the tuft's foot
  var sheet = null, sheetCW = 0, sheetCH = 0;
  var wlen = Math.hypot(0.93, 0.37);
  var WIND = {
    on: true,
    dx: 0.93 / wlen, dy: 0.37 / wlen,   // direction the wind blows on screen: to the right and a little down
    k: Math.PI * 2 / 900,               // gust spacing: one gust every 900 px of map
    speed: 1.7,                         // radians per second: how fast the gusts travel
    amp: 5.5,                           // how far a tuft's tips bend in a full gust (map px)
    flutter: 0.85                       // small extra shiver on top of the gust (map px)
  };
  var windMax = LOW ? 2000 : 8000;      // most tufts drawn per frame
  var windBudget = windMax;
  var windCost = 0;                     // running average of the time one frame takes (ms)
  var windRaf = 0, windLast = 0;
  var windFrameMs = LOW ? 66 : 33;      // 15 or 30 frames per second
  var visIdx = new Int32Array(SIZE * SIZE);
  var reducedMotion = !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function buildSheet() {
    var k = base.width / W;
    sheetCW = Math.ceil(SPR_W * k); sheetCH = Math.ceil(SPR_H * k);
    sheet = document.createElement('canvas');
    sheet.width = sheetCW * SWAY_FRAMES; sheet.height = sheetCH * VARIANTS_N;
    var c = sheet.getContext('2d');
    var colours = ['rgba(84,158,58,0.60)', 'rgba(36,96,28,0.60)', 'rgba(158,218,108,0.70)']; // left, middle, right blade
    var lo = -WIND.flutter, hi = WIND.amp + WIND.flutter;
    for (var v = 0; v < VARIANTS_N; v++) {
      for (var f = 0; f < SWAY_FRAMES; f++) {
        var sway = lo + (hi - lo) * f / (SWAY_FRAMES - 1);
        var w = Math.max(0, Math.min(1, sway / WIND.amp));
        c.setTransform(k, 0, 0, k, f * sheetCW, v * sheetCH);
        c.lineCap = 'round';
        c.lineWidth = 1.5;
        for (var n = 0; n < 3; n++) {
          var height = 4 + hash(v * 5, n * 3, 9) * 5.5;          // blade height
          var lean = (hash(v * 3 + n, v * 7, 13) - 0.5) * 4;     // resting lean of the tip
          var bx = SPR_OX + (n - 1) * 2.2, h = height * (1 - 0.10 * w);
          var tip = lean + sway * (height / 7);                  // tall blades bend more
          c.strokeStyle = colours[n];
          c.beginPath();
          c.moveTo(bx, SPR_OY);
          c.quadraticCurveTo(bx + tip * 0.3, SPR_OY - h * 0.6, bx + tip, SPR_OY - h);
          c.stroke();
        }
      }
    }
  }

  /* Where every tuft stands, which shape it has and how it flutters: worked out once per map. */
  function buildTufts(map) {
    var N = SIZE * SIZE, T = TUFTS_PER_TILE, seed = map.seed | 0;
    var d = { cx: new Float32Array(N), cy: new Float32Array(N), px: new Float32Array(N * T), py: new Float32Array(N * T),
      shape: new Uint8Array(N * T), ph: new Float32Array(N * T) };
    for (var y = 0; y < SIZE; y++) {
      for (var x = 0; x < SIZE; x++) {
        var idx = y * SIZE + x, c = tileCenter(x, y);
        d.cx[idx] = c.cx; d.cy[idx] = c.cy;
        for (var i = 0; i < T; i++) {
          var s = tileSpot(c, x, y, i, 3, seed), k = idx * T + i;
          d.px[k] = s.px; d.py[k] = s.py;
          d.ph[k] = hash(x * 3 + i, y * 5, seed + 17) * Math.PI * 2;
          d.shape[k] = Math.floor(hash(x * 5 + i, y * 3, seed + 9) * VARIANTS_N);
        }
      }
    }
    tuftData = d;
    if (!sheet) buildSheet();
  }

  function drawWind(t) {
    var d = tuftData;
    var share = GFX_LEVELS[gfx].share;
    if (!d || !staticCache || !share) return;
    var r = base.getBoundingClientRect();
    if (!r.width || !r.height) return;
    /* The part of the map that is on screen, in map units. */
    var ux = W / r.width, uy = H / r.height;
    var x0 = Math.max(0, -r.left * ux - 48), x1 = Math.min(W, (window.innerWidth - r.left) * ux + 48);
    var y0 = Math.max(0, -r.top * uy - 64), y1 = Math.min(H, (window.innerHeight - r.top) * uy + 24);
    if (reducedMotion) { x0 = 0; x1 = W; y0 = 0; y1 = H; } // one still frame for the whole map
    if (x1 <= x0 || y1 <= y0) return; // the map is off screen

    /* Start from the still lawn. */
    var kx = base.width / W, ky = base.height / H;
    var qx = Math.floor(x0 * kx), qy = Math.floor(y0 * ky);
    var qw = Math.min(base.width - qx, Math.ceil((x1 - x0) * kx) + 2), qh = Math.min(base.height - qy, Math.ceil((y1 - y0) * ky) + 2);
    bctx.save();
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.clearRect(qx, qy, qw, qh);
    bctx.drawImage(staticCache, qx, qy, qw, qh, qx, qy, qw, qh);
    bctx.restore();

    /* Tiles on screen, and how many tufts each can afford. */
    var n = 0;
    for (var i = 0; i < SIZE * SIZE; i++) {
      if (d.cx[i] >= x0 - TW && d.cx[i] <= x1 + TW && d.cy[i] >= y0 - TH && d.cy[i] <= y1 + TH + 12) visIdx[n++] = i;
    }
    if (!n) return;
    var per = reducedMotion ? TUFTS_PER_TILE : Math.max(1, Math.min(LOW ? 5 : TUFTS_PER_TILE, Math.floor(windBudget / n)));

    var wt = t * WIND.speed, wk = WIND.k;
    var lo = -WIND.flutter, perSway = (SWAY_FRAMES - 1) / (WIND.amp + 2 * WIND.flutter);
    bctx.save();
    for (var v = 0; v < n; v++) {
      var base0 = visIdx[v] * TUFTS_PER_TILE;
      /* A fixed random number per tile rounds fractions up or down, so medium stays at a third of high even when
         high only has a few tufts per tile. */
      var count = Math.floor(per * share + hash(visIdx[v], 7, 401));
      for (var j = 0; j < count; j++) {
        var k = base0 + j, px = d.px[k], py = d.py[k];
        var phi = (px * WIND.dx + py * WIND.dy) * wk - wt;   // same wave for every tuft: it travels along the wind
        var w = 0.5 + 0.5 * Math.sin(phi);                   // 0 in the lulls, 1 at the crest of a gust
        w *= w;
        var sway = w * WIND.amp + Math.sin(phi * 3.3 - wt * 1.6 + d.ph[k]) * (0.35 + 0.5 * w); // push of the gust + a little flutter
        var f = ((sway - lo) * perSway + 0.5) | 0;
        f = f < 0 ? 0 : f >= SWAY_FRAMES ? SWAY_FRAMES - 1 : f;
        bctx.drawImage(sheet, f * sheetCW, d.shape[k] * sheetCH, sheetCW, sheetCH, px - SPR_OX, py - SPR_OY, SPR_W, SPR_H);
      }
    }
    bctx.restore();

    /* The sheen repaints the whole visible lawn, so only High on a capable device gets it. */
    if (gfx !== 'high' || LOW) return;
    bctx.save();

    /* Sheen: bands of light that ride the gusts (same wave as the tufts). */
    mapDiamondPath(bctx);
    bctx.clip();
    var pmax = W * WIND.dx + H * WIND.dy, STOPS = 28;
    var g = bctx.createLinearGradient(0, 0, WIND.dx * pmax, WIND.dy * pmax);
    for (var s = 0; s <= STOPS; s++) {
      var a = 0.5 + 0.5 * Math.sin((s / STOPS) * pmax * wk - wt);
      g.addColorStop(s / STOPS, 'rgba(255,255,205,' + (a * a * 0.075).toFixed(3) + ')');
    }
    bctx.fillStyle = g;
    bctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    bctx.restore();
  }

  function windLoop(now) {
    windRaf = requestAnimationFrame(windLoop);
    /* While the view is being dragged or zoomed, spend the frames on that: the grass updates a third as often. */
    if (now - windLast < (now < busyUntil ? windFrameMs * 3 : windFrameMs)) return;
    if (document.querySelector('.modal:not([hidden])')) return; // a window is open over the village
    windLast = now;
    var t0 = performance.now();
    drawWind(now / 1000);
    /* If frames get slow, draw fewer tufts; if there is room again, bring them back. */
    windCost = windCost * 0.9 + (performance.now() - t0) * 0.1;
    if (windCost > 12 && windBudget > 900) windBudget = Math.max(900, windBudget * 0.85);
    else if (windCost < 4 && windBudget < windMax) windBudget = Math.min(windMax, windBudget * 1.05);
  }
  var busyUntil = 0;
  var viewportEl = document.getElementById('viewport');
  function markBusy() { busyUntil = performance.now() + 200; }
  if (viewportEl) {
    viewportEl.addEventListener('wheel', markBusy, { capture: true, passive: true });
    viewportEl.addEventListener('pointermove', function (e) { if (e.buttons) markBusy(); }, { capture: true, passive: true });
  }
  function startWind() {
    if (windRaf || !WIND.on || !GFX_LEVELS[gfx].share || reducedMotion || document.hidden) return;
    windRaf = requestAnimationFrame(windLoop);
  }
  function stopWind() {
    if (windRaf) cancelAnimationFrame(windRaf);
    windRaf = 0;
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) stopWind(); else startWind(); });

  function load(seed) {
    state.map = Grassland.generateGrassland(seed >>> 0, SIZE);
    render();
    buildTufts(state.map);
    drawWind(0);   // first frame straight away, so the tufts are there before the animation starts
    startWind();
    drawScenery(state.map.seed);
    octx.clearRect(0, 0, W, H);
    history.replaceState(null, '', '?seed=' + state.map.seed);
  }

  /* Switch graphics level and repaint the lawn and meadow straight away. */
  function setGraphics(level) {
    if (!GFX_LEVELS.hasOwnProperty(level) || level === gfx) return;
    gfx = level;
    try { localStorage.setItem(GFX_KEY, level); } catch (e) { /* storage blocked: lasts until reload */ }
    stopWind();
    render();
    drawWind(0);
    startWind();
    drawScenery(state.map.seed);
  }

  /* ---------- sun shadows ----------
     The sun is never drawn: it sits off screen at the upper left (see .sun in game.css), matching the light on the
     art. A shadow runs (x, y) map pixels for every pixel of height of the thing casting it. */
  var SUN = { x: 0.95, y: 0.42, shade: 'rgba(8,20,48,' };

  /* A block standing on a ground diamond: half width hw, height h, centred on (cx, cy). */
  function castShadow(c, cx, cy, hw, h) {
    var ox = SUN.x * h, oy = SUN.y * h;
    c.save();
    for (var i = 0; i < 2; i++) { // a wide faint pass under a tighter one gives a soft edge without costly blur
      var w = hw + (i ? 0 : 5), t = w / 2;
      c.beginPath();
      c.moveTo(cx, cy - t);
      c.lineTo(cx + ox, cy - t + oy);
      c.lineTo(cx + w + ox, cy + oy);
      c.lineTo(cx + ox, cy + t + oy);
      c.lineTo(cx, cy + t);
      c.lineTo(cx - w, cy);
      c.closePath();
      c.fillStyle = SUN.shade + (i ? '0.22)' : '0.11)');
      c.fill();
    }
    c.restore();
  }

  /* A long soft oval for round or small things (trees, troops) standing on tile (x, y). */
  function blobShadow(c, x, y, h, width) {
    var p = tileCenter(x, y), ox = SUN.x * h, oy = SUN.y * h;
    c.save();
    c.fillStyle = SUN.shade + '0.22)';
    c.beginPath();
    c.ellipse(p.cx + ox / 2, p.cy + oy / 2, Math.hypot(ox, oy) / 2 + width / 2, width / 2, Math.atan2(oy, ox), 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  /* Shared API used by game.js (buildings, drag and drop). */
  window.IsoMap = {
    SIZE: SIZE, TW: TW, TH: TH, W: W, H: H,
    overlay: overlay, octx: octx,
    lowEnd: LOW, sizeCanvas: sizeCanvas,
    fitScenery: fitScenery,
    getGraphics: function () { return gfx; },
    setGraphics: setGraphics,
    drawTreeModel: drawTreeModel,
    drawTreeSprite: drawTreeSprite,
    castShadow: castShadow,
    blobShadow: blobShadow,
    tileCenter: tileCenter,
    diamondPath: diamondPath,
    pickTile: pickTile
  };

  var match = /[?&]seed=(\d+)/.exec(location.search);
  load(match ? Number(match[1]) : 1337);
})();
