'use strict';

const express = require('express');
const compression = require('compression');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const app = express();
const port = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

/* Render (and most hosts) sit behind a proxy: trust it so req.secure / req.ip are right. */
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(compression()); // gzip JS, CSS, HTML and JSON (images and mp3 are already compressed)

/* Send plain HTTP visitors to HTTPS when running on Render. */
if (isProd) {
  app.use((req, res, next) => {
    if (req.headers['x-forwarded-proto'] === 'http') return res.redirect(301, 'https://' + req.headers.host + req.originalUrl);
    next();
  });
}

/* A few cheap security headers. */
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

/* ---------- health check / UptimeRobot ping (Render also pings /healthz, see render.yaml) ---------- */
app.get(['/healthz', '/health'], (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (req.method === 'HEAD') return res.status(200).end();
  res.status(200).type('text').send('ok');
});
app.head(['/healthz', '/health'], (req, res) => {
  res.set('Cache-Control', 'no-store').status(200).end();
});

/* ---------- Supabase settings for the browser ----------
   The anon key is public by design; Row Level Security protects the data.
   /config.js sets window.__CONFIG__ so pages skip one network round trip at startup. */
const CONFIG = {
  supabaseUrl: process.env.SUPABASE_URL || null,
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY || null
};
app.get('/api/config', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(CONFIG);
});

/* ---------- asset versions ----------
   Every art/sound/script URL carries ?v=<hash of the file's contents>. A versioned URL can never change,
   so browsers keep it for a year without asking again (no bandwidth, no 304 round trips); a new deploy
   with a changed file gets a new hash and is fetched once. Unversioned URLs still work (they revalidate). */
const publicDir = path.join(__dirname, 'public');
const verCache = new Map();
function fileVer(abs) {
  let v = verCache.get(abs);
  if (v) return v;
  try { v = crypto.createHash('md5').update(fs.readFileSync(abs)).digest('hex').slice(0, 8); } catch (e) { return '0'; }
  if (isProd) verCache.set(abs, v); // in development, edits show up on the next request
  return v;
}
const withVer = (url, abs) => url + '?v=' + fileVer(abs);

/* url -> hash for the art and sounds that the browser code builds URLs for (see window.assetUrl). */
function assetVersions() {
  const out = {};
  const walk = (dir, urlBase) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) walk(abs, urlBase + e.name + '/');
      else if (/\.(png|webp|gif|jpe?g|mp3|mp4)$/i.test(e.name)) out[urlBase + e.name] = fileVer(abs);
    }
  };
  walk(path.join(publicDir, 'images'), '/images/');
  walk(path.join(publicDir, 'sounds'), '/sounds/');
  const videos = path.join(publicDir, 'videos');
  if (fs.existsSync(videos)) walk(videos, '/videos/');
  return out;
}

const CONFIG_JS =
  'window.__CONFIG__=' + JSON.stringify(CONFIG) + ';' +
  'window.__ASSETS__=' + JSON.stringify(assetVersions()) + ';' +
  'window.assetUrl=function(p){var v=window.__ASSETS__[p];return v?p+"?v="+v:p};';

app.get('/config.js', (req, res) => {
  res.set('Cache-Control', isProd ? 'public, max-age=300' : 'no-store');
  res.type('application/javascript').send(
    isProd
      ? CONFIG_JS
      : 'window.__CONFIG__=' + JSON.stringify(CONFIG) + ';' +
        'window.__ASSETS__=' + JSON.stringify(assetVersions()) + ';' +
        'window.assetUrl=function(p){var v=window.__ASSETS__[p];return v?p+"?v="+v:p};'
  );
});

/* Self-hosted Supabase client (same origin, gzipped, cached) instead of a third-party CDN. */
const SUPABASE_UMD = path.join(path.dirname(require.resolve('@supabase/supabase-js/package.json')), 'dist', 'umd', 'supabase.js');
const SUPABASE_VER = require('@supabase/supabase-js/package.json').version;
app.get('/vendor/supabase.js', (req, res) => {
  res.set('Cache-Control', req.query.v ? 'public, max-age=31536000, immutable' : 'no-cache');
  res.sendFile(SUPABASE_UMD);
});

/* ---------- game catalog ---------- */

const buildingsDir = path.join(__dirname, 'images', 'buildings');
const currencyDir = path.join(__dirname, 'images', 'assets', 'currency');

const TOWN_HALL = 'isometricroomtileset (67).png';

/* Everything you tune per building (price, HP, damage, unlock levels, limits, build time, Town Hall / Guild Hall
   upgrades) lives in game-config.js. priceOf is only the stand-in price for art-only buildings that cannot be bought yet. */
const GAME = require('./game-config.js');
const B = GAME.buildings;
const D = GAME.defaults;
const priceOf = (n) => 100 + (n - 1) * 25;

/* Farm: building 30. Each placed farm produces grains (see FARM_RATE in public/game.js). */
const FARM = 'isometricroomtileset (30).png';

/* Guild Hall: building 32. Every village starts with it WRECKED (a ruined 3x3 house that cannot be
   bought in the Shop). Paying its repair price (Guild Hall in game-config.js) fixes it into the Guild Hall, where the player can
   create or join a guild (supabase/schema.sql: guilds, guild_members). */
const GUILD_HALL = 'isometricroomtileset (32).png';

/* House: raises the population cap. Each placed House adds HOUSE_POP people (how many you can own: game-config.js). */
const HOUSE = 'house.png';
const HOUSE_POP = 5;

/* Bonfire: trained troops gather around it. */
const BONFIRE = 'bonfire.png';
const BONFIRE_TROOPS = 5;

/* Cannon: defends the base by aiming and firing at attacking troops (HP and damage: game-config.js). */
const CANNON = 'cannon.png';

/* Mortar: 3 x 3 long-range defence that lobs exploding shells. Its animation sheet (public/images/mortar-anim.png)
   uses the same 4 x 4 layout as the Cannon: columns idle, aim, fire, smoke; rows the four facing directions.
   Range, blind spot, reload and splash: MORTAR_* in public/game.js. */
const MORTAR = 'mortar.png';

/* Archer Tower: 2 x 2 defence that shoots arrows at attacking troops (HP and damage: game-config.js; range and reload: ARCHER_TOWER_* in public/game.js). */
const ARCHER_TOWER = 'archer-tower.png';

/* Wall (level 1, wood): 1 x 1 tile, cheap. Troops walk around walls and only
   break them when a wall blocks the way (see the battle code in public/game.js; HP and limit: game-config.js). */
const WALL = 'wall.png';

/* Bank: building 34 (was the Gold Guild). Each finished Bank raises the gold storage cap by BANK_GOLD
   (the starting cap is GOLD_CAP_BASE in public/game.js). */
const BANK = 'isometricroomtileset (34).png';
const BANK_GOLD = 20000;

/* Builder's Hut: houses 1 builder peasant each. Required to construct buildings. */
const BUILDER_HUT = 'builders-hut.png';

/* Training buildings, by number in images/buildings. space = population/army space per troop, time = seconds, speed = tiles/s. */
const TRAIN = {};
[[22, 'Barracks', 'swordsMan', 'Swordsman', 60, 20, 1, 2.2],
 [2, 'Church', 'sagebloom', 'Sagebloom', 800, 60, 10, 2],
 [16, 'Archery Lodge', 'arcer', 'Archer', 75, 20, 1, 2.4],
 [1, 'Guard Tower', 'pikeman', 'Pikeman', 90, 25, 2, 2],
 [17, 'Mage Sanctum', 'mage', 'Mage', 150, 35, 3, 2],
 [8, 'Witch Garden', 'witch', 'Witch', 175, 40, 4, 2],
 [42, 'Frost Baths', 'frozenFranky', 'Frozen Franky', 200, 45, 10, 1.6],
 [19, 'Stable', 'horseMan', 'Horseman', 220, 45, 3, 3.8],
 [38, 'Hero Gate', 'invincible', 'Invincible', 500, 90, 5, 2]
].forEach(([n, building, unit, name, cost, time, space, speed]) => {
  TRAIN[`isometricroomtileset (${n}).png`] = { building, unit, name, cost, time, space, speed };
});

/* Troop hp / attack / attackSpeed from game-config.js, sent to the browser with each training building. */
Object.values(TRAIN).forEach((t) => {
  const own = (GAME.troops || {})[t.name] || {};
  ['hp', 'attack', 'attackSpeed'].forEach((k) => {
    if (Number.isFinite(own[k]) && own[k] > 0) t[k] = own[k];
    else console.warn(`game-config.js: troop "${t.name}" needs a number above 0 for ${k}. Using the built-in value.`);
  });
  /* Population (army space) from game-config.js. */
  if (Number.isInteger(own.population) && own.population > 0) t.space = own.population;
  else console.warn(`game-config.js: troop "${t.name}" needs a whole number above 0 for population. Using ${t.space}.`);
  /* Healing skill (Sagebloom): passed through untouched when game-config.js gives it. */
  const h = own.heal;
  if (h && Number(h.percent) > 0 && Number(h.everySeconds) > 0 && Number(h.tiles) > 0) t.heal = { percent: Number(h.percent), everySeconds: Number(h.everySeconds), tiles: Number(h.tiles) };
  /* Summon skill (Witch): skeleton stats from game-config.js, passed through when valid. */
  const sm = own.summon;
  if (sm && Number(sm.count) >= 1 && Number(sm.hp) > 0 && Number(sm.attack) > 0 && Number(sm.attackSpeed) > 0) {
    t.summon = { count: Math.floor(Number(sm.count)), hp: Number(sm.hp), attack: Number(sm.attack), attackSpeed: Number(sm.attackSpeed), riseSeconds: Number(sm.riseSeconds) >= 0 ? Number(sm.riseSeconds) : 0.9, resummonSeconds: Number(sm.resummonSeconds) >= 0 ? Number(sm.resummonSeconds) : 1.2 };
    /* Per Witch level (1 to 5): skeleton count, hp and attack. Broken entries are skipped. */
    t.summon.levels = (Array.isArray(sm.levels) ? sm.levels : []).slice(0, 5).map((l) => (l && Number(l.hp) > 0 && Number(l.attack) > 0 ? { count: Number(l.count) >= 1 ? Math.floor(Number(l.count)) : t.summon.count, hp: Number(l.hp), attack: Number(l.attack) } : null));
  }
  /* University upgrade price and time: entry 0 is level 2, entry 1 is level 3 ... Stops at the first broken entry;
     levels without an entry use the client's built-in rule (see unitUpgradeCost in public/game.js). */
  t.upgrades = [];
  const list = Array.isArray(own.upgrades) ? own.upgrades : [];
  for (let i = 0; i < list.length; i++) {
    const u = list[i] || {};
    if (!Number.isInteger(u.gold) || u.gold < 1 || !Number.isInteger(u.seconds) || u.seconds < 1) {
      console.warn(`game-config.js: troop "${t.name}" upgrade to level ${i + 2} needs whole numbers above 0 for gold and seconds. Ignoring it and everything after it.`);
      break;
    }
    t.upgrades.push({ gold: u.gold, seconds: u.seconds });
  }
});

/* Unit leveling: one university per troop family. Tapping a finished university opens its upgrade panel. */
const MAGIC_UNI = 'isometricroomtileset (4).png';
const KNIGHT_UNI = 'isometricroomtileset (10).png';
const UNIVERSITIES = {
  [MAGIC_UNI]:  { kind: 'magic',  units: ['mage', 'witch', 'frozenFranky', 'sagebloom'] },
  [KNIGHT_UNI]: { kind: 'knight', units: ['swordsMan', 'pikeman', 'arcer', 'horseMan', 'invincible'] }
};

/* Removed buildings: their art stays on disk for old links, but they no longer appear in the Shop.
   (The Courier Post was removed together with its Fast Freddy troop. Building 63 was the placeholder whose picture
   is now the level 2 Bank, public/images/bank_level_2.png.) */
const HIDDEN_BUILDINGS = new Set(['isometricroomtileset (6).png', 'isometricroomtileset (63).png']);

/* Construction times are set per building (buildSeconds) in game-config.js. The Town Hall (placed at the start) is built instantly. */

/* Art shown while a building is under construction (frames of public/images). Buildings without it get a generic site. */
const BUILD_ART = { [BONFIRE]: ['/images/bonfire-build-1.png', '/images/bonfire-build-2.png'] };
const buildArtUrls = (file) => (BUILD_ART[file] || []).map((u) => withVer(u, path.join(publicDir, u)));

/* The image folders never change while the server runs, so both API answers are built once at startup
   instead of reading the disk on every request. */
function buildCurrency() {
  let icon = null;
  try {
    const f = fs.readdirSync(currencyDir).filter((x) => /\.(png|webp|jpe?g|gif|svg)$/i.test(x)).sort()[0];
    if (f) icon = withVer('/images/assets/currency/' + encodeURIComponent(f), path.join(currencyDir, f));
  } catch (e) { /* folder missing: client draws a default coin */ }
  return { icon };
}

function buildCatalog() {
  const num = (f) => Number((/\((\d+)\)/.exec(f) || [0, 0])[1]);
  const files = fs
    .readdirSync(buildingsDir)
    .filter((f) => /\.(png|webp|jpe?g|gif)$/i.test(f) && !/^bonfire\.jpe?g$/i.test(f) && !HIDDEN_BUILDINGS.has(f)) // raw uploads and removed buildings stay off the Shop
    .sort((a, b) => num(a) - num(b) || a.localeCompare(b));
  return files.map((file, i) => ({
    id: file,
    name: file === WALL ? 'Wall' : file === CANNON ? 'Cannon' : file === MORTAR ? 'Mortar' : file === ARCHER_TOWER ? 'Archer Tower' : file === BONFIRE ? 'Bonfire' : file === BUILDER_HUT ? "Builder's Hut" : file === BANK ? 'Bank' : TRAIN[file] ? TRAIN[file].building : file === MAGIC_UNI ? 'Magical University' : file === KNIGHT_UNI ? 'Knights University' : file === TOWN_HALL ? 'Town Hall' : file === FARM ? 'Farm' : file === HOUSE ? 'House' : file === GUILD_HALL ? 'Guild Hall' : 'Building ' + (num(file) || i + 1),
    price: priceOf(num(file) || i + 1), // replaced from prices.js below
    townHall: file === TOWN_HALL,
    farm: file === FARM,
    house: file === HOUSE,
    guildHall: file === GUILD_HALL,
    builderHut: file === BUILDER_HUT,
    bank: file === BANK,
    goldCap: file === BANK ? BANK_GOLD : 0, // gold storage this building adds once it is finished
    repair: null, // cost to fix the wrecked Guild Hall, set from game-config.js below
    cannon: file === CANNON,
    mortar: file === MORTAR,
    archerTower: file === ARCHER_TOWER,
    wall: file === WALL,
    size: file === WALL ? 1 : (file === CANNON || file === ARCHER_TOWER || file === BUILDER_HUT) ? 2 : 3, // footprint in tiles per side
    pop: file === HOUSE ? HOUSE_POP : 0,
    maxOwned: 0, // how many you may own, set from game-config.js below
    troops: file === BONFIRE ? BONFIRE_TROOPS : 0,
    build: 0, // seconds of construction after placing, set from game-config.js below
    buildArt: BUILD_ART[file] ? buildArtUrls(file) : null,
    train: TRAIN[file] || null,
    university: UNIVERSITIES[file] ? UNIVERSITIES[file].kind : null,
    upgradeUnits: UNIVERSITIES[file] ? UNIVERSITIES[file].units : null,
    // A building is functional when it does something for the village. The rest are art only:
    // the Shop lists them as "Coming soon" and they cannot be bought (see public/game.js).
    functional: !!(file === TOWN_HALL || file === FARM || file === HOUSE || file === CANNON || file === MORTAR || file === BONFIRE || file === WALL || file === GUILD_HALL || file === BUILDER_HUT || file === BANK || file === ARCHER_TOWER || TRAIN[file] || UNIVERSITIES[file]),
    src: withVer('/images/buildings/' + encodeURIComponent(file), path.join(buildingsDir, file))
  }));
}

const CURRENCY = buildCurrency();
const CATALOG = buildCatalog();
/* Apply game-config.js. A missing or mistyped value is reported at startup rather than silently ignored. */
const amount = (v) => Number.isInteger(v) && v >= 0;
/* A decimal above 0 (Mortar range / splashRadius may be 11.5, 1.5 ...). */
const posNum = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;

/* One whole-number setting of a building, falling back to the defaults. */
function setting(name, field) {
  const own = B[name] ? B[name][field] : undefined;
  if (amount(own)) return own;
  if (own !== undefined) console.warn(`game-config.js: "${name}" ${field} must be a whole number (0 or more). Using ${D[field]}.`);
  return D[field];
}

/* Town Hall / Guild Hall / Wall / Farm / Cannon / Mortar / Archer Tower upgrades: entry 0 is level 2, entry 1 is level 3 ... Stops at the first broken entry. */
function upgradesOf(name) {
  const out = [];
  const list = (B[name] && B[name].upgrades) || [];
  for (let i = 0; i < list.length; i++) {
    const u = list[i] || {};
    const ok = ['hp', 'gold', 'grains', 'seconds'].every((k) => amount(u[k])) && (u.damage === undefined || amount(u.damage));
    if (!ok) {
      console.warn(`game-config.js: "${name}" upgrade to level ${i + 2} needs whole numbers for hp, gold, grains and seconds. Ignoring it and everything after it.`);
      break;
    }
    out.push({ level: i + 2, hp: u.hp, damage: u.damage || 0, range: posNum(u.range) ? u.range : undefined, splashRadius: posNum(u.splashRadius) ? u.splashRadius : undefined, troopCapacity: amount(u.troopCapacity) ? u.troopCapacity : undefined, goldCap: amount(u.goldCap) && u.goldCap > 0 ? u.goldCap : undefined, pop: amount(u.pop) && u.pop > 0 ? u.pop : undefined, troops: amount(u.troops) && u.troops > 0 ? u.troops : undefined, gold: u.gold, grains: u.grains, seconds: u.seconds, playerLevel: amount(u.playerLevel) && u.playerLevel > 0 ? u.playerLevel : 1, needTownHall: amount(u.needTownHall) && u.needTownHall > 0 ? u.needTownHall : 1 });
  }
  return out;
}

CATALOG.forEach((b) => {
  b.grainPrice = 0;
  b.hp = setting(b.name, 'hp');
  b.damage = setting(b.name, 'damage');
  b.unlockLevel = Math.max(1, setting(b.name, 'unlockLevel'));
  b.needTownHall = Math.max(1, setting(b.name, 'needTownHall'));
  b.needGuildHall = setting(b.name, 'needGuildHall');
  b.maxOwned = setting(b.name, 'maxOwned');
  b.build = b.townHall ? 0 : setting(b.name, 'buildSeconds');
  if (b.mortar) { // Mortar attack range and splash radius (tiles); left out when missing or invalid so the client uses its built-in values
    ['range', 'splashRadius'].forEach((k) => {
      const v = B[b.name] ? B[b.name][k] : undefined;
      if (posNum(v)) b[k] = v;
      else if (v !== undefined) console.warn(`game-config.js: "${b.name}" ${k} must be a number above 0. Using the built-in value.`);
    });
  }
  b.upgrades = b.townHall || b.guildHall || b.wall || b.farm || b.bank || b.house || b.troops > 0 || b.cannon || b.mortar || b.archerTower ? upgradesOf(b.name) : [];
  b.troopCapacity = b.guildHall ? (amount(B[b.name] && B[b.name].troopCapacity) && B[b.name].troopCapacity > 0 ? B[b.name].troopCapacity : 10) : 0; // guild troops the Guild Hall holds at level 1
  if (b.guildHall) { // the Guild Hall is repaired, never bought: its price is the repair price
    const p = B[b.name] || {};
    b.repair = amount(p.gold) && amount(p.grains) ? { gold: p.gold, grains: p.grains } : { gold: 8000, grains: 2000 };
    return;
  }
  if (!b.functional || b.townHall) return;
  const p = B[b.name];
  if (!p || !amount(p.gold) || !amount(p.grains)) {
    console.warn(`game-config.js: "${b.name}" needs whole numbers for gold and grains. Using ${b.price} gold, 0 grains.`);
    return;
  }
  b.price = p.gold;
  b.grainPrice = p.grains;
});
Object.keys(B).filter((n) => !CATALOG.some((b) => b.name === n))
  .forEach((n) => console.warn(`game-config.js: there is no building called "${n}".`));
const CATALOG_JSON = JSON.stringify(CATALOG);

const shortCache = (res) => res.set('Cache-Control', 'public, max-age=300');
app.get('/api/currency', (req, res) => { shortCache(res); res.json(CURRENCY); });
app.get('/api/buildings', (req, res) => { shortCache(res); res.type('json').send(CATALOG_JSON); });

/* ---------- static files ----------
   A URL with ?v=<hash> is immutable: browsers keep it for a year. Without ?v the file is revalidated
   (ETag, a tiny 304 when unchanged), so a new deploy always shows up right away. */
function cacheHeaders(res) {
  const versioned = res.req && res.req.query && res.req.query.v;
  res.setHeader('Cache-Control', versioned ? 'public, max-age=31536000, immutable' : 'no-cache');
}
const assetOpts = { etag: true, cacheControl: false, setHeaders: cacheHeaders };

/* The two pages are served from memory with ?v= added to their local scripts and stylesheets. */
const htmlCache = {};
function pageHtml(name) {
  if (isProd && htmlCache[name]) return htmlCache[name];
  const html = fs.readFileSync(path.join(publicDir, name), 'utf8').replace(
    /(<(?:script|link)\b[^>]*?\b(?:src|href)=")([^"?#]+\.(?:js|css))(")/g,
    (m, pre, url, post) => {
      if (/^(?:[a-z]+:)?\/\//i.test(url) || url === '/config.js') return m; // external, or generated per request
      if (url === '/vendor/supabase.js') return pre + url + '?v=' + SUPABASE_VER + post;
      return pre + url + '?v=' + fileVer(path.join(publicDir, url.replace(/^\//, ''))) + post;
    }
  );
  if (isProd) htmlCache[name] = html;
  return html;
}
const sendPage = (name) => (req, res) => {
  res.set('Cache-Control', 'no-cache');
  res.type('html').send(pageHtml(name));
};
app.get(['/', '/index.html'], sendPage('index.html'));
app.get('/login.html', sendPage('login.html'));
app.get('/admin', sendPage('admin.html'));

app.use('/images/assets', express.static(path.join(__dirname, 'images', 'assets'), assetOpts));
app.use('/images/buildings', express.static(buildingsDir, assetOpts));
app.use('/images', express.static(path.join(publicDir, 'images'), assetOpts));
app.use('/fonts', express.static(path.join(publicDir, 'fonts'), { maxAge: '30d', immutable: true }));
app.use('/sounds', express.static(path.join(publicDir, 'sounds'), assetOpts));
app.use(express.static(publicDir, assetOpts));

app.use((req, res) => res.status(404).type('text').send('Not found'));

const server = app.listen(port, '0.0.0.0', () => {
  console.log(`Clash of Trash running at http://localhost:${port}` + (CONFIG.supabaseUrl ? ' (Supabase on)' : ' (local mode, no Supabase)'));
});

/* Render sends SIGTERM on deploys and restarts: finish open requests, then exit. */
function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 8000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
