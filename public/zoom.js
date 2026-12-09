/* Zoom & pan for the plains: wheel / pinch / +- buttons to zoom, drag to pan.
   Left-drag pans outside Edit Base; in Edit Base use middle/right mouse, Space+drag or two fingers
   so building drag & drop keeps working. */
(function () {
  'use strict';

  var MIN = 1, MAX = 4;
  var viewport = document.getElementById('viewport');
  var wrap = document.getElementById('canvasWrap');
  var overlay = document.getElementById('overlay');
  if (!viewport || !wrap || !overlay) return;

  var scale = 1, tx = 0, ty = 0;
  var spaceDown = false;
  var pan = null;          // active one-pointer pan
  var pointers = {};       // id -> {x, y} for pinch
  var pinch = null;
  var suppressClick = false;

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function apply() {
    var w = viewport.clientWidth, h = viewport.clientHeight;
    tx = clamp(tx, w - w * scale, 0);
    ty = clamp(ty, h - h * scale, 0);
    wrap.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + scale + ')';
    viewport.classList.toggle('zoomed', scale > 1.001);
    var l = document.getElementById('zoomLevel');
    if (l) l.textContent = Math.round(scale * 100) + '%';
  }

  /* Zoom to ns keeping the viewport point (px, py) fixed. */
  function zoomAt(ns, px, py) {
    ns = clamp(ns, MIN, MAX);
    var k = ns / scale;
    tx = px - (px - tx) * k;
    ty = py - (py - ty) * k;
    scale = ns;
    apply();
  }

  function centre() {
    return { x: viewport.clientWidth / 2, y: viewport.clientHeight / 2 };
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
  document.getElementById('zoomReset').addEventListener('click', function () { scale = 1; tx = 0; ty = 0; apply(); });

  window.addEventListener('keydown', function (e) {
    if (e.code === 'Space' && !/INPUT|TEXTAREA/.test((e.target || {}).tagName || '')) {
      spaceDown = true;
      if (document.body.classList.contains('editing')) e.preventDefault();
    }
  });
  window.addEventListener('keyup', function (e) { if (e.code === 'Space') spaceDown = false; });
  window.addEventListener('resize', apply);

  function pinchDist() {
    var ids = Object.keys(pointers);
    var a = pointers[ids[0]], b = pointers[ids[1]];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
  }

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
    var editing = document.body.classList.contains('editing');
    var wantPan = editing ? (e.button === 1 || e.button === 2 || (e.button === 0 && spaceDown)) : (e.button === 0 || e.button === 1);
    if (!wantPan || scale <= 1.001) return;
    pan = { id: e.pointerId, sx: e.clientX, sy: e.clientY, tx: tx, ty: ty, moved: false };
    overlay.setPointerCapture(e.pointerId);
    e.stopImmediatePropagation();
    e.preventDefault();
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
      if (Math.abs(dx) + Math.abs(dy) > 4) pan.moved = true;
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
      overlay.style.cursor = '';
    }
  }
  overlay.addEventListener('pointerup', release, true);
  overlay.addEventListener('pointercancel', release, true);

  /* A drag that panned must not count as a click on the Town Hall. */
  overlay.addEventListener('click', function (e) {
    if (suppressClick) { suppressClick = false; e.stopImmediatePropagation(); }
  }, true);

  overlay.addEventListener('contextmenu', function (e) {
    if (document.body.classList.contains('editing')) e.preventDefault();
  });

  apply();
})();
