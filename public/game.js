/* Buildings: sidebar palette, drag & drop placement on the isometric field. */
(function () {
  'use strict';

  var G = window.IsoMap;
  var SIZE = G.SIZE, TW = G.TW, TH = G.TH, W = G.W, H = G.H;
  var overlay = G.overlay, octx = G.octx;

  var FOOT = 3;                         // each building covers 3 x 3 tiles
  var SPRITE_W = 302, SPRITE_H = 256;   // source art size
  var SCALE = (FOOT * TW) / 300;        // art floor (~300px wide) -> footprint width
  var STORE_BASE = 'clashoftrash.save.v2';
  var STORE_KEY = STORE_BASE; // becomes STORE_BASE + '.' + userId once someone logs in
  var STARTING_GOLD = 2000;             // gold at the start of a new game
  var STARTING_GRAINS = 0;              // grains at the start of a new game
  var FARM_RATE = 2;                    // grains per second produced by EACH placed Farm
  var GRAINS_PER_GOLD = 5;              // market rate: sell this many grains to get 1 gold
  var TOWN_HALL_ID = 'isometricroomtileset (67).png';
  var TOWN_HALL_POS = { x: 14, y: 14 }; // centre of the 32x32 field

  var canvas = document.getElementById('buildings');
  canvas.width = W;
  canvas.height = H;
  var ctx = canvas.getContext('2d');

  var palette = document.getElementById('palette');
  var sidebar = document.getElementById('sidebar');
  var ghost = document.getElementById('ghost');
  var countEl = document.getElementById('count');
  var goldEl = document.getElementById('gold');
  var coinEl = document.getElementById('coin');
  var grainsEl = document.getElementById('grains');
  var grainCoinEl = document.getElementById('grainCoin');
  var shopGrainsEl = document.getElementById('shopGrains');
  var shopGrainCoinEl = document.getElementById('shopGrainCoin');
  var toastEl = document.getElementById('toast');
  var editBtn = document.getElementById('editBtn');
  var shopBtn = document.getElementById('shopBtn');
  var shopEl = document.getElementById('shop');
  var shopGrid = document.getElementById('shopGrid');
  var shopGoldEl = document.getElementById('shopGold');
  var shopCoinEl = document.getElementById('shopCoin');
  var marketEl = document.getElementById('market');
  var marketGoldEl = document.getElementById('marketGold');
  var marketGoldCoinEl = document.getElementById('marketGoldCoin');
  var marketGrainsEl = document.getElementById('marketGrains');
  var marketGrainCoinEl = document.getElementById('marketGrainCoin');
  var marketRateEl = document.getElementById('marketRate');
  var marketAmountEl = document.getElementById('marketAmount');
  var marketGetEl = document.getElementById('marketGet');
  var marketSellBtn = document.getElementById('marketSell');
  var hudNameEl = document.getElementById('hudName');
  var hudXpFill = document.getElementById('hudXpFill');
  var hudXpText = document.getElementById('hudXpText');
  var hudXpBar = document.getElementById('hudXpBar');
  var editing = false;
  var toastTimer = null;

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 1800);
  }

  var GRAIN_ICON = '/images/grains.png?v=2'; // rice icon (public/images/grains.png)

  function grainHTML() {
    return '<img class="coin" alt="" draggable="false" src="' + GRAIN_ICON + '">';
  }

  function coinHTML() {
    return coinSrc
      ? '<img class="coin" alt="" draggable="false" src="' + coinSrc + '">'
      : '<span class="coin default"></span>';
  }

  /* Refresh the gold counter, the Shop popup and the sidebar. */
  function updateShop() {
    goldEl.textContent = gold.toLocaleString();
    shopGoldEl.textContent = gold.toLocaleString();
    grainsEl.textContent = Math.floor(grains).toLocaleString();
    shopGrainsEl.textContent = Math.floor(grains).toLocaleString();
    updateMarket();
    Array.prototype.forEach.call(shopGrid.children, function (el) {
      var b = byId[el.dataset.id];
      var poor = !!b && b.price > gold;
      el.classList.toggle('poor', poor);
      el.querySelector('button').disabled = poor;
      var n = inv[el.dataset.id] || 0;
      el.querySelector('.owned').textContent = n ? 'Owned: ' + n : '';
    });
  }

  /* Sidebar: only buildings that were paid for and are not placed yet. */
  function renderPalette() {
    palette.innerHTML = '';
    var any = false;
    catalog.forEach(function (b) {
      var n = inv[b.id] || 0;
      if (b.townHall || n <= 0) return;
      any = true;
      var el = document.createElement('div');
      el.className = 'item';
      el.dataset.id = b.id;
      el.title = b.name + ' (owned: ' + n + ')';
      el.innerHTML = '<img alt="" draggable="false"><span></span><div class="qty"></div>';
      el.querySelector('img').src = b.src;
      el.querySelector('span').textContent = b.name;
      el.querySelector('.qty').textContent = 'x' + n;
      palette.appendChild(el);
    });
    if (!any) {
      var e = document.createElement('div');
      e.className = 'empty';
      e.textContent = 'No unplaced buildings. Buy some in the Shop.';
      palette.appendChild(e);
    }
  }

  function addInv(id, d) {
    inv[id] = Math.max(0, (inv[id] || 0) + d);
    if (!inv[id]) delete inv[id];
  }

  /* ---------- Player HUD: display name + experience bar ---------- */

  /* XP needed to go from level L to L+1: 100, 150, 200, ... */
  function xpNeeded(level) { return 100 + (level - 1) * 50; }

  function levelInfo() {
    var level = 1, left = Math.floor(xp);
    while (left >= xpNeeded(level)) { left -= xpNeeded(level); level++; }
    return { level: level, into: left, need: xpNeeded(level) };
  }

  function updateHud() {
    var i = levelInfo();
    hudXpFill.style.width = (i.into / i.need * 100) + '%';
    hudXpText.textContent = 'Lv ' + i.level + ' \u00b7 ' + i.into.toLocaleString() + ' / ' + i.need.toLocaleString();
    hudXpBar.setAttribute('aria-valuenow', i.into);
    hudXpBar.setAttribute('aria-valuemax', i.need);
  }

  function addXp(n) {
    if (!(n > 0)) return;
    var before = levelInfo().level;
    xp += n;
    var after = levelInfo().level;
    updateHud();
    if (after > before) toast('Level up! You are now level ' + after);
  }

  /* ---------- Shop popup ---------- */

  function buildShop() {
    shopGrid.innerHTML = '';
    catalog.forEach(function (b) {
      if (b.townHall) return;
      var el = document.createElement('div');
      el.className = 'shop-item';
      el.dataset.id = b.id;
      el.innerHTML = '<img alt="" draggable="false" loading="lazy"><div class="name"></div><div class="owned"></div>' +
        '<div class="price"></div><button type="button" class="btn small primary">Buy</button>';
      el.querySelector('img').src = b.src;
      el.querySelector('.name').textContent = b.name + (b.farm ? ' (+' + FARM_RATE + '/s)' : '');
      el.querySelector('.price').innerHTML = coinHTML() + b.price.toLocaleString();
      shopGrid.appendChild(el);
    });
  }

  function openShop() { shopEl.hidden = false; updateShop(); }
  function closeShop() { shopEl.hidden = true; }

  shopBtn.addEventListener('click', openShop);
  document.getElementById('shopClose').addEventListener('click', closeShop);
  shopEl.addEventListener('pointerdown', function (e) { if (e.target === shopEl) closeShop(); });
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !shopEl.hidden) closeShop(); });

  shopGrid.addEventListener('click', function (e) {
    var btn = e.target.closest('button');
    var item = e.target.closest('.shop-item');
    if (!btn || !item || btn.disabled) return;
    var b = byId[item.dataset.id];
    if (!b || b.price > gold) { toast('Not enough gold'); return; }
    gold -= b.price;
    addXp(Math.floor(b.price / 10)); // buying earns experience
    addInv(b.id, 1);
    save();
    renderPalette();
    updateShop();
    toast('Bought ' + b.name + '. Press Edit Base to place it.');
  });

  /* ---------- Town Hall market: sell grains for gold ---------- */

  function farmCount() {
    return placed.filter(function (b) { return byId[b.id] && byId[b.id].farm; }).length;
  }

  function marketAmount() {
    var n = Math.floor(Number(marketAmountEl.value));
    if (!isFinite(n) || n < 0) n = 0;
    return Math.min(n, Math.floor(grains));
  }

  /* Refresh balances and the "you get" preview (does nothing while closed). */
  function updateMarket() {
    if (marketEl.hidden) return;
    var have = Math.floor(grains);
    marketGoldEl.textContent = gold.toLocaleString();
    marketGrainsEl.textContent = have.toLocaleString();
    var amt = marketAmount();
    var get = Math.floor(amt / GRAINS_PER_GOLD);
    marketGetEl.textContent = get.toLocaleString();
    marketSellBtn.disabled = get < 1;
  }

  function openMarket() {
    marketRateEl.textContent = GRAINS_PER_GOLD + ' grains = 1 gold';
    marketAmountEl.value = '';
    marketEl.hidden = false;
    updateMarket();
    marketAmountEl.focus();
  }
  function closeMarket() { marketEl.hidden = true; }

  function sellGrains(amount) {
    var get = Math.floor(amount / GRAINS_PER_GOLD);
    if (get < 1) { toast('Need at least ' + GRAINS_PER_GOLD + ' grains to sell'); return; }
    grains -= get * GRAINS_PER_GOLD;
    gold += get;
    addXp(get); // 1 XP per gold earned at the market
    marketAmountEl.value = '';
    save();
    updateShop();
    toast('Sold ' + (get * GRAINS_PER_GOLD).toLocaleString() + ' grains for ' + get.toLocaleString() + ' gold');
  }

  marketAmountEl.addEventListener('input', updateMarket);
  marketAmountEl.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') sellGrains(marketAmount());
  });
  marketSellBtn.addEventListener('click', function () { sellGrains(marketAmount()); });
  marketEl.addEventListener('click', function (e) {
    var q = e.target.closest('[data-sell]');
    if (!q) return;
    var v = q.dataset.sell;
    var amt = v === 'max' ? Math.floor(grains) : Math.min(Number(v), Math.floor(grains));
    marketAmountEl.value = amt;
    updateMarket();
  });
  document.getElementById('marketClose').addEventListener('click', closeMarket);
  marketEl.addEventListener('pointerdown', function (e) { if (e.target === marketEl) closeMarket(); });
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !marketEl.hidden) closeMarket(); });

  /* ---------- Edit Base toggle ---------- */

  function setEditing(on) {
    editing = on;
    document.body.classList.toggle('editing', on);
    editBtn.textContent = on ? 'Done' : 'Edit Base';
    editBtn.classList.toggle('active', on);
    if (on) { renderPalette(); closeMarket(); }
    octx.clearRect(0, 0, W, H);
  }

  editBtn.addEventListener('click', function () { setEditing(!editing); });

  var catalog = [];      // [{id, name, src, price, townHall}]
  var byId = {};         // id -> catalog entry
  var gold = STARTING_GOLD;
  var grains = STARTING_GRAINS;
  var xp = 0;            // experience points (level is derived from this)
  var coinSrc = null;    // currency icon (null = drawn default coin)
  var images = {};       // id -> Image
  var masks = {};        // id -> ImageData (for click hit-testing)
  var inv = {};          // id -> number of paid-for buildings not placed yet
  var placed = [];       // [{uid, id, x, y}]
  var nextUid = 1;
  var drag = null;

  /* ---------- helpers ---------- */

  function toCanvas(e) {
    var r = overlay.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
  }

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  /* Screen position of the sprite's top-left for a footprint anchored at (x, y). */
  function spriteOrigin(x, y) {
    var c = G.tileCenter(x + FOOT - 1, y + FOOT - 1); // front-most tile
    return {
      x: c.cx - (SPRITE_W * SCALE) / 2,
      y: c.cy + TH / 2 - SPRITE_H * SCALE
    };
  }

  function drawSprite(c, id, x, y, alpha) {
    var img = images[id];
    if (!img || !img.complete || !img.naturalWidth) return;
    var o = spriteOrigin(x, y);
    c.save();
    c.globalAlpha = alpha == null ? 1 : alpha;
    c.imageSmoothingEnabled = false;
    c.drawImage(img, o.x, o.y, SPRITE_W * SCALE, SPRITE_H * SCALE);
    c.restore();
  }

  function occupied(ignoreUid) {
    var grid = {};
    placed.forEach(function (b) {
      if (b.uid === ignoreUid) return;
      for (var dx = 0; dx < FOOT; dx++)
        for (var dy = 0; dy < FOOT; dy++) grid[(b.x + dx) + ',' + (b.y + dy)] = true;
    });
    return grid;
  }

  function canPlace(x, y, ignoreUid) {
    if (x < 0 || y < 0 || x + FOOT > SIZE || y + FOOT > SIZE) return false;
    var grid = occupied(ignoreUid);
    for (var dx = 0; dx < FOOT; dx++)
      for (var dy = 0; dy < FOOT; dy++) if (grid[(x + dx) + ',' + (y + dy)]) return false;
    return true;
  }

  /* ---------- drawing ---------- */

  function sortedBuildings() {
    return placed.slice().sort(function (a, b) { return a.x + a.y - (b.x + b.y) || a.x - b.x; });
  }

  function drawBuildings() {
    ctx.clearRect(0, 0, W, H);
    sortedBuildings().forEach(function (b) {
      if (drag && drag.building && drag.building.uid === b.uid) return;
      drawSprite(ctx, b.id, b.x, b.y);
    });
    countEl.textContent = placed.length + ' placed';
  }

  function footprint(c, x, y, fill, stroke) {
    for (var dx = 0; dx < FOOT; dx++) {
      for (var dy = 0; dy < FOOT; dy++) {
        var t = G.tileCenter(x + dx, y + dy);
        G.diamondPath(c, t.cx, t.cy, 1);
        c.fillStyle = fill;
        c.fill();
        c.strokeStyle = stroke;
        c.lineWidth = 1.5;
        c.stroke();
      }
    }
  }

  function drawOverlay(hover) {
    octx.clearRect(0, 0, W, H);
    if (drag && drag.tile) {
      var ok = drag.valid;
      footprint(octx, drag.tile.x, drag.tile.y,
        ok ? 'rgba(120,255,120,0.30)' : 'rgba(255,80,70,0.38)',
        ok ? 'rgba(200,255,200,0.9)' : 'rgba(255,170,160,0.9)');
      drawSprite(octx, drag.id, drag.tile.x, drag.tile.y, ok ? 0.9 : 0.55);
    } else if (hover) {
      var c = G.tileCenter(hover.x, hover.y);
      G.diamondPath(octx, c.cx, c.cy, 1);
      octx.fillStyle = 'rgba(255,255,255,0.22)';
      octx.fill();
      octx.strokeStyle = 'rgba(255,255,255,0.95)';
      octx.lineWidth = 2;
      octx.stroke();
    }
  }

  /* ---------- hit testing (pixel-accurate, topmost first) ---------- */

  function maskFor(id) {
    if (masks[id]) return masks[id];
    var img = images[id];
    if (!img || !img.naturalWidth) return null;
    var c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    var cx = c.getContext('2d');
    cx.drawImage(img, 0, 0);
    masks[id] = cx.getImageData(0, 0, c.width, c.height);
    return masks[id];
  }

  function buildingAt(p) {
    var list = sortedBuildings();
    for (var i = list.length - 1; i >= 0; i--) {
      var b = list[i];
      var o = spriteOrigin(b.x, b.y);
      var u = Math.floor((p.x - o.x) / SCALE);
      var v = Math.floor((p.y - o.y) / SCALE);
      if (u < 0 || v < 0 || u >= SPRITE_W || v >= SPRITE_H) continue;
      var m = maskFor(b.id);
      if (m && m.data[(v * m.width + u) * 4 + 3] > 20) return b;
    }
    return null;
  }

  /* ---------- drag & drop ---------- */

  function overSidebar(e) {
    var r = sidebar.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  }

  function setGhost(e) {
    var r = overlay.getBoundingClientRect();
    var w = SPRITE_W * SCALE * (r.width / W);
    ghost.style.width = w + 'px';
    ghost.style.transform = 'translate(' + (e.clientX - w / 2) + 'px,' + (e.clientY - w * 0.55) + 'px)';
  }

  function startDrag(e, opts) {
    drag = {
      kind: opts.kind, id: opts.id, building: opts.building || null,
      offX: opts.offX, offY: opts.offY, tile: null, valid: false, pointerId: e.pointerId
    };
    ghost.src = images[opts.id] ? images[opts.id].src : '';
    document.body.classList.add('dragging');
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey);
    drawBuildings();
    update(e);
  }

  function update(e) {
    var removing = drag.kind === 'move' && !byId[drag.id].townHall && overSidebar(e);
    sidebar.classList.toggle('danger', removing);
    drag.removing = removing;

    var tile = removing ? null : G.pickTile(toCanvas(e).x, toCanvas(e).y);
    if (tile) {
      var ax = clamp(tile.x - drag.offX, 0, SIZE - FOOT);
      var ay = clamp(tile.y - drag.offY, 0, SIZE - FOOT);
      drag.tile = { x: ax, y: ay };
      drag.valid = canPlace(ax, ay, drag.building && drag.building.uid);
    } else {
      drag.tile = null;
      drag.valid = false;
    }
    ghost.style.display = drag.tile ? 'none' : 'block';
    if (!drag.tile) setGhost(e);
    drawOverlay();
  }

  function endDrag() {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    window.removeEventListener('keydown', onKey);
    document.body.classList.remove('dragging');
    sidebar.classList.remove('danger');
    ghost.style.display = 'none';
    drag = null;
    drawBuildings();
    drawOverlay();
  }

  function onMove(e) { if (drag && e.pointerId === drag.pointerId) update(e); }

  function onUp(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    update(e);
    if (drag.removing && drag.building) {
      placed = placed.filter(function (b) { return b.uid !== drag.building.uid; });
      addInv(drag.id, 1); // back into storage (already paid for)
    } else if (drag.tile && drag.valid) {
      if (drag.building) {
        drag.building.x = drag.tile.x;
        drag.building.y = drag.tile.y;
      } else {
        placed.push({ uid: nextUid++, id: drag.id, x: drag.tile.x, y: drag.tile.y });
        addInv(drag.id, -1);
      }
    }
    save();
    endDrag();
    renderPalette();
    updateShop();
  }

  function onCancel() { endDrag(); }
  function onKey(e) { if (e.key === 'Escape') endDrag(); }

  /* From the sidebar: grab a new building. */
  palette.addEventListener('pointerdown', function (e) {
    if (e.button !== 0 || drag || !editing) return;
    var item = e.target.closest('.item');
    if (!item || !(inv[item.dataset.id] > 0)) return;
    e.preventDefault();
    startDrag(e, { kind: 'new', id: item.dataset.id, offX: 1, offY: 1 });
  });

  /* From the field: pick up a placed building (keeps the grab offset). */
  overlay.addEventListener('pointerdown', function (e) {
    if (e.button !== 0 || drag || !editing) return;
    var p = toCanvas(e);
    var b = buildingAt(p);
    if (!b) return;
    e.preventDefault();
    var t = G.pickTile(p.x, p.y);
    startDrag(e, {
      kind: 'move', id: b.id, building: b,
      offX: t ? clamp(t.x - b.x, 0, FOOT - 1) : 1,
      offY: t ? clamp(t.y - b.y, 0, FOOT - 1) : 1
    });
  });

  /* Highlight a building: its footprint plus a soft white glow over the sprite's own pixels. */
  var tintCanvas = document.createElement('canvas');
  function highlightBuilding(b) {
    octx.clearRect(0, 0, W, H);
    footprint(octx, b.x, b.y, 'rgba(255,255,255,0.16)', 'rgba(255,255,255,0.8)');
    var img = images[b.id];
    if (!img || !img.naturalWidth) return;
    tintCanvas.width = img.naturalWidth;
    tintCanvas.height = img.naturalHeight;
    var t = tintCanvas.getContext('2d');
    t.clearRect(0, 0, tintCanvas.width, tintCanvas.height);
    t.drawImage(img, 0, 0);
    t.globalCompositeOperation = 'source-atop';
    t.fillStyle = 'rgba(255,255,255,0.35)';
    t.fillRect(0, 0, tintCanvas.width, tintCanvas.height);
    var o = spriteOrigin(b.x, b.y);
    octx.save();
    octx.imageSmoothingEnabled = false;
    octx.drawImage(tintCanvas, o.x, o.y, SPRITE_W * SCALE, SPRITE_H * SCALE);
    octx.restore();
  }

  /* Outside Edit Base, clicking the Town Hall opens the market (needs a placed Farm). */
  function townHallAt(e) {
    var b = buildingAt(toCanvas(e));
    return b && byId[b.id] && byId[b.id].townHall ? b : null;
  }

  overlay.addEventListener('click', function (e) {
    if (editing || drag || !townHallAt(e)) return;
    if (!farmCount()) { toast('Build a Farm first to sell grains at the Town Hall'); return; }
    openMarket();
  });

  /* Hover feedback when not dragging. */
  overlay.addEventListener('pointermove', function (e) {
    if (drag) return;
    if (!editing) {
      var hb = buildingAt(toCanvas(e));
      var isHall = !!hb && !!byId[hb.id] && byId[hb.id].townHall;
      overlay.style.cursor = isHall ? 'pointer' : 'default';
      if (hb) highlightBuilding(hb); else octx.clearRect(0, 0, W, H);
      return;
    }
    var p = toCanvas(e);
    var b = buildingAt(p);
    overlay.style.cursor = b ? 'grab' : 'crosshair';
    drawOverlay(b ? null : G.pickTile(p.x, p.y));
    if (b) {
      octx.clearRect(0, 0, W, H);
      footprint(octx, b.x, b.y, 'rgba(255,255,255,0.12)', 'rgba(255,255,255,0.7)');
    }
  });
  overlay.addEventListener('pointerleave', function () { if (!drag) octx.clearRect(0, 0, W, H); });
  overlay.style.touchAction = 'none';

  /* Gold no longer grows by itself. Grains come only from Farms: every placed Farm adds FARM_RATE grains per second.
     Uses the real clock (not the tick count) so throttled background tabs still produce the right amount. */
  var lastTick = Date.now();
  setInterval(function () {
    var now = Date.now();
    var dt = Math.max(0, (now - lastTick) / 1000);
    lastTick = now;
    var farms = farmCount();
    if (!farms) return;
    grains += farms * FARM_RATE * dt;
    updateShop();
  }, 1000);
  setInterval(save, 5000);
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', function () { if (document.hidden) save(); });

  /* ---------- persistence ---------- */

  function newGame() {
    gold = STARTING_GOLD;
    grains = STARTING_GRAINS;
    xp = 0;
    inv = {};
    nextUid = 1;
    placed = [{ uid: nextUid++, id: TOWN_HALL_ID, x: TOWN_HALL_POS.x, y: TOWN_HALL_POS.y }];
  }

  function snapshot() {
    return {
      gold: gold,
      grains: grains,
      savedAt: Date.now(),
      inv: Object.assign({}, inv, { _xp: Math.floor(xp) }), // XP rides along in inv so no database change is needed
      placed: placed.map(function (b) { return { id: b.id, x: b.x, y: b.y }; })
    };
  }

  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(snapshot())); } catch (err) { /* ignore */ }
    if (window.Game && typeof window.Game.onSave === 'function') window.Game.onSave(snapshot());
  }

  /* Load a save object (from localStorage or the cloud) into the game. */
  function applyData(data) {
    newGame();
    try {
      if (!data || !Array.isArray(data.placed)) return;
      placed = [];
      data.placed.forEach(function (b) {
        if (byId[b.id] && canPlace(b.x, b.y)) placed.push({ uid: nextUid++, id: b.id, x: b.x, y: b.y });
      });
      if (!placed.some(function (b) { return b.id === TOWN_HALL_ID; })) {
        placed.push({ uid: nextUid++, id: TOWN_HALL_ID, x: TOWN_HALL_POS.x, y: TOWN_HALL_POS.y });
      }
      if (typeof data.gold === 'number' && data.gold >= 0) gold = data.gold;
      if (typeof data.grains === 'number' && data.grains >= 0) grains = data.grains;
      /* Catch up on the time that passed since this save (refresh, closed tab, offline). */
      if (typeof data.savedAt === 'number' && data.savedAt > 0) {
        var secs = Math.max(0, (Date.now() - data.savedAt) / 1000);
        grains += farmCount() * FARM_RATE * secs;
      }
      lastTick = Date.now();
      if (data.inv && typeof data.inv._xp === 'number' && data.inv._xp > 0) xp = data.inv._xp;
      if (data.inv && typeof data.inv === 'object') {
        Object.keys(data.inv).forEach(function (id) {
          var n = Math.floor(Number(data.inv[id]));
          if (byId[id] && !byId[id].townHall && n > 0) inv[id] = n;
        });
      }
    } catch (err) { newGame(); }
  }

  function restore() {
    var data = null;
    try { data = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (err) { /* ignore */ }
    applyData(data);
  }

  function refreshAll() {
    drawBuildings();
    renderPalette();
    updateShop();
    updateHud();
  }

  /* Hooks used by auth.js (Supabase cloud save). */
  window.Game = {
    ready: false,
    onSave: null,
    snapshot: snapshot,
    load: function (data) { applyData(data); refreshAll(); try { localStorage.setItem(STORE_KEY, JSON.stringify(snapshot())); } catch (e) { /* ignore */ } },
    onReady: function () {},
    setName: function (n) { hudNameEl.textContent = n || 'Player'; },
    /* Each account gets its own local save slot so accounts never share a world. */
    setUser: function (uid, blank) {
      STORE_KEY = uid ? STORE_BASE + '.' + uid : STORE_BASE;
      if (blank) newGame(); else restore();
      refreshAll();
    },
    /* Fresh world: starting gold + Town Hall only. */
    reset: function () {
      newGame();
      refreshAll();
      try { localStorage.setItem(STORE_KEY, JSON.stringify(snapshot())); } catch (e) { /* ignore */ }
    }
  };

  /* ---------- boot ---------- */

  fetch('/api/currency')
    .then(function (r) { return r.json(); })
    .catch(function () { return { icon: null }; })
    .then(function (c) {
      coinSrc = c.icon; // gold icon from images/assets/currency
      coinEl.outerHTML = coinHTML().replace('class="coin', 'id="coin" class="coin');
      shopCoinEl.outerHTML = coinHTML();
      grainCoinEl.outerHTML = grainHTML();
      shopGrainCoinEl.outerHTML = grainHTML();
      marketGoldCoinEl.outerHTML = coinHTML();
      marketGrainCoinEl.outerHTML = grainHTML();
      return fetch('/api/buildings');
    })
    .then(function (r) { return r.json(); })
    .then(function (list) {
      catalog = list;
      var pending = list.length;
      list.forEach(function (b) {
        byId[b.id] = b;
        var img = new Image();
        img.onload = img.onerror = function () {
          if (--pending === 0) { newGame(); refreshAll(); window.Game.ready = true; window.Game.onReady(); } // world is loaded later by auth.js (per account)
          else if (placed.length) drawBuildings();
        };
        img.src = b.src;
        images[b.id] = img;

      });
      buildShop();
      updateShop();
    })
    .catch(function () {
      palette.textContent = 'Could not load buildings. Start the app with "npm start".';
    });
})();
