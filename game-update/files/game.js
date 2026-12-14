/* Buildings: sidebar palette, drag & drop placement on the isometric field. */
(function () {
  'use strict';

  var G = window.IsoMap;
  var SIZE = G.SIZE, TW = G.TW, TH = G.TH, W = G.W, H = G.H;
  var overlay = G.overlay, octx = G.octx;

  var FOOT = 3;                         // a building covers 3 x 3 tiles unless its catalog entry has another size
  var SPRITE_W = 302, SPRITE_H = 256;   // source art size

  function sizeOf(id) { var d = byId[id] || byId[String(id).replace(/@2$/, '')]; return (d && d.size) || FOOT; }          // tiles per side
  function scaleOf(id) { return (sizeOf(id) * TW) / 300; }                     // art floor (~300px wide) -> footprint width
  function midOf(b) { return (sizeOf(b.id) - 1) / 2; }                         // anchor tile -> footprint centre
  var STORE_BASE = 'clashoftrash.save.v2';
  var STORE_KEY = STORE_BASE; // becomes STORE_BASE + '.' + userId once someone logs in
  var STARTING_GOLD = 2000;             // gold at the start of a new game
  var STARTING_GRAINS = 0;              // grains at the start of a new game
  var GOLD_CAP_BASE = 20000;            // gold storage without Banks; each finished Bank adds its goldCap (20,000, see server.js)
  var PRICE_STEP = 0.2;                 // each one you already own adds 20% of the base price to the next (walls excluded)
  var FARM_RATES = [10, 20];            // grains per second produced by EACH placed Farm: level 1, level 2
  var FARM_RATE = FARM_RATES[0];
  function farmRateAt(lvl) { return FARM_RATES[Math.min(Math.max(1, lvl || 1), FARM_RATES.length) - 1]; }
  var FARM_CAPS = [20000, 30000];       // most grains ONE Farm can stack up before it is collected: level 1, level 2
  function farmCapAt(lvl) { return FARM_CAPS[Math.min(Math.max(1, lvl || 1), FARM_CAPS.length) - 1]; }
  var START_POP = 0;                    // no free population: it all comes from Houses
  var GRAINS_PER_GOLD = 5;              // market rate: sell this many grains to get 1 gold
  var TREE_COST = 100;                  // gold the player pays to cut one tree
  var TREE_MAX = 8;                     // at most this many trees on the field
  var TREE_PER_DAY = 3;                 // auto-grown trees per day
  var TREE_SPAWN_MS = 24 * 60 * 60 * 1000 / TREE_PER_DAY; // one new tree every 8 hours
  var TREE_DESTROY_MS = 10000;          // cutting a tree takes 10 seconds
  var TREE_START = 3;                   // trees a fresh world starts with
  var TOWN_HALL_ID = 'isometricroomtileset (67).png';
  var TOWN_HALL_POS = { x: Math.floor((SIZE - FOOT) / 2), y: Math.floor((SIZE - FOOT) / 2) }; // centre of the field
  var GUILD_HALL_POS = { x: Math.max(4, Math.floor(SIZE / 4)), y: Math.max(4, Math.floor(SIZE / 4)) };  // where the wrecked Guild Hall sits in a new village
  var HP_DEFAULT = 500;                 // fallback hit points only. Every building's real HP, damage, unlock level, limit and build time come from game-config.js (through the catalog)
  var CANNON_RANGE = 8;                 // attack radius of a Cannon, in tiles from its centre
  var MORTAR_RANGE = 11;                // attack radius of a Mortar, in tiles from its centre
  var MORTAR_MIN_RANGE = 3;             // a Mortar cannot hit troops closer than this (its blind spot)
  var ARCHER_TOWER_RANGE = 10;           // attack radius of an Archer Tower, in tiles from its centre
  var ARCHER_TOWER_RELOAD_MS = 800;     // time between arrows
  var ARCHER_TOWER_SHOT_H = 95;         // height (canvas px) the arrows leave from: the archer platform at the top
  var FONT = '"Lilita One", "Arial Black", sans-serif'; // canvas labels match the HUD font
  var FARM_BADGE_H = 32;                // height of the grain pill floating over a Farm
  var HIT_BAR_MS = 1800;                // HP bars stay hidden until the building is hit, then linger this long
  var MAX_UNIT_LEVEL = 5;               // university upgrades stop here
  var UNIT_UPGRADE_MINUTES = 5;         // level 2 takes 5 min, level 3 takes 10, level 4 takes 15, level 5 takes 20
  var UNIT_LEVEL_BONUS = 0.1;           // each level above 1 adds 10% HP and damage (0.1 = +10%)
  var SPEEDUP_GRAINS_PER_SEC = 10;      // Recruit window "Speed up": grains per second of training still waiting

  var canvas = document.getElementById('buildings');
  var ctx = G.sizeCanvas(canvas);

  var palette = document.getElementById('palette');
  var sidebar = document.getElementById('sidebar');
  var ghost = document.getElementById('ghost');
  var countEl = document.getElementById('count');
  var builderCountEl = document.getElementById('builderCount');
  var popEl = document.getElementById('pop');
  var wallEraseBtn = document.getElementById('wallEraseBtn');
  var wallBarEl = document.getElementById('wallBar');
  var wallBarInfo = document.getElementById('wallBarInfo');
  var wallBarStore = document.getElementById('wallBarStore');
  var wallBarClear = document.getElementById('wallBarClear');
  var treeCountEl = document.getElementById('treeCount');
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
  var autoSellBtn = document.getElementById('autoSellBtn');
  var autoSellHintEl = document.getElementById('autoSellHint');
  var treeConfirmEl = document.getElementById('treeConfirm');
  var treeConfirmGoldEl = document.getElementById('treeConfirmGold');
  var treeConfirmCoinEl = document.getElementById('treeConfirmCoin');
  var treeCutBtn = document.getElementById('treeCut');
  var repairEl = document.getElementById('repairConfirm');
  var repairBtn = document.getElementById('repairOk');
  var hudNameEl = document.getElementById('hudName');
  var hudXpFill = document.getElementById('hudXpFill');
  var hudXpText = document.getElementById('hudXpText');
  var hudXpBar = document.getElementById('hudXpBar');
  var hudLevelEl = document.getElementById('hudLevel');
  var hudRankBtn = document.getElementById('hudRank');
  var hudRankIco = document.getElementById('hudRankIco');
  var hudRankName = document.getElementById('hudRankName');
  var hudTrophiesEl = document.getElementById('hudTrophies');
  var ranksModalEl = document.getElementById('ranksModal');
  var ranksListEl = document.getElementById('ranksList');
  var editing = false;
  var wallErase = false;   // Remove walls tool is on (Edit mode)
  var wallSel = {};        // uid -> true for walls selected for removal
  var wallSelN = 0;
  var wallSweep = null;    // active sweep across walls
  var grab = null;         // a building pressed in Edit mode that has not moved far enough to be picked up yet
  var toastTimer = null;

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 1800);
  }

  var GRAIN_ICON = (window.assetUrl || function (p) { return p; })('/images/grains.png'); // rice icon (public/images/grains.png)
  var RANK_SHEET = (window.assetUrl || function (p) { return p; })('/images/ranks.png'); // compressed 10-rank shield sprite sheet
  (function injectRankSheetCss() {
    var st = document.createElement('style');
    st.textContent = '.rank-ico{background-image:url("' + RANK_SHEET + '")}';
    document.head.appendChild(st);
  })();

  /* Ranks 1-10: each tier is 1,000 trophies apart (Thatch starts at 0-1,999, Root at 2,000, ..., Crown at 10,000+). */
  var RANKS = [
    { level: 1, name: 'Thatch', min: 0, tierLabel: '1,000' },
    { level: 2, name: 'Root',   min: 2000, tierLabel: '2,000' },
    { level: 3, name: 'Scrap',  min: 3000, tierLabel: '3,000' },
    { level: 4, name: 'Stone',  min: 4000, tierLabel: '4,000' },
    { level: 5, name: 'Iron',   min: 5000, tierLabel: '5,000' },
    { level: 6, name: 'Fort',   min: 6000, tierLabel: '6,000' },
    { level: 7, name: 'Grain',  min: 7000, tierLabel: '7,000' },
    { level: 8, name: 'Gear',   min: 8000, tierLabel: '8,000' },
    { level: 9, name: 'Royal',  min: 9000, tierLabel: '9,000' },
    { level: 10, name: 'Crown', min: 10000, tierLabel: '10,000+' }
  ];

  function rankFor(t) {
    var val = Math.max(0, Math.floor(Number(t) || 0));
    for (var i = RANKS.length - 1; i >= 0; i--) {
      if (val >= RANKS[i].min) return { index: i, level: RANKS[i].level, name: RANKS[i].name, min: RANKS[i].min, tierLabel: RANKS[i].tierLabel };
    }
    return { index: 0, level: 1, name: RANKS[0].name, min: 0, tierLabel: RANKS[0].tierLabel };
  }

  function rankIconHTML(rankIdx) {
    return '<span class="rank-ico" style="--rank-idx:' + rankIdx + '" aria-hidden="true"></span>';
  }

  /* Trophies gained/lost per battle by star count: 0★ = -50, 1★ = +50, 2★ = +100, 3★ = +250. */
  var STAR_TROPHIES = [-50, 50, 100, 250];
  function trophyGain(stars) {
    return STAR_TROPHIES[Math.max(0, Math.min(3, Math.floor(stars) || 0))];
  }

  function grainHTML() {
    return '<img class="coin" alt="" draggable="false" src="' + GRAIN_ICON + '">';
  }

  function coinHTML() {
    return coinSrc
      ? '<img class="coin" alt="" draggable="false" src="' + coinSrc + '">'
      : '<span class="coin default"></span>';
  }

  /* Price of the NEXT one of this building: base price + PRICE_STEP x base for every one already owned.
     Walls are bought in packs and keep their flat price. */
  function costOf(b) {
    var m = b.wall ? 1 : 1 + PRICE_STEP * ownedTotal(b.id);
    return { gold: Math.round(b.price * m), grains: Math.round((b.grainPrice || 0) * m) };
  }

  /* Can the player pay for `qty` of this building (gold, and grains unless it is a Farm)? */
  function canPay(b, qty) { var c = costOf(b); return c.gold * qty <= gold && c.grains * qty <= grains; }

  function priceHTML(b) {
    var c = costOf(b);
    return coinHTML() + c.gold.toLocaleString() + (c.grains ? ' ' + grainHTML() + c.grains.toLocaleString() : '');
  }

  /* ---------- gold storage: GOLD_CAP_BASE plus every finished Bank ---------- */

  function goldCap() {
    return placed.reduce(function (n, b) {
      var d = byId[b.id];
      return n + (d && d.goldCap && isBuilt(b) ? (statAt(b.id, lvlOf(b), 'goldCap') || d.goldCap) : 0); // a level 2 Bank holds more (game-config.js: Bank > upgrades > goldCap)
    }, GOLD_CAP_BASE);
  }
  function goldRoom() { return Math.max(0, goldCap() - gold); }
  /* Add gold up to the storage cap. Returns how much actually fit. */
  function addGold(n) {
    var got = Math.max(0, Math.min(Math.floor(n) || 0, goldRoom()));
    gold += got;
    return got;
  }
  var GOLD_FULL_MSG = 'Gold storage is full. Build a Bank to hold more';

  /* Refresh the gold counter, the Shop popup and the sidebar. */
  function updateShop() {
    var cap = goldCap();
    goldEl.textContent = gold.toLocaleString();
    goldEl.title = 'Gold storage: ' + gold.toLocaleString() + ' / ' + cap.toLocaleString();
    goldEl.classList.toggle('full', gold >= cap);
    shopGoldEl.textContent = gold.toLocaleString() + ' / ' + cap.toLocaleString();
    grainsEl.textContent = Math.floor(grains).toLocaleString();
    shopGrainsEl.textContent = Math.floor(grains).toLocaleString();
    updateMarket();
    updateTreeConfirm();
    updateRepair();
    updateUpgrade();
    if (shopEl.hidden) return; // the grid is refreshed when the shop opens
    Array.prototype.forEach.call(shopGrid.children, function (el) {
      var b = byId[el.dataset.id];
      var locked = !!b && !isFunctional(b);
      var lockMsg = b && !locked ? lockReason(b) : ''; // player / Town Hall / Guild Hall level not reached yet
      var gated = !!lockMsg;
      var poor = !!b && !canPay(b, 1);
      var maxed = !!b && !!b.maxOwned && ownedTotal(b.id) >= b.maxOwned;
      el.classList.toggle('poor', !locked && !gated && poor && !maxed);
      el.classList.toggle('locked', locked || gated);
      var btn = el.querySelector('button.buy');
      btn.disabled = locked || gated || poor || maxed;
      btn.textContent = locked || gated ? 'Locked' : maxed ? 'Max' : !poor ? 'Buy' : costOf(b).gold > gold ? 'Need gold' : 'Need grains';
      if (!locked) el.querySelector('.price').innerHTML = gated ? '<span class="soon">&#128274; ' + lockMsg + '</span>' : priceHTML(b); // price goes up with each one owned
      var many = el.querySelector('.buy-many');
      if (many && b) { // wall packs: as many as fit under the limit, up to 10
        var room = Math.min(10, b.maxOwned - ownedTotal(b.id));
        many.dataset.qty = Math.max(0, room);
        many.textContent = room > 1 ? 'Buy x' + room : 'Buy x10';
        many.disabled = maxed || gated || room < 2 || !canPay(b, room);
      }
      var n = inv[el.dataset.id] || 0;
      if (b && b.maxOwned) el.querySelector('.owned').textContent = 'Owned: ' + ownedTotal(b.id) + ' / ' + b.maxOwned;
      else el.querySelector('.owned').textContent = n ? 'Owned: ' + n : '';
    });
  }

  /* Sidebar: only buildings that were paid for and are not placed yet. */
  function renderPalette() {
    palette.innerHTML = '';
    var any = false;
    catalog.forEach(function (b) {
      var n = inv[b.id] || 0;
      if (b.townHall || b.guildHall || n <= 0) return;
      any = true;
      var el = document.createElement('div');
      el.className = 'item';
      el.dataset.id = b.id;
      el.title = b.name + ' (owned: ' + n + ')' + (b.wall ? '. Drag onto the map for one piece, or drag across empty ground to lay a row.' : '');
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
    updateWallTool();
  }

  function addInv(id, d) {
    inv[id] = Math.max(0, (inv[id] || 0) + d);
    if (!inv[id]) delete inv[id];
  }
  function addBuiltInv(id, d) {
    builtInv[id] = Math.max(0, Math.min(inv[id] || 0, (builtInv[id] || 0) + d));
    if (!builtInv[id]) delete builtInv[id];
  }
  /* Level 2 walls that go back to the tray stay level 2 when they are placed again. */
  function wallItemId() { var w = catalog.filter(function (c) { return c.wall; })[0]; return w ? w.id : null; }
  function stashWallLvl(b) { if (b && isWall(b.id) && lvlOf(b) > 1) wallInv2++; }
  function takeWallLvl(id) { if (isWall(id) && wallInv2 > 0) { wallInv2--; return 2; } return 1; }
  function storedLvl2Walls() { var id = wallItemId(); return Math.max(0, Math.min(wallInv2, id ? inv[id] || 0 : 0)); }
  function takeBuiltFlag(id) {
    if (!(builtInv[id] > 0)) return false;
    builtInv[id]--;
    if (!builtInv[id]) delete builtInv[id];
    return true;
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
    hudXpText.textContent = i.into.toLocaleString() + ' / ' + i.need.toLocaleString() + ' XP';
    if (hudLevelEl) hudLevelEl.textContent = i.level;
    hudXpBar.setAttribute('aria-valuenow', i.into);
    hudXpBar.setAttribute('aria-valuemax', i.need);
    var r = rankFor(trophies);
    if (hudRankIco) hudRankIco.style.setProperty('--rank-idx', r.index);
    if (hudRankName) hudRankName.textContent = r.name;
    if (hudTrophiesEl) hudTrophiesEl.textContent = trophies.toLocaleString();
    if (builderCountEl) builderCountEl.textContent = 'Builders ' + buildersFree() + '/' + buildersTotal();
  }

  function renderRanksModal() {
    if (!ranksListEl) return;
    var cur = rankFor(trophies);
    ranksListEl.innerHTML = RANKS.map(function (r, idx) {
      return '<div class="rank-row' + (idx === cur.index ? ' current' : '') + '">' +
        '<span class="rank-row-num">' + r.level + '</span>' +
        rankIconHTML(idx) +
        '<span class="rank-row-name">' + r.name + (idx === cur.index ? ' (You)' : '') + '</span>' +
        '<span class="rank-row-req">' + r.tierLabel + ' &#127942;</span>' +
      '</div>';
    }).join('');
  }
  if (hudRankBtn) {
    hudRankBtn.addEventListener('click', function () {
      if (!ranksModalEl) return;
      renderRanksModal();
      ranksModalEl.hidden = false;
    });
  }
  if (ranksModalEl) {
    document.getElementById('ranksClose').addEventListener('click', function () { ranksModalEl.hidden = true; });
    ranksModalEl.addEventListener('pointerdown', function (e) { if (e.target === ranksModalEl) ranksModalEl.hidden = true; });
    window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !ranksModalEl.hidden) ranksModalEl.hidden = true; });
  }

  function addXp(n) {
    if (!(n > 0)) return;
    var before = levelInfo().level;
    xp += n;
    var after = levelInfo().level;
    updateHud();
    if (after > before) {
      var fresh = catalog.filter(function (b) { return b.functional && !b.townHall && !b.guildHall && b.unlockLevel > before && b.unlockLevel <= after; })
        .map(function (b) { return b.name; });
      toast('Level up! You are now level ' + after + (fresh.length ? '. Unlocked: ' + fresh.join(', ') : ''));
      updateShop();
    }
  }

  /* ---------- Shop: Protection shields ---------- */

  var SHIELDS = [
    { name: 'Wood Shield', hours: 5,  gold: 5000,  grains: 2000 },
    { name: 'Iron Shield', hours: 10, gold: 8000,  grains: 4000 },
    { name: 'Gold Shield', hours: 24, gold: 15000, grains: 6000 }
  ];
  var shieldPane = document.getElementById('shieldPane');

  function renderShields() {
    if (!shieldPane || shieldPane.hidden) return;
    var left = shieldUntil - Date.now();
    var art = (window.assetUrl || function (p) { return p; })('/images/shields.png');
    shieldPane.innerHTML = '<p class="shield-status">' + (left > 0 ? 'Protected for ' + fmtLeft(left) : 'No shield active') + '</p>';
    SHIELDS.forEach(function (s, i) {
      var card = document.createElement('div');
      card.className = 'shield-card';
      card.innerHTML = '<div class="shield-art"></div><b>' + s.name + '</b><span>' + s.hours + ' hours</span>' +
        '<span>' + s.gold.toLocaleString() + ' gold, ' + s.grains.toLocaleString() + ' grains</span>';
      card.firstChild.style.backgroundImage = 'url("' + art + '")';
      card.firstChild.style.backgroundPosition = (-100 * i) + 'px 0';
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn small primary';
      btn.textContent = left > 0 ? 'Active' : gold < s.gold ? 'Need gold' : grains < s.grains ? 'Need grains' : 'Buy';
      btn.disabled = btn.textContent !== 'Buy';
      btn.addEventListener('click', function () {
        if (shieldUntil > Date.now() || gold < s.gold || grains < s.grains) return;
        gold -= s.gold; grains -= s.grains;
        shieldUntil = Date.now() + s.hours * 3600000;
        shieldTier = i;
        save(); updateShop(); renderShields();
        toast(s.name + ' is active for ' + s.hours + ' hours');
      });
      card.appendChild(btn);
      shieldPane.appendChild(card);
    });
  }

  /* Shield badge beside the player's level bar: the active shield's picture and time left. */
  setInterval(function () {
    var badge = document.getElementById('hudShield'), left = shieldUntil - Date.now();
    if (!badge) return;
    badge.hidden = !(left > 0);
    if (badge.hidden) return;
    var art = badge.firstElementChild;
    art.style.backgroundImage = 'url("' + (window.assetUrl || function (p) { return p; })('/images/shields.png') + '")';
    art.style.backgroundPosition = (shieldTier * 50) + '% 0'; // 3 frames: 0%, 50%, 100%, whatever the icon size
    badge.title = SHIELDS[shieldTier].name + ' is protecting your village';
    badge.lastElementChild.textContent = fmtLeft(left);
  }, 1000);

  function shopTab(protection) {
    if (!shieldPane) return;
    shieldPane.hidden = !protection;
    shopGrid.style.display = protection ? 'none' : '';
    document.getElementById('tabBuildings').classList.toggle('active', !protection);
    document.getElementById('tabProtection').classList.toggle('active', protection);
    renderShields();
  }
  if (shieldPane) {
    document.getElementById('tabBuildings').addEventListener('click', function () { shopTab(false); });
    document.getElementById('tabProtection').addEventListener('click', function () { shopTab(true); });
    setInterval(function () { if (!shopEl.hidden && shieldUntil > Date.now() - 2000) renderShields(); }, 1000);
  }

  /* ---------- Shop popup ---------- */

  function buildShop() {
    shopGrid.innerHTML = '';
    catalog.forEach(function (b) {
      if (b.townHall || b.guildHall) return; // the Guild Hall is repaired, not bought
      var locked = !isFunctional(b);
      var el = document.createElement('div');
      el.className = 'shop-item' + (locked ? ' locked' : '');
      el.dataset.id = b.id;
      if (locked) el.title = b.name + ' has no function yet.';
      el.innerHTML = '<img alt="" draggable="false" loading="lazy"><div class="name"></div><div class="owned"></div>' +
        '<div class="build-time"></div><div class="price"></div><button type="button" class="btn small primary buy">Buy</button>' +
        (b.wall ? '<button type="button" class="btn small buy-many" data-qty="10">Buy x10</button>' : '');
      el.querySelector('img').dataset.src = b.src; // fetched when the shop is first opened
      el.querySelector('.name').textContent = b.name + (b.farm ? ' (+' + FARM_RATE + '/s, tap to collect)' : '') + (b.pop ? ' (+' + b.pop + ' pop)' : '') + (b.wall ? ' (blocks troops)' : '') + (b.train ? ' (trains ' + b.train.name + ')' : '') + (b.troops ? ' (holds ' + b.troops + ' troops)' : '') + (b.goldCap ? ' (+' + b.goldCap.toLocaleString() + ' gold storage)' : '') + (b.cannon ? ' (shoots cannonballs)' : '') + (b.mortar ? ' (lobs splash shells)' : '') + (b.archerTower ? ' (shoots arrows)' : '') + (b.university ? ' (upgrades ' + b.upgradeUnits.map(function (u) { return army.def(u) ? army.def(u).name : u; }).join(', ') + ')' : '');
      el.querySelector('.build-time').textContent = !locked && b.build > 0 ? 'Build time: ' + fmtLeft(b.build * 1000) : '';
      el.querySelector('.price').innerHTML = locked
        ? '<span class="soon">&#128274; Coming soon</span>'
        : priceHTML(b);
      shopGrid.appendChild(el);
    });
  }

  var shopImgObserver = null;
  function loadShopImg(im) {
    if (!im || !im.dataset.src) return;
    im.src = im.dataset.src;
    im.removeAttribute('data-src');
  }

  function openShop() {
    if (window.Tutorial && window.Tutorial.isActive() && window.Tutorial.step() !== '1b' && window.Tutorial.step() !== '2a') return;
    shopEl.hidden = false;
    shopTab(false);
    var imgs = shopGrid.querySelectorAll('img[data-src]');
    if (imgs.length) {
      if ('IntersectionObserver' in window) {
        if (!shopImgObserver) {
          shopImgObserver = new IntersectionObserver(function (entries) {
            entries.forEach(function (en) {
              if (!en.isIntersecting) return;
              loadShopImg(en.target);
              shopImgObserver.unobserve(en.target);
            });
          }, { root: shopGrid, rootMargin: '120px' });
        }
        imgs.forEach(function (im) { shopImgObserver.observe(im); });
      } else {
        imgs.forEach(loadShopImg);
      }
    }
    updateShop();
    if (window.Tutorial) window.Tutorial.onEvent('shopOpen');
  }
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
    var qty = Math.max(1, Math.floor(Number(btn.dataset.qty)) || 1);
    if (!isFunctional(b)) { toast('That building is not available yet.'); return; }
    var whyLocked = lockReason(b);
    if (whyLocked) { toast(whyLocked); return; }
    if (b && pend && !b.wall) { toast('Place or cancel your new ' + byId[pend.id].name + ' first'); return; }
    if (b && b.maxOwned && ownedTotal(b.id) >= b.maxOwned) { toast('You can only own ' + b.maxOwned + ' ' + b.name + 's'); return; }
    if (b && b.maxOwned) qty = Math.min(qty, b.maxOwned - ownedTotal(b.id));
    if (!b) return;
    if (needsBuilder(b.id) && buildersFree() <= 0) {
      toast('No builder peasant available! Wait for construction or buy a Builder\'s Hut.');
      return;
    }
    var cost = costOf(b);
    if (cost.gold * qty > gold) { toast('Not enough gold'); return; }
    if (!canPay(b, qty)) { toast(autoSell ? 'Not enough grains. Turn Auto-sell off at the Town Hall to save them' : 'Not enough grains. Collect them from your Farms'); return; }
    gold -= cost.gold * qty;
    grains -= cost.grains * qty;
    addXp(Math.floor(b.price / 10) * qty); // buying earns experience
    addInv(b.id, qty);
    save();
    renderPalette();
    updateShop();
    if (!b.wall && qty === 1) { startPlacement(b.id); return; } // everything except walls is placed right away
    toast('Bought ' + (qty > 1 ? qty + ' ' + b.name + 's' : b.name) + '. Tap Edit to place ' + (qty > 1 ? 'them' : 'it') + (b.wall ? ' (drag across empty ground to lay a row)' : '') + '.');
  });

  /* ---------- Population: each trained troop uses 1. Cap: start 0, +5 per PLACED House (+10 at level 2), capped at maxPop() ---------- */

  /* The most population a village can reach: every House you may own, all at the top level (game-config.js). */
  function maxPop() {
    var h = catalog.filter(function (b) { return b.house; })[0];
    if (!h || !h.maxOwned) return Infinity; // maxOwned 0 = unlimited Houses
    return START_POP + h.maxOwned * (statAt(h.id, maxLevelOf(h.id), 'pop') || h.pop);
  }

  function population() {
    var p = START_POP;
    placed.forEach(function (b) { if (byId[b.id] && byId[b.id].pop && isBuilt(b)) p += statAt(b.id, lvlOf(b), 'pop') || byId[b.id].pop; });
    return Math.min(maxPop(), p);
  }

  var popTxt = '';
  function updatePop() { // only touch the page when the text really changed (this runs on every redraw)
    var t = campUsed() + ' / ' + population(); // ready + queued troops / cap
    if (t !== popTxt || popEl.textContent !== t) { popTxt = t; popEl.textContent = t; }
  }

  /* How many of a building the player owns in total (placed + waiting in the sidebar). */
  function ownedTotal(id) {
    var n = inv[id] || 0;
    placed.forEach(function (b) { if (b.id === id) n++; });
    return n;
  }

  /* ---------- Town Hall market: sell grains for gold ---------- */

  function farmCount() {
    return placed.filter(function (b) { return byId[b.id] && byId[b.id].farm && isBuilt(b); }).length;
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
    marketGoldEl.textContent = gold.toLocaleString() + ' / ' + goldCap().toLocaleString();
    marketGrainsEl.textContent = have.toLocaleString();
    var amt = marketAmount();
    var get = Math.min(Math.floor(amt / GRAINS_PER_GOLD), goldRoom()); // no more than the gold storage can take
    marketGetEl.textContent = get.toLocaleString();
    marketSellBtn.disabled = get < 1;
  }

  /* "Upgrade to lvl N" button in the Town Hall window: opens the same upgrade popup as the blue arrow. */
  function paintMarketUpgrade() {
    var ub = document.getElementById('marketUpgrade');
    if (!ub) return;
    var th = placed.filter(function (b) { return b.id === TOWN_HALL_ID; })[0];
    var can = !!th && canUpgrade(th);
    ub.hidden = !can;
    if (can) ub.textContent = 'Upgrade to lvl ' + (lvlOf(th) + 1);
    ub.onclick = function () {
      var t = placed.filter(function (b) { return b.id === TOWN_HALL_ID; })[0];
      if (!t || !canUpgrade(t)) return;
      closeMarket();
      openUpgrade(t);
    };
  }

  function openMarket() {
    marketRateEl.textContent = GRAINS_PER_GOLD + ' grains = 1 gold';
    marketAmountEl.value = '';
    marketEl.hidden = false;
    paintMarketUpgrade();
    updateMarket();
    marketAmountEl.focus();
    if (window.Tutorial) window.Tutorial.onEvent('marketOpen');
  }
  function closeMarket() { marketEl.hidden = true; }

  function sellGrains(amount) {
    var get = Math.floor(amount / GRAINS_PER_GOLD);
    if (get < 1) { toast('Need at least ' + GRAINS_PER_GOLD + ' grains to sell'); return; }
    if (goldRoom() < 1) { toast(GOLD_FULL_MSG); return; }
    get = Math.min(get, goldRoom()); // only sell what the gold storage can hold
    grains -= get * GRAINS_PER_GOLD;
    addGold(get);
    addXp(get); // 1 XP per gold earned at the market
    marketAmountEl.value = '';
    save();
    updateShop();
    toast('Sold ' + (get * GRAINS_PER_GOLD).toLocaleString() + ' grains for ' + get.toLocaleString() + ' gold');
    if (window.Tutorial) window.Tutorial.onEvent('grainSold');
  }

  /* Auto-sell: when on, every grain the Farms make is converted to gold at the market rate
     (leftover grains below GRAINS_PER_GOLD wait until there are enough). Saved with the game. */
  var autoSell = false;

  function renderAutoSell() {
    autoSellBtn.textContent = 'Auto-sell: ' + (autoSell ? 'ON' : 'OFF');
    autoSellBtn.classList.toggle('active', autoSell);
    autoSellBtn.setAttribute('aria-pressed', autoSell ? 'true' : 'false');
    autoSellHintEl.textContent = autoSell
      ? 'Grains are sold for gold as soon as they are produced.'
      : 'Turn on to sell grains for gold automatically.';
  }

  /* Convert all sellable grains to gold. Returns the gold earned. */
  function autoSellNow() {
    var get = Math.min(Math.floor(grains / GRAINS_PER_GOLD), goldRoom()); // grains wait while gold storage is full
    if (get < 1) return 0;
    grains -= get * GRAINS_PER_GOLD;
    addGold(get);
    addXp(get); // same 1 XP per gold as manual selling
    return get;
  }

  autoSellBtn.addEventListener('click', function () {
    autoSell = !autoSell;
    renderAutoSell();
    var get = autoSell ? autoSellNow() : 0;
    save();
    updateShop();
    if (get) toast('Auto-sell on: sold ' + (get * GRAINS_PER_GOLD).toLocaleString() + ' grains for ' + get.toLocaleString() + ' gold');
    else toast(autoSell ? (goldRoom() < 1 ? 'Auto-sell on. ' + GOLD_FULL_MSG : 'Auto-sell on') : 'Auto-sell off');
  });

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

  /* Tree confirmation modal. */
  document.getElementById('treeCancel').addEventListener('click', closeTreeConfirm);
  document.getElementById('treeConfirmClose').addEventListener('click', closeTreeConfirm);
  treeCutBtn.addEventListener('click', confirmCutTree);
  treeConfirmEl.addEventListener('pointerdown', function (e) { if (e.target === treeConfirmEl) closeTreeConfirm(); });
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !treeConfirmEl.hidden) closeTreeConfirm(); });

  /* ---------- Edit Base toggle ---------- */

  function setEditing(on) {
    if (on && window.Tutorial && window.Tutorial.isActive()) return;
    editing = on;
    document.body.classList.toggle('editing', on);
    (editBtn.querySelector('.lbl') || editBtn).textContent = on ? 'Done' : 'Edit';
    if (on) selectBuilding(null);
    if (!on) setWallErase(false);
    editBtn.classList.toggle('active', on);
    if (on) { renderPalette(); closeMarket(); }
    octx.clearRect(0, 0, W, H);
    drawBuildings(); // show or hide the gridlines
  }

  editBtn.addEventListener('click', function () { setEditing(!editing); });

  var catalog = [];      // [{id, name, src, price, townHall}]
  var byId = {};         // id -> catalog entry
  var gold = STARTING_GOLD;
  var grains = STARTING_GRAINS;
  var xp = 0;            // experience points (level is derived from this)
  var trophies = 0;      // ranking trophies (earned from battle stars)
  var battleHistory = []; // local log fallback, newest 5 attacks + 5 defenses (also stored in the cloud save)
  var shieldUntil = 0;    // time (ms) the Protection shield runs out
  var shieldTier = 0;     // which shield is active (index in SHIELDS)
  var unitUps = {};       // troop upgrades in progress, one per university: kind ('magic' / 'knight') -> { type, start, end }
  var unitLevels = {};    // unit type -> level (1..MAX_UNIT_LEVEL); universities raise these
  /* Keep a newest-first history list to 5 attacks + 5 defenses. */
  function newestFiveEach(list) {
    var attacks = 0, defenses = 0;
    return list.filter(function (r) {
      if (r && r.kind === 'defense') { defenses++; return defenses <= 5; }
      attacks++; return attacks <= 5;
    });
  }
  function trimBattleHistory() {
    battleHistory.sort(function (a, b) { return (Date.parse(b && b.created_at) || 0) - (Date.parse(a && a.created_at) || 0); });
    battleHistory = newestFiveEach(battleHistory);
  }
  var tutDone = false;   // true once Seto's new-player tutorial is finished or skipped
  var coinSrc = null;    // currency icon (null = drawn default coin)
  var images = {};       // id -> Image
  var masks = {};        // id -> ImageData (for click hit-testing)
  var inv = {};          // id -> number of paid-for buildings not placed yet
  var builtInv = {};     // id -> how many in inv were already built before being stored in Edit mode
  var wallInv2 = 0;      // how many of the stored walls are level 2 (so storing an upgraded wall does not waste the upgrade)
  var placed = [];       // [{uid, id, x, y}]
  var trees = [];        // [{x, y, v, cutAt?}] auto-grown scenery, 1x1 tile each
  var treeNextAt = 0;    // timestamp when the next tree will auto-grow
  var pendingTree = null;// tree waiting for confirmation in the modal
  var cutTicker = null;  // redraws/checks while trees are being cut
  var nextUid = 1;
  var drag = null;
  var pend = null;       // building being placed right after buying: {id, x, y, valid}
  var pendDrag = null;   // the finger / mouse currently moving it
  var pendDirty = false; // needs a redraw

  /* ---------- construction: a newly placed building is a building site until its timer ends ---------- */

  function isBuilding(b) { return !!(b && b.buildEnd && b.buildEnd > Date.now()); }   // still under construction
  function isBuilt(b) { return !isBuilding(b); }
  function buildLeft(b) { return Math.max(0, b.buildEnd - Date.now()); }              // ms remaining
  function buildProgress(b) {
    var total = b.buildEnd - b.buildStart;
    return total > 0 ? clamp(1 - buildLeft(b) / total, 0, 1) : 1;
  }
  function startBuild(b) {                                                            // seconds come from the catalog (server.js)
    var secs = byId[b.id] && byId[b.id].build;
    if (secs > 0) { b.buildStart = Date.now(); b.buildEnd = b.buildStart + secs * 1000; }
    if (isFarm(b.id)) b.grainAt = b.buildEnd || Date.now(); // grains start stacking once the Farm is ready
  }
  function fmtLeft(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000));
    if (s >= 3600) return Math.floor(s / 3600) + 'h ' + Math.floor((s % 3600) / 60) + 'm ' + (s % 60) + 's'; // 60 minutes or more shows hours
    return s >= 60 ? Math.floor(s / 60) + 'm ' + (s % 60) + 's' : s + 's';
  }
  var siteArt = {};      // id -> [stage 1 Image, stage 2 Image] (only buildings with their own construction art)

  /* Building art is loaded on demand: the first time a building is drawn (placed, dragged,
     hit-tested) its image is requested, and the map redraws once when it arrives. The shop and
     the Edit tray just set <img src> themselves, so only art the player actually sees is downloaded. */
  var artRedrawQueued = false;
  function queueArtRedraw() {
    if (artRedrawQueued) return;
    artRedrawQueued = true;
    requestAnimationFrame(function () {
      artRedrawQueued = false;
      drawBuildings();
      if (recruitModalEl && !recruitModalEl.hidden) renderRecruitModal();
    });
  }
  /* The Bonfire art (images/buildings/bonfire.png) is larger than the standard 302 x 256 frame and its grass slab is
     not a 2:1 diamond. This shrinks it onto a 302 x 256 frame so its slab sits on the 3 x 3 tiles, with the bottom
     corner of the slab on the bottom corner of the footprint. All the numbers are pixels of the source picture. */
  var FIRE_ART_SCALE = 0.55;                 // source -> frame size
  var FIRE_ART_ANCHOR = { x: 319, y: 387 };  // source point (slab bottom corner, nudged to the slab's middle) ...
  var FIRE_ART_AT = { x: 151, y: 256 };      // ... that lands here in the frame (bottom middle)
  function fitFireArt(src, target) {
    var raw = new Image();
    raw.onload = function () {
      var cv = document.createElement('canvas');
      cv.width = SPRITE_W; cv.height = SPRITE_H;
      var c = cv.getContext('2d');
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = 'high';
      c.drawImage(raw, FIRE_ART_AT.x - FIRE_ART_ANCHOR.x * FIRE_ART_SCALE, FIRE_ART_AT.y - FIRE_ART_ANCHOR.y * FIRE_ART_SCALE,
        raw.naturalWidth * FIRE_ART_SCALE, raw.naturalHeight * FIRE_ART_SCALE);
      try { target.src = cv.toDataURL('image/png'); } catch (e) { target.src = src; }
    };
    raw.onerror = function () { target.src = src; };
    raw.src = src;
  }

  function getArt(id) {
    var img = images[id];
    if (img) return img;
    if (id.slice(-2) === '@2') { // level 2 picture of a Farm or Archer Tower (see artKey)
      img = new Image();
      img.onload = queueArtRedraw;
      img.src = (window.assetUrl || function (p) { return p; })(lvl2Art(id.slice(0, -2)));
      images[id] = img;
      return img;
    }
    var b = byId[id];
    if (!b) return null;
    img = new Image();
    img.onload = queueArtRedraw;
    if (b.troops > 0) fitFireArt(b.src, img); else img.src = b.src; // the Bonfire art is resized to the standard frame first
    images[id] = img;
    if (b.buildArt && !siteArt[id]) { // construction stages, only for buildings that are being built
      siteArt[id] = b.buildArt.map(function (src) {
        var im = new Image();
        im.onload = queueArtRedraw;
        im.src = src;
        return im;
      });
    }
    return img;
  }

  /* Farm and Archer Tower level 2 have their own pictures (public/images/farm_level_2.png, 302 x 256, and
     archer_tower_level_2.png, 302 wide and as tall as the level 1 tower, like the level 1 art).
     Buildings of different levels can stand side by side, so unlike the halls below the picture is chosen per building:
     artKey() gives a second art key ("<id>@2") that getArt, maskFor, artTop and artH understand.
     Until that picture has loaded (or if the file is missing) the level 1 picture stays. */
  var FARM_ART_2 = '/images/farm_level_2.png', TOWER_ART_2 = '/images/archer_tower_level_2.png', CANNON_ART_2 = '/images/cannon_level_2.png', BANK_ART_2 = '/images/bank_level_2.png';
  var HOUSE_ART_2 = '/images/house_level_2.png', FIRE_ART_2 = '/images/bonfire_level_2.png'; // both already sized to the 302px frame
  function lvl2Art(id) { return isFarm(id) ? FARM_ART_2 : isArcherTower(id) ? TOWER_ART_2 : isCannon(id) ? CANNON_ART_2 : isBank(id) ? BANK_ART_2 : byId[id] && byId[id].house ? HOUSE_ART_2 : isFire(id) ? FIRE_ART_2 : null; }
  function artKey(id, lvl) {
    if (!(lvl >= 2) || !lvl2Art(id)) return id;
    var k = id + '@2', im = getArt(k);
    return im && im.complete && im.naturalWidth ? k : id;
  }
  /* An upgraded building (or one being upgraded) cannot go back to the Edit tray: it would lose its level. */
  function keepsLevel(b) { return !!b && !isWall(b.id) && (lvlOf(b) > 1 || isUpgrading(b)); }

  /* Town Hall and Guild Hall level 2 have their own pictures (public/images/townhall_level_2.png and
     guild_hall_level_2.png, 302 x 256 like the level 1 art).
     Art, hit-test mask and bar heights are all keyed by building id, so a hall's picture is swapped for the
     village being drawn: your own, a visited base or an enemy base (each can have different hall levels).
     Until the level 2 picture has loaded (or if the file is missing) the level 1 picture stays. */
  var hallArt = {}; // building id -> { lv: level shown now, l1: level 1 picture, l2: level 2 picture }
  function syncHallArt(id, lv, file) {
    var h = hallArt[id] || (hallArt[id] = { lv: 1, l1: null, l2: null });
    lv = lv >= 2 ? 2 : 1;
    if (h.lv === lv || !byId[id]) return;
    if (!h.l1) h.l1 = getArt(id);
    if (lv === 2 && !h.l2) {
      h.l2 = new Image();
      h.l2.onload = queueArtRedraw; // redraws, which calls this again now that the picture is ready
      h.l2.src = (window.assetUrl || function (p) { return p; })('/images/' + file);
    }
    var img = lv === 2 ? h.l2 : h.l1;
    if (!img || !img.complete || !img.naturalWidth) return;
    images[id] = img;
    delete masks[id];
    delete topCache[id];
    h.lv = lv;
  }
  function hallLevelIn(list, test) {
    var h = (list || []).filter(test)[0];
    return h ? lvlOf(h) : 1;
  }
  /* Pick the Town Hall and Guild Hall pictures that match the buildings about to be drawn. */
  function syncHallArts(list) {
    syncHallArt(TOWN_HALL_ID, hallLevelIn(list, function (b) { return b.id === TOWN_HALL_ID; }), 'townhall_level_2.png');
    var g = catalog.filter(function (c) { return c.guildHall; })[0];
    if (g) syncHallArt(g.id, hallLevelIn(list, function (b) { return b.id === g.id && !b.wrecked; }), 'guild_hall_level_2.png');
  }

  var army = window.createArmy({
    placed: function () { return placed.filter(isBuilt); }, // unfinished buildings do not hold or train troops
    byId: function (id) { return byId[id]; },
    troopsOf: function (b) { return troopsOf(b); }, // a level 2 Bonfire holds more
    blocked: function () { return occupied(); },
    redraw: function () { drawBuildings(); }
  });
  var selected = null; // training building whose panel is open
  var panel = document.getElementById('trainPanel');
  function el(id) { return document.getElementById(id); }
  function trainOf(b) { return b && byId[b.id] && byId[b.id].train; }

  /* ---------- unit levels (universities) ---------- */
  function unitLevel(type) {
    var lv = Math.floor(Number(unitLevels[type]));
    return lv >= 1 ? Math.min(lv, MAX_UNIT_LEVEL) : 1;
  }
  function unitUpgradeCost(type) { // price to go from the current level to the next
    var d = army.def(type), u = d && d.upgrades && d.upgrades[unitLevel(type) - 1]; // game-config.js: troops > upgrades
    if (u && u.gold > 0) return u.gold;
    return Math.max(1, Math.round((d && d.cost ? d.cost : 50) * unitLevel(type) * 2));
  }
  function unitUpgradeSeconds(type) { // time to go from the current level to the next
    var d = army.def(type), u = d && d.upgrades && d.upgrades[unitLevel(type) - 1];
    if (u && u.seconds > 0) return u.seconds;
    return UNIT_UPGRADE_MINUTES * unitLevel(type) * 60; // longer at every level
  }
  function isUniversityDone(uni) { // the university must be finished before it can teach
    for (var i = 0; i < placed.length; i++) if (placed[i].id === uni.id && isBuilt(placed[i])) return true;
    return false;
  }

  /* Troops the placed bonfires can hold, and how many population spots are already used (ready + training). */
  function unitSpace(type) { return army.spaceOf ? army.spaceOf(type) : 1; }
  /* Troop spots of one Bonfire at its current level (game-config.js: Bonfire > upgrades > troops). */
  function troopsOf(b) { return byId[b.id] && byId[b.id].troops ? statAt(b.id, lvlOf(b), 'troops') || byId[b.id].troops : 0; }
  function campRoom() { return placed.reduce(function (n, b) { return n + (isBuilt(b) ? troopsOf(b) : 0); }, 0); }
  function campUsed() {
    return placed.reduce(function (n, b) {
      var t = trainOf(b);
      return n + (b.queue && t ? b.queue.length * unitSpace(t.unit) : 0);
    }, army.usedSpace ? army.usedSpace() : army.total());
  }
  function canTrain(t) {
    if (!t) return false;
    var sp = unitSpace(t.unit);
    return gold >= t.cost && campUsed() + sp <= population() && campUsed() + sp <= campRoom();
  }

  function updatePanel() {
    if (!selected) return;
    var t = trainOf(selected), q = selected.queue || [], sp = unitSpace(t.unit);
    el('trainTitle').textContent = byId[selected.id].name;
    el('trainInfo').textContent = t.name + ' (' + sp + ' pop): ' + army.count(t.unit) + ' ready' +
      (q.length ? ', ' + q.length + ' training (next in ' + Math.max(0, Math.ceil((q[0] - Date.now()) / 1000)) + 's)' : '') +
      '. Population ' + campUsed() + ' / ' + population() +
      (campRoom() ? '. Bonfire spots ' + campUsed() + ' / ' + campRoom() : '. Place a Bonfire first');
    el('trainBtn').textContent = !campRoom() ? 'Place a Bonfire to train'
      : !population() ? 'Build a House to train'
      : campUsed() + sp > campRoom() ? 'Bonfire full'
      : campUsed() + sp > population() ? 'Population full'
      : 'Train ' + t.name + ' (' + t.cost + 'g, ' + t.time + 's)';
    el('trainBtn').disabled = !canTrain(t);
  }

  function selectBuilding(b) {
    selected = b;
    panel.hidden = !b;
    updatePanel();
    if (recruitModalEl && !recruitModalEl.hidden) renderRecruitModal();
    drawBuildings();
  }

  el('trainBtn').addEventListener('click', function () {
    var t = trainOf(selected);
    if (!t) return;
    var sp = unitSpace(t.unit);
    if (!campRoom()) { toast('Place a Bonfire on your land before training troops'); return; }
    if (campUsed() + sp > campRoom()) { toast('Not enough Bonfire space (' + sp + ' pop needed). Place another Bonfire'); return; }
    if (campUsed() + sp > population()) { toast('Not enough Population (' + sp + ' pop needed). Build a House'); return; }
    if (!canTrain(t)) return;
    gold -= t.cost;
    var q = selected.queue || (selected.queue = []);
    q.push(Math.max(Date.now(), q[q.length - 1] || 0) + t.time * 1000);
    save(); updateShop(); updatePop(); updatePanel();
  });
  el('trainClose').addEventListener('click', function () { selectBuilding(null); });
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && selected) selectBuilding(null); });

  /* ---------- Fast Recruit modal (all unlocked & locked troops) ---------- */
  var recruitBtn = document.getElementById('recruitBtn');
  var recruitModalEl = document.getElementById('recruitModal');
  var recruitGridEl = document.getElementById('recruitGrid');
  var recruitQueueEl = document.getElementById('recruitQueue');

  function unlockedTrainerFor(buildingId) {
    for (var i = 0; i < placed.length; i++) {
      if (placed[i].id === buildingId && isBuilt(placed[i])) return placed[i];
    }
    return null;
  }

  function trainUnitOn(trainer, t) {
    if (!trainer || !t) return;
    var sp = unitSpace(t.unit);
    if (!campRoom()) { toast('Place a Bonfire on your land before training troops'); return; }
    if (campUsed() + sp > campRoom()) { toast('Not enough Bonfire space (' + sp + ' pop needed). Place another Bonfire'); return; }
    if (campUsed() + sp > population()) { toast('Not enough Population (' + sp + ' pop needed). Build a House'); return; }
    if (!canTrain(t)) { toast('Not enough gold'); return; }
    gold -= t.cost;
    var q = trainer.queue || (trainer.queue = []);
    q.push(Math.max(Date.now(), q[q.length - 1] || 0) + t.time * 1000);
    save(); updateShop(); updatePop(); updatePanel(); renderRecruitModal();
  }

  function cancelOneOn(trainer) {
    if (!trainer || !trainer.queue || !trainer.queue.length) return;
    var t = trainOf(trainer);
    trainer.queue.pop();
    if (t) gold += t.cost;
    save(); updateShop(); updatePop(); updatePanel(); renderRecruitModal();
  }

  function clearAllQueues() {
    var refunded = 0;
    placed.forEach(function (b) {
      if (b.queue && b.queue.length) {
        var t = trainOf(b);
        if (t) refunded += b.queue.length * t.cost;
        b.queue = [];
      }
    });
    if (!refunded) return;
    gold += refunded;
    save(); updateShop(); updatePop(); updatePanel(); renderRecruitModal();
    toast('Cancelled training (+' + refunded.toLocaleString() + ' gold refunded)');
  }

  /* "Speed up": pay grains to finish every troop in training at once. Each building trains one troop at a time, so
     its last finish time is the training still left for its whole queue: more troops queued means more grains. */
  function speedUpCost() {
    var now = Date.now();
    return placed.reduce(function (n, b) {
      var q = b.queue;
      return n + (q && q.length && trainOf(b) ? Math.ceil(Math.max(0, q[q.length - 1] - now) / 1000) * SPEEDUP_GRAINS_PER_SEC : 0);
    }, 0);
  }

  function paintSpeedUp() {
    var btn = el('recruitSpeed');
    if (!btn) return;
    var cost = speedUpCost(), poor = grains < cost;
    btn.hidden = !cost;
    btn.disabled = poor;
    var label = (poor ? 'Speed up: need ' : 'Speed up: ') + grainHTML() + cost.toLocaleString();
    if (btn.dataset.label !== label) { btn.dataset.label = label; btn.innerHTML = label; } // repainting every tick could swallow a tap
  }

  function speedUpTraining() {
    var cost = speedUpCost();
    if (!cost || battle || visit) return;
    if (grains < cost) { toast('Need ' + cost.toLocaleString() + ' grains to speed up'); return; }
    grains -= cost;
    var done = 0;
    placed.forEach(function (b) {
      if (!trainOf(b)) return;
      while (b.queue && b.queue.length) { b.queue.shift(); army.spawn(b); done++; }
    });
    save(); updateShop(); updateHud(); updatePop(); updatePanel(); renderRecruitModal(); drawBuildings();
    toast(done + (done === 1 ? ' troop is' : ' troops are') + ' ready!');
  }

  /* Hover card on a Recruit tile: the troop's own HP, damage per hit and damage per second at its current
     level, and what each becomes at the next level (green). Same numbers the battle uses (unitStats). */
  var unitTipEl = null;
  function hideUnitTip() { if (unitTipEl) unitTipEl.hidden = true; }
  function tipNum(n) { return (Math.round(n * 10) / 10).toLocaleString(); }
  function showUnitTip(tile, t, unlocked, b) {
    var lv = unitLevel(t.unit), cur = unitStats(t.unit, lv), nxt = lv < MAX_UNIT_LEVEL ? unitStats(t.unit, lv + 1) : null;
    tipBox();
    function row(label, a, n) {
      return '<div style="display:flex;justify-content:space-between;gap:12px"><span>' + label + '</span><span>' + tipNum(a) +
        (nxt ? ' \u2192 <b style="color:#9fe87a">' + tipNum(n) + '</b>' : '') + '</span></div>';
    }
    unitTipEl.innerHTML =
      '<div style="font-size:17px;color:#f2c14e;text-align:center">' + t.name + ' \u00b7 Level ' + lv + '</div>' +
      (unlocked ? '' : '<div style="text-align:center;color:#ff9c8a;font-size:12px">Requires ' + b.name + '</div>') +
      '<div style="margin-top:4px">' +
        row('HP', cur.hp, nxt && nxt.hp) +
        row('Attack', cur.hit, nxt && nxt.hit) +
        row('Damage / sec', cur.hit / cur.every, nxt && nxt.hit / nxt.every) +
        '<div style="display:flex;justify-content:space-between;gap:12px"><span>Attack speed</span><span>every ' + tipNum(cur.every) + 's</span></div>' +
      '</div>' +
      (t.heal ? '<div style="margin-top:4px;font-size:12px;color:#9fe87a;text-align:center">Heals allies within ' + t.heal.tiles + 'x' + t.heal.tiles + ' tiles for ' + tipNum(t.heal.percent) + '% HP every ' + tipNum(t.heal.everySeconds) + 's</div>' : '') +
      '<div style="margin-top:4px;font-size:12px;opacity:.85;text-align:center">' + unitSpace(t.unit) + ' pop \u00b7 ' + t.cost + 'g \u00b7 ' + t.time + 's to train</div>' +
      '<div style="margin-top:2px;font-size:12px;text-align:center;color:' + (nxt ? '#9fe87a' : '#f2c14e') + '">' + (nxt ? 'Green = next level (Lv ' + (lv + 1) + ')' : 'Max level') + '</div>';
    placeTip(tile);
  }

  /* The floating stats card, shared by troops and buildings. */
  function tipBox() {
    if (!unitTipEl) {
      unitTipEl = document.createElement('div');
      unitTipEl.style.cssText = 'position:fixed;z-index:9500;pointer-events:none;min-width:190px;max-width:240px;background:#2b2118;color:#fff;border:2px solid #f2c14e;border-radius:10px;padding:10px 12px;font-family:' + FONT + ';font-size:14px;line-height:1.5;box-shadow:0 6px 18px rgba(0,0,0,.5);';
      document.body.appendChild(unitTipEl);
    }
    return unitTipEl;
  }

  /* Put the card above the thing it describes (below it when there is no room). */
  function placeTip(anchor) {
    unitTipEl.hidden = false;
    var r = anchor.getBoundingClientRect(), w = unitTipEl.offsetWidth, h = unitTipEl.offsetHeight;
    var x = Math.max(6, Math.min(window.innerWidth - w - 6, r.left + r.width / 2 - w / 2));
    var y = r.top - h - 8;
    if (y < 6) y = Math.min(window.innerHeight - h - 6, r.bottom + 8); // no room above: show below
    unitTipEl.style.left = x + 'px';
    unitTipEl.style.top = y + 'px';
  }

  function renderRecruitModal() {
    if (!recruitModalEl || recruitModalEl.hidden) return;
    el('recruitGold').textContent = Math.floor(gold).toLocaleString();
    var cap = Math.min(population(), campRoom());
    el('recruitPop').textContent = campUsed() + ' / ' + cap;

    var now = Date.now(), maxRem = 0;
    var qEntries = [];
    placed.forEach(function (b) {
      if (b.queue && b.queue.length) {
        var t = trainOf(b);
        var rem = Math.max(0, Math.ceil((b.queue[b.queue.length - 1] - now) / 1000));
        if (rem > maxRem) maxRem = rem;
        qEntries.push({ b: b, t: t, count: b.queue.length, nextSec: Math.max(0, Math.ceil((b.queue[0] - now) / 1000)) });
      }
    });
    el('recruitTime').textContent = maxRem + 's';
    var clearBtn = el('recruitClear');
    if (clearBtn) clearBtn.disabled = !qEntries.length;
    paintSpeedUp();

    recruitQueueEl.innerHTML = '';
    if (!qEntries.length) {
      var emp = document.createElement('span');
      emp.className = 'coc-queue-empty';
      emp.textContent = campRoom() ? 'Tap a troop below to start training' : 'Place a Bonfire on your village to train troops';
      recruitQueueEl.appendChild(emp);
    } else {
      qEntries.forEach(function (qe) {
        var qi = document.createElement('div');
        qi.className = 'coc-q-item';
        var cv = document.createElement('canvas');
        cv.width = cv.height = 46;
        var img = army.sprite(qe.t.unit);
        if (img && img.naturalWidth) {
          var f = img.naturalWidth / 8, cx = cv.getContext('2d');
          cx.imageSmoothingEnabled = false;
          cx.drawImage(img, 0, 0, f, f, 0, 0, 46, 46);
        }
        army.drawIcon(cv, qe.t.unit);
        qi.appendChild(cv);

        var qty = document.createElement('span');
        qty.className = 'coc-q-qty';
        qty.textContent = qe.count + 'x';
        qi.appendChild(qty);

        var tmr = document.createElement('span');
        tmr.className = 'coc-q-timer';
        tmr.textContent = qe.nextSec + 's';
        qi.appendChild(tmr);

        var rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'coc-q-rm';
        rm.textContent = '\u2212';
        rm.title = 'Cancel 1 ' + qe.t.name;
        rm.addEventListener('click', function () { cancelOneOn(qe.b); });
        qi.appendChild(rm);

        recruitQueueEl.appendChild(qi);
      });
    }

    var trainers = catalog.filter(function (b) { return !!b.train; });
    trainers.sort(function (a, b) {
      var ua = unlockedTrainerFor(a.id) ? 0 : 1;
      var ub = unlockedTrainerFor(b.id) ? 0 : 1;
      return ua - ub;
    });

    if (!(hold && hold.shown)) hideUnitTip(); // the tiles are rebuilt below; a card being held by a finger stays
    recruitGridEl.innerHTML = '';
    trainers.forEach(function (b) {
      var t = b.train;
      var trainer = unlockedTrainerFor(b.id);
      var unlocked = !!trainer;
      var tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'coc-tile' + (unlocked ? '' : ' locked');
      var cantTrain = !unlocked || !canTrain(t); // not the disabled attribute: a disabled button gets no hover, and the stat card needs it
      tile.setAttribute('aria-disabled', cantTrain ? 'true' : 'false');
      if (cantTrain) tile.classList.add('cant');
      var sp = unitSpace(t.unit);
      tile.title = unlocked ? (t.name + ' \u00b7 ' + sp + ' pop \u00b7 ' + t.cost + 'g \u00b7 ' + t.time + 's') : ('Requires ' + b.name + ' (' + sp + ' pop)');

      tile.removeAttribute('title'); // the hover card below replaces the plain browser tooltip
      tile.addEventListener('pointerenter', function (e) { if (e.pointerType !== 'touch') showUnitTip(tile, t, unlocked, b); });
      tile.holdTip = function () { showUnitTip(tile, t, unlocked, b); }; // touch: press and hold
      tile.addEventListener('pointerleave', hideUnitTip);

      var readyN = army.count(t.unit);
      if (readyN > 0) {
        var rBadge = document.createElement('span');
        rBadge.className = 'coc-tile-ready';
        rBadge.textContent = readyN;
        tile.appendChild(rBadge);
      }

      if (!unlocked) {
        var lk = document.createElement('span');
        lk.className = 'coc-tile-lock';
        lk.textContent = '\uD83D\uDD12';
        tile.appendChild(lk);
      } else if (sp > 1) {
        var spBadge = document.createElement('span');
        spBadge.className = 'coc-tile-lock';
        spBadge.style.cssText = 'font-family:var(--display);font-size:11px;color:#fff;text-shadow:var(--stroke-sm)';
        spBadge.textContent = sp + '\uD83D\uDC64';
        tile.appendChild(spBadge);
      }

      var cv = document.createElement('canvas');
      cv.width = cv.height = 54;
      var img = army.sprite(t.unit);
      if (img && img.naturalWidth) {
        var f = img.naturalWidth / 8, cx = cv.getContext('2d');
        cx.imageSmoothingEnabled = false;
        cx.drawImage(img, 0, 0, f, f, 0, 0, 54, 54);
      }
      army.drawIcon(cv, t.unit);
      tile.appendChild(cv);

      var nm = document.createElement('span');
      nm.className = 'coc-tile-name';
      nm.textContent = t.name + (unitLevel(t.unit) > 1 ? ' Lv' + unitLevel(t.unit) : '');
      tile.appendChild(nm);

      var costEl = document.createElement('span');
      costEl.className = 'coc-tile-cost';
      costEl.textContent = unlocked ? (t.cost + 'g') : b.name;
      tile.appendChild(costEl);

      if (unlocked) {
        tile.addEventListener('click', function () { if (!canTrain(t)) return; trainUnitOn(trainer, t); });
      }
      recruitGridEl.appendChild(tile);
    });
  }

  function openRecruitModal() {
    if (window.Tutorial && window.Tutorial.isActive()) return;
    if (battle || visit || !recruitModalEl) return;
    recruitModalEl.hidden = false;
    renderRecruitModal();
  }
  function closeRecruitModal() { hideUnitTip(); if (recruitModalEl) recruitModalEl.hidden = true; }
  if (recruitBtn) recruitBtn.addEventListener('click', openRecruitModal);
  if (el('recruitClear')) el('recruitClear').addEventListener('click', clearAllQueues);
  if (el('recruitSpeed')) el('recruitSpeed').addEventListener('click', speedUpTraining);
  if (recruitModalEl) {
    el('recruitClose').addEventListener('click', closeRecruitModal);
    recruitModalEl.addEventListener('pointerdown', function (e) { if (e.target === recruitModalEl) closeRecruitModal(); });
    window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !recruitModalEl.hidden) closeRecruitModal(); });
  }

  /* ---------- universities: spend gold to level up one troop type ---------- */
  var unitModalEl = document.getElementById('unitModal');
  var unitGridEl = document.getElementById('unitGrid');
  var openUni = null; // placed university building whose panel is open

  function finishUnitUpgrades() {
    Object.keys(unitUps).forEach(function (kind) {
      var up = unitUps[kind];
      if (Date.now() < up.end) return;
      var lv = Math.min(MAX_UNIT_LEVEL, unitLevel(up.type) + 1), d = army.def(up.type);
      unitLevels[up.type] = lv;
      delete unitUps[kind];
      pendDirty = true; // redraw so the university's bar disappears
      save();
      toast((d ? d.name : up.type) + ' is now level ' + lv + '!');
    });
  }
  setInterval(function () {
    if (!Object.keys(unitUps).length) return;
    finishUnitUpgrades();
    renderUniversity(); // count the timer down while the panel is open
  }, 1000);
  function openUniversity(b) {
    var uni = byId[b && b.id];
    if (!uni || !uni.university) return;
    if (!isBuilt(b)) { toast(uni.name + ' is still being built'); return; }
    openUni = b;
    if (!unitModalEl) return;
    unitModalEl.hidden = false;
    renderUniversity();
  }
  function closeUniversity() { if (unitModalEl) unitModalEl.hidden = true; openUni = null; }

  function renderUniversity() {
    if (!unitModalEl || unitModalEl.hidden || !openUni) return;
    var uni = byId[openUni.id];
    if (!uni) { closeUniversity(); return; }
    el('unitTitle').textContent = uni.name;
    el('unitGold').textContent = Math.floor(gold).toLocaleString();
    el('unitInfo').textContent = 'Each level adds +' + Math.round(UNIT_LEVEL_BONUS * 100) + '% HP and damage \u00b7 max level ' + MAX_UNIT_LEVEL;
    var types = (uni.upgradeUnits || []).filter(function (t) { return !!army.def(t); });
    unitGridEl.innerHTML = '';
    types.forEach(function (t) {
      var d = army.def(t), lv = unitLevel(t), isMax = lv >= MAX_UNIT_LEVEL;
      var cost = isMax ? 0 : unitUpgradeCost(t);
      var tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'coc-tile' + (isMax ? ' locked' : '');
      var cur = unitUps[uni.university], busy = !!cur, mine = busy && cur.type === t;
      var secs = isMax ? 0 : unitUpgradeSeconds(t);
      tile.disabled = isMax || busy || gold < cost;
      tile.title = d.name + ' \u00b7 level ' + lv + (isMax ? ' (max)' : mine ? ' (upgrading)' : busy ? ' (wait for the current upgrade)' : ' \u2192 ' + (lv + 1) + ' for ' + cost + ' gold, ' + fmtLeft(secs * 1000));

      var lvBadge = document.createElement('span');
      lvBadge.className = 'coc-tile-ready';
      lvBadge.textContent = 'Lv ' + lv;
      tile.appendChild(lvBadge);

      var cv = document.createElement('canvas');
      cv.width = cv.height = 54;
      var img = army.sprite(t);
      (function (cv, img) {
        function paint() {
          var f = img.naturalWidth / 8, cx = cv.getContext('2d');
          cx.imageSmoothingEnabled = false;
          cx.drawImage(img, 0, 0, f, f, 0, 0, 54, 54);
        }
        if (!img) return;
        // sprites download on first use, so a troop never seen yet paints when its image arrives
        if (img.complete && img.naturalWidth) paint();
        else img.addEventListener('load', paint, { once: true });
      })(cv, img);
      army.drawIcon(cv, t);
      tile.appendChild(cv);

      var nm = document.createElement('span');
      nm.className = 'coc-tile-name';
      nm.textContent = d.name;
      tile.appendChild(nm);

      var costEl = document.createElement('span');
      costEl.className = 'coc-tile-cost';
      costEl.textContent = isMax ? 'MAX' : mine ? fmtLeft(Math.max(0, cur.end - Date.now())) : cost + 'g \u00b7 ' + fmtLeft(secs * 1000);
      tile.appendChild(costEl);

      if (!isMax) tile.addEventListener('click', function () { upgradeUnit(t); });
      unitGridEl.appendChild(tile);
    });
  }

  function upgradeUnit(type) {
    var uni = openUni && byId[openUni.id];
    if (!uni || (uni.upgradeUnits || []).indexOf(type) < 0) return;
    if (!isUniversityDone(uni)) { toast('Build the ' + uni.name + ' first'); return; }
    var lv = unitLevel(type);
    if (lv >= MAX_UNIT_LEVEL) return;
    if (unitUps[uni.university]) { toast('This university is already upgrading a troop'); return; }
    var cost = unitUpgradeCost(type);
    if (gold < cost) { toast('Not enough gold (' + cost + ' needed)'); return; }
    gold -= cost;
    var secs = unitUpgradeSeconds(type), now = Date.now();
    unitUps[uni.university] = { type: type, start: now, end: now + secs * 1000 };
    save(); updateShop(); renderUniversity();
    var d = army.def(type);
    toast((d ? d.name : type) + ' upgrade started (' + fmtLeft(secs * 1000) + ')');
  }

  if (unitModalEl) {
    el('unitClose').addEventListener('click', closeUniversity);
    unitModalEl.addEventListener('pointerdown', function (e) { if (e.target === unitModalEl) closeUniversity(); });
    window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !unitModalEl.hidden) closeUniversity(); });
  }

  /* Finish trained units (also those completed while the game was closed). */
  setInterval(function () {
    var now = Date.now(), done = 0, finished = [], upgraded = [];
    placed.forEach(function (b) {
      if (b.upEnd && b.upEnd <= now) { finishUpgrade(b); upgraded.push(b); } // a Town Hall / Guild Hall upgrade just finished
      if (b.buildEnd && b.buildEnd <= now) { // construction is over
        var endedAt = b.buildEnd;
        delete b.buildStart; delete b.buildEnd;
        if (isFarm(b.id)) b.grainAt = Math.max(Number(b.grainAt) || 0, endedAt); // stack from the moment it was ready
        finished.push(b);
      }
      while (b.queue && b.queue.length && b.queue[0] <= now) { b.queue.shift(); army.spawn(b); done++; }
    });
    if (finished.length) {
      syncBuilders();
      army.refresh(); save(); updateShop(); updateHud(); drawBuildings();
      var solid = finished.filter(function (b) { return !isWall(b.id); });
      if (solid.length === 1) toast(byId[solid[0].id].name + ' is ready!');
      else if (solid.length > 1) toast(solid.length + ' buildings are ready!');
    }
    if (upgraded.length) {
      army.refresh(); // a bigger Bonfire takes more of the waiting troops
      syncBuilders(); save(); updateShop(); updateHud(); drawBuildings();
      toast(upgraded.map(function (b) { return byId[b.id].name + ' is now level ' + lvlOf(b); }).join(', ') + '!');
    }
    if (done) { save(); drawBuildings(); }
    updatePanel();
    if (recruitModalEl && !recruitModalEl.hidden) renderRecruitModal();
  }, 500);

  var lastFrame = 0, animTs = 0, drawTs = 0, farmCheckTs = 0;
  /* Big bases cost more per redraw, so past ~80 pieces redraw at most ~30 times a second on any device. */
  function drawGap() { return G.lowEnd ? 30 : (placed.length > 80 ? 33 : 0); }
  var ANIM_MS = G.lowEnd ? 125 : 80; // timers, progress bars and dust
  requestAnimationFrame(function frame(ts) {
    var dt = Math.min(0.1, (ts - lastFrame) / 1000);
    lastFrame = ts;
    /* The phone app keeps running with the screen off; no point stepping or painting the village then. */
    if (document.hidden) { requestAnimationFrame(frame); return; }
    if (battle) { battleStep(dt); if (shopEl.hidden && ts - drawTs >= drawGap()) { drawTs = ts; drawBuildings(); } requestAnimationFrame(frame); return; }
    if (visit) { if (ts - animTs > 120) { animTs = ts; drawBuildings(); } requestAnimationFrame(frame); return; } // flames keep moving
    var moved = army.step(dt);
    var bMoved = stepBuilders(dt);
    if (pend) positionPlaceBar();
    if (moved || bMoved) pendDirty = true; // kept until drawn, so a skipped frame is never lost
    /* A farm pill appearing/disappearing is the only reason an otherwise still village must redraw. */
    if (ts - farmCheckTs >= 500) {
      farmCheckTs = ts;
      var fsig = farmPillSignature();
      if (fsig !== farmPillSig) { farmPillSig = fsig; pendDirty = true; }
    }
    /* At home, 30 redraws a second is plenty for walking troops and timers (battles keep their own pace). */
    if (shopEl.hidden && ts - drawTs >= Math.max(drawGap(), 32) && (pendDirty || (needsAnim() && ts - animTs > ANIM_MS))) { animTs = drawTs = ts; pendDirty = false; drawBuildings(); }
    requestAnimationFrame(frame);
  });

  /* ---------- helpers ---------- */

  function toCanvas(e) {
    var r = overlay.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
  }

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  /* Height of a building's art in source pixels. Most art is SPRITE_H tall; taller art (the Archer Tower)
     keeps the same 302px width and bottom edge and simply reaches higher. */
  function artH(id) {
    var im = images[id];
    return im && im.naturalHeight > SPRITE_H ? im.naturalHeight : SPRITE_H;
  }

  /* Screen position of the sprite's top-left for a footprint anchored at (x, y). */
  function spriteOrigin(x, y, id) {
    var n = sizeOf(id), k = scaleOf(id);
    var c = G.tileCenter(x + n - 1, y + n - 1); // front-most tile
    return {
      x: c.cx - (SPRITE_W * k) / 2,
      y: c.cy + TH / 2 - artH(id) * k
    };
  }

  /* Animation sheets are only fetched once a defence is actually drawn. */
  function loadSheet(path) {
    var im = new Image();
    im.onload = queueArtRedraw;
    im.src = (window.assetUrl || function (p) { return p; })(path);
    return im;
  }
  function isFire(id) { return !!(byId[id] && byId[id].troops); }

  /* Cannon and Mortar sheets: columns = idle, fuse, fire, smoke; rows = aiming down-right, down-left, up-right, up-left. */
  var cannonSheet = null;
  var cannonSheet2 = null; // level 2 Cannon sheet (public/images/cannon-anim-2.png): same 4 x 4 layout, 302 x 256 per frame
  var mortarSheet = null;  // public/images/mortar-anim.png: same 4 x 4 layout
  function isCannon(id) { return !!(byId[id] && byId[id].cannon); }
  function isMortar(id) { return !!(byId[id] && byId[id].mortar); }
  function isArcherTower(id) { return !!(byId[id] && byId[id].archerTower); }
  function isBank(id) { return !!(byId[id] && byId[id].bank); }
  /* Attack radius shown in Edit Base for defences that have one (0 = none). A Mortar's range comes from game-config.js (per level). */
  function rangeOf(id, lvl) { return isCannon(id) ? CANNON_RANGE : isMortar(id) ? (statAt(id, lvl, 'range') || MORTAR_RANGE) : isArcherTower(id) ? ARCHER_TOWER_RANGE : 0; }
  /* Tiles around a Mortar shell's landing spot that take its damage (game-config.js: Mortar > splashRadius, per level). */
  function splashOf(id, lvl) { return isMortar(id) ? (statAt(id, lvl, 'splashRadius') || MORTAR_SPLASH) : 0; }
  /* A Mortar's blind spot, shown as a hole in its range circle (0 = no minimum). */
  function minRangeOf(id) { return isMortar(id) ? MORTAR_MIN_RANGE : 0; }
  function isWall(id) { return !!(byId[id] && byId[id].wall); }
  function isFarm(id) { return !!(byId[id] && byId[id].farm); }
  function isGuildHall(id) { return !!(byId[id] && byId[id].guildHall); }
  function isBuilderHut(id) { return !!(byId[id] && byId[id].builderHut); }

  function buildersTotal() { return placed.filter(function (b) { return isBuilderHut(b.id); }).length; }
  function buildersBusy() { return placed.filter(function (b) { return isBusy(b); }).length; }
  function buildersFree() { return Math.max(0, buildersTotal() - buildersBusy()); }
  function needsBuilder(id) { return !!(byId[id] && byId[id].build > 0 && !isBuilderHut(id)); }

  var builders = []; // [{hutUid, x, y, dir, tx, ty, t, jobUid, wait, moving, working}]

  function builderSpotAround(job) {
    var n = sizeOf(job.id);
    var side = Math.floor(Math.random() * 4);
    var u = Math.random() * n;
    if (side === 0) return { x: job.x + u, y: job.y - 0.55 };
    if (side === 1) return { x: job.x + n + 0.35, y: job.y + u };
    if (side === 2) return { x: job.x + u, y: job.y + n + 0.35 };
    return { x: job.x - 0.55, y: job.y + u };
  }

  function syncBuilders() {
    var huts = placed.filter(function (b) { return isBuilderHut(b.id); });
    var hutMap = {};
    huts.forEach(function (h) { hutMap[h.uid] = h; });
    builders = builders.filter(function (p) { return !!hutMap[p.hutUid]; });
    huts.forEach(function (h) {
      if (!builders.some(function (p) { return p.hutUid === h.uid; })) {
        builders.push({ hutUid: h.uid, x: h.x + 1.35, y: h.y + 1.55, dir: 0, tx: h.x + 1.35, ty: h.y + 1.55, t: 0, jobUid: null, wait: 0, moving: false, working: false, visible: false });
      }
    });
    var activeJobs = {};
    placed.forEach(function (b) { if (isBusy(b)) activeJobs[b.uid] = b; });
    builders.forEach(function (p) {
      if (p.jobUid && !activeJobs[p.jobUid]) { p.jobUid = null; p.working = false; }
    });
    Object.keys(activeJobs).forEach(function (uidStr) {
      var uid = Number(uidStr);
      if (builders.some(function (p) { return p.jobUid === uid; })) return;
      for (var i = 0; i < builders.length; i++) {
        if (!builders[i].jobUid) {
          var hut = hutMap[builders[i].hutUid];
          if (!builders[i].visible && hut) {
            builders[i].x = hut.x + 1.35;
            builders[i].y = hut.y + 1.55;
          }
          builders[i].visible = true;
          builders[i].jobUid = uid;
          var spot = builderSpotAround(activeJobs[uid]);
          builders[i].tx = spot.x;
          builders[i].ty = spot.y;
          builders[i].wait = 0.7 + Math.random() * 0.8;
          break;
        }
      }
    });
  }

  function stepBuilders(dt) {
    if (!builders.length) {
      if (window.Sfx && window.Sfx.setBuilding) window.Sfx.setBuilding(false);
      return false;
    }
    var active = false, anyWorking = false;
    var byUid = {};
    placed.forEach(function (b) { byUid[b.uid] = b; });
    builders.forEach(function (p) {
      var hut = byUid[p.hutUid];
      if (!hut) return;
      var job = p.jobUid ? byUid[p.jobUid] : null;
      if (job && !isBusy(job)) { p.jobUid = null; job = null; p.working = false; }
      if (!job && !p.visible) return; // inside the Builder's Hut
      p.visible = true;
      p.t += dt;

      var gx = job ? p.tx : (hut.x + 1.35);
      var gy = job ? p.ty : (hut.y + 1.55);
      var dx = gx - p.x, dy = gy - p.y, d = Math.hypot(dx, dy);
      if (d > 0.14) {
        active = true;
        p.moving = true;
        p.working = false;
        var step = Math.min(d, 2.4 * dt);
        p.x += dx / d * step;
        p.y += dy / d * step;
        p.dir = (Math.round(Math.atan2((dx - dy) * 2, dx + dy) / (Math.PI / 4)) + 8) % 8;
      } else if (job) {
        active = true;
        anyWorking = true;
        p.moving = false;
        p.working = true;
        var cx = job.x + sizeOf(job.id) / 2 - p.x;
        var cy = job.y + sizeOf(job.id) / 2 - p.y;
        p.dir = (Math.round(Math.atan2((cx - cy) * 2, cx + cy) / (Math.PI / 4)) + 8) % 8;
        p.wait -= dt;
        if (p.wait <= 0) {
          var spot = builderSpotAround(job);
          p.tx = spot.x;
          p.ty = spot.y;
          p.wait = 0.8 + Math.random() * 0.9;
        }
      } else {
        // Reached the Builder's Hut entrance: vanish inside
        p.moving = false;
        p.working = false;
        p.visible = false;
        active = true; // trigger one final redraw so he disappears cleanly
      }
    });
    if (window.Sfx && window.Sfx.setBuilding) window.Sfx.setBuilding(anyWorking && !battle && !visit);
    return active;
  }

  function ensureBuilderHut() {
    var bh = catalog.filter(function (b) { return b.builderHut; })[0];
    if (!bh || placed.some(function (b) { return b.id === bh.id; })) return;
    var spot = findStartSpot(bh.id);
    if (spot) placed.push({ uid: nextUid++, id: bh.id, x: spot.x, y: spot.y, hp: maxHp(bh.id) });
  }
  /* Grains a Farm has stacked up since it was last collected. Nothing is added to the player's grains
     until they tap the pill floating over the farm (see claimFarm). */
  function farmPending(b) {
    if (!b || !isFarm(b.id) || isBuilding(b)) return 0;
    var since = Number(b.grainAt);
    if (!(since > 0)) return 0;
    return Math.min(farmCapAt(lvlOf(b)), Math.max(0, (Date.now() - since) / 1000) * farmRateAt(lvlOf(b)));
  }
  /* Buildings that do something for the village. Everything else in the catalog is art only:
     the Shop shows it as "Coming soon" and it cannot be bought. */
  function isFunctional(b) {
    if (!b) return false;
    if (typeof b.functional === 'boolean') return b.functional;
    return !!(b.townHall || b.farm || b.house || b.cannon || b.mortar || b.archerTower || b.wall || b.train || b.troops || b.bank || b.university);
  }

  /* Walls are drawn with canvas shapes (public/wall.js) and join up with the walls next to them.
     wallSet holds the tiles that have a wall ("x,y" -> true) for the scene being drawn. */
  var wallSet = {};
  function refreshWalls() {
    wallSet = {};
    placed.forEach(function (b) {
      if (isWall(b.id) && !(drag && drag.building && drag.building.uid === b.uid)) wallSet[b.x + ',' + b.y] = lvlOf(b); // value = wall level
    });
  }
  /* lvl: this wall's level (1 or 2). The neighbours' levels come from wallSet ("x,y" -> level, or true = level 1). */
  function drawWall(c, x, y, alpha, set, lvl) {
    var s = set || wallSet, p = G.tileCenter(x, y);
    window.Wall.draw(c, p.cx, p.cy, {
      px: s[(x + 1) + ',' + y] || 0, nx: s[(x - 1) + ',' + y] || 0,
      py: s[x + ',' + (y + 1)] || 0, ny: s[x + ',' + (y - 1)] || 0
    }, alpha, lvl || 1);
  }
  /* A click/hover on a wall: its ground diamond or the post standing on it. */
  function wallHit(b, p) {
    var c = G.tileCenter(b.x, b.y), dx = Math.abs(p.x - c.cx), dy = p.y - c.cy;
    return dx / (TW / 2) + Math.abs(dy) / (TH / 2) <= 1 || (dx <= 10 && dy <= 0 && dy >= -window.Wall.HEIGHT);
  }
  /* The level 2 wall art decodes after the page loads: repaint the village once it is ready. */
  window.Wall.onReady = function () { drawBuildings(); };

  /* pose (Cannons and Mortars): { dir: sheet row, frame: sheet column } */
  function drawSprite(c, id, x, y, alpha, pose, lvl) {
    if (isWall(id)) { drawWall(c, x, y, alpha, null, lvl); return; }
    var key = artKey(id, lvl), img = getArt(key), sx = 0, sy = 0;
    if (isCannon(id)) {
      var sheet = null;
      if (lvl >= 2) { if (!cannonSheet2) cannonSheet2 = loadSheet('/images/cannon-anim-2.png'); sheet = cannonSheet2; }
      if (!(sheet && sheet.complete && sheet.naturalWidth)) { // level 1, or the level 2 sheet is not ready (or missing): use the level 1 sheet
        if (!cannonSheet) cannonSheet = loadSheet('/images/cannon-anim.png');
        sheet = cannonSheet;
      }
      if (pose && sheet.complete && sheet.naturalWidth) { img = sheet; sx = pose.frame * SPRITE_W; sy = pose.dir * SPRITE_H; }
    } else if (isMortar(id)) {
      if (!mortarSheet) mortarSheet = loadSheet('/images/mortar-anim.png');
      if (pose && mortarSheet.complete && mortarSheet.naturalWidth) { img = mortarSheet; sx = pose.frame * SPRITE_W; sy = pose.dir * SPRITE_H; }
    }
    if (!img || !img.complete || !img.naturalWidth) return;
    var o = spriteOrigin(x, y, key), k = scaleOf(id);
    c.save();
    c.globalAlpha = alpha == null ? 1 : alpha;
    c.imageSmoothingEnabled = false;
    var sh = img === images[key] ? artH(key) : SPRITE_H; // animation sheets keep the standard frame height
    c.drawImage(img, sx, sy, SPRITE_W, sh, o.x, o.y, SPRITE_W * k, sh * k);
    c.restore();
  }

  function occupied(ignoreUid) {
    var grid = {};
    placed.forEach(function (b) {
      if (b.uid === ignoreUid) return;
      for (var dx = 0; dx < sizeOf(b.id); dx++)
        for (var dy = 0; dy < sizeOf(b.id); dy++) grid[(b.x + dx) + ',' + (b.y + dy)] = true;
    });
    trees.forEach(function (t) { grid[t.x + ',' + t.y] = true; });
    return grid;
  }

  function canPlace(id, x, y, ignoreUid) {
    var n = sizeOf(id);
    if (x < 0 || y < 0 || x + n > SIZE || y + n > SIZE) return false;
    var grid = occupied(ignoreUid);
    for (var dx = 0; dx < n; dx++)
      for (var dy = 0; dy < n; dy++) if (grid[(x + dx) + ',' + (y + dy)]) return false;
    return true;
  }

  /* ---------- trees: auto-growing scenery the player pays gold to cut ---------- */

  function treeAtTile(x, y) {
    for (var i = 0; i < trees.length; i++) if (trees[i].x === x && trees[i].y === y) return trees[i];
    return null;
  }

  /* A tree takes a single tile and cannot overlap a building or another tree. */
  function tileBlockedForTree(x, y) {
    if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return true;
    if (treeAtTile(x, y)) return true;
    return placed.some(function (b) {
      return x >= b.x && x < b.x + sizeOf(b.id) && y >= b.y && y < b.y + sizeOf(b.id);
    });
  }

  function freeTreeTile() {
    for (var i = 0; i < 400; i++) {
      var x = Math.floor(Math.random() * SIZE);
      var y = Math.floor(Math.random() * SIZE);
      if (tileBlockedForTree(x, y)) continue;
      /* Keep the Town Hall and its direct surroundings clear. */
      if (Math.abs(x - TOWN_HALL_POS.x) < FOOT && Math.abs(y - TOWN_HALL_POS.y) < FOOT) continue;
      return { x: x, y: y };
    }
    return null;
  }

  function plantStarterTrees() {
    trees = [];
    for (var i = 0; i < TREE_START && trees.length < TREE_MAX; i++) {
      var spot = freeTreeTile();
      if (!spot) break;
      trees.push({ x: spot.x, y: spot.y, v: Math.floor(Math.random() * 2) });
    }
    treeNextAt = Date.now() + TREE_SPAWN_MS;
  }

  /* Place one tree on a free tile. Returns true when it appeared. */
  function spawnTree() {
    if (trees.length >= TREE_MAX) return false;
    var spot = freeTreeTile();
    if (!spot) return false;
    trees.push({ x: spot.x, y: spot.y, v: Math.floor(Math.random() * 2) });
    return true;
  }

  /* Grow every tree whose 8-hour timer has elapsed (including time spent offline). */
  function catchUpTreeSpawns() {
    var now = Date.now();
    if (!treeNextAt || !isFinite(treeNextAt)) treeNextAt = now + TREE_SPAWN_MS;
    var guard = 0;
    while (treeNextAt <= now && guard++ < 100) {
      if (!spawnTree()) { treeNextAt = now + TREE_SPAWN_MS; break; } // field is full: wait for the next slot
      treeNextAt += TREE_SPAWN_MS;
    }
    if (treeNextAt <= now) treeNextAt = now + TREE_SPAWN_MS;
  }

  function updateTreeCount() {
    if (!treeCountEl) return;
    treeCountEl.textContent = 'Trees ' + trees.length + '/' + TREE_MAX;
    treeCountEl.title = 'Auto-grown trees (' + TREE_PER_DAY + ' per day). Cut one for ' + TREE_COST + ' gold.';
  }

  /* ---------- Guild Hall: starts wrecked, repair it to create or join a guild ---------- */

  function guildHallEntry() { return catalog.filter(function (b) { return b.guildHall; })[0] || null; }

  /* Every village has exactly one Guild Hall. If it is missing (new game or an older save), put a wrecked one
     on the first free 3x3 spot, starting from GUILD_HALL_POS. Trees are ignored here: the caller seeds them after. */
  function ensureGuildHall() {
    var g = guildHallEntry();
    if (!g || placed.some(function (b) { return b.id === g.id; })) return;
    var n = sizeOf(g.id), taken = {};
    placed.forEach(function (b) {
      for (var dx = 0; dx < sizeOf(b.id); dx++) for (var dy = 0; dy < sizeOf(b.id); dy++) taken[(b.x + dx) + ',' + (b.y + dy)] = true;
    });
    function free(x, y) {
      if (x < 0 || y < 0 || x + n > SIZE || y + n > SIZE) return false;
      for (var dx = 0; dx < n; dx++) for (var dy = 0; dy < n; dy++) if (taken[(x + dx) + ',' + (y + dy)]) return false;
      return true;
    }
    for (var r = 0; r < SIZE; r++) { // rings outward from the preferred spot
      for (var x = GUILD_HALL_POS.x - r; x <= GUILD_HALL_POS.x + r; x++) {
        for (var y = GUILD_HALL_POS.y - r; y <= GUILD_HALL_POS.y + r; y++) {
          if (Math.max(Math.abs(x - GUILD_HALL_POS.x), Math.abs(y - GUILD_HALL_POS.y)) !== r || !free(x, y)) continue;
          placed.push({ uid: nextUid++, id: g.id, x: x, y: y, hp: maxHp(g.id), wrecked: true });
          trees = trees.filter(function (t) { return t.x < x || t.y < y || t.x >= x + n || t.y >= y + n; });
          return;
        }
      }
    }
  }

  /* The wrecked look is made from the Guild Hall art itself: faded and soot-dark, with the upper storey
     broken off along a jagged line and a few holes knocked out of the walls. Built once, then cached. */
  var wreckCache = {};
  function wreckArt(id) {
    if (wreckCache[id]) return wreckCache[id];
    var img = getArt(id);
    if (!img || !img.complete || !img.naturalWidth) return null;
    var cv = document.createElement('canvas');
    cv.width = img.naturalWidth; cv.height = img.naturalHeight;
    var cx = cv.getContext('2d');
    cx.drawImage(img, 0, 0);
    var data = cx.getImageData(0, 0, cv.width, cv.height), d = data.data, w = cv.width, h = cv.height;
    var top = h, bottom = 0;
    for (var v = 0; v < h; v++) for (var u = 0; u < w; u++) if (d[(v * w + u) * 4 + 3] > 20) { if (v < top) top = v; if (v > bottom) bottom = v; }
    function hash(a, b) { var t = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return t - Math.floor(t); }
    var base = top + (bottom - top) * 0.36;
    var holes = [[0.30, 0.58, 9], [0.62, 0.52, 11], [0.47, 0.66, 7], [0.78, 0.63, 8]].map(function (q) {
      return { x: q[0] * w, y: top + (bottom - top) * q[1], r: q[2] };
    });
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var i = (y * w + x) * 4;
        if (d[i + 3] <= 20) continue;
        var cut = base + Math.sin(x * 0.09) * 9 + Math.sin(x * 0.23 + 1.7) * 5 + (hash(Math.floor(x / 4), 3) - 0.5) * 14;
        if (y < cut) { d[i + 3] = 0; continue; }                     // the broken-off upper storey
        var hole = holes.some(function (o) {
          var dx = x - o.x, dy = (y - o.y) * 1.3;
          return dx * dx + dy * dy < o.r * o.r * (0.7 + hash(Math.floor(x / 3), Math.floor(y / 3)) * 0.6);
        });
        if (hole) { d[i] = 22; d[i + 1] = 16; d[i + 2] = 12; continue; } // dark gaps in the walls
        var lum = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
        var soot = y < cut + 10 ? 0.45 : 0.62 + hash(x, y) * 0.08;    // charred near the break
        d[i] = Math.min(255, (lum * 0.8 + d[i] * 0.2) * soot + 14);
        d[i + 1] = Math.min(255, (lum * 0.8 + d[i + 1] * 0.2) * soot + 8);
        d[i + 2] = Math.min(255, (lum * 0.8 + d[i + 2] * 0.2) * soot);
      }
    }
    cx.putImageData(data, 0, 0);
    wreckCache[id] = { canvas: cv, mask: data, top: Math.max(top, Math.floor(base - 14)) };
    return wreckCache[id];
  }

  function drawWreck(c, b) {
    var art = wreckArt(b.id);
    if (!art) return;
    var o = spriteOrigin(b.x, b.y, b.id), k = scaleOf(b.id);
    c.save();
    c.imageSmoothingEnabled = false;
    c.drawImage(art.canvas, 0, 0, SPRITE_W, SPRITE_H, o.x, o.y, SPRITE_W * k, SPRITE_H * k);
    c.restore();
  }

  /* Small tag over the ruin so players know it can be fixed. */
  function drawRepairTag(c, b) {
    if (battle) return;
    var art = wreckArt(b.id);
    if (!art) return;
    var o = spriteOrigin(b.x, b.y, b.id), k = scaleOf(b.id);
    c.save();
    label(c, '\uD83D\uDD28 Wrecked \u00b7 tap to repair', o.x + (SPRITE_W * k) / 2, o.y + art.top * k - 10, '#ffd95a', 16);
    c.restore();
  }

  var repairTarget = null;
  function repairCost() { var g = guildHallEntry(); return (g && g.repair) || { gold: 8000, grains: 2000 }; }

  function updateRepair() {
    if (!repairEl || repairEl.hidden) return;
    var cost = repairCost();
    document.getElementById('repairGold').textContent = gold.toLocaleString();
    document.getElementById('repairGrains').textContent = Math.floor(grains).toLocaleString();
    var needGold = gold < cost.gold, needGrains = grains < cost.grains;
    repairBtn.disabled = needGold || needGrains;
    repairBtn.textContent = needGold ? 'Need ' + cost.gold.toLocaleString() + ' gold'
      : needGrains ? 'Need ' + cost.grains.toLocaleString() + ' grains' : 'Repair';
  }

  function openRepair(b) {
    var cost = repairCost();
    repairTarget = b;
    document.getElementById('repairPrice').innerHTML = coinHTML() + cost.gold.toLocaleString() + ' ' + grainHTML() + cost.grains.toLocaleString();
    document.getElementById('repairGoldCoin').innerHTML = coinHTML();
    document.getElementById('repairGrainCoin').innerHTML = grainHTML();
    document.getElementById('repairTime').textContent = fmtLeft((byId[b.id].build || 0) * 1000);
    repairEl.hidden = false;
    updateRepair();
  }

  function closeRepair() { repairTarget = null; if (repairEl) repairEl.hidden = true; }

  function confirmRepair() {
    var b = repairTarget, cost = repairCost();
    if (!b || placed.indexOf(b) < 0 || !b.wrecked) { closeRepair(); return; }
    if (gold < cost.gold || grains < cost.grains) { updateRepair(); return; }
    if (buildersFree() <= 0) { toast('No builder peasant available! Wait for construction or buy a Builder\'s Hut.'); return; }
    gold -= cost.gold;
    grains -= cost.grains;
    addXp(Math.floor(cost.gold / 10));
    b.wrecked = false;
    b.hp = maxHp(b.id);
    startBuild(b); // it becomes a building site, then the finished Guild Hall
    syncBuilders();
    closeRepair();
    save();
    updateShop();
    updateHud();
    drawBuildings();
    octx.clearRect(0, 0, W, H);
    toast('Repairing the Guild Hall' + (b.buildEnd ? ' (' + fmtLeft(b.buildEnd - b.buildStart) + ')' : ''));
  }

  if (repairEl) {
    repairBtn.addEventListener('click', confirmRepair);
    document.getElementById('repairCancel').addEventListener('click', closeRepair);
    document.getElementById('repairClose').addEventListener('click', closeRepair);
    repairEl.addEventListener('pointerdown', function (e) { if (e.target === repairEl) closeRepair(); });
    window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !repairEl.hidden) closeRepair(); });
  }

  /* ---------- tree confirmation + 10 second cutting ---------- */

  function updateTreeConfirm() {
    if (!treeConfirmEl || treeConfirmEl.hidden) return;
    treeConfirmGoldEl.textContent = gold.toLocaleString();
    var poor = gold < TREE_COST;
    treeCutBtn.disabled = poor;
    treeCutBtn.textContent = poor ? 'Need ' + TREE_COST + ' gold' : 'Cut Tree (-' + TREE_COST + ' gold)';
  }

  function openTreeConfirm(t) {
    if (t.cutAt) { toast('This tree is already being cut'); return; }
    pendingTree = t;
    treeConfirmEl.hidden = false;
    updateTreeConfirm();
  }

  function closeTreeConfirm() {
    pendingTree = null;
    if (treeConfirmEl) treeConfirmEl.hidden = true;
  }

  function confirmCutTree() {
    var t = pendingTree;
    if (!t || trees.indexOf(t) < 0 || t.cutAt) { closeTreeConfirm(); return; }
    if (gold < TREE_COST) { toast('Need ' + TREE_COST + ' gold to cut this tree'); updateTreeConfirm(); return; }
    gold -= TREE_COST;
    t.cutAt = Date.now() + TREE_DESTROY_MS;
    closeTreeConfirm();
    save();
    updateShop();
    drawBuildings();
    octx.clearRect(0, 0, W, H);
    ensureCutTicker();
    toast('Cutting tree... ' + Math.round(TREE_DESTROY_MS / 1000) + ' seconds');
  }

  function ensureCutTicker() {
    if (cutTicker) return;
    if (!trees.some(function (t) { return t.cutAt; })) return;
    cutTicker = setInterval(tickTreeCuts, 200);
    tickTreeCuts();
  }

  /* Redraws the countdown bar and removes trees whose 10 seconds are over. */
  function tickTreeCuts() {
    var now = Date.now();
    var removed = 0;
    trees = trees.filter(function (t) {
      if (t.cutAt && now >= t.cutAt) { removed++; return false; }
      return true;
    });
    if (removed) {
      save();
      updateTreeCount();
      octx.clearRect(0, 0, W, H);
      toast(removed > 1 ? removed + ' trees cut!' : 'Tree cut!');
    }
    drawBuildings();
    if (!trees.some(function (t) { return t.cutAt; })) {
      clearInterval(cutTicker);
      cutTicker = null;
    }
  }

  /* Pixel hit test for a tree (canopy included). */
  function treeAtPoint(p) {
    for (var i = trees.length - 1; i >= 0; i--) {
      var t = trees[i];
      var c = G.tileCenter(t.x, t.y);
      var top = c.cy - (t.v === 1 ? 102 : 76);
      if (p.x >= c.cx - 26 && p.x <= c.cx + 26 && p.y >= top && p.y <= c.cy + 16) return t;
    }
    return null;
  }

  function highlightTree(t) {
    octx.clearRect(0, 0, W, H);
    var c = G.tileCenter(t.x, t.y);
    G.diamondPath(octx, c.cx, c.cy, 1);
    octx.fillStyle = 'rgba(255,220,90,0.18)';
    octx.fill();
    octx.strokeStyle = 'rgba(255,220,90,0.95)';
    octx.lineWidth = 2;
    octx.stroke();
    octx.save();
    octx.font = '24px ' + FONT;
    octx.textAlign = 'center';
    octx.textBaseline = 'middle';
    var cutting = !!t.cutAt;
    var label = cutting ? Math.max(0, Math.ceil((t.cutAt - Date.now()) / 1000)) + 's' : TREE_COST + 'g';
    var ty = c.cy - (t.v === 1 ? 114 : 90);
    octx.lineWidth = 5;
    octx.strokeStyle = 'rgba(0,0,0,0.65)';
    octx.strokeText(label, c.cx, ty);
    octx.fillStyle = cutting ? '#e9efe2' : '#ffd95a';
    octx.fillText(label, c.cx, ty);
    octx.restore();
  }

  /* ---------- drawing ---------- */

  function drawTree(c, t) {
    var p = G.tileCenter(t.x, t.y);
    var cx = p.cx, cy = p.cy;
    c.save();

    /* The model (trunk, canopy, shadow) is shared with the scenery backdrop: public/render.js > drawTreeModel. */
    G.drawTreeSprite(c, cx, cy, t.v === 1, t.x * 31 + t.y * 17);

    /* Cutting progress: countdown bar above the canopy. */
    if (t.cutAt) {
      var left = Math.max(0, t.cutAt - Date.now());
      var pct = Math.max(0, Math.min(1, 1 - left / TREE_DESTROY_MS));
      var bw = 46, bh = 8;
      var bx = cx - bw / 2;
      var by = cy - (t.v === 1 ? 126 : 106);
      c.fillStyle = 'rgba(0,0,0,0.65)';
      c.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
      c.fillStyle = 'rgba(255,255,255,0.22)';
      c.fillRect(bx, by, bw, bh);
      c.fillStyle = '#7bd24f';
      c.fillRect(bx, by, bw * pct, bh);
      c.font = '20px ' + FONT;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      var secs = Math.ceil(left / 1000);
      c.lineWidth = 5;
      c.strokeStyle = 'rgba(0,0,0,0.75)';
      c.strokeText(secs + 's', cx, by - 18);
      c.fillStyle = '#ffffff';
      c.fillText(secs + 's', cx, by - 18);
    }
    c.restore();
  }

  function sortedBuildings() {
    return placed.slice().sort(function (a, b) { return a.x + a.y - (b.x + b.y) || a.x - b.x; });
  }

  /* Buildings and trees share one depth-sorted list so nothing overlaps wrongly. */
  function sortedDrawables() {
    var list = [];
    placed.forEach(function (b) { list.push({ x: b.x + midOf(b), y: b.y + midOf(b), b: b }); }); // sort by footprint centre
    trees.forEach(function (t) { list.push({ x: t.x, y: t.y, t: t }); });
    builders.forEach(function (p) {
      if (!p.visible) return;
      list.push({ x: p.x, y: p.y, draw: function (c) { army.drawUnit(c, 'peasant', p.x, p.y, p.dir, p.moving, p.t, p.working ? 'attack' : null); } });
    });
    army.drawables().forEach(function (u) { list.push(u); });
    if (pend) list.push({ x: pend.x + (sizeOf(pend.id) - 1) / 2, y: pend.y + (sizeOf(pend.id) - 1) / 2, draw: drawPending });
    list.sort(function (a, b) { return a.x + a.y - (b.x + b.y) || a.x - b.x; });
    return list;
  }

  /* ---------- status overlays: HP bars, training bars, bonfire counters, farm popups ---------- */

  /* ---------- levels: stats per level, unlock requirements, Town Hall / Guild Hall upgrades (all set in game-config.js) ---------- */

  function lvlOf(b) { return (b && b.lvl) || 1; }
  function maxLevelOf(id) { var d = byId[id]; return 1 + (d && d.upgrades ? d.upgrades.length : 0); }
  /* A stat at a given level: the building's base value, replaced by each upgrade entry up to that level. */
  function statAt(id, lvl, field) {
    var d = byId[id], v = d ? d[field] : 0, up = (d && d.upgrades) || [];
    for (var i = 0; i < up.length && i + 2 <= (lvl || 1); i++) if (up[i][field] != null) v = up[i][field];
    return v;
  }
  function maxHp(id, lvl) { return statAt(id, lvl, 'hp') || HP_DEFAULT; }
  /* Damage: per second for halls and lodges/towers that shoot, per shot for Cannons, Mortars and Archer Towers. */
  function damageOf(id, lvl) { return statAt(id, lvl, 'damage') || 0; }
  function hpOf(b) { var m = maxHp(b.id, b.lvl); return b.hp == null ? m : Math.max(0, Math.min(m, b.hp)); }

  /* The next level's entry (hp, damage, gold, grains, seconds, playerLevel), or null at the top level. */
  function nextUpgrade(b) { var d = byId[b.id]; return (d && d.upgrades && d.upgrades[lvlOf(b) - 1]) || null; }
  function isUpgrading(b) { return !!(b && b.upEnd && b.upEnd > Date.now()); }
  function isBusy(b) { return isBuilding(b) || isUpgrading(b); } // either one keeps a builder occupied
  /* A finished university that is teaching a troop right now: the { type, start, end } entry, else null. */
  function uniUp(b) {
    var d = b && byId[b.id];
    if (!d || !d.university || b.wrecked || !isBuilt(b)) return null;
    var up = unitUps[d.university];
    return up && up.end > Date.now() ? up : null;
  }
  function upLeft(b) { return Math.max(0, b.upEnd - Date.now()); }
  function upProgress(b) { var total = b.upEnd - b.upStart; return total > 0 ? clamp(1 - upLeft(b) / total, 0, 1) : 1; }
  function canUpgrade(b) { return !battle && !visit && !b.wrecked && isBuilt(b) && !isUpgrading(b) && !!nextUpgrade(b); }

  function playerLevel() { return levelInfo().level; }
  function townHallLevel() { return lvlOf(placed.filter(function (b) { return b.id === TOWN_HALL_ID; })[0]); }
  function guildHallLevel() { // 0 while the Guild Hall is still wrecked or being repaired
    var g = placed.filter(function (b) { return isGuildHall(b.id) && !b.wrecked && isBuilt(b); })[0];
    return g ? lvlOf(g) : 0;
  }
  /* Why a building cannot be bought yet ('' when it can). Buildings you already own are never taken away. */
  function lockReason(b) {
    if (!b) return '';
    if (b.unlockLevel > 1 && playerLevel() < b.unlockLevel) return 'Unlocks at level ' + b.unlockLevel;
    if (b.needTownHall > 1 && townHallLevel() < b.needTownHall) return 'Needs Town Hall level ' + b.needTownHall;
    if (b.needGuildHall > 0 && guildHallLevel() < b.needGuildHall) return 'Needs Guild Hall level ' + b.needGuildHall;
    return '';
  }

  function finishUpgrade(b) {
    var banked = isFarm(b.id) ? farmPending(b) : 0; // grains already stacked were made at the old rate
    b.lvl = lvlOf(b) + 1;
    if (banked > 0) b.grainAt = Date.now() - (banked / farmRateAt(lvlOf(b))) * 1000;
    b.hp = maxHp(b.id, b.lvl);
    delete b.upStart; delete b.upEnd;
  }

  /* What is stopping this upgrade right now ('' when nothing). */
  function upgradeProblem(b, u) {
    return u.needTownHall > 1 && townHallLevel() < u.needTownHall ? 'Needs Town Hall level ' + u.needTownHall
      : playerLevel() < u.playerLevel ? 'Needs player level ' + u.playerLevel
      : gold < u.gold ? 'Need ' + u.gold.toLocaleString() + ' gold'
      : grains < u.grains ? 'Need ' + u.grains.toLocaleString() + ' grains'
      : u.seconds > 0 && buildersFree() <= 0 ? 'No free builder' : '';
  }

  var upgradeEl = null, upgradeTarget = null, upgradeBtn = null;

  function closeUpgrade() {
    upgradeTarget = null; upgradeBtn = null;
    if (upgradeEl) { upgradeEl.remove(); upgradeEl = null; }
  }

  function updateUpgrade() {
    if (!upgradeEl) return;
    var b = upgradeTarget, u = b && nextUpgrade(b);
    if (!u || placed.indexOf(b) < 0 || !canUpgrade(b)) { closeUpgrade(); return; }
    var why = upgradeProblem(b, u);
    upgradeBtn.disabled = !!why;
    upgradeBtn.style.opacity = why ? '0.55' : '1';
    upgradeBtn.textContent = why || 'Upgrade';
  }

  function openUpgrade(b) {
    var u = nextUpgrade(b);
    if (!u) return;
    closeUpgrade();
    upgradeTarget = b;
    var d = byId[b.id], lv = lvlOf(b);
    upgradeEl = document.createElement('div');
    upgradeEl.style.cssText = 'position:fixed;inset:0;z-index:9000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.6);padding:16px;';
    upgradeEl.addEventListener('pointerdown', function (e) { if (e.target === upgradeEl) closeUpgrade(); });
    var card = document.createElement('div');
    card.style.cssText = 'max-width:340px;width:100%;background:#2b2118;color:#fff;border:3px solid #f2c14e;border-radius:14px;padding:18px;font-family:' + FONT + ';';
    card.style.maxHeight = '100%'; card.style.overflowY = 'auto'; // short phone screens can scroll
    /* One line of the stats table: the value now and the value at the next level (green when it changes). */
    function row(label, from, to) {
      var cell = 'padding:5px 0 5px 8px;text-align:right;border-top:1px solid #4a3b2c;';
      return '<tr><td style="padding:5px 0;border-top:1px solid #4a3b2c">' + label + '</td><td style="' + cell + '">' + from.toLocaleString() + '</td>' +
        '<td style="' + cell + (to !== from ? 'color:#9fe87a;font-weight:bold' : '') + '">' + to.toLocaleString() + '</td></tr>';
    }
    function line(label, value) { return '<div style="display:flex;justify-content:space-between;margin-top:4px"><span>' + label + '</span><span>' + value + '</span></div>'; }
    function stat(field) { return statAt(b.id, lv, field) || d[field]; }
    var dmg = damageOf(b.id, lv), nextDmg = u.damage != null ? u.damage : dmg;
    var unlocks = !(d.townHall || d.guildHall) ? [] : catalog.filter(function (c) { return c.functional && (d.townHall ? c.needTownHall === lv + 1 : c.needGuildHall === lv + 1); })
      .map(function (c) { return c.name; });
    if (d.townHall) catalog.forEach(function (c) { // wall upgrades that this Town Hall level opens
      (c.wall && c.upgrades || []).forEach(function (wu, i) { if (wu.needTownHall === lv + 1) unlocks.push('Level ' + (i + 2) + ' ' + c.name + 's'); });
    });
    card.innerHTML =
      '<div style="font-size:22px;color:#f2c14e;text-align:center">' + d.name + '</div>' +
      '<div style="text-align:center;margin:4px 0 10px;font-size:16px">Level ' + lv + '</div>' +
      '<div style="font-size:15px;line-height:1.5">' +
        '<table style="width:100%;border-collapse:collapse;color:inherit"><tr style="color:#c9b99a"><th style="text-align:left">Stat</th>' +
          '<th style="text-align:right">Now</th><th style="text-align:right">Level ' + (lv + 1) + '</th></tr>' +
          row('Hit points', maxHp(b.id, lv), u.hp) +
          (isFarm(b.id) ? row('Grains per second', farmRateAt(lv), farmRateAt(lv + 1)) + row('Grain storage', farmCapAt(lv), farmCapAt(lv + 1)) : '') +
          (isBank(b.id) ? row('Gold storage', stat('goldCap'), u.goldCap || stat('goldCap')) : '') +
          (dmg || nextDmg ? row(isCannon(b.id) || isMortar(b.id) || isArcherTower(b.id) ? 'Damage per shot' : 'Damage per second', dmg, nextDmg) : '') +
          (d.house ? row('Population', stat('pop'), u.pop || stat('pop')) : '') +
          (isFire(b.id) ? row('Troops held', troopsOf(b), u.troops || troopsOf(b)) : '') +
          (d.guildHall ? row('Guild troops held', statAt(b.id, lv, 'troopCapacity') || 10, u.troopCapacity || statAt(b.id, lv, 'troopCapacity') || 10) : '') +
        '</table>' +
        (hpOf(b) < maxHp(b.id, lv) ? line('Current hit points', Math.ceil(hpOf(b)).toLocaleString()) : '') +
        '<div style="margin-top:12px;color:#f2c14e">Upgrade to level ' + (lv + 1) + '</div>' +
        line('Time', u.seconds > 0 ? fmtLeft(u.seconds * 1000) : 'Instant') +
        line('Cost', coinHTML() + u.gold.toLocaleString() + ' ' + grainHTML() + u.grains.toLocaleString()) +
        (u.playerLevel > 1 ? '<div style="margin-top:4px">Needs player level ' + u.playerLevel + '</div>' : '') +
        (unlocks.length ? '<div style="margin-top:8px;color:#9fe87a">Unlocks: ' + unlocks.join(', ') + '</div>' : '') +
      '</div>';
    var btns = document.createElement('div');
    btns.style.cssText = 'display:flex;gap:10px;margin-top:14px;justify-content:center;';
    var btnCss = 'padding:8px 22px;font-family:inherit;font-size:16px;border:0;border-radius:10px;cursor:pointer;';
    upgradeBtn = document.createElement('button');
    upgradeBtn.style.cssText = btnCss + 'background:#f2c14e;color:#2b2118;';
    upgradeBtn.addEventListener('click', confirmUpgrade);
    var cancel = document.createElement('button');
    cancel.textContent = 'Close';
    cancel.style.cssText = btnCss + 'background:#5a4a3a;color:#fff;';
    cancel.addEventListener('click', closeUpgrade);
    btns.appendChild(upgradeBtn); btns.appendChild(cancel);
    card.appendChild(btns);
    upgradeEl.appendChild(card);
    document.body.appendChild(upgradeEl);
    updateUpgrade();
  }

  function confirmUpgrade() {
    var b = upgradeTarget, u = b && nextUpgrade(b);
    if (!u || placed.indexOf(b) < 0 || !canUpgrade(b)) { closeUpgrade(); return; }
    var why = upgradeProblem(b, u);
    if (why) { toast(why); updateUpgrade(); return; }
    gold -= u.gold;
    grains -= u.grains;
    addXp(Math.floor(u.gold / 10));
    var name = byId[b.id].name, to = lvlOf(b) + 1;
    closeUpgrade();
    if (u.seconds > 0) {
      b.upStart = Date.now();
      b.upEnd = b.upStart + u.seconds * 1000;
      toast('Upgrading ' + name + ' to level ' + to + ' (' + fmtLeft(u.seconds * 1000) + ')');
    } else {
      finishUpgrade(b);
      toast(name + ' is now level ' + to + '!');
    }
    syncBuilders(); save(); updateShop(); updateHud(); drawBuildings();
  }
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && upgradeEl) closeUpgrade(); });

  /* ---------- walls: level 2 (stone pillars + spiked plank panels) ----------
     Needs Town Hall level 2 (game-config.js: Wall > upgrades). A wall upgrades instantly and needs no builder.
     Tap a wall to upgrade that one, or every wall of the same level at once. The price is per wall. */
  var wallUpEl = null;

  function wallUpgradable(b) { return !!b && isWall(b.id) && !b.wrecked && isBuilt(b) && !!nextUpgrade(b); }
  function closeWallUpgrade() { if (wallUpEl) { wallUpEl.remove(); wallUpEl = null; } }

  /* What stops upgrading n walls right now ('' when nothing). */
  function wallUpgradeProblem(u, n) {
    return u.needTownHall > 1 && townHallLevel() < u.needTownHall ? 'Needs Town Hall level ' + u.needTownHall
      : playerLevel() < u.playerLevel ? 'Needs player level ' + u.playerLevel
      : gold < u.gold * n ? 'Need ' + (u.gold * n).toLocaleString() + ' gold'
      : grains < u.grains * n ? 'Need ' + (u.grains * n).toLocaleString() + ' grains' : '';
  }

  function upgradeWalls(list) {
    list = list.filter(wallUpgradable);
    var u = list.length && nextUpgrade(list[0]);
    if (!u || battle || visit) return;
    var n = list.length, why = wallUpgradeProblem(u, n);
    if (why) { toast(why); return; }
    gold -= u.gold * n;
    grains -= u.grains * n;
    addXp(Math.floor(u.gold * n / 10));
    list.forEach(finishUpgrade); // instant: level + 1 and full hit points
    closeWallUpgrade();
    save(); updateShop(); updateHud(); drawBuildings();
    toast((n === 1 ? 'Wall is' : n + ' walls are') + ' now level ' + lvlOf(list[0]) + '!');
  }

  /* Little preview: two wall pieces joined, drawn with the real wall art. */
  function wallPreview(lvl) {
    var cv = document.createElement('canvas');
    cv.width = 128; cv.height = 96;
    cv.style.cssText = 'width:128px;height:96px;';
    var c = cv.getContext('2d');
    window.Wall.draw(c, 48, 56, { px: lvl, nx: 0, py: 0, ny: 0 }, undefined, lvl);
    window.Wall.draw(c, 80, 72, { px: 0, nx: lvl, py: 0, ny: 0 }, undefined, lvl);
    return cv;
  }

  function openWallUpgrade(b) {
    if (battle || visit || !wallUpgradable(b)) return;
    var u = nextUpgrade(b), lv = lvlOf(b);
    if (u.needTownHall > 1 && townHallLevel() < u.needTownHall) { toast('Level ' + (lv + 1) + ' walls need Town Hall level ' + u.needTownHall); return; }
    closeWallUpgrade();
    var same = placed.filter(function (w) { return wallUpgradable(w) && lvlOf(w) === lv; });
    var n = same.length, d = byId[b.id];
    wallUpEl = document.createElement('div');
    wallUpEl.style.cssText = 'position:fixed;inset:0;z-index:9000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.6);padding:16px;';
    wallUpEl.addEventListener('pointerdown', function (e) { if (e.target === wallUpEl) closeWallUpgrade(); });
    var card = document.createElement('div');
    card.style.cssText = 'max-width:340px;width:100%;background:#2b2118;color:#fff;border:3px solid #f2c14e;border-radius:14px;padding:18px;font-family:' + FONT + ';';
    card.innerHTML =
      '<div style="font-size:22px;color:#f2c14e;text-align:center">Upgrade ' + d.name + 's</div>' +
      '<div style="text-align:center;margin:4px 0 6px;font-size:16px">Level ' + lv + ' \u2192 <b style="color:#9fe87a">Level ' + (lv + 1) + '</b></div>' +
      '<div class="wallPrev" style="display:flex;justify-content:center;align-items:center;gap:8px"></div>' +
      '<div style="font-size:15px;line-height:1.5;margin-top:6px">' +
        '<div style="display:flex;justify-content:space-between;margin-top:4px"><span>Hit points</span><span>' + maxHp(b.id, lv).toLocaleString() + ' \u2192 <b style="color:#9fe87a">' + u.hp.toLocaleString() + '</b></span></div>' +
        '<div style="display:flex;justify-content:space-between;margin-top:4px"><span>Time</span><span>Instant</span></div>' +
        '<div style="display:flex;justify-content:space-between;margin-top:4px"><span>Cost per wall</span><span>' + coinHTML() + u.gold.toLocaleString() + ' ' + grainHTML() + u.grains.toLocaleString() + '</span></div>' +
      '</div>';
    var prev = card.querySelector('.wallPrev'), arrow = document.createElement('span');
    arrow.textContent = '\u2192'; arrow.style.cssText = 'font-size:22px;color:#9fe87a';
    prev.appendChild(wallPreview(lv)); prev.appendChild(arrow); prev.appendChild(wallPreview(lv + 1));
    var btns = document.createElement('div');
    btns.style.cssText = 'display:flex;flex-direction:column;gap:8px;margin-top:14px;';
    var btnCss = 'padding:9px 16px;font-family:inherit;font-size:16px;border:0;border-radius:10px;cursor:pointer;';
    function addBtn(label, list, bg) {
      var why = wallUpgradeProblem(u, list.length), btn = document.createElement('button');
      btn.style.cssText = btnCss + 'background:' + bg + ';color:#2b2118;' + (why ? 'opacity:.55;' : '');
      btn.innerHTML = why ? why : label + ' (' + coinHTML() + (u.gold * list.length).toLocaleString() + ' ' + grainHTML() + (u.grains * list.length).toLocaleString() + ')';
      btn.disabled = !!why;
      btn.addEventListener('click', function () { upgradeWalls(list); });
      btns.appendChild(btn);
    }
    addBtn('Upgrade this wall', [b], '#f2c14e');
    if (n > 1) addBtn('Upgrade all ' + n + ' walls', same, '#9fe87a');
    var cancel = document.createElement('button');
    cancel.textContent = 'Cancel';
    cancel.style.cssText = btnCss + 'background:#5a4a3a;color:#fff;';
    cancel.addEventListener('click', closeWallUpgrade);
    btns.appendChild(cancel);
    card.appendChild(btns);
    wallUpEl.appendChild(card);
    document.body.appendChild(wallUpEl);
  }
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && wallUpEl) closeWallUpgrade(); });

  /* The blue "Lv N" pill floating over a Town Hall / Guild Hall that can be upgraded (grey while you cannot afford it yet). */
  function upgradeBadgeRect(b) {
    if (isWall(b.id) || editing || pend || (window.Tutorial && window.Tutorial.isActive()) || !canUpgrade(b)) return null; // walls have their own popup (tap a wall)
    var fu = isFarm(b.id) || isBank(b.id) || byId[b.id].house || isFire(b.id) || isCannon(b.id) || isMortar(b.id) || isArcherTower(b.id) ? nextUpgrade(b) : null;
    if (fu && townHallLevel() < (fu.needTownHall || 1)) return null; // a Farm's, House's, Bonfire's, Cannon's, Mortar's or tower's upgrade pill stays hidden until the Town Hall is high enough
    var ak = artKey(b.id, lvlOf(b));
    var o = spriteOrigin(b.x, b.y, ak);
    var cx = o.x + (SPRITE_W * scaleOf(b.id)) / 2;
    var top = o.y + artTop(ak) * scaleOf(b.id);
    return { x: Math.round(cx - 23), y: Math.round(top - 54 - (isFarm(b.id) ? 40 : 0)), w: 46, h: 34 }; // a Farm's pill sits above its grain pill
  }

  function drawUpgradeBadge(c, b) {
    var g = upgradeBadgeRect(b);
    if (!g) return;
    var ok = !upgradeProblem(b, nextUpgrade(b));
    c.save();
    c.fillStyle = 'rgba(0, 0, 0, 0.35)';
    roundRect(c, g.x - 1, g.y + 3, g.w + 2, g.h, 14); c.fill();
    var grad = c.createLinearGradient(0, g.y, 0, g.y + g.h);
    grad.addColorStop(0, ok ? '#58b6ff' : '#8a8f96');
    grad.addColorStop(1, ok ? '#1f6fb8' : '#555a61');
    c.fillStyle = grad;
    roundRect(c, g.x, g.y, g.w, g.h, 14); c.fill();
    c.lineWidth = 2.5;
    c.strokeStyle = '#0d2c4a';
    c.stroke();
    var ax = g.x + g.w / 2, ay = g.y + g.h / 2; // up arrow, centred in the pill
    c.beginPath();
    c.moveTo(ax, ay - 11); c.lineTo(ax + 11, ay + 1); c.lineTo(ax + 4, ay + 1); c.lineTo(ax + 4, ay + 11);
    c.lineTo(ax - 4, ay + 11); c.lineTo(ax - 4, ay + 1); c.lineTo(ax - 11, ay + 1); c.closePath();
    c.fillStyle = ok ? '#9fe87a' : '#c9ccd0';
    c.lineWidth = 2;
    c.stroke();
    c.fill();
    c.restore();
  }

  function upgradeBadgeAt(p) {
    var hit = null;
    placed.forEach(function (b) {
      var g = upgradeBadgeRect(b);
      if (g && p.x >= g.x - 4 && p.x <= g.x + g.w + 4 && p.y >= g.y - 4 && p.y <= g.y + g.h + 4) hit = b;
    });
    return hit;
  }

  var topCache = {};
  /* First visible row of a sprite (source pixels), so bars sit just above the art. */
  function artTop(id) {
    if (topCache[id] != null) return topCache[id];
    var m = maskFor(id);
    if (!m) return 0;
    for (var v = 0; v < m.height; v++)
      for (var u = 0; u < m.width; u += 2)
        if (m.data[(v * m.width + u) * 4 + 3] > 20) return (topCache[id] = v);
    return (topCache[id] = 0);
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h);
  }

  function bar(c, cx, y, w, h, pct, color, text) {
    var x = cx - w / 2, p = Math.max(0, Math.min(1, pct));
    c.fillStyle = '#1b0f05';
    roundRect(c, x - 2, y - 2, w + 4, h + 4, 4); c.fill();
    c.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(c, x, y, w, h, 3); c.fill();
    if (p > 0) {
      c.fillStyle = color;
      roundRect(c, x, y, w * p, h, 3); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.35)';
      c.fillRect(x + 2, y + 1, Math.max(0, w * p - 4), Math.max(1, h * 0.28));
      c.fillStyle = 'rgba(0,0,0,0.18)';
      c.fillRect(x, y + h * 0.7, w * p, h * 0.3);
    }
    if (text) {
      c.font = '11px ' + FONT;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineWidth = 3;
      c.lineJoin = 'round';
      c.strokeStyle = '#1b0f05';
      c.strokeText(text, cx, y + h / 2 + 0.5);
      c.fillStyle = '#fff';
      c.fillText(text, cx, y + h / 2 + 0.5);
    }
  }

  function label(c, text, cx, y, color, size) {
    c.font = size + 'px ' + FONT;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineWidth = 5;
    c.lineJoin = 'round';
    c.strokeStyle = '#1b0f05';
    c.strokeText(text, cx, y);
    c.fillStyle = color;
    c.fillText(text, cx, y);
  }

  /* ---------- building sites ---------- */

  /* Corners of a footprint on screen: top, right, bottom, left. */
  function siteCorners(b) {
    var n = sizeOf(b.id);
    return [G.tileCenter(b.x - 0.5, b.y - 0.5), G.tileCenter(b.x + n - 0.5, b.y - 0.5),
            G.tileCenter(b.x + n - 0.5, b.y + n - 0.5), G.tileCenter(b.x - 0.5, b.y + n - 0.5)];
  }

  /* Point inside the footprint: u runs top -> right, v runs top -> left (both 0..1). */
  function sitePoint(q, u, v) {
    return { x: q[0].cx + u * (q[1].cx - q[0].cx) + v * (q[3].cx - q[0].cx),
             y: q[0].cy + u * (q[1].cy - q[0].cy) + v * (q[3].cy - q[0].cy) };
  }

  /* Little dust clouds rising from the site while the workers are busy. */
  function drawDust(c, b, now) {
    var m = (sizeOf(b.id) - 1) / 2, ctr = G.tileCenter(b.x + m, b.y + m), spread = 10 + sizeOf(b.id) * 8;
    c.save();
    for (var i = 0; i < 3; i++) {
      var ph = ((now / 1100) + i / 3) % 1;
      c.globalAlpha = (1 - ph) * 0.55;
      c.fillStyle = '#e3d4b0';
      c.beginPath();
      c.arc(ctr.cx + (i - 1) * spread, ctr.cy - 4 - ph * 26, 3 + ph * 6, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  function drawSite(c, b) {
    var now = Date.now(), p = buildProgress(b), n = sizeOf(b.id);
    getArt(b.id); // starts loading the site art too
    var art = siteArt[b.id], ready = function (im) { return im && im.complete && im.naturalWidth; };
    var o = spriteOrigin(b.x, b.y, b.id), k = scaleOf(b.id);

    if (art && ready(art[0]) && ready(art[1])) { // own construction art: marked ground, then the stone ring and logs
      c.save();
      c.imageSmoothingEnabled = false;
      c.drawImage(art[0], 0, 0, SPRITE_W, SPRITE_H, o.x, o.y, SPRITE_W * k, SPRITE_H * k);
      var fade = clamp((p - 0.4) / 0.2, 0, 1);
      if (fade > 0) {
        c.globalAlpha = fade;
        c.drawImage(art[1], 0, 0, SPRITE_W, SPRITE_H, o.x, o.y, SPRITE_W * k, SPRITE_H * k);
      }
      c.restore();
      drawDust(c, b, now);
      return;
    }

    /* Generic site: dirt plot, corner stakes with rope, the real building rising out of the ground. */
    var q = siteCorners(b), mid = sitePoint(q, 0.5, 0.5), shrink = 0.93;
    c.save();
    c.beginPath();
    q.forEach(function (pt, i) {
      var x = mid.x + (pt.cx - mid.x) * shrink, y = mid.y + (pt.cy - mid.y) * shrink;
      if (i) c.lineTo(x, y); else c.moveTo(x, y);
    });
    c.closePath();
    c.fillStyle = '#6e4d2f';
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = '#4a3320';
    c.stroke();
    for (var i = 0; i < 7 * n; i++) { // fixed pseudo-random pebbles and soil flecks (stable per tile)
      var h = Math.sin((b.x * 12.9898 + b.y * 78.233 + i * 37.719)) * 43758.5453, u = 0.1 + 0.8 * (h - Math.floor(h));
      var h2 = Math.sin((b.y * 12.9898 + b.x * 78.233 + i * 19.123)) * 24634.6345, v = 0.1 + 0.8 * (h2 - Math.floor(h2));
      var pt = sitePoint(q, u, v);
      c.fillStyle = i % 3 ? '#5a3e26' : '#8a6a47';
      c.fillRect(pt.x, pt.y, 3, 2);
    }
    c.restore();

    if (!isWall(b.id)) { // the real sprite is revealed from the ground up as the timer runs
      var img = getArt(b.id), rev = clamp((p - 0.15) / 0.85, 0, 1);
      if (img && img.complete && img.naturalWidth && rev > 0) {
        var hgt = artH(b.id) * k, top = o.y + hgt * (1 - rev);
        c.save();
        c.beginPath();
        c.rect(o.x - 2, top, SPRITE_W * k + 4, o.y + hgt - top + 2);
        c.clip();
        c.imageSmoothingEnabled = false;
        c.globalAlpha = 0.6 + 0.4 * rev;
        c.drawImage(img, o.x, o.y, SPRITE_W * k, hgt);
        c.restore();
        if (rev < 1) { // glowing scaffold line at the edge of the finished part
          c.save();
          c.strokeStyle = 'rgba(255,214,120,0.9)';
          c.lineWidth = 2;
          c.setLineDash([8, 5]);
          c.beginPath();
          c.moveTo(o.x + SPRITE_W * k * 0.12, top);
          c.lineTo(o.x + SPRITE_W * k * 0.88, top);
          c.stroke();
          c.restore();
        }
      }
    }

    var stake = n === 1 ? 12 : 20; // stakes at the four corners joined by a rope
    c.save();
    var tops = q.map(function (pt) {
      var x = mid.x + (pt.cx - mid.x) * 0.9, y = mid.y + (pt.cy - mid.y) * 0.9;
      c.strokeStyle = '#8a5a2b';
      c.lineWidth = 3;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - stake); c.stroke();
      return { x: x, y: y - stake };
    });
    c.strokeStyle = '#eadfb4';
    c.lineWidth = 1.5;
    c.beginPath();
    tops.forEach(function (t, i) { if (i) c.lineTo(t.x, t.y); else c.moveTo(t.x, t.y); });
    c.closePath();
    c.stroke();
    c.restore();
    drawDust(c, b, now);
  }

  /* Orange progress bar with the time left, shown above a building site. */
  function drawBuildBar(c, b) {
    var n = sizeOf(b.id), m = (n - 1) / 2, ctr = G.tileCenter(b.x + m, b.y + m);
    var y = ctr.cy - (n === 1 ? 36 : n === 2 ? 58 : 86);
    c.save();
    bar(c, ctr.cx, y, 64, 11, buildProgress(b), '#f0a43a', fmtLeft(buildLeft(b)));
    if (n > 1) label(c, 'Building', ctr.cx, y - 14, '#ffe3a0', 16);
    c.restore();
  }

  /* Troops standing at this Bonfire (fires fill in placed order, like army.js). */
  function campTroops(b) {
    var cap = troopsOf(b), before = 0, found = false;
    placed.forEach(function (p) { // spots taken by the fires placed before this one
      if (p === b) found = true;
      else if (!found && isFire(p.id) && isBuilt(p)) before += troopsOf(p);
    });
    return { n: Math.max(0, Math.min(cap, army.total() - before)), cap: cap };
  }

  function drawStatus(c, b) {
    if (b.wrecked) { drawRepairTag(c, b); return; }
    if (!battle && isBuilding(b)) { drawBuildBar(c, b); return; }
    var now = Date.now();
    var hit = b.hitT > 0 && now - b.hitT < HIT_BAR_MS; // HP only shows while the building is taking damage
    if (isWall(b.id)) { // walls stay clean: a small bar appears only while a wall is being attacked
      if (!hit) return;
      var wmax = b.max || maxHp(b.id), whp = b.max ? Math.max(0, b.hp) : hpOf(b), wp = G.tileCenter(b.x, b.y), wpct = whp / wmax;
      c.save();
      bar(c, wp.cx, wp.cy - window.Wall.HEIGHT - 14, 34, 7, wpct, wpct > 0.5 ? '#5fd35a' : wpct > 0.25 ? '#f0c13a' : '#e5483c', '');
      c.restore();
      return;
    }
    var ak = artKey(b.id, lvlOf(b));
    var o = spriteOrigin(b.x, b.y, ak);
    var cx = o.x + (SPRITE_W * scaleOf(b.id)) / 2;
    var y = o.y + artTop(ak) * scaleOf(b.id) - 16;
    // in battle b.max includes the bot HP boost; hpOf() would cap at the unboosted max and freeze the bar at full
    var max = b.max || maxHp(b.id, b.lvl), hp = b.max ? Math.max(0, b.hp) : hpOf(b), pct = hp / max;
    c.save();
    if (hit) {
      bar(c, cx, y, 64, 11, pct, pct > 0.5 ? '#5fd35a' : pct > 0.25 ? '#f0c13a' : '#e5483c', Math.ceil(hp) + '/' + max);
      y -= 7;
    }
    if (battle && b.upgrading) { // the attacker can see that this building is out of action
      var left = b.upgradeEnd > now ? fmtLeft(b.upgradeEnd - now) : '';
      y -= 12;
      label(c, 'Upgrading' + (left ? ' ' + left : ''), cx, y - 2, '#bfeaff', 15);
      y -= 18;
    }
    if (isUpgrading(b) && !battle) { // Town Hall / Guild Hall upgrade in progress
      y -= 12;
      bar(c, cx, y, 64, 11, upProgress(b), '#6bd0ff', fmtLeft(upLeft(b)));
      label(c, 'Upgrading', cx, y - 14, '#bfeaff', 16);
      y -= 18;
      drawDust(c, b, now);
    }
    var uu = !battle && uniUp(b); // university teaching a troop: same style of bar as a building site
    if (uu) {
      var ud = army.def(uu.type), utotal = uu.end - uu.start;
      y -= 12;
      bar(c, cx, y, 64, 11, utotal > 0 ? (now - uu.start) / utotal : 1, '#f0a43a', fmtLeft(uu.end - now));
      label(c, 'Upgrading ' + (ud ? ud.name : ''), cx, y - 14, '#ffe3a0', 14);
      y -= 18;
    }
    var t = trainOf(b);
    if (t && b.queue && b.queue.length) {
      var total = t.time * 1000, left = Math.max(0, b.queue[0] - Date.now());
      y -= 12;
      bar(c, cx, y, 64, 11, 1 - left / total, '#4fa8ff', Math.ceil(left / 1000) + 's' + (b.queue.length > 1 ? ' \u00b7 x' + b.queue.length : ''));
      y -= 4;
    }
    if (isFire(b.id) && !battle && isBuilt(b)) {
      var k = campTroops(b);
      label(c, k.n + '/' + k.cap, cx, y - 12, k.n >= k.cap ? '#ff9a5a' : '#ffd95a', 20);
    }
    if (isFarm(b.id) && !battle && isBuilt(b)) drawFarmBadge(c, b);
    if (upgradeBadgeRect(b)) drawUpgradeBadge(c, b);
    c.restore();
  }

  /* ---------- Farm grain pill: shows what is stacked up, tap it to collect ---------- */

  /* Rounded pill geometry above a Farm (same numbers are used for drawing and for the tap test). */
  function farmBadgeRect(b) {
    var n = farmPending(b);
    if (n < 1) return null;
    var ak = artKey(b.id, lvlOf(b));
    var o = spriteOrigin(b.x, b.y, ak);
    var cx = o.x + (SPRITE_W * scaleOf(b.id)) / 2;
    var top = o.y + artTop(ak) * scaleOf(b.id);
    var text = ''; // the count is hidden: the pill is just the grain icon, and the total shows when it is collected (see claimFarm)
    var w = 46;
    return { x: Math.round(cx - w / 2), y: Math.round(top - FARM_BADGE_H - 22), w: w, h: FARM_BADGE_H, text: text };
  }

  function drawFarmBadge(c, b) {
    var g = farmBadgeRect(b);
    if (!g) return;
    c.save();
    c.fillStyle = 'rgba(0, 0, 0, 0.35)';
    roundRect(c, g.x - 1, g.y + 3, g.w + 2, g.h, 15); c.fill();
    var grad = c.createLinearGradient(0, g.y, 0, g.y + g.h);
    grad.addColorStop(0, '#3c7a26');
    grad.addColorStop(0.55, '#24581a');
    grad.addColorStop(1, '#173c0f');
    c.fillStyle = grad;
    roundRect(c, g.x, g.y, g.w, g.h, 15); c.fill();
    c.lineWidth = 2.5;
    c.strokeStyle = '#0e2608';
    c.stroke();
    c.lineWidth = 1.5;
    c.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    roundRect(c, g.x + 2.5, g.y + 2.5, g.w - 5, g.h - 5, 12); c.stroke();
    if (g.text) {
      c.font = '17px ' + FONT;
      c.textAlign = 'left';
      c.textBaseline = 'middle';
      c.lineWidth = 4;
      c.lineJoin = 'round';
      c.strokeStyle = '#0e2608';
      c.strokeText(g.text, g.x + 14, g.y + g.h / 2 + 1);
      c.fillStyle = '#fff';
      c.fillText(g.text, g.x + 14, g.y + g.h / 2 + 1);
    }
    if (grainImg.complete && grainImg.naturalWidth) c.drawImage(grainImg, g.text ? g.x + g.w - 29 : g.x + (g.w - 24) / 2, g.y + (g.h - (g.text ? 22 : 24)) / 2, g.text ? 22 : 24, g.text ? 22 : 24);
    c.restore();
  }

  function farmBadgeAt(p) {
    var hit = null;
    placed.forEach(function (b) {
      if (!isFarm(b.id) || !isBuilt(b)) return;
      var g = farmBadgeRect(b);
      if (g && p.x >= g.x - 4 && p.x <= g.x + g.w + 4 && p.y >= g.y - 4 && p.y <= g.y + g.h + 4) hit = b;
    });
    return hit;
  }

  /* Move everything the Farm stacked into the player's grains (keeping the fraction for the next tick). */
  function claimFarm(b) {
    var have = farmPending(b);
    var got = Math.floor(have);
    if (got < 1) return;
    b.grainAt = Date.now() - ((have - got) / farmRateAt(lvlOf(b))) * 1000;
    grains += got;
    floaters.push({ b: b, t: Date.now(), text: '+' + got.toLocaleString() + ' grains' });
    if (autoSell) autoSellNow();
    updateShop();
    save();
    drawBuildings();
    if (window.Tutorial) window.Tutorial.onEvent('farmClaimed');
  }

  var floaters = [];     // [{b, t, text}] short-lived "+10 grains" popups
  var FLOAT_MS = 1600;
  var grainImg = new Image();
  grainImg.src = GRAIN_ICON;

  function drawFloaters(c) {
    var now = Date.now();
    floaters = floaters.filter(function (f) { return now - f.t < FLOAT_MS && placed.indexOf(f.b) >= 0; });
    floaters.forEach(function (f) {
      var age = (now - f.t) / FLOAT_MS;
      var fk = artKey(f.b.id, lvlOf(f.b));
      var o = spriteOrigin(f.b.x, f.b.y, fk);
      var cx = o.x + (SPRITE_W * scaleOf(f.b.id)) / 2;
      var y = o.y + artTop(fk) * scaleOf(f.b.id) - 40 - age * 46;
      c.save();
      c.globalAlpha = Math.max(0, 1 - age * age);
      label(c, f.text, cx + 10, y, '#b9f26b', 20);
      if (grainImg.complete && grainImg.naturalWidth) {
        var tw = c.measureText(f.text).width;
        c.drawImage(grainImg, cx + 10 - tw / 2 - 24, y - 10, 20, 20);
      }
      c.restore();
    });
  }

  function needsAnim() {
    return floaters.length > 0 || placed.some(function (b) {
      return (b.queue && b.queue.length) || isBuilding(b) || isUpgrading(b) || !!uniUp(b);
    });
  }

  /* The Farm grain pill looks the same however many grains are stacked (the count shows when it is
     collected), so a farm must NOT keep the whole village repainting. Only the moment a pill appears
     or disappears needs one redraw; this signature is checked a couple of times a second. */
  var farmPillSig = '';
  function farmPillSignature() {
    var sig = '';
    for (var i = 0; i < placed.length; i++) {
      var b = placed[i];
      if (isFarm(b.id) && !isBuilding(b) && farmPending(b) >= 1) sig += b.uid + ',';
    }
    return sig;
  }

  /* Tile gridlines over the grassland, shown in Edit Base. */
  function drawGridLines(c) {
    c.save();
    c.beginPath();
    for (var i = 0; i <= SIZE; i++) {
      [[i, 0, i, SIZE], [0, i, SIZE, i]].forEach(function (l) { // tile corners sit half a tile off the centres
        var a = G.tileCenter(l[0] - 0.5, l[1] - 0.5), b = G.tileCenter(l[2] - 0.5, l[3] - 0.5);
        c.moveTo(a.cx, a.cy);
        c.lineTo(b.cx, b.cy);
      });
    }
    c.strokeStyle = 'rgba(255,255,255,0.35)';
    c.lineWidth = 1.5;
    c.stroke();
    c.restore();
  }

  /* Attack radius of a defence anchored at (x, y): a circle on the ground is a 2:1 ellipse on screen.
     A Mortar also shows its blind spot as a hole in the middle of the ring. */
  function drawRange(c, id, x, y, lvl) {
    var m = (sizeOf(id) - 1) / 2, p = G.tileCenter(x + m, y + m), r = rangeOf(id, lvl) * Math.SQRT2;
    var inner = minRangeOf(id) * Math.SQRT2;
    c.save();
    c.beginPath();
    c.ellipse(p.cx, p.cy, r * TW / 2, r * TH / 2, 0, 0, Math.PI * 2);
    if (inner > 0) c.ellipse(p.cx, p.cy, inner * TW / 2, inner * TH / 2, 0, 0, Math.PI * 2);
    c.fillStyle = 'rgba(255,90,60,0.10)';
    c.fill('evenodd');
    c.setLineDash([10, 7]);
    c.strokeStyle = 'rgba(255,225,200,0.9)';
    c.lineWidth = 2.5;
    c.stroke();
    c.restore();
  }

  /* Sun shadow of a building: a block as wide as its walls (not the whole ground slab) and as tall as its art looks.
     It is painted just before the building, so the art covers the near end of it. */
  function drawShadow(c, b) {
    var n = sizeOf(b.id), p = G.tileCenter(b.x + midOf(b), b.y + midOf(b));
    if (isWall(b.id)) { G.castShadow(c, p.cx, p.cy, TW * 0.3, window.Wall.HEIGHT); return; }
    var rise = isArcherTower(b.id) ? 0.95 : isFarm(b.id) || isFire(b.id) ? 0.18 : isCannon(b.id) || isMortar(b.id) ? 0.32 : 0.55;
    var h = n * TW * rise;
    if (b.wrecked) h *= 0.5;
    else if (isBuilding(b)) h *= buildProgress(b); // the shadow grows with the building
    G.castShadow(c, p.cx, p.cy, n * TW * 0.35, h);
  }

  function drawBuildings() {
    if (battle) { drawBattle(); return; }
    if (visit) { drawVisit(); return; }
    ctx.clearRect(0, 0, W, H);
    syncHallArts(placed);
    refreshWalls();
    if (editing || pend) {
      drawGridLines(ctx);
      placed.forEach(function (b) {
        if (rangeOf(b.id, b.lvl) && !(drag && drag.building && drag.building.uid === b.uid)) drawRange(ctx, b.id, b.x, b.y, b.lvl);
      });
    }
    sortedDrawables().forEach(function (d) {
      if (d.b) {
        if (drag && drag.building && drag.building.uid === d.b.uid) return;
        drawShadow(ctx, d.b);
        if (d.b.wrecked) drawWreck(ctx, d.b);
        else if (isBuilding(d.b) && !battle) drawSite(ctx, d.b); else drawSprite(ctx, d.b.id, d.b.x, d.b.y, undefined, undefined, lvlOf(d.b));
      } else if (d.draw) {
        if (d.draw !== drawPending) G.blobShadow(ctx, d.x, d.y, 24, 14); // troops and builders
        d.draw(ctx);
      } else {
        G.blobShadow(ctx, d.t.x, d.t.y, 78, 28);
        drawTree(ctx, d.t);
      }
    });
    placed.forEach(function (b) {
      if (drag && drag.building && drag.building.uid === b.uid) return;
      drawStatus(ctx, b);
    });
    var tutTarget = window.Tutorial && window.Tutorial.highlightTarget ? window.Tutorial.highlightTarget() : null;
    if (tutTarget) {
      placed.forEach(function (b) {
        if ((tutTarget === 'farm' && isFarm(b.id) && isBuilt(b)) || (tutTarget === 'townHall' && b.id === TOWN_HALL_ID)) {
          footprint(ctx, b.id, b.x, b.y, 'rgba(255, 212, 84, 0.35)', '#ffd454');
        }
      });
    }
    var wallSelAll = wallSelN > 0;
    if (wallSelAll) placed.forEach(function (w) { // walls picked by the Remove walls tool glow red
      if (!wallSel[w.uid]) return;
      var wc = G.tileCenter(w.x, w.y);
      footprint(ctx, w.id, w.x, w.y, 'rgba(255,60,50,0.45)', 'rgba(255,210,200,0.95)');
      ctx.fillStyle = 'rgba(255,60,50,0.55)';
      ctx.fillRect(wc.cx - 10, wc.cy - window.Wall.HEIGHT - 2, 20, window.Wall.HEIGHT + 6);
    });
    drawFloaters(ctx);
    var countTxt = placed.length + ' placed';
    if (countEl.textContent !== countTxt) countEl.textContent = countTxt;
    updatePop();
    if (!shopEl.hidden) updateShop();
  }

  function footprint(c, id, x, y, fill, stroke) {
    for (var dx = 0; dx < sizeOf(id); dx++) {
      for (var dy = 0; dy < sizeOf(id); dy++) {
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
    if (drag && drag.tile && drag.trail) { // painting walls: show every tile picked so far, joined up
      var set = Object.assign({}, wallSet), tiles = drag.trail.slice();
      tiles.forEach(function (t) { set[t.x + ',' + t.y] = true; });
      tiles.forEach(function (t) { footprint(octx, drag.id, t.x, t.y, 'rgba(120,255,120,0.30)', 'rgba(200,255,200,0.9)'); });
      if (!drag.valid) footprint(octx, drag.id, drag.tile.x, drag.tile.y, 'rgba(255,80,70,0.38)', 'rgba(255,170,160,0.9)');
      tiles.sort(function (a, b) { return a.x + a.y - (b.x + b.y) || a.x - b.x; });
      tiles.forEach(function (t) { drawWall(octx, t.x, t.y, 0.92, set); });
      if (!tiles.length && drag.valid) drawWall(octx, drag.tile.x, drag.tile.y, 0.9, set);
    } else if (drag && drag.tile) {
      var ok = drag.valid;
      footprint(octx, drag.id, drag.tile.x, drag.tile.y,
        ok ? 'rgba(120,255,120,0.30)' : 'rgba(255,80,70,0.38)',
        ok ? 'rgba(200,255,200,0.9)' : 'rgba(255,170,160,0.9)');
      if (rangeOf(drag.id)) drawRange(octx, drag.id, drag.tile.x, drag.tile.y, drag.building && drag.building.lvl);
      if (drag.building && drag.building.wrecked) { octx.save(); octx.globalAlpha = ok ? 0.9 : 0.55; drawWreck(octx, { id: drag.id, x: drag.tile.x, y: drag.tile.y }); octx.restore(); }
      else drawSprite(octx, drag.id, drag.tile.x, drag.tile.y, ok ? 0.9 : 0.55, undefined, drag.building ? lvlOf(drag.building) : 1);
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
    var img = getArt(id);
    if (!img || !img.naturalWidth) return null;
    var c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    var cx = c.getContext('2d');
    cx.drawImage(img, 0, 0);
    masks[id] = cx.getImageData(0, 0, c.width, c.height);
    return masks[id];
  }

  function buildingAt(p, list) {
    list = list || sortedBuildings();
    /* Pixel-accurate pass first: a tall sprite can cover ground outside its own footprint,
       so the visible art wins over whichever footprint happens to be underneath the cursor. */
    for (var i = list.length - 1; i >= 0; i--) {
      var b = list[i];
      if (isWall(b.id)) { if (wallHit(b, p)) return b; continue; }
      var ak = artKey(b.id, lvlOf(b));
      var o = spriteOrigin(b.x, b.y, ak);
      var u = Math.floor((p.x - o.x) / scaleOf(b.id));
      var v = Math.floor((p.y - o.y) / scaleOf(b.id));
      if (u < 0 || v < 0 || u >= SPRITE_W || v >= artH(ak)) continue;
      var wa = b.wrecked ? wreckArt(b.id) : null;
      var m = wa ? wa.mask : maskFor(ak);
      if (m && m.data[(v * m.width + u) * 4 + 3] > 20) return b;
    }
    /* Fall back to the footprint. Isometric art leaves transparent gaps on its own tiles
       (especially the front corner of a Farm), and clicking any of those tiles must still
       pick up that building instead of behaving like empty ground. */
    var t = G.pickTile(p.x, p.y);
    if (!t) return null;
    for (var j = list.length - 1; j >= 0; j--) {
      var fb = list[j], fn = sizeOf(fb.id);
      if (t.x >= fb.x && t.x < fb.x + fn && t.y >= fb.y && t.y < fb.y + fn) return fb;
    }
    return null;
  }

  /* ---------- placing a freshly bought building: move it, then tap the check to start construction ---------- */

  var placeBarEl = document.getElementById('placeBar');
  var placeOkBtn = document.getElementById('placeOk');
  var placeNoBtn = document.getElementById('placeNo');
  var placeInfoEl = document.getElementById('placeInfo');

  function drawPending(c) {
    var ok = pend.valid;
    footprint(c, pend.id, pend.x, pend.y, ok ? 'rgba(120,255,120,0.30)' : 'rgba(255,80,70,0.38)', ok ? 'rgba(200,255,200,0.95)' : 'rgba(255,170,160,0.95)');
    if (rangeOf(pend.id)) drawRange(c, pend.id, pend.x, pend.y);
    drawSprite(c, pend.id, pend.x, pend.y, ok ? 0.95 : 0.6);
  }

  /* Nearest free spot to the middle of the screen. */
  function findStartSpot(id) {
    var n = sizeOf(id), c = toCanvas({ clientX: window.innerWidth / 2, clientY: window.innerHeight / 2 });
    var t = G.pickTile(c.x, c.y) || { x: TOWN_HALL_POS.x, y: TOWN_HALL_POS.y };
    var cx = clamp(t.x - 1, 0, SIZE - n), cy = clamp(t.y - 1, 0, SIZE - n);
    for (var r = 0; r < SIZE; r++)
      for (var dx = -r; dx <= r; dx++)
        for (var dy = -r; dy <= r; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          var x = cx + dx, y = cy + dy;
          if (x >= 0 && y >= 0 && canPlace(id, x, y)) return { x: x, y: y };
        }
    return { x: cx, y: cy };
  }

  function startPlacement(id) {
    closeShop(); closeMarket(); closeTreeConfirm();
    if (editing) setEditing(false);
    selectBuilding(null);
    var spot = findStartSpot(id);
    pend = { id: id, x: spot.x, y: spot.y, valid: canPlace(id, spot.x, spot.y) };
    var secs = byId[id].build;
    placeInfoEl.textContent = byId[id].name + (secs > 0 ? ' \u00b7 builds in ' + fmtLeft(secs * 1000) : '');
    placeBarEl.hidden = false;
    document.body.classList.add('placing');
    octx.clearRect(0, 0, W, H);
    save(); renderPalette(); updateShop();
    drawBuildings();
    positionPlaceBar();
    toast('Drag ' + byId[id].name + ' to a free spot, then tap the green check');
    if (window.Tutorial && isFarm(id)) window.Tutorial.onEvent('farmBuying');
  }

  function endPlacement() {
    window.removeEventListener('pointermove', onPendMove);
    window.removeEventListener('pointerup', onPendUp);
    window.removeEventListener('pointercancel', onPendUp);
    pend = null; pendDrag = null;
    placeBarEl.hidden = true;
    document.body.classList.remove('placing');
    document.body.classList.remove('dragging');
    octx.clearRect(0, 0, W, H);
    drawBuildings();
  }

  /* The X: nothing is lost, the paid-for building waits in the Edit tray. */
  function cancelPlacement(silent) {
    if (!pend) return;
    var wasFarm = isFarm(pend.id);
    var name = byId[pend.id].name;
    endPlacement();
    if (!silent) toast(name + ' is waiting in your Edit tray');
    if (!silent && wasFarm && window.Tutorial) window.Tutorial.onEvent('farmPlaceCancel');
  }

  /* The check: pay nothing more, put it on the ground and start the construction timer. */
  function confirmPlacement() {
    if (!pend) return;
    if (!pend.valid) { toast('Cannot build here. Move it to a free green spot'); return; }
    if (needsBuilder(pend.id) && buildersFree() <= 0) {
      toast('No builder peasant available! Wait for construction or buy a Builder\'s Hut.');
      return;
    }
    if (!(inv[pend.id] > 0)) { endPlacement(); return; }
    var nb = { uid: nextUid++, id: pend.id, x: pend.x, y: pend.y, hp: maxHp(pend.id) };
    startBuild(nb);
    placed.push(nb);
    addInv(nb.id, -1);
    endPlacement();
    syncBuilders();
    army.refresh();
    save(); renderPalette(); updateShop(); updateHud();
    drawBuildings();
    if (nb.buildEnd) toast('Construction started: ' + byId[nb.id].name + ' (' + fmtLeft(nb.buildEnd - nb.buildStart) + ')');
    if (isFarm(nb.id) && window.Tutorial) window.Tutorial.onEvent('farmPlaced');
  }

  function positionPlaceBar() {
    var n = sizeOf(pend.id), r = overlay.getBoundingClientRect(), c = G.tileCenter(pend.x + n - 0.5, pend.y + n - 0.5); // front corner
    placeBarEl.style.left = clamp(r.left + c.cx * (r.width / W), 90, window.innerWidth - 90) + 'px';
    placeBarEl.style.top = clamp(r.top + c.cy * (r.height / H), 70, window.innerHeight - 120) + 'px';
    placeOkBtn.classList.toggle('off', !pend.valid);
  }

  /* Is this canvas point on the pending building (its tiles or its art)? */
  function pendHit(p) {
    var n = sizeOf(pend.id), t = G.pickTile(p.x, p.y);
    if (t && t.x >= pend.x && t.x < pend.x + n && t.y >= pend.y && t.y < pend.y + n) return true;
    var o = spriteOrigin(pend.x, pend.y, pend.id), k = scaleOf(pend.id);
    var u = Math.floor((p.x - o.x) / k), v = Math.floor((p.y - o.y) / k);
    if (u < 0 || v < 0 || u >= SPRITE_W || v >= artH(pend.id)) return false;
    var m = maskFor(pend.id);
    return !!m && m.data[(v * m.width + u) * 4 + 3] > 20;
  }

  function movePending(e) {
    var t = G.pickTile(toCanvas(e).x, toCanvas(e).y);
    if (!t) return;
    var n = sizeOf(pend.id);
    pend.x = clamp(t.x - pendDrag.offX, 0, SIZE - n);
    pend.y = clamp(t.y - pendDrag.offY, 0, SIZE - n);
    pend.valid = canPlace(pend.id, pend.x, pend.y);
    pendDirty = true;
  }

  function onPendMove(e) { if (pendDrag && e.pointerId === pendDrag.pointerId) movePending(e); }
  function onPendUp(e) {
    if (!pendDrag || e.pointerId !== pendDrag.pointerId) return;
    window.removeEventListener('pointermove', onPendMove);
    window.removeEventListener('pointerup', onPendUp);
    window.removeEventListener('pointercancel', onPendUp);
    document.body.classList.remove('dragging');
    pendDrag = null;
    pendJustDragged = true;
    setTimeout(function () { pendJustDragged = false; }, 0); // the click that follows a drag must not recentre it
  }
  var pendJustDragged = false;

  placeOkBtn.addEventListener('click', confirmPlacement);
  placeNoBtn.addEventListener('click', function () { cancelPlacement(false); });
  window.addEventListener('keydown', function (e) {
    if (!pend) return;
    if (e.key === 'Escape') cancelPlacement(false);
    else if (e.key === 'Enter') confirmPlacement();
  });

  /* ---------- drag & drop ---------- */

  function overSidebar(e) {
    var r = sidebar.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  }

  function setGhost(e) {
    var r = overlay.getBoundingClientRect();
    var w = SPRITE_W * scaleOf(drag.id) * (r.width / W);
    ghost.style.width = w + 'px';
    ghost.style.transform = 'translate(' + (e.clientX - w / 2) + 'px,' + (e.clientY - w * 0.55) + 'px)';
  }

  function startDrag(e, opts) {
    drag = {
      kind: opts.kind, id: opts.id, building: opts.building || null,
      offX: opts.offX, offY: opts.offY, tile: null, valid: false, pointerId: e.pointerId,
      trail: opts.paint ? [] : null // tiles painted so far (laying a row of walls on empty ground)
    };
    ghost.src = byId[opts.id] ? byId[opts.id].src : '';
    document.body.classList.add('dragging');
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey);
    drawBuildings();
    update(e);
  }

  /* Laying walls: press on empty ground and sweep over the tiles to drop one wall on each (as many as you own). */
  function lineTiles(a, b) { // every tile on the straight line from a to b (Bresenham)
    var out = [], x = a.x, y = a.y, dx = Math.abs(b.x - x), dy = Math.abs(b.y - y), sx = x < b.x ? 1 : -1, sy = y < b.y ? 1 : -1, err = dx - dy;
    for (var i = 0; i < 200; i++) {
      out.push({ x: x, y: y });
      if (x === b.x && y === b.y) break;
      var e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x += sx; }
      if (e2 < dx) { err += dx; y += sy; }
    }
    return out;
  }

  function paintTrail(tile) {
    var cap = inv[drag.id] || 0;
    lineTiles(drag.lastTile || tile, tile).forEach(function (q) {
      if (drag.trail.some(function (t) { return t.x === q.x && t.y === q.y; })) return;
      if (!canPlace(drag.id, q.x, q.y)) return;
      if (drag.trail.length >= cap) {
        if (!drag.capToast) { drag.capToast = true; toast('That is all the walls you own. Buy more in the Shop.'); }
        return;
      }
      drag.trail.push({ x: q.x, y: q.y });
    });
    drag.lastTile = tile;
  }

  function update(e) {
    var removing = drag.kind === 'move' && !byId[drag.id].townHall && !byId[drag.id].guildHall && !keepsLevel(drag.building) && overSidebar(e);
    sidebar.classList.toggle('danger', removing);
    drag.removing = removing;

    var tile = removing ? null : G.pickTile(toCanvas(e).x, toCanvas(e).y);
    if (tile) {
      var ax = clamp(tile.x - drag.offX, 0, SIZE - sizeOf(drag.id));
      var ay = clamp(tile.y - drag.offY, 0, SIZE - sizeOf(drag.id));
      drag.tile = { x: ax, y: ay };
      drag.valid = canPlace(drag.id, ax, ay, drag.building && drag.building.uid);
    } else {
      drag.tile = null;
      drag.valid = false;
    }
    if (drag.trail && drag.tile) paintTrail(drag.tile);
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
    if (keepsLevel(drag.building) && overSidebar(e)) toast('An upgraded building cannot go back to storage');
    if (drag.removing && drag.building) {
      var wasBuilt = !isBuilding(drag.building);
      placed = placed.filter(function (b) { return b.uid !== drag.building.uid; });
      addInv(drag.id, 1); // back into storage (already paid for)
      stashWallLvl(drag.building); // an upgraded wall stays upgraded
      if (wasBuilt) addBuiltInv(drag.id, 1);
      if (drag.building.queue) gold += drag.building.queue.length * trainOf(drag.building).cost;
      syncBuilders();
      updateHud();
    } else if (drag.trail) {
      if (drag.trail.length >= 2) {
        var builtTrail = 0, unbuiltTrail = 0;
        drag.trail.forEach(function (t) { // a single tap on the ground places nothing
          var alreadyBuilt = takeBuiltFlag(drag.id);
          if (!alreadyBuilt && needsBuilder(drag.id) && buildersFree() <= 0) return;
          var w = { uid: nextUid++, id: drag.id, x: t.x, y: t.y, hp: maxHp(drag.id) };
          var wl = takeWallLvl(drag.id); // a stored level 2 wall comes back as level 2
          if (wl > 1) { w.lvl = wl; w.hp = maxHp(w.id, wl); }
          if (!alreadyBuilt) { startBuild(w); unbuiltTrail++; }
          else builtTrail++;
          placed.push(w);
          addInv(drag.id, -1);
          syncBuilders();
        });
        if (unbuiltTrail) toast('Building ' + unbuiltTrail + ' walls (' + byId[drag.id].build + 's)');
        else if (!builtTrail && needsBuilder(drag.id)) toast('No builder peasant available! Wait for construction or buy a Builder\'s Hut.');
        updateHud();
      }
    } else if (drag.tile && drag.valid && !drag.trail) {
      if (drag.building) {
        drag.building.x = drag.tile.x;
        drag.building.y = drag.tile.y;
      } else {
        var isAlreadyBuilt = (builtInv[drag.id] || 0) > 0;
        if (!isAlreadyBuilt && needsBuilder(drag.id) && buildersFree() <= 0) {
          toast('No builder peasant available! Wait for construction or buy a Builder\'s Hut.');
        } else {
          if (isAlreadyBuilt) takeBuiltFlag(drag.id);
          var nb = { uid: nextUid++, id: drag.id, x: drag.tile.x, y: drag.tile.y, hp: maxHp(drag.id) };
          var nl = takeWallLvl(drag.id); // a stored level 2 wall comes back as level 2
          if (nl > 1) { nb.lvl = nl; nb.hp = maxHp(nb.id, nl); }
          if (!isAlreadyBuilt) startBuild(nb);
          else if (isFarm(nb.id)) nb.grainAt = Date.now();
          placed.push(nb);
          addInv(drag.id, -1);
          syncBuilders();
          updateHud();
          if (nb.buildEnd) toast('Construction started: ' + byId[nb.id].name + ' (' + fmtLeft(nb.buildEnd - nb.buildStart) + ')');
        }
      }
    }
    army.refresh();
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
    if (wallErase) setWallErase(false); // picking something up from storage ends the Remove walls tool
    e.preventDefault();
    var grip = sizeOf(item.dataset.id) > 1 ? 1 : 0; // big buildings are held by their middle tile
    startDrag(e, { kind: 'new', id: item.dataset.id, offX: grip, offY: grip });
  });

  /* From the field: pick up a placed building (keeps the grab offset). */
  overlay.addEventListener('pointerdown', function (e) {
    if (visit) return;
    if (pend) { // placing a new building: grab it (zoom.js lets the map pan when you press elsewhere)
      if (e.button !== 0 || pendDrag) return;
      var pp = toCanvas(e);
      if (!pendHit(pp)) return;
      e.preventDefault();
      var pt = G.pickTile(pp.x, pp.y), pn = sizeOf(pend.id);
      pendDrag = { pointerId: e.pointerId, offX: pt ? clamp(pt.x - pend.x, 0, pn - 1) : 1, offY: pt ? clamp(pt.y - pend.y, 0, pn - 1) : 1 };
      document.body.classList.add('dragging');
      window.addEventListener('pointermove', onPendMove);
      window.addEventListener('pointerup', onPendUp);
      window.addEventListener('pointercancel', onPendUp);
      return;
    }
    if (e.button !== 0 || drag || !editing) return;
    var p = toCanvas(e);
    if (wallErase) { // Remove walls tool: press and sweep across walls to select them (never picks anything up)
      e.preventDefault();
      var st = wallTileAt(p), map = wallTileMap(), first = st && map[st.x + ',' + st.y];
      wallSweep = { pointerId: e.pointerId, map: map, last: null, add: !(first && wallSel[first.uid]) };
      window.addEventListener('pointermove', onSweepMove);
      window.addEventListener('pointerup', onSweepEnd);
      window.addEventListener('pointercancel', onSweepEnd);
      sweepTo(st);
      return;
    }
    var b = buildingAt(p) || farmBadgeAt(p);
    if (!b) {
      /* Empty ground with walls in storage: dragging lays a row of walls. */
      var stock = catalog.filter(function (c) { return c.wall && inv[c.id] > 0; })[0];
      if (stock && G.pickTile(p.x, p.y) && !treeAtPoint(p)) {
        e.preventDefault();
        startDrag(e, { kind: 'new', id: stock.id, offX: 0, offY: 0, paint: true });
      }
      return;
    }
    e.preventDefault();
    var t = G.pickTile(p.x, p.y);
    /* A press alone never picks a building or wall up: it has to be dragged a few pixels first. */
    armGrab(e, {
      kind: 'move', id: b.id, building: b,
      offX: t ? clamp(t.x - b.x, 0, sizeOf(b.id) - 1) : 1,
      offY: t ? clamp(t.y - b.y, 0, sizeOf(b.id) - 1) : 1
    });
  });

  function armGrab(e, opts) {
    cancelGrab();
    grab = { opts: opts, pointerId: e.pointerId, x: e.clientX, y: e.clientY, need: e.pointerType === 'touch' ? 12 : 6 };
    window.addEventListener('pointermove', onGrabMove);
    window.addEventListener('pointerup', cancelGrab);
    window.addEventListener('pointercancel', cancelGrab);
  }
  function cancelGrab() {
    if (!grab) return;
    grab = null;
    window.removeEventListener('pointermove', onGrabMove);
    window.removeEventListener('pointerup', cancelGrab);
    window.removeEventListener('pointercancel', cancelGrab);
  }
  function onGrabMove(e) {
    if (!grab || e.pointerId !== grab.pointerId) return;
    if (Math.hypot(e.clientX - grab.x, e.clientY - grab.y) < grab.need) return;
    var opts = grab.opts;
    cancelGrab();
    if (!drag && editing) startDrag(e, opts);
  }

  /* ---------- Remove walls tool: sweep across walls to select a line, then store them all ---------- */

  function hasWalls() { return (placed || []).some(function (b) { return isWall(b.id); }); }

  function wallTileMap() {
    var m = {};
    placed.forEach(function (b) { if (isWall(b.id)) m[b.x + ',' + b.y] = b; });
    return m;
  }

  /* The tile a pointer means: a wall's post rises above its tile, so check the wall art first. */
  function wallTileAt(p) {
    var b = buildingAt(p);
    if (b && isWall(b.id)) return { x: b.x, y: b.y };
    return G.pickTile(p.x, p.y);
  }

  function updateWallTool() {
    if (!wallEraseBtn) return;
    wallEraseBtn.disabled = !wallErase && !hasWalls();
    wallEraseBtn.textContent = wallErase ? 'Done removing' : 'Remove walls';
    wallEraseBtn.classList.toggle('active', wallErase);
  }

  function updateWallBar() {
    if (!wallBarEl) return;
    wallBarEl.hidden = !wallErase;
    wallBarInfo.textContent = wallSelN ? wallSelN + (wallSelN === 1 ? ' wall selected' : ' walls selected') : 'Drag across walls to select them';
    wallBarStore.disabled = !wallSelN;
    wallBarClear.disabled = !wallSelN;
  }

  function clearWallSel() {
    wallSel = {};
    wallSelN = 0;
    pendDirty = true;
    updateWallBar();
  }

  function setWallErase(on) {
    if (on && (!editing || !hasWalls())) on = false;
    var was = wallErase;
    wallErase = on;
    document.body.classList.toggle('erasing', on);
    if (!on) {
      wallSweep = null;
      window.removeEventListener('pointermove', onSweepMove);
      window.removeEventListener('pointerup', onSweepEnd);
      window.removeEventListener('pointercancel', onSweepEnd);
      clearWallSel();
    }
    updateWallTool();
    updateWallBar();
    if (on && !was) toast('Drag across walls to select a line, then tap Store walls');
    if (on !== was) { octx.clearRect(0, 0, W, H); pendDirty = true; drawBuildings(); }
  }

  /* Add (or, when the sweep started on a selected wall, remove) every wall on the tiles the pointer crosses. */
  function sweepTo(tile) {
    if (!tile || !wallSweep) return;
    var map = wallSweep.map;
    lineTiles(wallSweep.last || tile, tile).forEach(function (q) {
      var w = map[q.x + ',' + q.y];
      if (!w) return;
      if (wallSweep.add && !wallSel[w.uid]) { wallSel[w.uid] = true; wallSelN++; }
      else if (!wallSweep.add && wallSel[w.uid]) { delete wallSel[w.uid]; wallSelN--; }
    });
    wallSweep.last = tile;
    pendDirty = true;
    updateWallBar();
  }
  function onSweepMove(e) { if (wallSweep && e.pointerId === wallSweep.pointerId) sweepTo(wallTileAt(toCanvas(e))); }
  function onSweepEnd(e) {
    if (!wallSweep || e.pointerId !== wallSweep.pointerId) return;
    wallSweep = null;
    window.removeEventListener('pointermove', onSweepMove);
    window.removeEventListener('pointerup', onSweepEnd);
    window.removeEventListener('pointercancel', onSweepEnd);
  }

  /* Send every selected wall back to storage (already paid for, like dropping one on the tray). */
  function storeSelectedWalls() {
    if (!wallSelN) return;
    var n = 0;
    placed = placed.filter(function (b) {
      if (!wallSel[b.uid]) return true;
      var wasBuilt = !isBuilding(b);
      addInv(b.id, 1);
      stashWallLvl(b); // an upgraded wall stays upgraded
      if (wasBuilt) addBuiltInv(b.id, 1);
      n++;
      return false;
    });
    clearWallSel();
    syncBuilders();
    updateHud();
    army.refresh();
    save();
    renderPalette();
    updateShop();
    pendDirty = true;
    drawBuildings();
    toast('Stored ' + n + (n === 1 ? ' wall' : ' walls') + ' in the tray');
    if (!hasWalls()) setWallErase(false);
  }

  if (wallEraseBtn) wallEraseBtn.addEventListener('click', function () { setWallErase(!wallErase); });
  if (wallBarStore) wallBarStore.addEventListener('click', storeSelectedWalls);
  if (wallBarClear) wallBarClear.addEventListener('click', clearWallSel);
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && wallErase) { if (wallSelN) clearWallSel(); else setWallErase(false); }
  });

  /* Name + level tag floating above a hovered building, e.g. "Cannon  Lv 2".
     Drawn on the overlay canvas, so it follows zoom and pan with the village. */
  function drawNameTag(b) {
    var d = byId[b.id];
    if (!d || !d.name) return;
    var name = d.name;
    var lvl = b.wrecked ? 'Wrecked' : 'Lv ' + lvlOf(b) + (isBuilding(b) ? ' \u00b7 Building' : '');
    var cx, y;
    if (isWall(b.id)) {
      var wp = G.tileCenter(b.x, b.y);
      cx = wp.cx; y = wp.cy - window.Wall.HEIGHT - 28;
    } else {
      var ak = artKey(b.id, lvlOf(b));
      var o = spriteOrigin(b.x, b.y, ak);
      cx = o.x + (SPRITE_W * scaleOf(b.id)) / 2;
      y = o.y + artTop(ak) * scaleOf(b.id) - 40;
      if (isUpgrading(b)) y -= 34;                                  // clear the "Upgrading" bar
      if (!visit && !battle && uniUp(b)) y -= 34;                                        // clear the university's troop upgrade bar
      var t = trainOf(b);
      if (t && b.queue && b.queue.length) y -= 16;                  // clear the training bar
      if (isFire(b.id) && isBuilt(b)) y -= 14;                      // clear the troop counter
    }
    var size = 22, gap = 12, padX = 14, h = 34;
    octx.save();
    octx.font = size + 'px ' + FONT;
    var wName = octx.measureText(name).width, wLvl = octx.measureText(lvl).width;
    var w = wName + gap + wLvl + padX * 2;
    var x = clamp(cx - w / 2, 4, Math.max(4, W - w - 4));
    y = Math.max(h / 2 + 4, y);
    var r = h / 2, top = y - h / 2;
    octx.beginPath();
    octx.moveTo(x + r, top);
    octx.arcTo(x + w, top, x + w, top + h, r);
    octx.arcTo(x + w, top + h, x, top + h, r);
    octx.arcTo(x, top + h, x, top, r);
    octx.arcTo(x, top, x + w, top, r);
    octx.closePath();
    octx.fillStyle = 'rgba(27,15,5,0.88)';
    octx.fill();
    octx.lineWidth = 2;
    octx.strokeStyle = 'rgba(255,217,90,0.9)';
    octx.stroke();
    octx.textBaseline = 'middle';
    octx.textAlign = 'left';
    octx.fillStyle = '#ffffff';
    octx.fillText(name, x + padX, y + 1);
    octx.fillStyle = b.wrecked ? '#ff9a5a' : '#ffd95a';
    octx.fillText(lvl, x + padX + wName + gap, y + 1);
    octx.restore();
  }

  /* Highlight a building: its footprint plus a soft white glow over the sprite's own pixels. */
  var tintCanvas = document.createElement('canvas');
  function highlightBuilding(b) {
    octx.clearRect(0, 0, W, H);
    footprint(octx, b.id, b.x, b.y, 'rgba(255,255,255,0.16)', 'rgba(255,255,255,0.8)');
    if (rangeOf(b.id, b.lvl)) drawRange(octx, b.id, b.x, b.y, b.lvl);
    drawNameTag(b);
    if (isWall(b.id) || isBuilding(b)) return;
    var ak = artKey(b.id, lvlOf(b));
    var img = b.wrecked ? (wreckArt(b.id) || {}).canvas : getArt(ak);
    var iw = img && (img.naturalWidth || img.width), ih = img && (img.naturalHeight || img.height);
    if (!iw || isFire(b.id)) return; // a tinted still would freeze the flames
    if (tintCanvas.width !== iw) tintCanvas.width = iw; // resizing a canvas reallocates it: only when the art size changes
    if (tintCanvas.height !== ih) tintCanvas.height = ih;
    var t = tintCanvas.getContext('2d');
    t.clearRect(0, 0, tintCanvas.width, tintCanvas.height);
    t.drawImage(img, 0, 0);
    t.globalCompositeOperation = 'source-atop';
    t.fillStyle = 'rgba(255,255,255,0.35)';
    t.fillRect(0, 0, tintCanvas.width, tintCanvas.height);
    var o = spriteOrigin(b.x, b.y, ak);
    octx.save();
    octx.imageSmoothingEnabled = false;
    octx.drawImage(tintCanvas, o.x, o.y, SPRITE_W * scaleOf(b.id), ih * scaleOf(b.id));
    octx.restore();
  }

  /* Outside Edit Base, clicking the Town Hall opens the market (needs a placed Farm).
     Clicking a tree (in any mode) opens the cut confirmation. */
  overlay.addEventListener('click', function (e) {
    if (visit) { visitHover(e); return; } // phones have no hover: a tap shows the level
    if (battle) { battleClick(e); return; }
    if (drag) return;
    if (pend) { // tap on the ground: jump the new building there
      if (pendJustDragged || pendDrag) return;
      var tp = toCanvas(e), tt = G.pickTile(tp.x, tp.y);
      if (tt) {
        var tn = sizeOf(pend.id);
        pend.x = clamp(tt.x - Math.floor((tn - 1) / 2), 0, SIZE - tn);
        pend.y = clamp(tt.y - Math.floor((tn - 1) / 2), 0, SIZE - tn);
        pend.valid = canPlace(pend.id, pend.x, pend.y);
        pendDirty = true;
      }
      return;
    }
    var p = toCanvas(e);
    var tutStep = window.Tutorial && window.Tutorial.step ? window.Tutorial.step() : null;
    if (tutStep) {
      if (tutStep === '2b' || tutStep === '3a') {
        var tbf = farmBadgeAt(p);
        if (tbf) { claimFarm(tbf); return; }
        var thb = buildingAt(p);
        if (thb && isFarm(thb.id) && farmPending(thb) >= 1) { claimFarm(thb); }
      } else if (tutStep === '4a') {
        var mhb = buildingAt(p);
        if (mhb && byId[mhb.id] && byId[mhb.id].townHall) openMarket();
      }
      return;
    }
    if (!editing) {
      var bf = farmBadgeAt(p);
      if (bf) { claimFarm(bf); return; } // tapped the floating grain pill
    }
    var hb = buildingAt(p);
    var upBadge = !editing ? upgradeBadgeAt(p) : null; // tapped the blue upgrade pill over the Town Hall / Guild Hall
    if (upBadge) { if (selected) selectBuilding(null); openUpgrade(upBadge); return; }
    if (!editing && hb && hb.wrecked) { if (selected) selectBuilding(null); openRepair(hb); return; }
    if (!editing && hb && isFarm(hb.id) && farmPending(hb) >= 1) { claimFarm(hb); return; }
    if (!editing && hb && isBuilding(hb)) {
      if (selected) selectBuilding(null);
      toast(byId[hb.id].name + ' is under construction: ' + fmtLeft(buildLeft(hb)) + ' left');
      return;
    }
    if (!editing && hb && isWall(hb.id) && !hb.wrecked) { if (selected) selectBuilding(null); openWallUpgrade(hb); return; } // tapped a wall: upgrade popup (Town Hall 2)
    if (!editing && trainOf(hb)) { selectBuilding(hb); return; }
    if (!editing && hb && byId[hb.id] && byId[hb.id].university) { if (selected) selectBuilding(null); openUniversity(hb); return; }
    if (selected) selectBuilding(null);
    if (!editing && hb && byId[hb.id] && byId[hb.id].bank) {
      toast('Bank level ' + lvlOf(hb) + ' (+' + (statAt(hb.id, lvlOf(hb), 'goldCap') || byId[hb.id].goldCap).toLocaleString() + ' gold storage). Gold ' + gold.toLocaleString() + ' / ' + goldCap().toLocaleString());
      return;
    }
    if (!hb) {
      var tree = treeAtPoint(p);
      if (tree) {
        if (tree.cutAt) toast('This tree is already being cut');
        else openTreeConfirm(tree);
        return;
      }
    }
    if (editing || !hb) return;
    if (isGuildHall(hb.id)) { if (window.Guild) window.Guild.open(); else toast('Guilds are not available'); return; }
    if (!byId[hb.id] || !byId[hb.id].townHall) return;
    if (!farmCount()) { toast('Build a Farm first to sell grains at the Town Hall'); return; }
    openMarket();
  });

  /* ---------- touch (Android): press and hold a building or troop to see its stats ---------- */
  var HOLD_MS = 450, HOLD_SLOP = 12;   // how long to hold, and how far the finger may wobble (screen px)
  var hold = null, holdAteClick = false;

  var holdCss = document.createElement('style'); // stop Android's own long-press menu / text selection
  holdCss.textContent = '#overlay,.coc-tile,.unit-card{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}';
  document.head.appendChild(holdCss);

  function showBuildingTip(anchor, b) {
    var d = byId[b.id];
    if (!d) return false;
    var lv = lvlOf(b), mine = !battle && !visit, u = mine && !b.wrecked ? nextUpgrade(b) : null;
    function row(label, now, next) {
      return '<div style="display:flex;justify-content:space-between;gap:12px"><span>' + label + '</span><span>' + now.toLocaleString() +
        (u && next != null && next !== now ? ' → <b style="color:#9fe87a">' + next.toLocaleString() + '</b>' : '') + '</span></div>';
    }
    function note(text) { return '<div style="margin-top:4px;font-size:12px;opacity:.85;text-align:center">' + text + '</div>'; }
    var html = '<div style="font-size:17px;color:#f2c14e;text-align:center">' + d.name + ' · ' + (b.wrecked ? 'Wrecked' : 'Level ' + lv) + '</div>';
    if (!b.wrecked) {
      var max = b.max || maxHp(b.id, lv), hp = Math.max(0, Math.ceil(b.max ? b.hp : hpOf(b)));
      html += row('HP', max, u && u.hp);
      if (hp < max) html += row('HP left', hp);
      if (isFarm(b.id)) html += row('Grains / sec', farmRateAt(lv), u && farmRateAt(lv + 1)) + row('Grain storage', farmCapAt(lv), u && farmCapAt(lv + 1));
      if (isBank(b.id)) html += row('Gold storage', statAt(b.id, lv, 'goldCap') || d.goldCap, u && u.goldCap);
      if (damageOf(b.id, lv)) html += row(isCannon(b.id) || isMortar(b.id) || isArcherTower(b.id) ? 'Damage / shot' : 'Damage / sec', damageOf(b.id, lv), u && u.damage);
      if (rangeOf(b.id, lv)) html += row('Range (tiles)', rangeOf(b.id, lv), u && isMortar(b.id) ? rangeOf(b.id, lv + 1) : undefined);
      if (splashOf(b.id, lv)) html += row('Splash radius (tiles)', splashOf(b.id, lv), u ? splashOf(b.id, lv + 1) : undefined);
      if (minRangeOf(b.id)) html += row('Blind spot (tiles)', minRangeOf(b.id));
      if (d.house) html += row('Population', statAt(b.id, lv, 'pop') || d.pop, u && u.pop);
      if (isFire(b.id)) html += row('Troops held', troopsOf(b), u && u.troops);
      if (d.guildHall) html += row('Guild troops held', statAt(b.id, lv, 'troopCapacity') || 10, u && u.troopCapacity);
      if (d.train) html += note('Trains ' + d.train.name);
      if (mine && isBuilding(b)) html += note('Under construction: ' + fmtLeft(buildLeft(b)) + ' left');
      else if (mine && isUpgrading(b)) html += note('Upgrading: ' + fmtLeft(upLeft(b)) + ' left');
      else if (u) html += note('Green = next level (Lv ' + (lv + 1) + ')');
    }
    tipBox().innerHTML = html;
    placeTip(anchor);
    return true;
  }

  /* What is under the finger on the map: your troops first (they stand in front), then buildings. */
  function showMapTip(x, y) {
    var at = { clientX: x, clientY: y }, p = toCanvas(at);
    var anchor = { getBoundingClientRect: function () { return { left: x, width: 0, top: y - 40, bottom: y + 40 }; } }; // keep the card clear of the finger
    if (!battle && !visit) {
      var type = army.unitAt(p.x, p.y);
      if (type && army.def(type)) { showUnitTip(anchor, army.def(type), true); return true; }
    }
    var b = battle ? viewedBuildingAt(p, battle.blds.filter(function (w) { return w.hp > 0; }))
      : visit ? viewedBuildingAt(p, visit.blds) : buildingAt(p);
    return !!b && showBuildingTip(anchor, b);
  }

  function endHold() {
    if (!hold) return;
    clearTimeout(hold.timer);
    if (hold.shown) hideUnitTip();
    hold = null;
  }

  /* Listen on window in the capture phase, so map panning (zoom.js) cannot swallow these events first. */
  window.addEventListener('pointerdown', function (e) {
    holdAteClick = false;
    if (hold) { endHold(); return; } // a second finger: pinch zoom, not a hold
    if (e.pointerType !== 'touch' || !e.target.closest) return;
    var card = e.target.closest('.coc-tile, .unit-card');
    var onMap = e.target === overlay && !editing && !pend && !(window.Tutorial && window.Tutorial.isActive());
    if (!onMap && !(card && card.holdTip)) return;
    var x = e.clientX, y = e.clientY, h = { id: e.pointerId, x: x, y: y, shown: false };
    h.timer = setTimeout(function () {
      if (onMap) h.shown = showMapTip(x, y);
      else { card.holdTip(); h.shown = true; }
      if (h.shown) holdAteClick = true; // letting go must not also open, train or deploy
    }, HOLD_MS);
    hold = h;
  }, true);
  window.addEventListener('pointermove', function (e) {
    if (hold && e.pointerId === hold.id && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > HOLD_SLOP) endHold();
  }, true);
  window.addEventListener('pointerup', function (e) { if (hold && e.pointerId === hold.id) endHold(); }, true);
  window.addEventListener('pointercancel', function (e) { if (hold && e.pointerId === hold.id) endHold(); }, true);
  window.addEventListener('click', function (e) {
    if (!holdAteClick) return;
    holdAteClick = false;
    e.stopImmediatePropagation();
    e.preventDefault();
  }, true);
  window.addEventListener('contextmenu', function (e) { if (hold) e.preventDefault(); }, true);

  /* Hover feedback when not dragging. A mouse can fire hundreds of move events a second, so they are
     collapsed to one hover update per frame (the latest position wins). */
  var hoverEv = null, hoverRaf = 0;
  overlay.addEventListener('pointermove', function (e) {
    hoverEv = e;
    if (hoverRaf) return;
    hoverRaf = requestAnimationFrame(function () { hoverRaf = 0; var ev = hoverEv; hoverEv = null; if (ev) onHoverMove(ev); });
  });
  function onHoverMove(e) {
    if (visit) { visitHover(e); return; }
    if (battle) { battleHover(e); return; }
    if (drag || pend) return;
    if (G.lowEnd && e.pointerType === 'touch') return; // a finger has no hover: skip the hit tests and highlight
    var p = toCanvas(e);
    var badgeFarm = !editing ? farmBadgeAt(p) : null;
    var badgeUp = !editing && !badgeFarm ? upgradeBadgeAt(p) : null;
    var hb = buildingAt(p) || (editing ? farmBadgeAt(p) : null);
    var tree = hb || badgeFarm ? null : treeAtPoint(p);

    if (!editing) {
      if (badgeFarm) {
        overlay.style.cursor = 'pointer';
        highlightBuilding(badgeFarm);
      } else if (badgeUp) {
        overlay.style.cursor = 'pointer';
        highlightBuilding(badgeUp);
      } else if (hb) {
        var isHall = !!byId[hb.id] && byId[hb.id].townHall;
        var claimable = isFarm(hb.id) && farmPending(hb) >= 1;
        overlay.style.cursor = isHall || trainOf(hb) || claimable || isGuildHall(hb.id) || byId[hb.id].bank || byId[hb.id].university ? 'pointer' : 'default';
        highlightBuilding(hb);
      } else if (tree) {
        overlay.style.cursor = 'pointer';
        highlightTree(tree);
      } else {
        overlay.style.cursor = 'default';
        octx.clearRect(0, 0, W, H);
      }
      return;
    }

    if (wallErase) { // Remove walls tool: just outline the tile under the pointer
      overlay.style.cursor = 'crosshair';
      drawOverlay(hb && isWall(hb.id) ? { x: hb.x, y: hb.y } : G.pickTile(p.x, p.y));
      return;
    }
    if (hb) {
      overlay.style.cursor = 'grab';
      drawOverlay(null);
      footprint(octx, hb.id, hb.x, hb.y, 'rgba(255,255,255,0.12)', 'rgba(255,255,255,0.7)');
      drawNameTag(hb);
    } else if (tree) {
      overlay.style.cursor = 'pointer';
      highlightTree(tree);
    } else {
      overlay.style.cursor = 'crosshair';
      drawOverlay(G.pickTile(p.x, p.y));
    }
  }
  overlay.addEventListener('pointerleave', function () { hoverEv = null; if (!drag) octx.clearRect(0, 0, W, H); });
  overlay.style.touchAction = 'none';

  /* Gold no longer grows by itself. Each placed Farm stacks FARM_RATE grains per second in its own store
     (farmPending) and nothing reaches the player until they tap the pill over the farm (claimFarm). */
  setInterval(function () {
    if (autoSell) autoSellNow();
  }, 1000);
  setInterval(save, 5000);
  /* Trees grow 3 per day (one every 8 hours), capped at TREE_MAX.
     Uses a saved timestamp so time spent offline is caught up on the next load. */
  setInterval(function () {
    var before = trees.length;
    catchUpTreeSpawns();
    if (trees.length === before) return;
    updateTreeCount();
    drawBuildings();
    save();
    if (!document.hidden) toast('A new tree grew. Cut it for ' + TREE_COST + ' gold.');
  }, 30000);
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', function () { if (document.hidden) save(); });

  /* ---------- persistence ---------- */

  function newGame() {
    if (pend) endPlacement();
    gold = STARTING_GOLD;
    grains = STARTING_GRAINS;
    xp = 0;
    trophies = 0;
    battleHistory = [];
    tutDone = false;
    autoSell = false;
    inv = {};
    builtInv = {};
    wallInv2 = 0;
    unitLevels = {};
    unitUps = {};
    layouts = [];
    lastMoves = null;
    shieldUntil = 0;
    nextUid = 1;
    placed = [{ uid: nextUid++, id: TOWN_HALL_ID, x: TOWN_HALL_POS.x, y: TOWN_HALL_POS.y, hp: maxHp(TOWN_HALL_ID, 1) }];
    trees = [];
    ensureGuildHall();
    ensureBuilderHut();
    plantStarterTrees();
    selected = null; panel.hidden = true;
    builders = [];
    syncBuilders();
    army.load([]);
  }

  /* ---------- saved base layouts (the Layout window, public/layouts.js) ----------
     A layout is only WHERE each building stands (no levels, timers or troops):
       { id, name, at, g: { buildingId: [x0, y0, x1, y1, ...] } }
     They ride along in the save (inv._layouts), so they follow the account to the cloud and to other devices.
     Using a layout only moves buildings that are already placed; nothing is bought, sold, upgraded or stored. */

  var LAYOUT_MAX = 8;     // layouts one account can keep
  var layouts = [];
  var lastMoves = null;   // uid -> { x, y } from before the last layout change, for Undo (memory only)

  function layoutKind(id) { // colour group in the Layout window's little maps
    var d = byId[id] || {};
    if (d.townHall || d.guildHall) return 'hall';
    if (d.wall) return 'wall';
    if (d.cannon || d.mortar || d.archerTower || d.damage > 0) return 'defense';
    if (d.farm || d.bank) return 'farm';
    if (d.train || d.troops || d.house || d.university) return 'camp';
    return 'other';
  }

  function layoutName(name) { return String(name || '').replace(/\s+/g, ' ').trim().slice(0, 24); }

  /* Saves come from storage and the cloud, so every number is checked again. */
  function cleanLayouts(list) {
    var out = [];
    (Array.isArray(list) ? list : []).slice(0, LAYOUT_MAX).forEach(function (l) {
      if (!l || !l.g || typeof l.g !== 'object') return;
      var g = {};
      Object.keys(l.g).forEach(function (id) {
        var a = l.g[id];
        if (!byId[id] || !Array.isArray(a)) return;
        var n = sizeOf(id), pts = [];
        for (var i = 0; i + 1 < a.length; i += 2) {
          var x = Math.floor(Number(a[i])), y = Math.floor(Number(a[i + 1]));
          if (isFinite(x) && isFinite(y) && x >= 0 && y >= 0 && x + n <= SIZE && y + n <= SIZE) pts.push(x, y);
        }
        if (pts.length) g[id] = pts;
      });
      out.push({ id: String(l.id || Math.random().toString(36).slice(2, 9)), name: layoutName(l.name) || 'Layout', at: Number(l.at) || 0, g: g });
    });
    return out;
  }

  function layoutGroups() { // where everything stands right now
    var g = {};
    placed.forEach(function (b) { (g[b.id] || (g[b.id] = [])).push(b.x, b.y); });
    return g;
  }
  function layoutCount(g) { return Object.keys(g).reduce(function (n, id) { return n + g[id].length / 2; }, 0); }
  function layoutInfo(l) { return { id: l.id, name: l.name, at: l.at, count: layoutCount(l.g), g: l.g }; }
  function findLayout(id) { return layouts.filter(function (l) { return l.id === id; })[0] || null; }

  /* Why a layout cannot be used right now (empty text = fine). */
  function layoutBusy() {
    if (battle || visit) return 'Go back to your village first.';
    if (pend || drag) return 'Finish placing or moving your building first.';
    if (window.Tutorial && window.Tutorial.isActive()) return 'Finish the tutorial first.';
    return '';
  }

  /* Work out where every building ends up when the ones in `target` (uid -> {x, y}) go to their spots.
     A spot that is outside the field or under a tree is skipped, and a building whose own place is taken moves to the
     nearest free place. Nothing is changed here. Returns null when there is no room for everything. */
  function planMoves(target) {
    var grid = {}, pos = {}, loose = [], blocked = 0;
    trees.forEach(function (t) { grid[t.x + ',' + t.y] = true; });
    function fits(id, x, y) {
      var n = sizeOf(id);
      if (x < 0 || y < 0 || x + n > SIZE || y + n > SIZE) return false;
      for (var dx = 0; dx < n; dx++) for (var dy = 0; dy < n; dy++) if (grid[(x + dx) + ',' + (y + dy)]) return false;
      return true;
    }
    function take(b, x, y) {
      var n = sizeOf(b.id);
      for (var dx = 0; dx < n; dx++) for (var dy = 0; dy < n; dy++) grid[(x + dx) + ',' + (y + dy)] = true;
      pos[b.uid] = { x: x, y: y };
    }
    placed.forEach(function (b) {
      var t = target[b.uid];
      if (t && fits(b.id, t.x, t.y)) take(b, t.x, t.y);
      else { if (t) blocked++; loose.push(b); }
    });
    for (var i = 0; i < loose.length; i++) { // not in the layout, or its spot was blocked: stay, or move to the nearest gap
      var b = loose[i], spot = null;
      if (fits(b.id, b.x, b.y)) { take(b, b.x, b.y); continue; }
      for (var r = 1; r < SIZE && !spot; r++) {
        for (var dx = -r; dx <= r && !spot; dx++) {
          for (var dy = -r; dy <= r; dy++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !fits(b.id, b.x + dx, b.y + dy)) continue;
            spot = { x: b.x + dx, y: b.y + dy };
            break;
          }
        }
      }
      if (!spot) return null;
      take(b, spot.x, spot.y);
    }
    return { pos: pos, blocked: blocked };
  }

  /* Move the buildings (uid -> {x, y}) and remember where they were, for Undo. Returns how many moved. */
  function commitMoves(pos) {
    var before = {}, moved = 0;
    placed.forEach(function (b) {
      var p = pos[b.uid];
      if (!p || (p.x === b.x && p.y === b.y)) return;
      before[b.uid] = { x: b.x, y: b.y };
      b.x = p.x; b.y = p.y;
      moved++;
    });
    if (!moved) return 0;
    lastMoves = before;
    selectBuilding(null);
    syncBuilders();
    army.refresh(); // troops standing where a building now is step aside
    octx.clearRect(0, 0, W, H);
    pendDirty = true;
    save(); updateShop(); updatePop(); drawBuildings();
    return moved;
  }

  function applyLayout(layout) {
    var busy = layoutBusy();
    if (busy) return { ok: false, error: busy };
    var byBid = {}, target = {}, missing = 0;
    placed.forEach(function (b) { (byBid[b.id] || (byBid[b.id] = [])).push(b); });
    Object.keys(layout.g).forEach(function (id) {
      var pts = layout.g[id], slots = [];
      for (var i = 0; i + 1 < pts.length; i += 2) slots.push({ x: pts[i], y: pts[i + 1] });
      var rest = (byBid[id] || []).filter(function (b) { // one already standing on a saved spot stays there
        for (var s = 0; s < slots.length; s++) {
          if (slots[s].x === b.x && slots[s].y === b.y) { target[b.uid] = { x: b.x, y: b.y }; slots.splice(s, 1); return false; }
        }
        return true;
      });
      var pairs = [];
      rest.forEach(function (b) { slots.forEach(function (s, si) { pairs.push({ b: b, s: si, d: Math.abs(b.x - s.x) + Math.abs(b.y - s.y) }); }); });
      pairs.sort(function (p, q) { return p.d - q.d; }); // the rest take the nearest saved spot, so little has to travel far
      var usedB = {}, usedS = {}, used = 0;
      pairs.forEach(function (p) {
        if (usedB[p.b.uid] || usedS[p.s]) return;
        usedB[p.b.uid] = usedS[p.s] = true;
        used++;
        target[p.b.uid] = { x: slots[p.s].x, y: slots[p.s].y };
      });
      missing += slots.length - used; // saved spots with no building to put there (it is in storage, or gone)
    });
    var plan = planMoves(target);
    if (!plan) return { ok: false, error: 'There is not enough free room to fit everything.' };
    var matched = Object.keys(target).length;
    return { ok: true, moved: commitMoves(plan.pos), missing: missing, blocked: plan.blocked, extra: placed.length - matched };
  }

  /* Undo (or redo) the last layout change: every building goes back to where it stood before. */
  function undoLayout() {
    var busy = layoutBusy();
    if (busy) return { ok: false, error: busy };
    if (!lastMoves) return { ok: false, error: 'Nothing to undo.' };
    var plan = planMoves(lastMoves);
    if (!plan) return { ok: false, error: 'There is not enough free room to fit everything.' };
    return { ok: true, moved: commitMoves(plan.pos), missing: 0, blocked: plan.blocked, extra: 0 };
  }

  /* Save how the village looks now. With replaceId it overwrites that layout; otherwise it adds a new one. */
  function saveLayout(name, replaceId) {
    var l = replaceId ? findLayout(replaceId) : null, now = Date.now();
    if (l) {
      l.g = layoutGroups(); l.at = now;
      if (layoutName(name)) l.name = layoutName(name);
    } else {
      if (layouts.length >= LAYOUT_MAX) return null;
      l = { id: now.toString(36) + Math.random().toString(36).slice(2, 6), name: layoutName(name) || 'Layout ' + (layouts.length + 1), at: now, g: layoutGroups() };
      layouts.push(l);
    }
    save();
    return layoutInfo(l);
  }

  function snapshot() {
    var invOut = Object.assign({}, inv, { _xp: Math.floor(xp), _trophies: Math.max(0, Math.floor(trophies)), _tutDone: tutDone ? 1 : 0, _map48: 1 }); // XP, trophies, tutorial & map version ride along in inv
    if (battleHistory.length) invOut._history = battleHistory.slice(0, 10); // 5 attacks + 5 defenses
    if (Object.keys(builtInv).length) invOut._builtInv = Object.assign({}, builtInv);
    invOut._autoSell = autoSell ? 1 : 0; // auto-sell toggle (rides in inv, no database change)
    if (storedLvl2Walls() > 0) invOut._wall2 = storedLvl2Walls(); // stored walls that are level 2
    invOut._treeNext = treeNextAt; // keeps the 8-hour growth schedule across reloads
    invOut._trees = trees.map(function (t) { // trees fit in the same JSON blob
      var o = { x: t.x, y: t.y, v: t.v };
      if (t.cutAt) o.cutAt = t.cutAt;
      return o;
    });
    invOut._army = army.save();
    if (shieldUntil > Date.now()) { invOut._shield = shieldUntil; invOut._shieldTier = shieldTier; }
    if (Object.keys(unitUps).length) invOut._unitUps = Object.assign({}, unitUps);
    if (Object.keys(unitLevels).length) invOut._unitLv = Object.assign({}, unitLevels);
    if (layouts.length) invOut._layouts = layouts; // saved base layouts
    return {
      gold: gold,
      grains: grains,
      savedAt: Date.now(),
      inv: invOut,
      placed: placed.map(function (b) {
        var o = { id: b.id, x: b.x, y: b.y, queue: b.queue, hp: Math.ceil(hpOf(b)) };
        if (isBuilding(b)) { o.buildStart = b.buildStart; o.buildEnd = b.buildEnd; } // construction timer survives reloads and the cloud
        if (isFarm(b.id) && b.grainAt > 0) o.grainAt = b.grainAt; // when the Farm last handed its grains over
        if (b.wrecked) o.wrecked = 1; // Guild Hall not repaired yet
        if (lvlOf(b) > 1) o.lvl = lvlOf(b); // Town Hall / Guild Hall level
        if (b.upEnd) { o.upStart = b.upStart; o.upEnd = b.upEnd; } // an upgrade in progress survives reloads and the cloud
        return o;
      })
    };
  }

  function save() {
    var snap = snapshot(); // built once: it walks every placed building
    try { localStorage.setItem(STORE_KEY, JSON.stringify(snap)); } catch (err) { /* ignore */ }
    if (window.Game && typeof window.Game.onSave === 'function') window.Game.onSave(snap);
  }

  /* Load a save object (from localStorage or the cloud) into the game. */
  function applyData(data) {
    newGame();
    try {
      if (!data || !Array.isArray(data.placed)) return;
      // One-time migration: center 32x32 or 64x64 villages onto the middle (22,22) of the 48x48 grid.
      var shiftX = 0, shiftY = 0;
      if (SIZE === 48 && !(data.inv && data.inv._map48) && data.placed.length) {
        var minX = SIZE, minY = SIZE, maxX = 0, maxY = 0, oldTh = null;
        data.placed.forEach(function (b) {
          if (!b || !byId[b.id]) return;
          var n = sizeOf(b.id), bx = Math.floor(Number(b.x)), by = Math.floor(Number(b.y));
          minX = Math.min(minX, bx); minY = Math.min(minY, by);
          maxX = Math.max(maxX, bx + n); maxY = Math.max(maxY, by + n);
          if (b.id === TOWN_HALL_ID) oldTh = b;
        });
        if (oldTh) {
          var sx = TOWN_HALL_POS.x - Math.floor(Number(oldTh.x));
          var sy = TOWN_HALL_POS.y - Math.floor(Number(oldTh.y));
          if (minX + sx >= 0 && minY + sy >= 0 && maxX + sx <= SIZE && maxY + sy <= SIZE) {
            shiftX = sx;
            shiftY = sy;
          }
        }
      }
      trees = []; // the save below lists exactly which trees are standing
      placed = [];
      data.placed.forEach(function (b) {
        var bx = Math.floor(Number(b && b.x)) + shiftX;
        var by = Math.floor(Number(b && b.y)) + shiftY;
        if (!(byId[b.id] && canPlace(b.id, bx, by))) return;
        var nb = { uid: nextUid++, id: b.id, x: bx, y: by,
          hp: typeof b.hp === 'number' && b.hp > 0 ? Math.min(b.hp, maxHp(b.id, b.lvl)) : maxHp(b.id, b.lvl),
          queue: byId[b.id].train && Array.isArray(b.queue) ? b.queue.slice() : undefined };
        if (isGuildHall(b.id) && b.wrecked) nb.wrecked = true;
        var savedLvl = Math.floor(Number(b.lvl));
        if (savedLvl > 1) nb.lvl = Math.min(savedLvl, maxLevelOf(b.id));
        var upEnd = Number(b.upEnd), upStart = Number(b.upStart), upNext = nextUpgrade(nb);
        if (upEnd > 0 && upNext) {
          if (upEnd > Date.now()) { nb.upEnd = upEnd; nb.upStart = upStart > 0 && upStart < upEnd ? upStart : upEnd - upNext.seconds * 1000; } // still upgrading
          else { nb.lvl = lvlOf(nb) + 1; nb.hp = maxHp(nb.id, nb.lvl); } // finished while the game was closed
        }
        var be = Number(b.buildEnd), bs = Number(b.buildStart);
        if (be > 0 && byId[b.id].build > 0) {
          if (be > Date.now()) { nb.buildEnd = be; nb.buildStart = bs > 0 && bs < be ? bs : be - byId[b.id].build * 1000; } // still being built
          else nb._builtAt = be; // finished while the game was closed
        }
        if (isFarm(b.id)) { // stacked grains continue from the saved moment (or from when the Farm was finished)
          var ga = Number(b.grainAt);
          nb.grainAt = Math.max(ga > 0 ? ga : 0, nb.buildEnd || 0, nb._builtAt || 0) ||
            (typeof data.savedAt === 'number' && data.savedAt > 0 ? data.savedAt : Date.now());
        }
        placed.push(nb);
      });
      if (!placed.some(function (b) { return b.id === TOWN_HALL_ID; })) {
        placed.push({ uid: nextUid++, id: TOWN_HALL_ID, x: TOWN_HALL_POS.x, y: TOWN_HALL_POS.y, hp: maxHp(TOWN_HALL_ID, 1) });
      }
      ensureGuildHall(); // older saves get the wrecked Guild Hall too (before trees, so none grows on it)
      ensureBuilderHut(); // ensure at least 1 Builder's Hut so older saves can build
      /* Restore trees, or seed them for saves made before trees existed. */
      var savedTrees = data.inv && data.inv._trees;
      var now = Date.now();
      if (Array.isArray(savedTrees)) {
        savedTrees.forEach(function (t) {
          var x = Math.floor(Number(t && t.x)) + shiftX;
          var y = Math.floor(Number(t && t.y)) + shiftY;
          if (!isFinite(x) || !isFinite(y) || x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
          if (trees.length >= TREE_MAX || tileBlockedForTree(x, y)) return;
          var tree = { x: x, y: y, v: t && t.v === 1 ? 1 : 0 };
          var cutAt = Number(t && t.cutAt);
          if (cutAt > 0) {
            if (cutAt <= now) return; // the 10 seconds finished while the game was closed
            tree.cutAt = cutAt;
          }
          trees.push(tree);
        });
      } else {
        plantStarterTrees();
      }
      if (data.inv && typeof data.inv._treeNext === 'number' && isFinite(data.inv._treeNext) && data.inv._treeNext > 0) {
        treeNextAt = data.inv._treeNext;
      } else {
        treeNextAt = now + TREE_SPAWN_MS;
      }
      catchUpTreeSpawns();
      if (typeof data.gold === 'number' && data.gold >= 0) gold = data.gold;
      if (typeof data.grains === 'number' && data.grains >= 0) grains = data.grains;
      autoSell = !!(data.inv && data.inv._autoSell);
      if (data.inv && typeof data.inv._xp === 'number' && data.inv._xp > 0) xp = data.inv._xp;
      var savedTrophies = typeof data.trophies === 'number' ? data.trophies : (data.inv && typeof data.inv._trophies === 'number' ? data.inv._trophies : 0);
      if (savedTrophies > 0) trophies = Math.floor(savedTrophies);
      tutDone = !!(data.inv && data.inv._tutDone) || placed.some(function (b) { return isFarm(b.id); }) || grains > 0 || xp > 0;
      battleHistory = (data.inv && Array.isArray(data.inv._history)) ? data.inv._history.slice(0, 25) : [];
      trimBattleHistory(); // old saves may hold more than 5 of each
      if (autoSell) autoSellNow(); // sell what the Farms made while the game was closed (after XP is restored)
      if (data.inv && typeof data.inv === 'object') {
        Object.keys(data.inv).forEach(function (id) {
          var n = Math.floor(Number(data.inv[id]));
          if (byId[id] && !byId[id].townHall && !byId[id].guildHall && n > 0) inv[id] = n;
        });
        wallInv2 = Math.max(0, Math.floor(Number(data.inv._wall2)) || 0);
        var bMap = data.inv._builtInv;
        if (bMap && typeof bMap === 'object') {
          Object.keys(bMap).forEach(function (id) {
            var bn = Math.floor(Number(bMap[id]));
            if (inv[id] && bn > 0) builtInv[id] = Math.min(inv[id], bn);
          });
        }
      }
      army.load(data.inv && data.inv._army);
      layouts = cleanLayouts(data.inv && data.inv._layouts);
      var savedLv = data.inv && data.inv._unitLv;
      if (savedLv && typeof savedLv === 'object') {
        Object.keys(savedLv).forEach(function (type) {
          var lv = Math.floor(Number(savedLv[type]));
          if (lv > 1 && army.def(type)) unitLevels[type] = Math.min(lv, MAX_UNIT_LEVEL);
        });
      }
      var savedUps = (data.inv && data.inv._unitUps) || {};
      unitUps = {};
      ['magic', 'knight'].forEach(function (kind) {
        var up = savedUps[kind];
        if (up && army.def(up.type) && Number(up.end) > 0) unitUps[kind] = { type: up.type, start: Number(up.start) || 0, end: Number(up.end) };
      });
      shieldUntil = Number(data.inv && data.inv._shield) || 0;
      shieldTier = Math.max(0, Math.min(SHIELDS.length - 1, Math.floor(Number(data.inv && data.inv._shieldTier)) || 0));
      offlineRaids(Number(data.savedAt)); // bots raid the village if the player was away for an hour or more
    } catch (err) { newGame(); }
  }

  /* ---------- offline raids: a bot attacks the village while the player is away ---------- */

  var OFFLINE_RAID_MS = 60 * 60 * 1000; // one raid for every full hour the player was away
  var OFFLINE_RAID_MAX = 3;             // at most this many raids per absence
  var OFFLINE_LOOT_SHARE = 0.3;         // a bot takes up to this share of stored gold and grains per raid (reached at 90% destroyed)
  var OFFLINE_TROPHIES = [10, -20, -40, -60]; // trophies gained or lost by stars the bot earned (0 stars = you held them off)
  var offlineReportTimer = null;

  /* How strong the village is against a raid. Read from game-config.js at each building's current level:
     damage counts most (damage 10 = 1 point), hit points a little (2,500 hp = 1 point), and walls only by hit points.
     So changing a building's hp or damage, or upgrading the Town Hall, changes how well the village holds off bot raids. */
  var RAID_DAMAGE_POINT = 10, RAID_HP_POINT = 2500, RAID_WALL_POINT = 6600;
  function defenceScore() {
    var s = 0, walls = 0;
    placed.forEach(function (b) {
      var d = byId[b.id];
      if (!d || !isBuilt(b) || isUpgrading(b) || b.wrecked) return;
      if (d.wall) { walls += maxHp(b.id, b.lvl) / RAID_WALL_POINT; return; }
      s += damageOf(b.id, b.lvl) / RAID_DAMAGE_POINT + maxHp(b.id, b.lvl) / RAID_HP_POINT;
    });
    return s + Math.min(4, walls);
  }

  /* ---------- bots: the same building levels and army space as a player ---------- */
  /* Troops a bot uses: [lowest rank that fields it, unit]. */
  var BOT_TROOPS = [[1, 'swordsMan'], [3, 'arcer'], [4, 'pikeman'], [5, 'mage'], [6, 'witch'], [6, 'horseMan'], [7, 'invincible'], [9, 'frozenFranky']];
  /* Town Hall level, camp buildings and troop level of a bot of this rank (1-10). */
  function botPlan(tier) {
    var thMax = maxLevelOf(TOWN_HALL_ID);
    return {
      th: Math.max(1, Math.min(thMax, 1 + Math.floor((tier - 1) * (thMax - 1) / 9 + 0.5))), // level 2 from rank 6
      houses: tier <= 3 ? 2 : tier <= 7 ? 3 : 4,
      bonfires: tier <= 3 ? 1 : tier <= 7 ? 2 : 3, // max 4 per base
      troopLevel: Math.min(MAX_UNIT_LEVEL, 1 + Math.floor((tier - 1) / 2.25))
    };
  }
  /* A bot's building takes every upgrade its Town Hall allows (all level 1 while its Town Hall is level 1). */
  function botLevel(b, thLvl) {
    var lv = 1;
    (b.upgrades || []).forEach(function (u, i) { if (thLvl > 1 && lv === i + 1 && thLvl >= (u.needTownHall || 1)) lv = i + 2; });
    return lv;
  }
  /* Army space of a bot: the smaller of its population (Houses) and Bonfire spots, like a player. */
  function botRoom(plan) {
    var h = catalog.filter(function (b) { return b.house; })[0], f = catalog.filter(function (b) { return b.troops > 0; })[0];
    var pop = START_POP + (h ? plan.houses * (statAt(h.id, botLevel(h, plan.th), 'pop') || h.pop) : 0);
    var camp = f ? plan.bonfires * (statAt(f.id, botLevel(f, plan.th), 'troops') || f.troops) : 0;
    return Math.min(maxPop(), pop, camp);
  }
  /* A mixed army of this rank's troops that fits in `room` spaces. */
  function botArmy(tier, room) {
    var pool = BOT_TROOPS.filter(function (t) { return tier >= t[0] && army.def(t[1]); }).map(function (t) { return t[1]; });
    var out = [], used = 0, misses = 0;
    for (var i = Math.floor(Math.random() * pool.length); pool.length && misses < pool.length; i++) {
      var unit = pool[i % pool.length], space = army.spaceOf(unit);
      if (used + space <= room) { out.push(unit); used += space; misses = 0; } else misses++;
    }
    return out;
  }
  function armyText(units) {
    var n = {};
    units.forEach(function (u) { var name = army.def(u).name; n[name] = (n[name] || 0) + 1; });
    return Object.keys(n).map(function (name) { return n[name] + ' ' + name; }).join(', ');
  }

  function offlineRaids(savedAt) {
    if (!tutDone || !(savedAt > 0)) return; // new players are left alone until the tutorial is done
    var from = Math.max(savedAt, shieldUntil); // no raids while a Protection shield is up
    var raids = Math.min(OFFLINE_RAID_MAX, Math.floor((Date.now() - from) / OFFLINE_RAID_MS));
    if (raids < 1) return;
    var report = { raids: [], gold: 0, grains: 0, trophies: 0 };
    for (var i = 0; i < raids; i++) {
      var tier = rankFor(trophies).level; // the bots get stronger as the player ranks up
      var room = botRoom(botPlan(tier)), squad = botArmy(tier, room); // bigger camps and Houses mean a bigger raid
      var power = 5 + room * 0.5 + tier * 2.3;
      var pct = clamp(Math.round(100 * power / (power + defenceScore()) + (Math.random() * 20 - 10)), 5, 90);
      var stars = (pct >= 50 ? 1 : 0) + (pct >= 70 ? 1 : 0); // 70% or more takes the Town Hall
      var k = OFFLINE_LOOT_SHARE * pct / 100;
      var lostGold = Math.floor(gold * k), lostGrains = Math.floor(grains * k);
      gold -= lostGold; grains -= lostGrains;
      var before = trophies;
      trophies = Math.max(0, trophies + OFFLINE_TROPHIES[stars]);
      var delta = trophies - before;
      var name = BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)];
      battleHistory.unshift({
        kind: 'defense', opponent_name: name, opponent_trophies: Math.max(0, before + Math.floor(Math.random() * 200) - 100),
        is_bot: true, stars: stars, pct: pct, gold_looted: lostGold, grains_looted: lostGrains, trophy_delta: delta,
        created_at: new Date(from + (i + 1) * OFFLINE_RAID_MS).toISOString()
      });
      report.raids.push({ name: name, pct: pct, stars: stars, army: armyText(squad) });
      report.gold += lostGold; report.grains += lostGrains; report.trophies += delta;
    }
    trimBattleHistory();
    clearTimeout(offlineReportTimer);
    offlineReportTimer = setTimeout(function () { showOfflineReport(report); save(); }, 1200); // save so a reload cannot repeat the raid
  }

  function showOfflineReport(r) {
    var old = document.getElementById('offlineRaidModal');
    if (old) old.remove();
    var wrap = document.createElement('div');
    wrap.id = 'offlineRaidModal';
    wrap.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.6);padding:16px;';
    var card = document.createElement('div');
    card.style.cssText = 'max-width:340px;width:100%;background:#2b2118;color:#fff;border:3px solid #f2c14e;border-radius:14px;padding:18px;text-align:center;font-family:' + FONT + ';';
    var held = r.raids.every(function (x) { return x.stars === 0; });
    var h = document.createElement('div');
    h.style.cssText = 'font-size:22px;margin-bottom:8px;color:#f2c14e;';
    h.textContent = held ? 'You held them off!' : 'Your village was raided!';
    var body = document.createElement('div');
    body.style.cssText = 'font-size:15px;line-height:1.5;';
    var lines = ['While you were away, ' + r.raids.length + (r.raids.length === 1 ? ' bot raid' : ' bot raids') + ' hit your village:'];
    r.raids.forEach(function (x) { lines.push(x.name + (x.army ? ' (' + x.army + ')' : '') + ': ' + x.pct + '% destroyed, ' + x.stars + (x.stars === 1 ? ' star' : ' stars')); });
    lines.push('Lost: ' + r.gold.toLocaleString() + ' gold, ' + r.grains.toLocaleString() + ' grains');
    lines.push('Trophies: ' + (r.trophies >= 0 ? '+' : '') + r.trophies);
    lines.push('Build more cannons, mortars, towers and walls to hold them off.');
    lines.forEach(function (t) { var p = document.createElement('div'); p.textContent = t; p.style.marginTop = '4px'; body.appendChild(p); });
    var ok = document.createElement('button');
    ok.textContent = 'OK';
    ok.style.cssText = 'margin-top:14px;padding:8px 28px;font-family:inherit;font-size:16px;border:0;border-radius:10px;background:#f2c14e;color:#2b2118;cursor:pointer;';
    ok.addEventListener('click', function () { wrap.remove(); });
    card.appendChild(h); card.appendChild(body); card.appendChild(ok);
    wrap.appendChild(card);
    document.body.appendChild(wrap);
    updateHud(); updateShop();
  }

  function restore() {
    var data = null;
    try { data = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (err) { /* ignore */ }
    applyData(data);
  }

  function refreshAll() {
    syncBuilders();
    drawBuildings();
    renderPalette();
    updateShop();
    updateHud();
    updatePop();
    renderAutoSell();
    updateTreeCount();
    ensureCutTicker();
  }

  /* Hooks used by auth.js (Supabase cloud save). */
  var visit = null; // { name, blds } while looking at a friend's base

  function maybeStartTutorial() {
    if (!window.Tutorial) return;
    window.Tutorial.bind({
      markDone: function () { tutDone = true; save(); drawBuildings(); },
      farmReadyForHarvest: function () {
        return placed.some(function (b) { return isFarm(b.id) && isBuilt(b) && Math.floor(farmPending(b)) >= GRAINS_PER_GOLD; });
      },
      redraw: drawBuildings
    });
    if (!tutDone && !placed.some(function (b) { return isFarm(b.id); })) {
      window.Tutorial.start();
    }
  }

  window.Game = {
    visit: startVisit,
    /* Used by layouts.js (the Layout window). */
    layout: {
      max: LAYOUT_MAX,
      size: SIZE,
      list: function () { return layouts.map(layoutInfo); },
      current: function () { return layoutGroups(); },
      meta: function (id) { var d = byId[id] || {}; return { name: d.name || id, size: sizeOf(id), kind: layoutKind(id) }; },
      save: saveLayout,
      apply: function (id) { var l = findLayout(id); return l ? applyLayout(l) : { ok: false, error: 'That layout was not found.' }; },
      undo: undoLayout,
      canUndo: function () { return !!lastMoves; },
      rename: function (id, name) { var l = findLayout(id), n = layoutName(name); if (!l || !n) return false; l.name = n; save(); return true; },
      remove: function (id) { var n = layouts.length; layouts = layouts.filter(function (l) { return l.id !== id; }); if (layouts.length === n) return false; save(); return true; }
    },
    notify: function (text) { toast(text); },
    /* Used by guildtroops.js: what can be donated, and moving one troop out of (or back into) the army. */
    armyCounts: function () { return army.counts(); },
    troopInfo: function (type) { var d = army.def(type); return { name: d ? d.name : type, space: army.spaceOf(type) }; },
    takeTroop: function (type) { if (battle || !army.take(type)) return false; armyChanged(); return true; },
    returnTroop: function (type) { army.give(type); armyChanged(); },
    onIncomingRaid: function (msg) { handleIncomingRaid(msg); },
    onSpectatorCount: function (n) { updateSpectatorCount(n); },
    /* True once the Guild Hall is repaired and finished building (chat.js shows the Guild tab then). */
    guildHallReady: function () { return placed.some(function (b) { return isGuildHall(b.id) && !b.wrecked && isBuilt(b); }); },
    /* Population of donated guild troops the Guild Hall holds at its current level (game-config.js). */
    guildTroopCapacity: function () {
      var g = placed.filter(function (b) { return isGuildHall(b.id) && !b.wrecked && isBuilt(b); })[0];
      return g ? (statAt(g.id, g.lvl, 'troopCapacity') || 10) : 10;
    },
    /* For the Guild Hall window: {text, open} when the Guild Hall can be upgraded (open() shows the upgrade popup), else null. */
    hallUpgrade: function (kind) {
      var b = kind === 'guild'
        ? placed.filter(function (x) { return isGuildHall(x.id) && !x.wrecked && isBuilt(x); })[0]
        : placed.filter(function (x) { return x.id === TOWN_HALL_ID; })[0];
      if (!b || !canUpgrade(b)) return null;
      return { text: 'Upgrade to lvl ' + (lvlOf(b) + 1), open: function () { if (canUpgrade(b)) openUpgrade(b); } };
    },
    ready: false,
    onSave: null,
    getTrophies: function () { return Math.max(0, Math.floor(trophies)); },
    snapshot: snapshot,
    load: function (data) { applyData(data); refreshAll(); try { localStorage.setItem(STORE_KEY, JSON.stringify(snapshot())); } catch (e) { /* ignore */ } maybeStartTutorial(); },
    pendHit: function (e) { return !!pend && pendHit(toCanvas(e)); },
    onReady: function () {},
    setName: function (n) { hudNameEl.textContent = n || 'Player'; },
    /* Each account gets its own local save slot so accounts never share a world. */
    setUser: function (uid, blank) {
      STORE_KEY = uid ? STORE_BASE + '.' + uid : STORE_BASE;
      if (blank) newGame(); else restore();
      refreshAll();
      if (!blank) maybeStartTutorial();
    },
    /* Fresh world: starting gold + Town Hall only. */
    reset: function () {
      newGame();
      refreshAll();
      try { localStorage.setItem(STORE_KEY, JSON.stringify(snapshot())); } catch (e) { /* ignore */ }
      maybeStartTutorial();
    }
  };


  function armyChanged() { save(); updatePop(); updateShop(); drawBuildings(); }

  /* What can be deployed: your own troops by type, plus one 'guild' banner that drops every donated troop at once. */
  function guildReady() { return window.GuildTroops ? window.GuildTroops.counts() : {}; }
  function trayCounts() {
    var c = army.counts(), g = guildReady();
    var n = Object.keys(g).reduce(function (s, t) { return s + g[t]; }, 0);
    if (n) c.guild = n;
    return c;
  }

  /* The Guild Hall banner: a pole with a red and gold flag, planted where the guild troops are dropped. */
  function drawBanner(c, cx, cy, s, a) {
    c.save();
    c.globalAlpha = a == null ? 1 : a;
    c.translate(cx, cy); c.scale(s, s);
    c.fillStyle = 'rgba(0,0,0,0.3)';
    c.beginPath(); c.ellipse(0, 0, 9, 4, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#6b4423'; c.fillRect(-1.5, -52, 3, 52);          // pole
    c.fillStyle = '#f2c14e'; c.beginPath(); c.arc(0, -53, 3, 0, Math.PI * 2); c.fill(); // gold knob
    c.beginPath(); c.moveTo(1.5, -49); c.lineTo(27, -49); c.lineTo(27, -27); c.lineTo(14, -21); c.lineTo(1.5, -27); c.closePath();
    c.fillStyle = '#c62828'; c.fill();
    c.lineWidth = 2; c.strokeStyle = '#f2c14e'; c.stroke();
    c.fillStyle = '#f2c14e';                                       // little shield on the flag
    c.beginPath(); c.moveTo(9, -44); c.lineTo(20, -44); c.lineTo(20, -36); c.lineTo(14.5, -31); c.lineTo(9, -36); c.closePath(); c.fill();
    c.restore();
  }

  /* ---------- battles: search an opponent, deploy trained units, 5 minutes to attack ---------- */

  var BATTLE_MS = 300000;     // attack time limit: 5 minutes
  var BATTLE_LOOT_SHARE = 0.5; // an attacker can take up to this share of the defender's gold and grains (reached at 100% destroyed)
  var BATTLE_LOOT = 0.25;     // practice bases (and servers without the new find_opponent) have no stash: gold = this share of each destroyed building's price
  var BATTLE_XP = 10;         // XP per destroyed building
  var DEFENSE_RANGE = 5.5;    // tiles
  var CANNON_RELOAD_MS = 1600; // time between shots
  var CANNON_FUSE_MS = 250, CANNON_FLASH_MS = 180, CANNON_SMOKE_MS = 350, CANNON_FLIGHT_MS = 220;
  var CANNON_MUZZLE = [[222, 121], [80, 121], [220, 88], [82, 88]]; // barrel mouth in each sheet row (art pixels)
  var CANNON_MUZZLE_2 = [[228, 118], [76, 118], [224, 82], [76, 90]]; // same for the level 2 sheet (its barrel is a bit longer)
  /* Mortar: slow, long-range lobs with a blind spot and a splash where the shell lands. */
  var MORTAR_RELOAD_MS = 3200; // time between shells
  var MORTAR_FUSE_MS = 420, MORTAR_FLASH_MS = 240, MORTAR_SMOKE_MS = 650, MORTAR_FLIGHT_MS = 760;
  var MORTAR_SPLASH = 1.5;    // tiles from the landing spot that take the shell damage
  var MORTAR_ARC = 115;       // screen px the shell rises above a straight line
  var MORTAR_MUZZLE = [[152, 78], [102, 78], [148, 74], [102, 76]]; // barrel mouth in each sheet row (art pixels)
  var RANGED = { arcer: 4, mage: 3.5, witch: 3.5, sagebloom: 3 }; // attack range in tiles (everyone else is melee, 1.5)
  /* Witch skill, Summon Skeletons: she raises SKEL_COUNT skeletons beside her when the fight starts and again
     every time ALL of her skeletons are dead (only while she is alive). They rise out of the ground for
     SKEL_RISE_MS before they move. Stats are level 1 values, boosted by the Witch's university level like any troop. */
  /* Fallback skeleton stats, used only if game-config.js has no troops > Witch > summon entry. */
  var SKEL_COUNT = 5, SKEL_RISE_MS = 900, SKEL_RESUMMON_MS = 1200;
  var SKEL_HP = 110, SKEL_HIT = 9, SKEL_EVERY = 1;
  var ATTACK_SLOW = 0.5;      // fallback damage factor for a troop with no attack set in game-config.js
  var ARROW_IMG = new Image(); // projectile drawn for the Archer (head points up in the art)
  ARROW_IMG.src = (window.assetUrl || function (p) { return p; })('/images/units/arrow.png');
  /* Mage/Witch projectiles: 8 x 8 sheets of 64 px frames. The head points right in the art, so each
     frame is rotated to the flight direction and anchored by its bright head. */
  var SHOT_COLS = 8, SHOT_FRAME = 64, SHOT_COUNT = SHOT_COLS * SHOT_COLS;
  var SHOTS = {
    witch: { k: 'witch_projectile', img: new Image(), life: 260, size: 64, ax: 50, ay: 32 },
    mage:  { k: 'mage_projectile',  img: new Image(), life: 240, size: 64, ax: 50, ay: 32 }
  };
  Object.keys(SHOTS).forEach(function (type) {
    var s = SHOTS[type];
    s.img.src = (window.assetUrl || function (p) { return p; })('/images/units/' + s.k + '.png');
  });
  var DEPLOY_MARGIN = 2;      // tiles between the outermost buildings and the red deploy line around the base
  var battle = null;          // active battle, or null
  var foundOpp = null;        // opponent shown in the "found" popup

  var battleBtn = el('battleBtn'), foundEl = el('battleFound'), resultEl = el('battleResult');
  var hudEl = el('battleHud'), trayEl = el('battleTray');

  /* A unit's fighting strength grows with what it cost to train, then by its university level.
     Pass level explicitly for troops that are not the player's own (guild defenders, opponents). */
  function unitStats(type, level) {
    var d = army.def(type) || { cost: 50, speed: 2 };
    var lv = level == null ? unitLevel(type) : Math.max(1, Math.min(MAX_UNIT_LEVEL, Math.floor(Number(level)) || 1));
    var mul = 1 + UNIT_LEVEL_BONUS * (lv - 1);
    var every = d.attackSpeed || 1; // hp, attack and attackSpeed come from game-config.js (troops)
    return {
      hp: Math.round((d.hp || 80 + d.cost * 1.5) * mul),
      hit: (d.attack || (10 + d.cost * 0.2) * ATTACK_SLOW * every) * mul, // damage per attack
      every: every, // seconds between attacks
      range: RANGED[type] || 1.5,
      speed: d.speed
    };
  }

  function footDist(x, y, b) {
    return Math.hypot(x - clamp(x, b.x, b.x + sizeOf(b.id) - 1), y - clamp(y, b.y, b.y + sizeOf(b.id) - 1));
  }

  function battleGrid(skipWalls) {
    var g = {};
    battle.blds.forEach(function (b) {
      if (b.hp <= 0 || (skipWalls && b.wall)) return;
      for (var dx = 0; dx < sizeOf(b.id); dx++) for (var dy = 0; dy < sizeOf(b.id); dy++) g[(b.x + dx) + ',' + (b.y + dy)] = true;
    });
    return g;
  }

  /* Shortest walk (8 directions, no corner cutting) to the nearest tile where isGoal is true. */
  function bfs(g, from, isGoal) {
    var q = [from], prev = {}, k = function (x, y) { return x + ',' + y; };
    prev[k(from.x, from.y)] = from;
    var ok = function (x, y) { return x >= 0 && y >= 0 && x < SIZE && y < SIZE && !g[k(x, y)]; };
    for (var i = 0; i < q.length; i++) {
      var c = q[i];
      if (isGoal(c.x, c.y)) {
        var out = [];
        while (c !== from) { out.unshift(c); c = prev[k(c.x, c.y)]; }
        return out;
      }
      [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]].forEach(function (d) {
        var x = c.x + d[0], y = c.y + d[1];
        if (!ok(x, y) || prev[k(x, y)]) return;
        if (d[0] && d[1] && (!ok(c.x, y) || !ok(x, c.y))) return;
        prev[k(x, y)] = c;
        q.push({ x: x, y: y });
      });
    }
    return null;
  }

  /* The red line that frames the enemy base: four tile-space corners expanded DEPLOY_MARGIN tiles past the
     outermost buildings (clamped to the field). Troops may only be dropped outside it, like Clash of Clans. */
  function deployBounds() {
    var x0 = SIZE, y0 = SIZE, x1 = -1, y1 = -1;
    battle.blds.forEach(function (b) {
      var n = sizeOf(b.id);
      x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y);
      x1 = Math.max(x1, b.x + n - 1); y1 = Math.max(y1, b.y + n - 1);
    });
    if (x1 < 0) return null;
    return {
      x0: clamp(x0 - DEPLOY_MARGIN, 1, SIZE - 2), y0: clamp(y0 - DEPLOY_MARGIN, 1, SIZE - 2),
      x1: clamp(x1 + DEPLOY_MARGIN, 1, SIZE - 2), y1: clamp(y1 + DEPLOY_MARGIN, 1, SIZE - 2)
    };
  }

  /* Tiles outside the red line (where the attacker is allowed to drop troops). Null when the base fills the
     whole field, so the fight can still start. */
  function deployZone(r) {
    if (!r) return null;
    var z = {}, open = 0;
    for (var y = 0; y < SIZE; y++) for (var x = 0; x < SIZE; x++) {
      if (x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1) continue;
      z[x + ',' + y] = true; open++;
    }
    return open ? z : null;
  }

  function wallBuildingAt(x, y) {
    for (var i = 0; i < battle.blds.length; i++) {
      var w = battle.blds[i];
      if (w.wall && w.hp > 0 && w.x === x && w.y === y) return w;
    }
    return null;
  }

  /* ----- finding an opponent ----- */

  /* Turn a saved base (from the cloud) into a safe list of buildings. */
  function cleanBase(placedList) {
    var out = [], taken = {};
    (Array.isArray(placedList) ? placedList : []).forEach(function (b) {
      var x = Math.floor(Number(b && b.x)), y = Math.floor(Number(b && b.y));
      if (!b || !byId[b.id] || !isFinite(x) || !isFinite(y) || x < 0 || y < 0 || x + sizeOf(b.id) > SIZE || y + sizeOf(b.id) > SIZE) return;
      if (Number(b.buildEnd) > Date.now()) return; // still under construction: not part of the defence yet
      if (b.wrecked) return; // a wrecked Guild Hall is scenery, not a building
      var upUntil = Number(b.upEnd) > Date.now() ? Number(b.upEnd) : 0; // mid-upgrade: it stays in the base but does not work (see battle blds)
      var upFlag = !!(upUntil || b.upgrading);
      var n = sizeOf(b.id);
      for (var dx = 0; dx < n; dx++) for (var dy = 0; dy < n; dy++) if (taken[(x + dx) + ',' + (y + dy)]) return;
      for (var ex = 0; ex < n; ex++) for (var ey = 0; ey < n; ey++) taken[(x + ex) + ',' + (y + ey)] = true;
      var entry = { id: b.id, x: x, y: y, lvl: Math.max(1, Math.min(maxLevelOf(b.id), Math.floor(Number(b.lvl)) || 1)) };
      if (upFlag) { entry.upgrading = 1; entry.upEnd = upUntil || Number(b.upEnd) || 0; }
      out.push(entry);
    });
    return out;
  }

  var BOT_NAMES = [
    'Rubbish Raiders', 'Trash Pandas', 'Rusty Outpost', 'Mudfoot Clan', 'Scrapyard Gang',
    'Tin Can Keep', 'Compost Kings', 'Grime Guard', 'Junkyard Horde', 'Crownless Watch'
  ];

  /* Generate a randomized bot base scaled to the player's current rank (1-10). */
  function makeBot() {
    var myRank = rankFor(trophies);
    var tier = myRank.level; // 1..10
    function find(f) { return catalog.filter(f)[0]; }
    var th = find(function (b) { return b.townHall; });
    var farm = find(function (b) { return b.farm; });
    var house = find(function (b) { return b.house; });
    var tower = find(function (b) { return b.train && b.train.building === 'Guard Tower'; });
    var lodge = find(function (b) { return b.train && b.train.building === 'Archery Lodge'; });
    var rax = find(function (b) { return b.train && b.train.building === 'Barracks'; });
    var cannon = find(function (b) { return b.cannon; });
    var mortar = find(function (b) { return b.mortar; });
    var archerTower = find(function (b) { return b.archerTower; });
    var wall = find(function (b) { return b.wall; });
    var bonfire = find(function (b) { return b.troops > 0; }); // the Bonfire building (bonfire.png)

    /* Bots follow game-config.js like players: the Town Hall levels up with rank (level 2 from rank 6), and a building that
       needs a higher Town Hall or any Guild Hall level (needTownHall / needGuildHall) is not placed. From rank 3 they have a
       Guild Hall with defending troops. Every building takes the upgrades its Town Hall allows (see botLevel). */
    var plan = botPlan(tier), botThLvl = plan.th;
    var bank = find(function (b) { return b.bank; });
    var guildHall = find(function (b) { return b.guildHall; });
    var botGhLvl = 0;
    var list = [], taken = {}, owned = {}; // owned: how many of each building the bot has placed (the player's limits apply to bots too)
    function fits(b, x, y) {
      if (!b) return false;
      var n = sizeOf(b.id);
      if (x < 4 || y < 4 || x + n > SIZE - 4 || y + n > SIZE - 4) return false;
      for (var dx = 0; dx < n; dx++)
        for (var dy = 0; dy < n; dy++)
          if (taken[(x + dx) + ',' + (y + dy)]) return false;
      return true;
    }
    function put(b, x, y) {
      if (!fits(b, x, y)) return false;
      if (b.maxOwned > 0 && (owned[b.id] || 0) >= b.maxOwned) return false; // same limit as a player (Guard Tower 1, Cannon 4, Wall 150 ...)
      if (b.needTownHall > botThLvl || b.needGuildHall > botGhLvl) return false; // same Town Hall / Guild Hall requirement as a player
      owned[b.id] = (owned[b.id] || 0) + 1;
      var n = sizeOf(b.id);
      for (var dx = 0; dx < n; dx++)
        for (var dy = 0; dy < n; dy++)
          taken[(x + dx) + ',' + (y + dy)] = true;
      var item = { id: b.id, x: x, y: y };
      var lv = botLevel(b, botThLvl);
      if (lv > 1) item.lvl = lv;
      list.push(item);
      return true;
    }
    var cx = Math.floor(SIZE / 2), cy = Math.floor(SIZE / 2);
    function putNear(b, minR, maxR, tries) {
      if (!b) return;
      for (var i = 0; i < (tries || 60); i++) {
        var ang = Math.random() * Math.PI * 2;
        var rad = minR + Math.random() * (maxR - minR);
        var x = Math.round(cx + Math.cos(ang) * rad - sizeOf(b.id) / 2);
        var y = Math.round(cy + Math.sin(ang) * rad - sizeOf(b.id) / 2);
        if (put(b, x, y)) return;
      }
    }

    // Center Town Hall with slight random offset
    var thX = cx - 2 + Math.floor(Math.random() * 3);
    var thY = cy - 2 + Math.floor(Math.random() * 3);
    if (put(th, thX, thY) && botThLvl > 1) list[list.length - 1].lvl = botThLvl; // Town Hall hp and damage come from its upgrade entries in game-config.js

    /* Place one building in a given quarter of the base (0..3), so defences cover every side instead of clumping. */
    function putQuarter(b, quarter, minR, maxR, tries) {
      if (!b) return;
      for (var i = 0; i < (tries || 60); i++) {
        var ang = (quarter + Math.random()) * Math.PI / 2;
        var rad = minR + Math.random() * (maxR - minR);
        var x = Math.round(cx + Math.cos(ang) * rad - sizeOf(b.id) / 2);
        var y = Math.round(cy + Math.sin(ang) * rad - sizeOf(b.id) / 2);
        if (put(b, x, y)) return;
      }
      putNear(b, minR, maxR + 2, tries); // that quarter is full: put it anywhere nearby
    }
    var spin = Math.floor(Math.random() * 4); // which quarter gets the first defence changes every base

    // Scale defenses & buildings by rank tier (1..10)
    var numCannons = tier <= 2 ? 2 : tier <= 5 ? 3 : 4;
    var numTowers = tier <= 2 ? 2 : tier <= 6 ? 3 : 4;
    var numLodges = tier <= 1 ? 1 : tier <= 5 ? 2 : 3;
    var numFarms = tier <= 2 ? 2 : 3;
    var numHouses = plan.houses;
    var numBonfires = plan.bonfires; // camps where the bot's troops gather
    var numBanks = tier <= 2 ? 0 : tier <= 5 ? 1 : 2;
    var defenders = [];
    if (tier >= 3 && guildHall) {
      putNear(guildHall, 4, 9, 80);
      var hall = list.filter(function (b) { return b.id === guildHall.id; })[0];
      if (hall) defenders = botArmy(tier, statAt(hall.id, hall.lvl || 1, 'troopCapacity') || 10)
        .map(function (unit) { return { unit: unit, lv: plan.troopLevel }; });
    }

    for (var c = 0; c < numCannons; c++) putQuarter(cannon, spin + c, 4, 7, 80);
    var numMortars = tier <= 3 ? 0 : tier <= 7 ? 1 : 2; // long-range splash defences from rank 4
    for (var mo = 0; mo < numMortars; mo++) putQuarter(mortar, spin + 1 + mo * 2, 5, 8, 80);
    var numArcherTowers = tier <= 2 ? 1 : 2; // the most a player can own
    for (var at = 0; at < numArcherTowers; at++) putQuarter(archerTower, spin + 2 + at * 2, 4, 8, 80);
    for (var tw = 0; tw < numTowers; tw++) putQuarter(tower, spin + 2 + tw, 5, 9, 80);
    for (var ld = 0; ld < numLodges; ld++) putQuarter(lodge, spin + 3 + ld, 5, 9, 80);
    putNear(rax, 6, 11, 80);
    for (var fm = 0; fm < numFarms; fm++) putNear(farm, 7, 10, 80);
    for (var bk = 0; bk < numBanks; bk++) putNear(bank, 5, 10, 80);
    for (var hs = 0; hs < numHouses; hs++) putNear(house, 7, 10, 80);
    for (var bf = 0; bf < numBonfires; bf++) putNear(bonfire, 5, 9, 80); // inside the wall ring, between the defences

    // Wall ring around the core (denser at higher ranks)
    if (wall) {
      var rMin = cx - 7 + Math.floor(Math.random() * 2);
      var rMax = cx + 6 + Math.floor(Math.random() * 2);
      var gapChance = Math.max(0, 0.30 - tier * 0.04); // Rank 1 has ~26% gaps, Rank 8-10 has solid walls
      var rings = tier >= 5 ? 2 : 1; // a second outer ring from rank 5
      for (var ring = 0; ring < rings; ring++) {
        var a = rMin - ring, z = rMax + ring;
        for (var i = a; i <= z; i++) {
          [[i, a], [i, z], [a, i], [z, i]].forEach(function (p) {
            if (Math.random() >= gapChance) put(wall, p[0], p[1]);
          });
        }
      }
    }

    // Bot trophies within the player's current rank bracket
    var minT = myRank.min;
    var maxT = tier < 10 ? RANKS[tier].min - 1 : 10999;
    var botTrophies = minT + Math.floor(Math.random() * Math.max(1, maxT - minT + 1));
    var botName = BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)];
    var botGold = 1500 + tier * 900 + Math.floor(Math.random() * 600);
    var botGrains = 400 + tier * 350 + Math.floor(Math.random() * 300);

    return {
      name: botName,
      bot: true,
      trophies: botTrophies,
      stash: { gold: botGold, grains: botGrains },
      hpMul: 1 + tier * 0.06, // bot buildings are tougher and hit harder at higher ranks (x1.06 at rank 1, x1.6 at rank 10)
      placed: list,
      guild: defenders
    };
  }

  /* The defender's gold and grains as sent by find_opponent (null when unknown, e.g. practice bases). */
  function stashOf(row) {
    var g = Number(row && row.gold), r = Number(row && row.grains);
    if (!isFinite(g) || !isFinite(r) || row.gold == null || row.grains == null) return null;
    return { gold: Math.max(0, Math.floor(g)), grains: Math.max(0, Math.floor(r)) };
  }
  /* What an attacker takes at a given destruction percentage: BATTLE_LOOT_SHARE of the stash, scaled by it. */
  function lootFor(stash, pct) {
    var k = BATTLE_LOOT_SHARE * clamp(pct, 0, 100) / 100;
    return { gold: Math.floor(stash.gold * k), grains: Math.floor(stash.grains * k) };
  }

  function showFound(text, canAttack) {
    el('battleFoundText').textContent = text;
    el('battleAttack').disabled = !canAttack;
    el('battleNext').disabled = false;
    foundEl.classList.toggle('searching', !canAttack);
    foundEl.classList.toggle('found', !!canAttack);
  }

  function searchWithClouds() {
    if (battleStarting) return;
    if (battle && battle.started) return;
    if (!Object.keys(trayCounts()).length) { toast('Train some troops first. You need units to attack.'); return; }
    window.Sfx.unlock();
    var nextBaseBtn = el('battleNextBase');
    if (nextBaseBtn) nextBaseBtn.disabled = true;

    // Roll bot chance before querying Supabase so we save an RPC call when spawning a random bot base.
    var rollBot = !(window.Game && window.Game.findOpponent) || Math.random() < 0.3;
    var ask = (rollBot ? Promise.resolve(null) : window.Game.findOpponent()).catch(function () { return null; });
    var minCloudMs = reduceMotion ? 0 : 680;
    var cloudWait = new Promise(function (resolve) { setTimeout(resolve, minCloudMs); });

    battleStarting = true;
    if (!reduceMotion) {
      wipeEl.hidden = false;
      void wipeEl.offsetWidth;
      wipeEl.classList.add('in');
    }

    Promise.all([ask, cloudWait]).then(function (res) {
      var row = res[0];
      var myRank = rankFor(trophies);
      var base = row ? cleanBase(row.placed) : [];
      var oppTrophies = row && typeof row.trophies === 'number' ? Math.max(0, Math.floor(row.trophies)) : -1;
      var sameRankPlayer = base.length && oppTrophies >= 0 && rankFor(oppTrophies).index === myRank.index;
      var opp = sameRankPlayer ? { defenderId: row.user_id || null, name: row.username || 'Player', bot: false, trophies: oppTrophies, placed: base, stash: stashOf(row) } : makeBot();
      /* A real player's Guild Hall may hold donated troops that come out to defend. */
      var askGuild = !opp.bot && opp.defenderId && window.GuildTroops && window.GuildTroops.defendersOf
        ? window.GuildTroops.defendersOf(opp.defenderId) : Promise.resolve(opp.bot ? opp.guild || [] : []);
      return askGuild.then(function (list) {
        opp.guild = list;
        startBattle(opp);
        if (reduceMotion) {
          battleStarting = false;
        } else {
          setTimeout(function () {
            wipeEl.classList.remove('in');
            setTimeout(function () { wipeEl.hidden = true; battleStarting = false; }, 700);
          }, 340);
        }
      });
    });
  }

  function searchOpponent() {
    if (window.Tutorial && window.Tutorial.isActive()) return;
    if (battle) return;
    searchWithClouds();
  }

  battleBtn.addEventListener('click', searchOpponent);
  el('battleNext').addEventListener('click', searchOpponent);
  el('battleNextBase').addEventListener('click', function () {
    if (battle && !battle.started) searchWithClouds();
  });
  function closeFound() { foundEl.hidden = true; foundOpp = null; }
  el('battleCancel').addEventListener('click', closeFound);
  foundEl.addEventListener('pointerdown', function (e) { if (e.target === foundEl) closeFound(); });

  /* Cover the screen with clouds, swap in the enemy base underneath, then let the clouds part. */
  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var wipeEl = el('cloudWipe'), battleStarting = false;
  /* Clouds close over the screen, `swap` changes the scene behind them, then they part again.
     Asking again while they are moving does nothing. */
  function throughClouds(swap) {
    if (battleStarting) return;
    battleStarting = true;
    if (reduceMotion) { swap(); battleStarting = false; return; }
    wipeEl.hidden = false;
    void wipeEl.offsetWidth; // settle the off-screen start position before sliding in
    wipeEl.classList.add('in');
    setTimeout(function () {
      swap();
      setTimeout(function () {
        wipeEl.classList.remove('in');
        setTimeout(function () { wipeEl.hidden = true; battleStarting = false; }, 700);
      }, 340);
    }, 680);
  }

  function startBattleWithClouds(opp) { throughClouds(function () { startBattle(opp); }); }
  el('battleAttack').addEventListener('click', function () { window.Sfx.unlock(); if (foundOpp) startBattleWithClouds(foundOpp); });

  /* ----- the fight ----- */

  function startBattle(opp) {
    if (window.Sfx && window.Sfx.setBuilding) window.Sfx.setBuilding(false);
    closeFound();
    closeShop(); closeMarket(); closeTreeConfirm();
    cancelPlacement(true);
    setEditing(false);
    selectBuilding(null);
    var oppTrophies = typeof opp.trophies === 'number' ? opp.trophies : trophies;
    var oppRank = rankFor(oppTrophies);
    battle = {
      defenderId: opp.defenderId || null, name: opp.name, bot: opp.bot, oppTrophies: oppTrophies, oppRank: oppRank.index, stash: opp.stash || null,
      oppPlaced: opp.placed.map(function (b) { var o = { id: b.id, x: b.x, y: b.y, lvl: b.lvl || 1 }; if (b.upgrading) { o.upgrading = 1; o.upEnd = b.upEnd || 0; } return o; }),
      events: [], startWall: 0, raidId: Math.random().toString(36).slice(2, 10),
      spectate: false, live: false, started: false, endsAt: 0, over: false,
      blds: opp.placed.map(function (b) {
        var mul = opp.bot && opp.hpMul ? opp.hpMul : 1; // only bot bases are boosted
        var max = Math.round(maxHp(b.id, b.lvl) * mul);
        return { id: b.id, x: b.x, y: b.y, lvl: b.lvl || 1, hp: max, max: max, dps: damageOf(b.id, b.lvl) * mul, fxT: 0,
          upgrading: !!b.upgrading, upgradeEnd: b.upEnd || 0, // an upgrading building is out of action: it does not shoot
          cannon: isCannon(b.id), mortar: isMortar(b.id), archer: isArcherTower(b.id), wall: isWall(b.id), dir: 0, aim: null, shotAt: 0, fired: true };
      }),
      units: [], fx: [], shells: [], used: 0, sel: null
    };
    /* Walls do not count towards the destruction score (as in Clash of Clans). */
    battle.totalHp = battle.blds.reduce(function (n, b) { return n + (b.wall ? 0 : b.max); }, 0);
    battle.deploy = deployBounds();      // red line around the base (drawn on the grass)
    battle.zone = deployZone(battle.deploy); // where troops may be dropped: outside the red line
    setupGuild(opp.guild);               // donated troops waiting in the defender's Guild Hall
    document.body.classList.add('battle');
    window.Music.play('attack');
    hudEl.hidden = false; trayEl.hidden = false;
    var vsEl = el('battleVs');
    vsEl.textContent = 'vs ' + opp.name + ' ';
    vsEl.insertAdjacentHTML('beforeend', '<span class="rank-inline">' + rankIconHTML(oppRank.index) + '</span>');
    el('battleTimer').textContent = '5:00';
    el('battleTimer').classList.remove('low', 'spectate', 'replay');
    el('battleTimer').classList.add('scout');
    updateSpectatorCount(0);
    el('battleEnd').textContent = 'Return home';
    el('battleNextBase').hidden = false;
    el('battleNextBase').disabled = false;
    updateScore(); // clear the previous battle's score
    octx.clearRect(0, 0, W, H);
    renderTray();
    drawBuildings();
    var up = opp.stash ? lootFor(opp.stash, 100) : null;
    var lootEl = el('battleLoot');
    if (lootEl) {
      if (up) {
        lootEl.innerHTML = '<div class="res gold-res" title="Available gold">' + coinHTML() + '<span>' + up.gold.toLocaleString() + '</span></div>' +
          '<div class="res grains" title="Available grains">' + grainHTML() + '<span>' + up.grains.toLocaleString() + '</span></div>';
        lootEl.hidden = false;
      } else {
        lootEl.hidden = true;
      }
    }
    toast('Scouting ' + opp.name + ' (' + oppRank.name + ') \u2014 Deploy a troop to start!');
  }

  function renderTray() {
    if (!battle) return;
    var c = trayCounts(), types = Object.keys(c);
    trayEl.innerHTML = '';
    if (!types.length) { trayEl.textContent = 'No troops left to deploy'; return; }
    if (!c[battle.sel]) battle.sel = types[0];
    types.forEach(function (t) {
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'unit-card' + (t === battle.sel ? ' on' : '');
      var cv = document.createElement('canvas');
      cv.width = cv.height = 44;
      var label = document.createElement('span');
      if (t === 'guild') {
        drawBanner(cv.getContext('2d'), 16, 42, 0.75);
        var g = guildReady();
        label.textContent = 'Guild Hall x' + c[t];
        card.title = Object.keys(g).map(function (u) { return (army.def(u) ? army.def(u).name : u) + ' x' + g[u]; }).join(', ');
        card.classList.add('guild-banner-card');
      } else {
        var img = army.sprite(t);
        if (img && img.naturalWidth) {
          var f = img.naturalWidth / 8, cx = cv.getContext('2d');
          cx.imageSmoothingEnabled = false;
          cx.drawImage(img, 0, 0, f, f, 0, 0, 44, 44);
        }
        army.drawIcon(cv, t);
        label.textContent = (army.def(t) ? army.def(t).name : t) + (unitLevel(t) > 1 ? ' Lv' + unitLevel(t) : '') + ' x' + c[t];
      }
      card.appendChild(cv); card.appendChild(label);
      card.addEventListener('click', function () { battle.sel = t; renderTray(); });
      if (t !== 'guild' && army.def(t)) card.holdTip = function () { showUnitTip(card, army.def(t), true); };
      trayEl.appendChild(card);
    });
  }

  function spawnBattleUnit(type, x, y, level) {
    if (!battle || !army.def(type)) return;
    var st = unitStats(type, level);
    battle.units.push({ type: type, x: x, y: y, dir: 0, path: null, t: 0, hp: st.hp, max: st.hp,
      hit: st.hit, every: st.every, range: st.range, speed: st.speed, target: null, moving: false, fxT: 0,
      lv: level == null ? unitLevel(type) : level });
    battle.used++;
  }

  /* Deploy the selected unit on a free tile. The unit is removed from your army for good. */
  function deploy(tile) {
    if (!battle || battle.over || battle.spectate || !tile) return;
    var c = trayCounts();
    if (!c[battle.sel]) { renderTray(); c = trayCounts(); if (!c[battle.sel]) return; }
    if (battleGrid()[tile.x + ',' + tile.y]) { toast('Deploy on open ground, not on a building'); return; }
    if (battle.zone && !battle.zone[tile.x + ',' + tile.y]) { toast('You cannot deploy troops inside the red area.'); return; }
    var spawned = []; // [{type, x, y}] dropped by this tap
    if (battle.sel === 'guild') {
      /* The Guild Hall banner: every donated troop pops out around the spot where it is planted. */
      var g = guildReady(), i = 0;
      Object.keys(g).forEach(function (t) {
        for (var k = 0; k < g[t]; k++) {
          if (!window.GuildTroops.use(t)) continue;
          var ang = i * 2.4, r = i ? 0.25 + 0.2 * Math.sqrt(i) : 0;
          spawned.push({ type: t, x: tile.x + Math.cos(ang) * r, y: tile.y + Math.sin(ang) * r, lv: 1 });
          i++;
        }
      });
      if (!spawned.length) return;
      battle.banner = { x: tile.x, y: tile.y, t: Date.now() };
      toast('Guild Hall troops deployed!');
    } else {
      if (!army.take(battle.sel)) return;
      spawned.push({ type: battle.sel, x: tile.x, y: tile.y, lv: unitLevel(battle.sel) });
    }
    updatePop();
    spawned.forEach(function (s) { spawnBattleUnit(s.type, s.x, s.y, s.lv); });
    if (!battle.started) {
      battle.started = true;
      battle.startWall = Date.now();
      battle.endsAt = battle.startWall + BATTLE_MS;
      el('battleTimer').classList.remove('scout');
      el('battleEnd').textContent = 'End battle';
      el('battleNextBase').hidden = true;
      if (!battle.bot && battle.defenderId && window.Game && window.Game.emitRaid) {
        window.Game.emitRaid(battle.defenderId, {
          kind: 'start',
          raidId: battle.raidId,
          attackerName: (window.Game.myName && window.Game.myName()) || hudNameEl.textContent || 'Player',
          attackerTrophies: trophies,
          endsAt: battle.endsAt,
          placed: battle.oppPlaced,
          guild: battle.guild ? battle.guild.queue.map(function (t) { return { unit: t.unit }; }) : []
        });
      }
    }
    var live = !battle.bot && battle.defenderId && window.Game && window.Game.emitRaid;
    if (battle.banner && battle.sel === 'guild' && live) {
      window.Game.emitRaid(battle.defenderId, { kind: 'banner', raidId: battle.raidId, x: tile.x, y: tile.y });
    }
    spawned.forEach(function (s) {
      var ev = { type: s.type, x: s.x, y: s.y, lv: s.lv, ms: Math.max(0, Date.now() - battle.startWall) };
      battle.events.push(ev);
      if (live) {
        window.Game.emitRaid(battle.defenderId, {
          kind: 'deploy',
          raidId: battle.raidId,
          type: s.type,
          lv: s.lv,
          x: s.x,
          y: s.y,
          ms: ev.ms
        });
      }
    });
    save(); updateShop();
    renderTray();
  }

  function destroyedPct() {
    var left = battle.blds.reduce(function (n, b) { return n + (b.wall ? 0 : Math.max(0, b.hp)); }, 0);
    return Math.round((1 - left / (battle.totalHp || 1)) * 100);
  }

  /* ----- Guild Hall defenders: donated troops wait inside and come out when attackers get close ----- */

  var GUILD_ALERT = 6;        // tiles from the Guild Hall centre at which its troops come out
  var GUILD_RELEASE_MS = 350; // one troop leaves the hall this often
  var GUILD_REPATH_MS = 500;  // defenders chase moving targets, so they plan their route again this often

  /* list: [{id, unit}] from the defender's Guild Hall (ids are missing when spectating). */
  function setupGuild(list) {
    battle.guild = null;
    var hall = battle.blds.filter(function (b) { return isGuildHall(b.id); })[0];
    var queue = (Array.isArray(list) ? list : []).filter(function (t) { return t && army.def(t.unit); });
    if (!hall || !queue.length) return;
    battle.guild = { hall: hall, queue: queue.slice(0, statAt(hall.id, hall.lvl, 'troopCapacity') || 10), units: [], out: false, nextAt: 0 };
  }

  function guildUnits() { return battle.guild ? battle.guild.units : []; }

  /* Nearest living unit of `list` within `reach` tiles of `u`, or null. */
  function nearestFoe(u, list, reach) {
    var best = null, bd = reach;
    list.forEach(function (f) {
      if (f.hp <= 0) return;
      var d = Math.hypot(f.x - u.x, f.y - u.y);
      if (d <= bd) { bd = d; best = f; }
    });
    return best;
  }

  /* Ranged attack effect: the Archer shoots an arrow, Mage/Witch their projectile sheet, others keep the beam.
     Mage/Witch play their cast sound here, only when a projectile actually launches. */
  function shotFx(type, ax, ay, bx, by, now, color) {
    var shot = { a: { x: ax, y: ay, h: 30 }, b: { x: bx, y: by, h: 30 }, t: now, c: color || (type === 'sagebloom' ? '#8dff9a' : '#9fe0ff') };
    if (type === 'arcer') { shot.k = 'arrow'; shot.life = 230; }
    else if (SHOTS[type]) {
      shot.k = SHOTS[type].k;
      shot.life = SHOTS[type].life;
      shot.seed = Math.floor(Math.random() * SHOT_COUNT);
      window.Sfx.play(type);
    }
    return shot;
  }

  /* True on the frame a troop attacks. The attack animation plays once, then it waits. */
  function readyShot(u, now) {
    var ready = now - (u.shotAt || 0) >= u.every * 1000;
    if (ready) { u.shotAt = now; u.t = 0; if (!SHOTS[u.type]) window.Sfx.play(u.type); } // Mage/Witch sound with the projectile
    u.attacking = u.t < army.attackPeriod(u.type);
    return ready;
  }

  /* One troop fighting another troop (attackers vs Guild Hall defenders, both ways). */
  function hitUnit(a, foe, dt, now) {
    a.path = null; a.moving = false;
    var fire = readyShot(a, now);
    var dx = foe.x - a.x, dy = foe.y - a.y;
    if (dx || dy) a.dir = (Math.round(Math.atan2((dx - dy) * 2, dx + dy) / (Math.PI / 4)) + 8) % 8;
    if (fire) foe.hp -= a.hit;
    if (foe.hp <= 0) { foe.hp = 0; if (!foe.diedAt) foe.diedAt = now; }
    if (a.range > 2) {
      if (fire) {
        battle.fx.push(shotFx(a.type, a.x, a.y, foe.x, foe.y, now, a.guild ? '#ffd36a' : '#9fe0ff'));
      }
    } else if (fire) {
      battle.fx.push({ k: 'spark', b: { x: foe.x, y: foe.y, h: 36 }, t: now });
    }
  }

  /* A free tile right next to a building (spiralling outwards if it is boxed in). */
  function tileNextTo(bld, g) {
    var n = sizeOf(bld.id), x1 = bld.x + n - 1, y1 = bld.y + n - 1;
    for (var r = 1; r < 8; r++) {
      var opts = [];
      for (var x = bld.x - r; x <= x1 + r; x++) {
        for (var y = bld.y - r; y <= y1 + r; y++) {
          if (x < 0 || y < 0 || x >= SIZE || y >= SIZE || g[x + ',' + y]) continue;
          if (Math.max(bld.x - x, x - x1, bld.y - y, y - y1) === r) opts.push({ x: x, y: y });
        }
      }
      if (opts.length) return opts[Math.floor(Math.random() * opts.length)];
    }
    return { x: bld.x, y: bld.y };
  }

  function guildStep(dt, g, now) {
    var gd = battle.guild;
    if (!gd) return;
    var attackers = battle.units.filter(function (u) { return u.hp > 0; });
    var hall = gd.hall, cx = hall.x + midOf(hall), cy = hall.y + midOf(hall);

    /* The hall opens when an attacker comes close, or when it is destroyed. */
    if (!gd.out && (hall.hp <= 0 || attackers.some(function (u) { return Math.hypot(u.x - cx, u.y - cy) <= GUILD_ALERT; }))) {
      gd.out = true;
      gd.nextAt = now;
      toast(battle.spectate ? 'Your Guild Hall troops are coming out to defend!' : 'Guild Hall troops are coming out to defend!');
    }
    if (gd.out && gd.queue.length && now >= gd.nextAt) {
      var t = gd.queue.shift(), st = unitStats(t.unit, t.lv || 1), at = tileNextTo(hall, g); // donated guild troops use base stats; bot defenders have a level
      gd.units.push({ guild: true, id: t.id || null, type: t.unit, x: at.x, y: at.y, dir: 0, path: null, pathAt: 0, t: 0,
        hp: st.hp, max: st.hp, hit: st.hit, every: st.every, range: st.range, speed: st.speed, moving: false, attacking: false, fxT: 0 });
      gd.nextAt = now + GUILD_RELEASE_MS;
    }

    gd.units.forEach(function (d) {
      if (d.hp <= 0) return;
      d.t += dt;
      var foe = nearestFoe(d, attackers, 1e9);
      if (!foe) { d.moving = false; d.attacking = false; d.path = null; return; } // nobody left to fight: stand guard
      if (Math.hypot(foe.x - d.x, foe.y - d.y) <= d.range + 0.05) { hitUnit(d, foe, dt, now); return; }

      if (d.foe !== foe || !d.path || now - d.pathAt > GUILD_REPATH_MS) {
        d.foe = foe; d.pathAt = now;
        d.path = bfs(g, { x: Math.round(d.x), y: Math.round(d.y) }, function (x, y) { return Math.hypot(x - foe.x, y - foe.y) <= d.range; }) || [];
      }
      var left = d.speed * dt;
      d.attacking = false; d.moving = true;
      while (left > 0 && d.path.length) {
        var n = d.path[0], dx = n.x - d.x, dy = n.y - d.y, dist = Math.hypot(dx, dy);
        if (dist > 0) d.dir = (Math.round(Math.atan2((dx - dy) * 2, dx + dy) / (Math.PI / 4)) + 8) % 8;
        if (dist <= left) { d.x = n.x; d.y = n.y; d.path.shift(); left -= dist; }
        else { d.x += dx / dist * left; d.y += dy / dist * left; left = 0; }
      }
      if (left > 0) { // no route (or already at its end): close in on a straight line
        var sx = foe.x - d.x, sy = foe.y - d.y, sd = Math.hypot(sx, sy), step = Math.min(left, Math.max(0, sd - d.range * 0.9));
        if (sd > 0 && step > 0) {
          d.dir = (Math.round(Math.atan2((sx - sy) * 2, sx + sy) / (Math.PI / 4)) + 8) % 8;
          d.x += sx / sd * step; d.y += sy / sd * step;
        }
      }
    });
  }

  /* Sagebloom's skill. Every heal.everySeconds she restores heal.percent of MAX hp to every wounded ally inside the
     heal.tiles x heal.tiles square around her (7x7 = 3.5 tiles each way), not herself. Numbers: game-config.js > troops > Sagebloom.
     The timer only starts once someone was actually healed, so the first wounded ally is healed straight away. */
  var HEAL_DEFAULT = { percent: 10, everySeconds: 5, tiles: 7 };
  function healStep(list, now) {
    list.forEach(function (h) {
      if (h.hp <= 0) return;
      var d = army.def(h.type), cfg = d && d.heal;
      if (!cfg && h.type !== 'sagebloom') return;
      cfg = cfg || HEAL_DEFAULT;
      if (now - (h.healAt || 0) < cfg.everySeconds * 1000) return;
      var half = cfg.tiles / 2, healed = [];
      list.forEach(function (a) {
        if (a === h || a.hp <= 0 || a.hp >= a.max) return;
        if (Math.abs(a.x - h.x) > half || Math.abs(a.y - h.y) > half) return;
        a.hp = Math.min(a.max, a.hp + a.max * cfg.percent / 100);
        healed.push(a);
      });
      if (!healed.length) return;
      h.healAt = now;
      window.Sfx.play('heal');
      battle.fx.push({ k: 'heal', a: { x: h.x, y: h.y }, half: half, t: now, life: 900 });
      healed.forEach(function (a) { battle.fx.push({ k: 'healup', b: { x: a.x, y: a.y }, t: now, life: 900 }); });
    });
  }

  /* Sheet row that faces from the cannon towards a unit, judged by where the unit is on screen. */
  function cannonDir(c, u) {
    var dx = u.x - (c.x + midOf(c)), dy = u.y - (c.y + midOf(c));
    var right = dx - dy >= 0, down = dx + dy >= 0;
    return down ? (right ? 0 : 1) : (right ? 2 : 3);
  }

  /* Keep one target until it dies or leaves range, turn towards it, light the fuse, then fire. */
  function cannonStep(d, units, now) {
    var inRange = function (u) { return u.hp > 0 && Math.hypot(u.x - (d.x + midOf(d)), u.y - (d.y + midOf(d))) <= CANNON_RANGE; };
    if (!d.aim || !inRange(d.aim)) {
      var bd = 1e9;
      d.aim = null;
      units.forEach(function (u) {
        var dist = Math.hypot(u.x - (d.x + midOf(d)), u.y - (d.y + midOf(d)));
        if (inRange(u) && dist < bd) { bd = dist; d.aim = u; }
      });
    }
    if (!d.aim) { d.fired = true; return; } // nothing to shoot: cancel a lit fuse
    d.dir = cannonDir(d, d.aim);
    if (d.fired && now - d.shotAt >= CANNON_RELOAD_MS) { d.shotAt = now; d.fired = false; }
    if (!d.fired && now - d.shotAt >= CANNON_FUSE_MS) {
      d.fired = true;
      battle.shells.push({ from: d, dir: d.dir, to: d.aim, t: now });
      window.Sfx.play('cannon');
    }
  }

  /* Mortar: like the Cannon, but it cannot hit troops in its blind spot and its shell lands where the
     target stood, splashing every attacker near the impact point. */
  function mortarStep(d, units, now) {
    var cx = d.x + midOf(d), cy = d.y + midOf(d);
    var mrange = statAt(d.id, d.lvl, 'range') || MORTAR_RANGE; // game-config.js: Mortar > range
    var inRange = function (u) {
      if (u.hp <= 0) return false;
      var q = Math.hypot(u.x - cx, u.y - cy);
      return q <= mrange && q >= MORTAR_MIN_RANGE;
    };
    if (!d.aim || !inRange(d.aim)) {
      var bd = 1e9;
      d.aim = null;
      units.forEach(function (u) {
        if (!inRange(u)) return;
        var dist = Math.hypot(u.x - cx, u.y - cy);
        if (dist < bd) { bd = dist; d.aim = u; }
      });
    }
    if (!d.aim) { d.fired = true; return; } // nothing in range: put the fuse out
    d.dir = cannonDir(d, d.aim);
    if (d.fired && now - d.shotAt >= MORTAR_RELOAD_MS) { d.shotAt = now; d.fired = false; }
    if (!d.fired && now - d.shotAt >= MORTAR_FUSE_MS) {
      d.fired = true;
      battle.shells.push({ kind: 'mortar', from: d, dir: d.dir, to: { x: d.aim.x, y: d.aim.y }, t: now });
      window.Sfx.play('cannon');
    }
  }

  /* Archer Tower: keeps one target while it is alive and in range, and fires an arrow (the Archer's arrow
     art and sound) every ARCHER_TOWER_RELOAD_MS. */
  function archerTowerStep(d, units, now) {
    var cx = d.x + midOf(d), cy = d.y + midOf(d);
    var inRange = function (u) { return u.hp > 0 && Math.hypot(u.x - cx, u.y - cy) <= ARCHER_TOWER_RANGE; };
    if (!d.aim || !inRange(d.aim)) {
      var bd = 1e9;
      d.aim = null;
      units.forEach(function (u) {
        var dist = Math.hypot(u.x - cx, u.y - cy);
        if (inRange(u) && dist < bd) { bd = dist; d.aim = u; }
      });
    }
    if (!d.aim || now - d.shotAt < ARCHER_TOWER_RELOAD_MS) return;
    d.shotAt = now;
    var u = d.aim;
    battle.fx.push({ k: 'arrow', a: { x: cx, y: cy, h: ARCHER_TOWER_SHOT_H }, b: { x: u.x, y: u.y, h: 30 }, t: now, life: 260 });
    window.Sfx.play('arcer');
    u.hp -= damageOf(d.id, d.lvl); // damage of one arrow, from game-config.js
    if (u.hp <= 0) { u.hp = 0; if (!u.diedAt) u.diedAt = now; }
  }

  /* Cannonballs follow their target and do their damage when they arrive. Mortar shells land where the
     target stood and hit every attacker inside MORTAR_SPLASH. */
  function shellStep(now) {
    battle.shells = battle.shells.filter(function (s) {
      var flight = s.kind === 'mortar' ? MORTAR_FLIGHT_MS : CANNON_FLIGHT_MS;
      if (now - s.t < flight) return true;
      var dmg = damageOf(s.from.id, s.from.lvl); // one shot, from game-config.js
      if (s.kind === 'mortar') {
        var splash = splashOf(s.from.id, s.from.lvl); // game-config.js: Mortar > splashRadius
        battle.units.forEach(function (u) {
          if (u.hp <= 0 || Math.hypot(u.x - s.to.x, u.y - s.to.y) > splash) return;
          u.hp -= dmg;
          if (u.hp <= 0) { u.hp = 0; u.diedAt = now; }
          battle.fx.push({ k: 'spark', b: { x: u.x, y: u.y, h: 30 }, t: now });
        });
        battle.fx.push({ k: 'mortar_boom', b: { x: s.to.x, y: s.to.y }, t: now, life: 620 });
        return false;
      }
      var u = s.to;
      if (u.hp > 0) {
        u.hp -= dmg;
        if (u.hp <= 0) u.diedAt = now;
        battle.fx.push({ k: 'spark', b: { x: u.x, y: u.y, h: 30 }, t: now });
      }
      return false;
    });
  }

  function cannonPose(d) {
    var age = Date.now() - d.shotAt, frame = 0;
    if (!battle.over && d.shotAt) {
      if (age < CANNON_FUSE_MS) frame = d.fired ? 0 : 1;
      else if (d.fired && age < CANNON_FUSE_MS + CANNON_FLASH_MS) frame = 2;
      else if (d.fired && age < CANNON_FUSE_MS + CANNON_FLASH_MS + CANNON_SMOKE_MS) frame = 3;
    }
    return { dir: d.dir, frame: frame };
  }

  function mortarPose(d) {
    var age = Date.now() - d.shotAt, frame = 0;
    if (!battle.over && d.shotAt) {
      if (age < MORTAR_FUSE_MS) frame = d.fired ? 0 : 1;
      else if (d.fired && age < MORTAR_FUSE_MS + MORTAR_FLASH_MS) frame = 2;
      else if (d.fired && age < MORTAR_FUSE_MS + MORTAR_FLASH_MS + MORTAR_SMOKE_MS) frame = 3;
    }
    return { dir: d.dir, frame: frame };
  }

  function drawShells(c) {
    if (battle.over) return;
    var now = Date.now();
    battle.shells.forEach(function (s) {
      if (s.kind === 'mortar') {
        var mk = Math.min(1, (now - s.t) / MORTAR_FLIGHT_MS);
        var mo = spriteOrigin(s.from.x, s.from.y, s.from.id), mm = MORTAR_MUZZLE[s.dir];
        var ms = scaleOf(s.from.id);
        var sax = mo.x + mm[0] * ms, say = mo.y + mm[1] * ms;
        var mp = G.tileCenter(s.to.x, s.to.y), mty = mp.cy - 12;
        var mx = sax + (mp.cx - sax) * mk;
        var my = say + (mty - say) * mk - Math.sin(mk * Math.PI) * MORTAR_ARC;
        // shadow on the ground, growing as the shell comes down
        c.save();
        c.fillStyle = 'rgba(0,0,0,' + (0.08 + 0.22 * mk) + ')';
        c.beginPath();
        c.ellipse(sax + (mp.cx - sax) * mk, mp.cy - 3, 5 + 9 * mk, 2.5 + 4.5 * mk, 0, 0, Math.PI * 2);
        c.fill();
        c.beginPath();
        c.arc(mx, my, 6.5, 0, Math.PI * 2);
        c.fillStyle = '#2b2b30';
        c.fill();
        c.strokeStyle = 'rgba(255,255,255,0.55)';
        c.lineWidth = 1.4;
        c.stroke();
        c.restore();
        return;
      }
      var k = Math.min(1, (now - s.t) / CANNON_FLIGHT_MS);
      var o = spriteOrigin(s.from.x, s.from.y, s.from.id), m = (lvlOf(s.from) >= 2 ? CANNON_MUZZLE_2 : CANNON_MUZZLE)[s.dir];
      var ax = o.x + m[0] * scaleOf(s.from.id), ay = o.y + m[1] * scaleOf(s.from.id);
      var p = G.tileCenter(s.to.x, s.to.y);
      c.fillStyle = '#26262b';
      c.strokeStyle = 'rgba(255,255,255,0.6)';
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(ax + (p.cx - ax) * k, ay + (p.cy - 30 - ay) * k, 6, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    });
  }

  /* Stars, as in Clash of Clans: 1 for 50% destruction, 1 for destroying the Town Hall,
     and always all 3 when every building is destroyed. */
  function starCount() {
    var main = battle.blds.filter(function (b) { return !b.wall; });
    if (main.length && main.every(function (b) { return b.hp <= 0; })) return 3;
    var hall = battle.blds.some(function (b) { return b.hp <= 0 && byId[b.id].townHall; });
    return (destroyedPct() >= 50 ? 1 : 0) + (hall ? 1 : 0);
  }

  function showStars(id, n) {
    var box = el(id);
    box.innerHTML = [0, 1, 2].map(function (i) { return '<i' + (i < n ? ' class="on"' : '') + '>\u2605</i>'; }).join('');
    box.setAttribute('aria-label', n + ' of 3 stars');
  }

  var shownScore = '';
  function updateScore() {
    var pct = destroyedPct(), stars = starCount(), key = pct + '/' + stars;
    if (key === shownScore) return; // runs every frame in battle: only touch the page when it changes
    shownScore = key;
    el('battleDestroy').textContent = pct + '% destroyed';
    showStars('battleStars', stars);
  }

  /* Raise the Witch's skeletons on open tiles around her. Stats come from game-config.js (troops > Witch > summon). */
  function skelCfg(lv) {
    var s = (army.def('witch') || {}).summon || {}, L = (s.levels || [])[(lv || 1) - 1];
    var base = {
      count: s.count || SKEL_COUNT, hp: s.hp || SKEL_HP, attack: s.attack || SKEL_HIT, attackSpeed: s.attackSpeed || SKEL_EVERY,
      riseMs: s.riseSeconds >= 0 ? s.riseSeconds * 1000 : SKEL_RISE_MS, resummonMs: s.resummonSeconds >= 0 ? s.resummonSeconds * 1000 : SKEL_RESUMMON_MS,
      bonus: 1 + UNIT_LEVEL_BONUS * ((lv || 1) - 1)
    };
    if (L) { base.count = L.count; base.hp = L.hp; base.attack = L.attack; base.bonus = 1; } // explicit level entry: no extra bonus
    return base;
  }
  function raiseSkeletons(w, now) {
    var sk = skelCfg(w.lv), g = battleGrid(), mul = sk.bonus, out = [];
    var spd = (army.def('swordsMan') || {}).speed || 2; // as fast as a Swordsman
    for (var i = 0; i < sk.count; i++) {
      var ang = 0.6 + i * (Math.PI * 2 / sk.count), sx = Math.round(w.x + Math.cos(ang) * 1.6), sy = Math.round(w.y + Math.sin(ang) * 1.6);
      if (sx < 0 || sy < 0 || sx >= SIZE || sy >= SIZE || g[sx + ',' + sy]) { sx = w.x + Math.cos(ang) * 0.4; sy = w.y + Math.sin(ang) * 0.4; }
      var hp = Math.round(sk.hp * mul);
      var s = { type: 'skeleton', summoned: true, owner: w, x: sx, y: sy, dir: w.dir, path: null, t: 0, hp: hp, max: hp,
        hit: sk.attack * mul, every: sk.attackSpeed, range: 1.5, speed: spd, target: null, moving: false, fxT: 0,
        born: now, riseMs: sk.riseMs, spawnAt: now + sk.riseMs };
      battle.units.push(s);
      out.push(s);
    }
    window.Sfx.play('witch');
    return out;
  }

  /* Every living Witch whose skeletons are all dead (or who has not summoned yet) raises a new batch of 5. */
  function summonStep(now) {
    battle.units.forEach(function (w) {
      if (w.type !== 'witch' || w.hp <= 0) return;
      var minions = w.minions || (w.minions = []);
      if (minions.some(function (m) { return m.hp > 0; })) { w.resummonAt = 0; return; }
      if (!w.resummonAt) w.resummonAt = now + (minions.length ? skelCfg(w.lv).resummonMs : 0); // the first batch comes out at once
      if (now < w.resummonAt) return;
      w.resummonAt = 0;
      w.minions = raiseSkeletons(w, now);
    });
  }

  function battleStep(dt) {
    var b = battle, now = Date.now();
    if (!b || b.over) return;
    if (b.spectate && !b.live && b.replayQueue && b.replayQueue.length) {
      var elapsed = now - b.replayStart;
      while (b.replayQueue.length && (b.replayQueue[0].ms || 0) <= elapsed) {
        var ev = b.replayQueue.shift();
        spawnBattleUnit(ev.type, ev.x, ev.y, ev.lv);
      }
    }
    if (b.started && now >= b.endsAt) { endBattle("Time's up!"); return; }
    var alive = b.blds.filter(function (x) { return x.hp > 0; });
    var targets = alive.filter(function (x) { return !x.wall; }); // troops only choose real buildings; walls are broken when they block the way
    if (!targets.length) { endBattle('Base destroyed!'); return; }
    var liveUnits = b.units.filter(function (u) { return u.hp > 0; });
    var canEndNoUnits = !b.spectate ? !Object.keys(trayCounts()).length : (!b.live && (!b.replayQueue || !b.replayQueue.length));
    if (b.units.length && !liveUnits.length && canEndNoUnits) { endBattle('All troops were defeated.'); return; }
    var g = battleGrid();
    summonStep(now); // Witch skill: new skeletons join the fight from the next frame

    liveUnits.forEach(function (u) {
      if (u.spawnAt && now < u.spawnAt) { u.moving = false; u.attacking = false; return; } // a skeleton still rising out of the ground
      /* A Guild Hall defender within reach is fought before any building. */
      var foe = nearestFoe(u, guildUnits(), u.range + 0.6);
      if (foe) { u.t += dt; u.target = null; hitUnit(u, foe, dt, now); return; }
      if (!u.goal || u.goal.hp <= 0) { // the building this unit wants to destroy
        var best = null, bd = 1e9;
        targets.forEach(function (t) { var d = footDist(u.x, u.y, t); if (d < bd) { bd = d; best = t; } });
        u.goal = best; u.target = null; u.path = null;
      }
      if (u.target && u.target.hp <= 0) { u.target = null; u.path = null; } // a wall just fell: plan again
      if (!u.target) { u.target = u.goal; u.path = null; }
      var t = u.target;
      if (!t) return;
      u.t += dt;
      if (footDist(u.x, u.y, t) <= u.range + 0.05) {
        u.path = []; u.moving = false;
        var fire = readyShot(u, now);
        if (fire) t.hitT = now; // the building shakes when it is hit
        if (u.range <= 2 && fire) { b.fx.push({ k: 'spark', b: { x: t.x + midOf(t), y: t.y + midOf(t), h: 36 }, t: now }); }
        u.dir = (Math.round(Math.atan2(((t.x + midOf(t) - u.x) - (t.y + midOf(t) - u.y)) * 2, (t.x + midOf(t) - u.x) + (t.y + midOf(t) - u.y)) / (Math.PI / 4)) + 8) % 8;
        var wasAlive = t.hp > 0;
        if (fire) t.hp -= u.hit;
        if (t.hp <= 0) t.hp = 0;
        if (wasAlive && t.hp <= 0) window.Sfx.play('building_destruction'); // once, when this building falls
        if (u.range > 2 && fire) {
          b.fx.push(shotFx(u.type, u.x, u.y, t.x + midOf(t), t.y + midOf(t), now));
        }
        return;
      }
      if (!u.path) {
        var from = { x: Math.round(u.x), y: Math.round(u.y) };
        var near = function (goal) { return function (x, y) { return footDist(x, y, goal) <= u.range; }; };
        var route = bfs(g, from, near(t));
        if (!route && !t.wall) {
          /* Walled in: take the route that ignores walls and attack the first wall on it. */
          var open = bfs(battleGrid(true), from, near(t)), gate = null;
          for (var wi = 0; open && wi < open.length && !gate; wi++) gate = wallBuildingAt(open[wi].x, open[wi].y);
          if (gate) { u.target = t = gate; route = bfs(g, from, near(gate)); }
        }
        /* Between two tiles the rounded tile can already be in reach while the troop itself is not: step onto it,
           or it would get an empty route every frame and stand there for the rest of the battle. */
        if (route && !route.length) route = [from];
        u.path = route || [{ x: t.x + 1, y: t.y + 1 }]; // last resort: a real tile inside the footprint
      }
      var left = u.speed * dt;
      u.attacking = false;
      u.moving = u.path.length > 0;
      if (!u.path.length) u.path = null;
      while (left > 0 && u.path && u.path.length) {
        var n = u.path[0], dx = n.x - u.x, dy = n.y - u.y, d = Math.hypot(dx, dy);
        if (d > 0) u.dir = (Math.round(Math.atan2((dx - dy) * 2, dx + dy) / (Math.PI / 4)) + 8) % 8;
        if (d <= left) { u.x = n.x; u.y = n.y; u.path.shift(); left -= d; }
        else { u.x += dx / d * left; u.y += dy / d * left; left = 0; }
      }
    });

    guildStep(dt, g, now);
    healStep(liveUnits, now);                 // Sagebloom healers on the attacking side
    healStep(guildUnits(), now);              // ... and donated / bot ones inside the defender's Guild Hall
    /* Defending buildings shoot the nearest unit in range. */
    alive.forEach(function (d) {
      if (d.upgrading) return; // being upgraded: Cannons, Mortars, towers and halls do not fire until the upgrade is done
      if (d.cannon) { cannonStep(d, liveUnits, now); return; }
      if (d.mortar) { mortarStep(d, liveUnits, now); return; }
      if (d.archer) { archerTowerStep(d, liveUnits, now); return; }
      if (!d.dps) return;
      var best = null, bd = 1e9;
      liveUnits.forEach(function (u) {
        if (u.hp <= 0) return;
        var dist = Math.hypot(u.x - (d.x + midOf(d)), u.y - (d.y + midOf(d)));
        if (dist <= DEFENSE_RANGE && dist < bd) { bd = dist; best = u; }
      });
      if (!best) return;
      best.hp -= d.dps * dt;
      if (best.hp <= 0 && !best.diedAt) best.diedAt = now; // plays the falling-down frame
      if (now - d.fxT > 500) { d.fxT = now; b.fx.push({ a: { x: d.x + midOf(d), y: d.y + midOf(d), h: 70 }, b: { x: best.x, y: best.y, h: 30 }, t: now, c: '#ff9a5a' }); }
    });

    shellStep(now);

    b.fx = b.fx.filter(function (f) { return now - f.t < (f.life || 180); });
    if (b.started) {
      var secs = Math.max(0, Math.ceil((b.endsAt - now) / 1000));
      var clock = Math.floor(secs / 60) + ':' + ('0' + (secs % 60)).slice(-2);
      if (el('battleTimer').textContent !== clock) el('battleTimer').textContent = clock;
      el('battleTimer').classList.toggle('low', secs <= 10);
    }
    updateScore();
  }

  /* Red dashed line on the grass: the attacker may only drop troops on the outside of it. */
  function drawDeployLine(c) {
    var r = battle.deploy;
    if (!r) return;
    var a = G.tileCenter(r.x0, r.y0), b = G.tileCenter(r.x1, r.y0);
    var d = G.tileCenter(r.x1, r.y1), e = G.tileCenter(r.x0, r.y1);
    c.save();
    c.beginPath();
    c.moveTo(a.cx, a.cy - TH / 2);
    c.lineTo(b.cx + TW / 2, b.cy);
    c.lineTo(d.cx, d.cy + TH / 2);
    c.lineTo(e.cx - TW / 2, e.cy);
    c.closePath();
    c.lineJoin = 'round';
    c.strokeStyle = 'rgba(0, 0, 0, 0.4)';
    c.lineWidth = 8;
    c.stroke();
    c.setLineDash([14, 10]);
    c.lineWidth = 4;
    c.strokeStyle = 'rgba(238, 62, 46, 0.95)';
    c.shadowColor = 'rgba(255, 80, 60, 0.85)';
    c.shadowBlur = 10;
    c.stroke();
    c.restore();
  }

  /* ---------- visiting a friend's base (look only) ---------- */

  function drawVisit() {
    ctx.clearRect(0, 0, W, H);
    syncHallArts(visit.blds);
    wallSet = {};
    visit.blds.forEach(function (b) { if (isWall(b.id)) wallSet[b.x + ',' + b.y] = b.lvl || 1; });
    visit.blds.slice().sort(function (a, b) {
      return a.x + midOf(a) + a.y + midOf(a) - (b.x + midOf(b) + b.y + midOf(b)) || a.x - b.x;
    }).forEach(function (b) { drawShadow(ctx, b); drawSprite(ctx, b.id, b.x, b.y, undefined, undefined, b.lvl); });
  }

  function startVisit(name, placedList) {
    if (battle) return;
    throughClouds(function () { showVisit(name, placedList); });
  }

  function showVisit(name, placedList) {
    if (window.Sfx && window.Sfx.setBuilding) window.Sfx.setBuilding(false);
    closeFound(); closeShop(); closeMarket(); closeTreeConfirm();
    cancelPlacement(true);
    setEditing(false);
    selectBuilding(null);
    visit = { name: name, blds: cleanBase(placedList) };
    document.body.classList.add('visiting');
    el('visitName').textContent = 'Visiting ' + name + '\u2019s base';
    el('visitBar').hidden = false;
    octx.clearRect(0, 0, W, H);
    drawBuildings();
  }

  function endVisit() {
    if (visit) throughClouds(leaveVisit);
  }

  function leaveVisit() {
    visit = null;
    document.body.classList.remove('visiting');
    el('visitBar').hidden = true;
    octx.clearRect(0, 0, W, H);
    drawBuildings();
  }
  el('visitHome').addEventListener('click', endVisit);
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && visit) { e.stopImmediatePropagation(); endVisit(); } // do not also close the chat drawer
  }, true);

  function drawBattle() {
    ctx.clearRect(0, 0, W, H);
    drawDeployLine(ctx);
    syncHallArts(battle.blds);
    wallSet = {};
    battle.blds.forEach(function (b) { if (b.wall && b.hp > 0) wallSet[b.x + ',' + b.y] = b.lvl || 1; });
    var list = [];
    battle.blds.forEach(function (b) {
      if (b.hp > 0) list.push({ x: b.x + midOf(b), y: b.y + midOf(b), draw: function (c) {
        var shake = Date.now() - (b.hitT || 0) < 150;
        drawShadow(c, b);
        if (shake) { c.save(); c.translate((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 2); }
        drawSprite(c, b.id, b.x, b.y, 1, b.cannon ? cannonPose(b) : b.mortar ? mortarPose(b) : null, b.lvl);
        if (shake) c.restore();
      } });
    });
    var nowD = Date.now();
    if (battle.banner) { // pops up when planted, then stays for the rest of the battle
      var bn = battle.banner, grow = Math.min(1, (nowD - bn.t) / 250);
      list.push({ x: bn.x, y: bn.y, draw: function (c) {
        var p = G.tileCenter(bn.x, bn.y);
        drawBanner(c, p.cx, p.cy, 0.4 + 0.6 * grow + (grow < 1 ? 0 : 0.08 * Math.max(0, 1 - (nowD - bn.t - 250) / 200)));
      } });
    }
    battle.units.concat(guildUnits()).forEach(function (u) {
      if (u.hp <= 0) { // fallen units lie there for a moment, then fade out
        var age = nowD - (u.diedAt || 0);
        if (!u.diedAt || age > 1600) return;
        list.push({ x: u.x, y: u.y, draw: function (c) { army.drawUnit(c, u.type, u.x, u.y, u.dir, false, u.t, 'dead', Math.max(0, 1 - Math.max(0, age - 800) / 800)); } });
        return;
      }
      list.push({ x: u.x, y: u.y, draw: function (c) {
        var rising = u.spawnAt && nowD < u.spawnAt;
        if (!rising) G.blobShadow(c, u.x, u.y, 24, 14);
        army.drawUnit(c, u.type, u.x, u.y, u.dir, u.moving, rising ? (nowD - u.born) / u.riseMs * 0.9 : u.t, rising ? 'spawn' : u.attacking ? 'attack' : null);
        var p = G.tileCenter(u.x, u.y);
        c.fillStyle = 'rgba(0,0,0,0.7)'; c.fillRect(p.cx - 15, p.cy - 62, 30, 6);
        c.fillStyle = u.guild ? '#ff7a4d' : '#5fd35a'; c.fillRect(p.cx - 14, p.cy - 61, 28 * Math.max(0, u.hp / u.max), 4); // Guild Hall defenders: orange bar
      } });
    });
    list.sort(function (a, b) { return a.x + a.y - (b.x + b.y) || a.x - b.x; });
    list.forEach(function (d) { d.draw(ctx); });
    battle.blds.forEach(function (b) { if (b.hp > 0) drawStatus(ctx, b); });
    drawShells(ctx);
    battle.fx.forEach(function (f) {
      if (f.k === 'heal') { // Sagebloom pulse: a green square that spreads out over the ground to the edge of her 7x7 area
        var age = Math.min(1, (nowD - f.t) / f.life), r = f.half * (0.25 + 0.75 * Math.min(1, age * 2.2));
        var c1 = G.tileCenter(f.a.x - r, f.a.y - r), c2 = G.tileCenter(f.a.x + r, f.a.y - r),
            c3 = G.tileCenter(f.a.x + r, f.a.y + r), c4 = G.tileCenter(f.a.x - r, f.a.y + r);
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - age);
        ctx.beginPath();
        ctx.moveTo(c1.cx, c1.cy); ctx.lineTo(c2.cx, c2.cy); ctx.lineTo(c3.cx, c3.cy); ctx.lineTo(c4.cx, c4.cy); ctx.closePath();
        ctx.fillStyle = 'rgba(120,255,150,0.22)'; ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(190,255,200,0.95)'; ctx.stroke();
        ctx.restore();
        return;
      }
      if (f.k === 'healup') { // a green plus floats up from every ally that was healed
        var hp0 = G.tileCenter(f.b.x, f.b.y), hage = Math.min(1, (nowD - f.t) / f.life), hy = hp0.cy - 48 - hage * 26;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - hage);
        ctx.fillStyle = '#7dff8f'; ctx.strokeStyle = 'rgba(0,70,20,0.9)'; ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.rect(hp0.cx - 3, hy - 9, 6, 18); ctx.rect(hp0.cx - 9, hy - 3, 18, 6);
        ctx.stroke(); ctx.fill();
        ctx.restore();
        return;
      }
      if (f.k === 'spark') { // little impact burst where a melee hit lands
        var sp = G.tileCenter(f.b.x, f.b.y), age = (nowD - f.t) / 180, r = 8 + age * 14;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - age);
        ctx.strokeStyle = '#fff3b0'; ctx.lineWidth = 3;
        ctx.beginPath();
        for (var k = 0; k < 6; k++) {
          var ang = k * Math.PI / 3 + f.t % 7;
          ctx.moveTo(sp.cx + Math.cos(ang) * r * 0.4, sp.cy - f.b.h + Math.sin(ang) * r * 0.4);
          ctx.lineTo(sp.cx + Math.cos(ang) * r, sp.cy - f.b.h + Math.sin(ang) * r);
        }
        ctx.stroke();
        ctx.restore();
        return;
      }
      if (f.k === 'mortar_boom') { // where a Mortar shell lands: flash, dust ring and smoke puffs
        var mb = G.tileCenter(f.b.x, f.b.y), bAge = Math.min(1, (nowD - f.t) / (f.life || 620)), gy = mb.cy - 8;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - bAge);
        ctx.strokeStyle = 'rgba(255,226,176,0.9)';
        ctx.lineWidth = 3 + 4 * (1 - bAge);
        ctx.beginPath();
        ctx.ellipse(mb.cx, gy, 8 + bAge * 62, 4 + bAge * 30, 0, 0, Math.PI * 2);
        ctx.stroke();
        if (bAge < 0.5) {
          var mg = ctx.createRadialGradient(mb.cx, gy - 6, 1, mb.cx, gy - 6, 40);
          mg.addColorStop(0, 'rgba(255,255,220,' + (0.95 * (1 - bAge / 0.5)) + ')');
          mg.addColorStop(0.45, 'rgba(255,180,70,' + (0.65 * (1 - bAge / 0.5)) + ')');
          mg.addColorStop(1, 'rgba(255,120,40,0)');
          ctx.fillStyle = mg;
          ctx.beginPath(); ctx.arc(mb.cx, gy - 6, 40, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = Math.max(0, 0.55 * (1 - bAge));
        ctx.fillStyle = '#d9d2c4';
        for (var mi = 0; mi < 6; mi++) {
          var ma = mi * Math.PI / 3 + 0.35, mr = 8 + bAge * 38;
          ctx.beginPath();
          ctx.arc(mb.cx + Math.cos(ma) * mr, gy - 10 - bAge * (18 + (mi % 3) * 8) + Math.sin(ma) * 8, 7 + bAge * 10, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        return;
      }
      if (f.k === 'arrow') { // Archer projectile: the sprite's head flies from the unit to the building
        var aa = G.tileCenter(f.a.x, f.a.y), at = G.tileCenter(f.b.x, f.b.y);
        var p0 = { x: aa.cx, y: aa.cy - f.a.h }, p1 = { x: at.cx, y: at.cy - f.b.h };
        var k = Math.max(0, Math.min(1, (nowD - f.t) / (f.life || 180)));
        var arc = function (u) { return p0.y + (p1.y - p0.y) * u - Math.sin(u * Math.PI) * 16; };
        var ax = p0.x + (p1.x - p0.x) * k, ay = arc(k);
        var k2 = Math.min(1, k + 0.02);
        var ang = Math.atan2(arc(k2) - ay, (p0.x + (p1.x - p0.x) * k2) - ax) + Math.PI / 2;
        if (ARROW_IMG.naturalWidth) {
          var h = 48, w = h * ARROW_IMG.naturalWidth / ARROW_IMG.naturalHeight;
          ctx.save();
          ctx.translate(ax, ay);
          ctx.rotate(ang);
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(ARROW_IMG, -w / 2, 0, w, h); // head at the tip, tail trailing behind
          ctx.restore();
        }
        return;
      }
      if (f.k === 'witch_projectile' || f.k === 'mage_projectile') { // Mage/Witch projectile sheet
        var shotDef = f.k === 'witch_projectile' ? SHOTS.witch : SHOTS.mage;
        var shotImg = shotDef.img;
        if (!shotImg.naturalWidth) return;
        var s0 = G.tileCenter(f.a.x, f.a.y), s1 = G.tileCenter(f.b.x, f.b.y);
        var q0 = { x: s0.cx, y: s0.cy - f.a.h }, q1 = { x: s1.cx, y: s1.cy - f.b.h };
        var flight = Math.max(0, Math.min(1, (nowD - f.t) / (f.life || shotDef.life)));
        var qx = q0.x + (q1.x - q0.x) * flight, qy = q0.y + (q1.y - q0.y) * flight;
        var frame = ((f.seed || 0) + Math.floor((nowD - f.t) / 40)) % SHOT_COUNT;
        var sx = (frame % SHOT_COLS) * SHOT_FRAME, sy = Math.floor(frame / SHOT_COLS) * SHOT_FRAME;
        var scale = shotDef.size / SHOT_FRAME;
        ctx.save();
        ctx.translate(qx, qy);
        ctx.rotate(Math.atan2(q1.y - q0.y, q1.x - q0.x));
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(shotImg, sx, sy, SHOT_FRAME, SHOT_FRAME, -shotDef.ax * scale, -shotDef.ay * scale, SHOT_FRAME * scale, SHOT_FRAME * scale);
        ctx.restore();
        return;
      }
      var a = G.tileCenter(f.a.x, f.a.y), t = G.tileCenter(f.b.x, f.b.y);
      ctx.strokeStyle = f.c; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(a.cx, a.cy - f.a.h); ctx.lineTo(t.cx, t.cy - f.b.h); ctx.stroke();
    });
  }

  function battleHover(e) {
    octx.clearRect(0, 0, W, H);
    if (!battle || battle.over) return;
    var p = toCanvas(e), tile = G.pickTile(p.x, p.y);
    var seen = viewedBuildingAt(p, battle.blds.filter(function (b) { return b.hp > 0; }));
    if (!tile) { if (seen) drawNameTag(seen); return; }
    var ok = !battleGrid()[tile.x + ',' + tile.y] && (!battle.zone || !!battle.zone[tile.x + ',' + tile.y]);
    var c = G.tileCenter(tile.x, tile.y);
    G.diamondPath(octx, c.cx, c.cy, 1);
    octx.fillStyle = ok ? 'rgba(120,255,120,0.30)' : 'rgba(255,80,70,0.38)';
    octx.fill();
    octx.strokeStyle = ok ? 'rgba(200,255,200,0.9)' : 'rgba(255,170,160,0.9)';
    octx.lineWidth = 2;
    octx.stroke();
    if (seen) drawNameTag(seen); // name and level of the opponent's building
  }

  /* The building under the pointer on someone else's base (friend visit or battle). */
  function viewedBuildingAt(p, blds) {
    return buildingAt(p, blds.slice().sort(function (a, b) { return a.x + a.y - (b.x + b.y) || a.x - b.x; }));
  }

  function visitHover(e) {
    octx.clearRect(0, 0, W, H);
    var b = viewedBuildingAt(toCanvas(e), visit.blds);
    if (b) drawNameTag(b);
  }

  function battleClick(e) {
    var p = toCanvas(e);
    deploy(G.pickTile(p.x, p.y));
    if (e.pointerType === 'touch') battleHover(e); // tapping a building shows its level
  }

  function endBattle(reason) {
    var b = battle;
    if (!b || b.over) return;
    b.over = true;
    octx.clearRect(0, 0, W, H);
    var dead = b.blds.filter(function (x) { return x.hp <= 0 && !x.wall; }); // walls give no loot or XP
    var wallsAll = b.blds.filter(function (x) { return x.wall; }), wallsDown = wallsAll.filter(function (x) { return x.hp <= 0; });
    var mainAll = b.blds.length - wallsAll.length;
    var pct = destroyedPct(), loot, lootGrains = 0;
    if (b.stash) { // a real player's base: take a share of what they hold
      var took = lootFor(b.stash, pct);
      loot = took.gold; lootGrains = took.grains;
    } else { // practice base: no stash, so gold comes from the price of what was destroyed
      loot = dead.reduce(function (n, x) { return n + Math.floor(byId[x.id].price * BATTLE_LOOT); }, 0);
    }
    var stars = starCount();
    if (b.spectate) {
      drawBattle();
      el('battleResultTitle').textContent = reason;
      updateScore();
      showStars('battleResultStars', stars);
      el('battleResultText').innerHTML = 'Buildings destroyed: <b>' + dead.length + ' of ' + mainAll + '</b> (' + pct + '%).<br>' +
        (wallsAll.length ? 'Walls broken: <b>' + wallsDown.length + ' of ' + wallsAll.length + '</b>.<br>' : '') +
        'Troops deployed: <b>' + b.used + '</b>.';
      resultEl.hidden = false;
      return;
    }
    /* Guild Hall defenders that died are gone from the defender's hall; the rest go back inside. */
    var guildAll = b.guild ? b.guild.units.length + b.guild.queue.length : 0;
    var guildLost = b.guild ? b.guild.units.filter(function (u) { return u.hp <= 0; }) : [];
    if (!b.bot && b.defenderId && guildLost.length && window.GuildTroops && window.GuildTroops.spendDefenders) {
      window.GuildTroops.spendDefenders(b.defenderId, guildLost.map(function (u) { return u.id; }).filter(Boolean));
    }
    if (!b.bot && b.defenderId && window.Game && window.Game.emitRaid) {
      window.Game.emitRaid(b.defenderId, { kind: 'end', raidId: b.raidId, reason: reason });
    }
    var oldRank = rankFor(trophies);
    var deltaTrophies = trophyGain(stars);
    var prevTrophies = trophies;
    trophies = Math.max(0, trophies + deltaTrophies);
    var actualDelta = trophies - prevTrophies;
    var gainXp = dead.length * BATTLE_XP;
    var lootWon = loot;
    loot = addGold(loot); // anything over the gold storage cap is lost
    grains += lootGrains;
    var newRank = rankFor(trophies);
    var histEntry = {
      kind: 'attack',
      opponent_name: b.name,
      opponent_trophies: b.oppTrophies,
      is_bot: !!b.bot,
      stars: stars,
      pct: pct,
      gold_looted: loot,
      grains_looted: lootGrains,
      trophy_delta: actualDelta,
      events: b.events || [],
      created_at: new Date().toISOString()
    };
    battleHistory.unshift(histEntry);
    trimBattleHistory();
    if (window.Game && window.Game.recordBattle) {
      window.Game.recordBattle({
        defender_id: b.defenderId || null,
        defender_name: b.name,
        defender_trophies: b.oppTrophies,
        attacker_trophies: trophies,
        is_bot: !!b.bot,
        stars: stars,
        pct: pct,
        gold_looted: loot,
        grains_looted: lootGrains,
        trophy_delta: actualDelta
      });
    }
    addXp(gainXp);
    updateHud();
    save(); updateShop();
    drawBattle();
    el('battleResultTitle').textContent = reason;
    updateScore();
    showStars('battleResultStars', stars);
    var deltaText = actualDelta >= 0 ? '+' + actualDelta : String(actualDelta);
    var trophyLine = 'Trophies: <b>' + deltaText + '</b> <span class="rank-inline">' + rankIconHTML(newRank.index) + ' ' + newRank.name + ' (' + trophies.toLocaleString() + ')</span>' +
      (newRank.index > oldRank.index ? '<br><b>Rank Up!</b> You reached <b>' + newRank.name + '</b>!' : '') +
      (newRank.index < oldRank.index ? '<br>Demoted to <b>' + newRank.name + '</b>.' : '');
    el('battleResultText').innerHTML = 'You destroyed <b>' + dead.length + ' of ' + mainAll + '</b> buildings (' + destroyedPct() + '%).<br>' +
      (wallsAll.length ? 'Walls broken: <b>' + wallsDown.length + ' of ' + wallsAll.length + '</b> (not counted in the score).<br>' : '') +
      'Loot: <b>+' + loot.toLocaleString() + ' gold</b>' + (loot < lootWon ? ' (gold storage full: ' + (lootWon - loot).toLocaleString() + ' left behind)' : '') + (b.stash ? ', <b>+' + lootGrains.toLocaleString() + ' grains</b>' : '') + ', <b>+' + gainXp + ' XP</b>.<br>' +
      trophyLine +
      (b.stash ? '<br>(Up to ' + Math.round(BATTLE_LOOT_SHARE * 100) + '% of ' + b.name + '\'s gold and grains, scaled by how much you destroyed.)' : '') + '<br>' +
      'Units used: <b>' + b.used + '</b> (they were removed from your army).' +
      (guildAll ? '<br>Guild Hall defenders defeated: <b>' + guildLost.length + ' of ' + guildAll + '</b>.' : '');
    resultEl.hidden = false;
  }

  function exitBattle() {
    window.Sfx.stopAll();
    window.Music.play('base');
    if (battle && battle.spectate && battle.live && window.Game && window.Game.setSpectating) {
      window.Game.setSpectating(false);
    }
    updateSpectatorCount(0);
    resultEl.hidden = true;
    battle = null;
    document.body.classList.remove('battle');
    hudEl.hidden = true; trayEl.hidden = true;
    octx.clearRect(0, 0, W, H);
    army.refresh();
    drawBuildings();
    updateShop();
    save();
  }

  el('battleEnd').addEventListener('click', function () {
    if (battle && (!battle.started || battle.spectate)) { throughClouds(exitBattle); return; }
    endBattle('You ended the battle.');
  });
  el('battleResultClose').addEventListener('click', function () { throughClouds(exitBattle); });

  /* ---------- Live Spectate & Battle Replay ---------- */
  var spectateBannerEl = document.getElementById('spectateBanner');
  var spectateMsgEl = document.getElementById('spectateMsg');
  var spectateWatchBtn = document.getElementById('spectateWatchBtn');
  var spectateDismissBtn = document.getElementById('spectateDismissBtn');
  var incomingRaid = null;

  var spectateCountEl = document.getElementById('battleSpectators');
  var liveSpectators = 0;

  function updateSpectatorCount(n) {
    liveSpectators = Math.max(0, Number(n) || 0);
    if (!spectateCountEl) return;
    if (!battle || !battle.started || battle.bot || (battle.spectate && !battle.live)) {
      spectateCountEl.hidden = true;
      return;
    }
    var showN = battle.spectate && battle.live ? Math.max(1, liveSpectators) : liveSpectators;
    if (showN <= 0) {
      spectateCountEl.hidden = true;
      return;
    }
    spectateCountEl.textContent = '\uD83D\uDC41 ' + showN + ' spectating';
    spectateCountEl.hidden = false;
  }

  function startSpectate(opts) {
    if (window.Sfx && window.Sfx.setBuilding) window.Sfx.setBuilding(false);
    closeHistory(); closeShop(); closeMarket(); closeTreeConfirm(); closeRecruitModal();
    cancelPlacement(true);
    setEditing(false);
    selectBuilding(null);
    window.Sfx.unlock();
    var oppRank = rankFor(opts.opponentTrophies || 0);
    var base = cleanBase(opts.placed && opts.placed.length ? opts.placed : placed);
    battle = {
      name: opts.title || 'Spectating',
      bot: false,
      oppTrophies: opts.opponentTrophies || 0,
      oppRank: oppRank.index,
      stash: null,
      spectate: true,
      live: !!opts.live,
      raidId: opts.raidId || null,
      replayStart: Date.now(),
      replayQueue: (opts.events || []).slice().sort(function (a, b) { return (a.ms || 0) - (b.ms || 0); }),
      started: true,
      endsAt: opts.endsAt || (Date.now() + BATTLE_MS),
      over: false,
      blds: base.map(function (b) {
        var max = maxHp(b.id, b.lvl);
        return { id: b.id, x: b.x, y: b.y, lvl: b.lvl || 1, hp: max, max: max, dps: damageOf(b.id, b.lvl), fxT: 0,
          upgrading: !!b.upgrading, upgradeEnd: b.upEnd || 0,
          cannon: isCannon(b.id), mortar: isMortar(b.id), archer: isArcherTower(b.id), wall: isWall(b.id), dir: 0, aim: null, shotAt: 0, fired: true };
      }),
      units: [], fx: [], shells: [], used: 0, sel: null
    };
    battle.totalHp = battle.blds.reduce(function (n, b) { return n + (b.wall ? 0 : b.max); }, 0);
    battle.deploy = deployBounds();
    battle.zone = deployZone(battle.deploy);
    setupGuild(opts.guild);
    if (opts.banner) battle.banner = { x: opts.banner.x, y: opts.banner.y, t: 0 };
    document.body.classList.add('battle');
    window.Music.play('attack');
    hudEl.hidden = false;
    trayEl.hidden = true;
    el('battleLoot').hidden = true;
    el('battleNextBase').hidden = true;
    el('battleEnd').textContent = 'Leave';
    var vsEl = el('battleVs');
    vsEl.textContent = (opts.live ? 'LIVE: ' : 'Replay: ') + (opts.title || 'Battle') + ' ';
    vsEl.insertAdjacentHTML('beforeend', '<span class="rank-inline">' + rankIconHTML(oppRank.index) + '</span>');
    el('battleTimer').classList.remove('low', 'scout', 'spectate', 'replay');
    el('battleTimer').classList.add(opts.live ? 'spectate' : 'replay');
    if (opts.live && window.Game && window.Game.setSpectating) {
      window.Game.setSpectating(true, opts.raidId);
    }
    updateSpectatorCount(opts.live ? 1 : 0);
    updateScore();
    octx.clearRect(0, 0, W, H);
    if (opts.live && opts.events && opts.events.length) {
      opts.events.forEach(function (ev) { spawnBattleUnit(ev.type, ev.x, ev.y, ev.lv); });
    }
    drawBuildings();
  }

  function handleIncomingRaid(msg) {
    if (!msg || !msg.kind) return;
    if (msg.kind === 'start') {
      incomingRaid = {
        raidId: msg.raidId,
        attackerName: msg.attackerName || 'Enemy',
        attackerTrophies: msg.attackerTrophies || 0,
        endsAt: msg.endsAt || (Date.now() + BATTLE_MS),
        placed: Array.isArray(msg.placed) ? msg.placed : [],
        guild: Array.isArray(msg.guild) ? msg.guild : [],
        events: [],
        ended: false
      };
      if (spectateBannerEl && spectateMsgEl && !battle) {
        spectateMsgEl.textContent = incomingRaid.attackerName + ' is attacking your village!';
        spectateBannerEl.hidden = false;
      }
    } else if (msg.kind === 'deploy' && incomingRaid && incomingRaid.raidId === msg.raidId) {
      incomingRaid.events.push({ type: msg.type, x: msg.x, y: msg.y, lv: msg.lv, ms: msg.ms || 0 });
      if (battle && battle.spectate && battle.live && battle.raidId === msg.raidId) {
        spawnBattleUnit(msg.type, msg.x, msg.y, msg.lv);
      }
    } else if (msg.kind === 'banner' && incomingRaid && incomingRaid.raidId === msg.raidId) {
      incomingRaid.banner = { x: msg.x, y: msg.y };
      if (battle && battle.spectate && battle.live && battle.raidId === msg.raidId) {
        battle.banner = { x: msg.x, y: msg.y, t: Date.now() };
      }
    } else if (msg.kind === 'end' && incomingRaid && incomingRaid.raidId === msg.raidId) {
      incomingRaid.ended = true;
      if (spectateBannerEl) spectateBannerEl.hidden = true;
      if (battle && battle.spectate && battle.live && battle.raidId === msg.raidId) {
        endBattle(msg.reason || 'Attack finished!');
      }
    }
  }

  if (spectateWatchBtn) {
    spectateWatchBtn.addEventListener('click', function () {
      if (!incomingRaid || incomingRaid.ended || battle) return;
      if (spectateBannerEl) spectateBannerEl.hidden = true;
      var raid = incomingRaid;
      throughClouds(function () {
        startSpectate({
          live: true,
          raidId: raid.raidId,
          title: raid.attackerName,
          opponentTrophies: raid.attackerTrophies,
          placed: raid.placed,
          guild: raid.guild,
          banner: raid.banner,
          events: raid.events,
          endsAt: raid.endsAt
        });
      });
    });
  }
  if (spectateDismissBtn) {
    spectateDismissBtn.addEventListener('click', function () {
      if (spectateBannerEl) spectateBannerEl.hidden = true;
    });
  }

  /* ---------- Battle history modal (attacks & defenses) ---------- */
  var historyBtn = document.getElementById('historyBtn');
  var historyModalEl = document.getElementById('historyModal');
  var historyListEl = document.getElementById('historyList');
  var historyTabsEl = document.getElementById('historyTabs');
  var historyFilter = 'all';
  var historyRows = [];

  function fmtAgo(iso) {
    var ms = Math.max(0, Date.now() - (Date.parse(iso) || Date.now()));
    var s = Math.floor(ms / 1000);
    if (s < 60) return 'Just now';
    var m = Math.floor(s / 60);
    if (m < 60) return m + 'm ago';
    var h = Math.floor(m / 60);
    if (h < 24) return h + 'h ago';
    return Math.floor(h / 24) + 'd ago';
  }

  function renderHistory() {
    if (!historyListEl) return;
    var items = historyRows.filter(function (r) {
      return historyFilter === 'all' || r.kind === historyFilter;
    });
    historyListEl.innerHTML = '';
    if (!items.length) {
      var emp = document.createElement('div');
      emp.className = 'history-empty';
      emp.textContent = historyFilter === 'defense' ? 'No one has attacked your village yet.' : 'No battles recorded yet.';
      historyListEl.appendChild(emp);
      return;
    }
    items.forEach(function (r) {
      var isDef = r.kind === 'defense';
      var row = document.createElement('div');
      row.className = 'history-row ' + (isDef ? 'def' : 'atk');

      var kind = document.createElement('span');
      kind.className = 'history-kind';
      kind.textContent = isDef ? 'Defense' : 'Attack';
      row.appendChild(kind);

      var main = document.createElement('div');
      main.className = 'history-main';
      var who = document.createElement('div');
      who.className = 'history-who';
      var rk = rankFor(r.opponent_trophies);
      who.innerHTML = rankIconHTML(rk.index);
      var nm = document.createElement('span');
      nm.textContent = (isDef ? 'From ' : 'vs ') + (r.opponent_name || 'Player');
      who.appendChild(nm);
      main.appendChild(who);

      var sub = document.createElement('div');
      sub.className = 'history-sub';
      sub.textContent = r.pct + '% destroyed \u00b7 ' + (isDef ? 'Lost ' : '+') + Number(r.gold_looted || 0).toLocaleString() + 'g, ' + Number(r.grains_looted || 0).toLocaleString() + 'gr';
      main.appendChild(sub);
      row.appendChild(main);

      var right = document.createElement('div');
      right.className = 'history-right';
      var starsEl = document.createElement('div');
      starsEl.className = 'history-stars';
      var stN = Math.max(0, Math.min(3, Number(r.stars) || 0));
      starsEl.setAttribute('aria-label', stN + ' of 3 stars');
      starsEl.innerHTML = [0, 1, 2].map(function (i) { return '<i' + (i < stN ? ' class="on"' : '') + '>\u2605</i>'; }).join('');
      right.appendChild(starsEl);

      var tr = document.createElement('div');
      var td = Number(r.trophy_delta) || 0;
      tr.className = 'history-trophies ' + (td >= 0 ? 'pos' : 'neg');
      tr.textContent = (td >= 0 ? '+' : '') + td + ' \uD83C\uDFC6';
      right.appendChild(tr);

      var age = document.createElement('div');
      age.className = 'history-age';
      age.textContent = fmtAgo(r.created_at);
      right.appendChild(age);

      row.appendChild(right);
      historyListEl.appendChild(row);
    });
  }

  function openHistory() {
    if (window.Tutorial && window.Tutorial.isActive()) return;
    if (battle || visit || !historyModalEl) return;
    historyModalEl.hidden = false;
    historyRows = battleHistory.slice();
    renderHistory();
    if (window.Game && window.Game.getBattleHistory) {
      window.Game.getBattleHistory().then(function (rows) {
        if (!rows || historyModalEl.hidden) return;
        var local = battleHistory.filter(function (r) { return r.kind === 'defense'; }); // offline bot raids live only in the save
        historyRows = newestFiveEach(rows.concat(local).sort(function (a, b) { return (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0); }));
        renderHistory();
      });
    }
  }
  function closeHistory() { if (historyModalEl) historyModalEl.hidden = true; }
  if (historyBtn) historyBtn.addEventListener('click', openHistory);
  if (historyModalEl) {
    el('historyClose').addEventListener('click', closeHistory);
    historyModalEl.addEventListener('pointerdown', function (e) { if (e.target === historyModalEl) closeHistory(); });
    window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !historyModalEl.hidden) closeHistory(); });
  }
  if (historyTabsEl) {
    historyTabsEl.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-tab]');
      if (!btn) return;
      historyFilter = btn.dataset.tab;
      historyTabsEl.querySelectorAll('[data-tab]').forEach(function (b) { b.classList.toggle('active', b === btn); });
      renderHistory();
    });
  }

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
      if (treeConfirmCoinEl) treeConfirmCoinEl.outerHTML = coinHTML();
      var recruitCoinEl = document.getElementById('recruitCoin');
      if (recruitCoinEl) recruitCoinEl.outerHTML = coinHTML();
      var unitCoinEl = document.getElementById('unitCoin');
      if (unitCoinEl) unitCoinEl.outerHTML = coinHTML();
      return fetch('/api/buildings');
    })
    .then(function (r) { return r.json(); })
    .then(function (list) {
      catalog = list;
      list.forEach(function (b) { byId[b.id] = b; }); // art itself is fetched later, by getArt()
      army.setDefs(list);
      buildShop();
      newGame(); refreshAll(); window.Game.ready = true; window.Game.onReady(); // world is loaded later by auth.js (per account)
    })
    .catch(function () {
      palette.textContent = 'Could not load buildings. Start the app with "npm start".';
    });
})();
