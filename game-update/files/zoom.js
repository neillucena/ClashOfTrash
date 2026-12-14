/* Full-screen zoom & pan for the village: wheel / pinch / +- buttons to zoom, drag to pan.
   Left-drag pans outside Edit mode; in Edit mode use middle/right mouse, Space+drag or two fingers
   so building drag & drop keeps working.

   The map is fitted inside the screen at zoom 1 ("contain") and starts a little closer on tall screens
   (phones), the way Clash of Clans opens on your village. When the zoomed map is smaller than the screen
   it stays centred; when bigger, panning stops at its edges. */
(function () {
  'use strict';

  var MAX = 6;
  var viewport = document.getElementById('viewport');
  var wrap = document.getElementById('canvasWrap');
  var overlay = document.getElementById('overlay');
  if (!viewport || !wrap || !overlay) return;

  var RATIO = (window.IsoMap && window.IsoMap.W && window.IsoMap.H) ? window.IsoMap.W / window.IsoMap.H : 1.92;
  var baseW = 0, baseH = 0;          // map size on screen at zoom 1
  var scale = 1, tx = 0, ty = 0;
  var spaceDown = false;
  var pan = null;                    // active one-pointer pan
  var pointers = {};                 // id -> {x, y} for pinch
  var pinch = null;
  var suppressClick = false;
  var raf = 0;
  var sunWorld = document.getElementById('sunWorld');
  var anchor = null;                 // the opening view: where the sunlight was placed over the village

  function cancelZoomAnim() {
    if (zoomRaf) { cancelAnimationFrame(zoomRaf); zoomRaf = 0; }
    zoomGoal = null;
    if (homeRaf) { cancelAnimationFrame(homeRaf); homeRaf = 0; }
  }

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function vw() { return viewport.clientWidth; }
  function vh() { return viewport.clientHeight; }

  /* Zoom 1 fits the whole map; maxScale lets phones zoom in far enough to tap buildings comfortably. */
  function layout() {
    baseW = Math.min(vw(), vh() * RATIO);
    baseH = baseW / RATIO;
    wrap.style.width = baseW + 'px';
    if (window.IsoMap && window.IsoMap.fitScenery) window.IsoMap.fitScenery(); // keep the meadow centred behind it
  }
  function maxScale() { return Math.max(MAX, (vh() / baseH) * 1.6); }

  function clampPan() {
    var sw = baseW * scale, sh = baseH * scale;
    tx = sw <= vw() ? (vw() - sw) / 2 : clamp(tx, vw() - sw, 0);
    ty = sh <= vh() ? (vh() - sh) / 2 : clamp(ty, vh() - sh, 0);
  }

  function paint() {
    raf = 0;
    wrap.style.transform = 'translate3d(' + tx + 'px,' + ty + 'px,0) scale(' + scale + ')';
    if (sunWorld && anchor) { // the sunlight stays over the same spot of the village
      var k = scale / anchor.s;
      sunWorld.style.transform = 'translate3d(' + (tx - k * anchor.x) + 'px,' + (ty - k * anchor.y) + 'px,0) scale(' + k + ')';
    }
    viewport.classList.toggle('zoomed', baseW * scale > vw() + 1 || baseH * scale > vh() + 1);
    var l = document.getElementById('zoomLevel');
    if (l) l.textContent = Math.round(scale * 100) + '%';
  }

  /* Batch transform writes into one per frame (pinch and wheel fire many events). */
  function apply() {
    clampPan();
    if (!raf) raf = requestAnimationFrame(paint);
  }

  /* Zoom to ns keeping the viewport point (px, py) fixed. */
  function zoomAt(ns, px, py) {
    ns = clamp(ns, 1, maxScale());
    var k = ns / scale;
    tx = px - (px - tx) * k;
    ty = py - (py - ty) * k;
    scale = ns;
    apply();
  }

  /* Eased zoom: wheel and buttons nudge a target and the view glides to it. */
  var zoomGoal = null, zoomRaf = 0;
  function animateZoomTo(ns, px, py) {
    ns = clamp(ns, 1, maxScale());
    if (!zoomGoal) zoomGoal = { s: scale, px: px, py: py };
    zoomGoal.s = ns;
    zoomGoal.px = px;
    zoomGoal.py = py;
    if (!zoomRaf) zoomRaf = requestAnimationFrame(zoomStep);
  }
  function zoomStep() {
    zoomRaf = 0;
    if (!zoomGoal) return;
    var d = zoomGoal.s - scale;
    if (Math.abs(d) < 0.002) {
      zoomAt(zoomGoal.s, zoomGoal.px, zoomGoal.py);
      zoomGoal = null;
      return;
    }
    zoomAt(scale + d * 0.18, zoomGoal.px, zoomGoal.py);
    zoomRaf = requestAnimationFrame(zoomStep);
  }

  /* Reset glides back to the opening view (scale + position eased together). */
  function homeTarget() {
    layout();
    var cover = vh() / baseH;
    var hs = clamp(cover * 0.8, 1, 2.6);
    if (Math.min(vw(), vh()) <= 520) hs = Math.max(hs, 1.55);
    anchor = { s: hs, x: (vw() - baseW * hs) / 2, y: (vh() - baseH * hs) / 2 };
    return anchor;
  }
  var homeRaf = 0;
  function homeSmooth() {
    var tg = homeTarget();
    var fs = scale, fx = tx, fy = ty, t0 = performance.now(), D = 340;
    if (homeRaf) cancelAnimationFrame(homeRaf);
    function step(now) {
      homeRaf = 0;
      var k = Math.min(1, (now - t0) / D);
      var e = 1 - Math.pow(1 - k, 3); // ease-out cubic
      scale = fs + (tg.s - fs) * e;
      tx = fx + (tg.x - fx) * e;
      ty = fy + (tg.y - fy) * e;
      clampPan();
      if (!raf) raf = requestAnimationFrame(paint);
      if (k < 1) homeRaf = requestAnimationFrame(step);
    }
    homeRaf = requestAnimationFrame(step);
  }

  function centre() { return { x: vw() / 2, y: vh() / 2 }; }

  /* Opening view: whole map on wide screens; on tall ones zoom in on the middle (the Town Hall).
     Phones get a closer start even when held sideways, so the village is readable instead of a
     tiny diamond lost in the middle of a mostly empty map. */
  function home() {
    var tg = homeTarget();
    scale = tg.s; tx = tg.x; ty = tg.y;
    apply();
  }

  function local(e) {
    var r = viewport.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  viewport.addEventListener('wheel', function (e) {
    e.preventDefault();
    var p = local(e);
    var from = zoomGoal ? zoomGoal.s : scale;
    animateZoomTo(from * Math.exp(-e.deltaY * 0.0018), p.x, p.y);
  }, { passive: false });

  document.getElementById('zoomIn').addEventListener('click', function () { var c = centre(); animateZoomTo((zoomGoal ? zoomGoal.s : scale) * 1.35, c.x, c.y); });
  document.getElementById('zoomOut').addEventListener('click', function () { var c = centre(); animateZoomTo((zoomGoal ? zoomGoal.s : scale) / 1.35, c.x, c.y); });
  document.getElementById('zoomReset').addEventListener('click', homeSmooth);

  window.addEventListener('keydown', function (e) {
    if (e.code === 'Space' && !/INPUT|TEXTAREA/.test((e.target || {}).tagName || '')) {
      spaceDown = true;
      if (document.body.classList.contains('editing')) e.preventDefault();
    }
  });
  window.addEventListener('keyup', function (e) { if (e.code === 'Space') spaceDown = false; });

  /* Keep the same point of the map in the centre when the window or phone rotates. */
  var resizeT = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeT);
    resizeT = setTimeout(function () {
      cancelZoomAnim();
      var c = centre(), oldW = baseW;
      var mx = (c.x - tx) / (oldW * scale), my = (c.y - ty) / (baseH * scale);
      homeTarget(); // lays out for the new screen size and re-places the sunlight
      tx = vw() / 2 - mx * baseW * scale;
      ty = vh() / 2 - my * baseH * scale;
      apply();
    }, 60);
  });

  function pinchDist() {
    var ids = Object.keys(pointers);
    var a = pointers[ids[0]], b = pointers[ids[1]];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
  }

  function canPan() { return baseW * scale > vw() + 1 || baseH * scale > vh() + 1; }

  /* Capture phase so we can stop game.js from starting a building drag / hover while panning. */
  overlay.addEventListener('pointerdown', function (e) {
    pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
    if (Object.keys(pointers).length === 2) {
      pan = null;
      cancelZoomAnim();
      var m = pinchDist();
      pinch = { d: m.d, scale: scale };
      e.stopImmediatePropagation();
      e.preventDefault();
      return;
    }
    if (document.body.classList.contains('placing') && window.Game && window.Game.pendHit && window.Game.pendHit(e)) return; // dragging the new building, not the map
    var editing = document.body.classList.contains('editing');
    var wantPan = editing ? (e.button === 1 || e.button === 2 || (e.button === 0 && spaceDown)) : (e.button === 0 || e.button === 1);
    if (!wantPan || !canPan()) return;
    cancelZoomAnim();
    pan = { id: e.pointerId, sx: e.clientX, sy: e.clientY, tx: tx, ty: ty, moved: false };
    overlay.setPointerCapture(e.pointerId);
    /* Outside Edit mode a plain tap must still reach game.js (to open buildings), so only stop the event in Edit mode. */
    if (editing) { e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);

  overlay.addEventListener('pointermove', function (e) {
    if (pointers[e.pointerId]) pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
    if (pinch && Object.keys(pointers).length >= 2) {
      var m = pinchDist(), r = viewport.getBoundingClientRect();
      zoomAt(pinch.scale * (m.d / pinch.d), m.cx - r.left, m.cy - r.top);
      e.stopImmediatePropagation();
      return;
    }
    if (pan && e.pointerId === pan.id) {
      var dx = e.clientX - pan.sx, dy = e.clientY - pan.sy;
      if (Math.abs(dx) + Math.abs(dy) > 6) pan.moved = true;
      if (!pan.moved) return;
      tx = pan.tx + dx;
      ty = pan.ty + dy;
      apply();
      e.stopImmediatePropagation();
    }
  }, true);

  function release(e) {
    delete pointers[e.pointerId];
    if (Object.keys(pointers).length < 2) pinch = null;
    if (pan && e.pointerId === pan.id) {
      suppressClick = pan.moved;
      pan = null;
    }
  }
  overlay.addEventListener('pointerup', release, true);
  overlay.addEventListener('pointercancel', release, true);

  /* A drag that panned must not count as a click on a building. */
  overlay.addEventListener('click', function (e) {
    if (suppressClick) { suppressClick = false; e.stopImmediatePropagation(); }
  }, true);

  overlay.addEventListener('contextmenu', function (e) {
    if (document.body.classList.contains('editing')) e.preventDefault();
  });

  /* view() is the live camera; the snow (ui.js) follows it. */
  window.Zoom = { home: home, view: function () { return { s: scale, x: tx, y: ty }; } };
  home();
})();
