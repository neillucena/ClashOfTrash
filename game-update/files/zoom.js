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

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function vw() { return viewport.clientWidth; }
  function vh() { return viewport.clientHeight; }

  /* Zoom 1 fits the whole map; maxScale lets phones zoom in far enough to tap buildings comfortably. */
  function layout() {
    baseW = Math.min(vw(), vh() * RATIO);
    baseH = baseW / RATIO;
    wrap.style.width = baseW + 'px';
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

  function centre() { return { x: vw() / 2, y: vh() / 2 }; }

  /* Opening view: whole map on wide screens; on tall ones zoom in on the middle (the Town Hall).
     Phones get a closer start even when held sideways, so the village is readable instead of a
     tiny diamond lost in the middle of a mostly empty map. */
  function home() {
    layout();
    var cover = vh() / baseH;
    scale = clamp(cover * 0.8, 1, 2.6);
    if (Math.min(vw(), vh()) <= 520) scale = Math.max(scale, 1.55); // phone-sized screen: start zoomed in
    tx = (vw() - baseW * scale) / 2;
    ty = (vh() - baseH * scale) / 2;
    apply();
  }

  function local(e) {
    var r = viewport.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  viewport.addEventListener('wheel', function (e) {
    e.preventDefault();
    var p = local(e);
    zoomAt(scale * Math.exp(-e.deltaY * 0.0015), p.x, p.y);
  }, { passive: false });

  document.getElementById('zoomIn').addEventListener('click', function () { var c = centre(); zoomAt(scale * 1.4, c.x, c.y); });
  document.getElementById('zoomOut').addEventListener('click', function () { var c = centre(); zoomAt(scale / 1.4, c.x, c.y); });
  document.getElementById('zoomReset').addEventListener('click', home);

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
      var c = centre(), oldW = baseW;
      var mx = (c.x - tx) / (oldW * scale), my = (c.y - ty) / (baseH * scale);
      layout();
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

  window.Zoom = { home: home };
  home();
})();
