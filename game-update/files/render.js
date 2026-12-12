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
    var topY = OY - TH / 2;
    var midY = OY + ((SIZE - 1) * TH) / 2;
    var botY = OY + (SIZE - 1) * TH + TH / 2;
    var leftX = OX - MAP_W / 2;
    var rightX = OX + MAP_W / 2;
    var oy = DEPTH + 12;

    /* Soft shadow under the floating land. */
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(OX, topY + oy);
    ctx.lineTo(rightX, midY + oy);
    ctx.lineTo(rightX, midY + DEPTH + oy);
    ctx.lineTo(OX, botY + DEPTH + oy);
    ctx.lineTo(leftX, midY + DEPTH + oy);
    ctx.lineTo(leftX, midY + oy);
    ctx.closePath();
    ctx.fillStyle = 'rgba(0,0,0,0.20)';
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 26;
    ctx.fill();
    ctx.restore();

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

  function load(seed) {
    state.map = Grassland.generateGrassland(seed >>> 0, SIZE);
    render();
    octx.clearRect(0, 0, W, H);
    history.replaceState(null, '', '?seed=' + state.map.seed);
  }

  /* Shared API used by game.js (buildings, drag and drop). */
  window.IsoMap = {
    SIZE: SIZE, TW: TW, TH: TH, W: W, H: H,
    overlay: overlay, octx: octx,
    lowEnd: LOW, sizeCanvas: sizeCanvas,
    tileCenter: tileCenter,
    diamondPath: diamondPath,
    pickTile: pickTile
  };

  var match = /[?&]seed=(\d+)/.exec(location.search);
  load(match ? Number(match[1]) : 1337);
})();
