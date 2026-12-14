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

  function drawTile(ctx, map, x, y) {
    var code = map.tiles[y][x];
    var variant = code % 4;
    var c = tileCenter(x, y);
    var seed = map.seed | 0;

    diamondPath(ctx, c.cx, c.cy, 0);
    ctx.fillStyle = PALETTE.grass[variant % PALETTE.grass.length];
    ctx.fill();

    /* Sparse lawn texture, kept inside the diamond. */
    ctx.save();
    diamondPath(ctx, c.cx, c.cy, 5);
    ctx.clip();
    for (var i = 0; i < 4; i++) {
      var px = Math.round(c.cx + (hash(x * 7 + i, y * 11 - i, seed + 3) - 0.5) * (TW - 18));
      var py = Math.round(c.cy + (hash(x * 13 - i, y * 5 + i, seed + 7) - 0.5) * (TH - 10));
      ctx.fillStyle = i % 2 ? 'rgba(64,127,42,0.28)' : 'rgba(124,196,90,0.25)';
      ctx.fillRect(px, py, 2, 2);
    }
    ctx.restore();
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
      var u = k * s;
      shadow(x, y + 9 * u, 19 * u, 7 * u);
      sctx.fillStyle = '#6b4323';
      sctx.fillRect(x - 4 * u, y - 26 * u, 8 * u, 34 * u);
      sctx.fillStyle = 'rgba(255,255,255,0.12)';
      sctx.fillRect(x - 4 * u, y - 26 * u, 3 * u, 34 * u);
      if (pine) {
        sctx.fillStyle = '#2e6b2c';
        sctx.beginPath(); sctx.moveTo(x, y - 74 * u); sctx.lineTo(x + 22 * u, y - 34 * u); sctx.lineTo(x - 22 * u, y - 34 * u); sctx.closePath(); sctx.fill();
        sctx.fillStyle = '#3f8a37';
        sctx.beginPath(); sctx.moveTo(x, y - 86 * u); sctx.lineTo(x + 17 * u, y - 50 * u); sctx.lineTo(x - 17 * u, y - 50 * u); sctx.closePath(); sctx.fill();
        sctx.fillStyle = '#55a847';
        sctx.beginPath(); sctx.moveTo(x, y - 96 * u); sctx.lineTo(x + 12 * u, y - 66 * u); sctx.lineTo(x - 12 * u, y - 66 * u); sctx.closePath(); sctx.fill();
      } else {
        sctx.fillStyle = '#2f6b2a';
        sctx.beginPath(); sctx.arc(x, y - 38 * u, 22 * u, 0, Math.PI * 2); sctx.fill();
        sctx.fillStyle = '#3f8a33';
        sctx.beginPath(); sctx.arc(x - 9 * u, y - 44 * u, 16 * u, 0, Math.PI * 2); sctx.fill();
        sctx.fillStyle = '#54a743';
        sctx.beginPath(); sctx.arc(x + 8 * u, y - 50 * u, 14 * u, 0, Math.PI * 2); sctx.fill();
        sctx.fillStyle = 'rgba(255,255,255,0.16)';
        sctx.beginPath(); sctx.arc(x + 12 * u, y - 56 * u, 6 * u, 0, Math.PI * 2); sctx.fill();
      }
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
      if (outsideIsland(tx, ty, 0.01) && inClearing(tx, ty, 0.68)) tuft(tx, ty);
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

  function load(seed) {
    state.map = Grassland.generateGrassland(seed >>> 0, SIZE);
    render();
    drawScenery(state.map.seed);
    octx.clearRect(0, 0, W, H);
    history.replaceState(null, '', '?seed=' + state.map.seed);
  }

  /* Shared API used by game.js (buildings, drag and drop). */
  window.IsoMap = {
    SIZE: SIZE, TW: TW, TH: TH, W: W, H: H,
    overlay: overlay, octx: octx,
    lowEnd: LOW, sizeCanvas: sizeCanvas,
    fitScenery: fitScenery,
    tileCenter: tileCenter,
    diamondPath: diamondPath,
    pickTile: pickTile
  };

  var match = /[?&]seed=(\d+)/.exec(location.search);
  load(match ? Number(match[1]) : 1337);
})();
