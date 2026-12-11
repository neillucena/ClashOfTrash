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
      else if (/\.(png|webp|gif|jpe?g|mp3)$/i.test(e.name)) out[urlBase + e.name] = fileVer(abs);
    }
  };
  walk(path.join(publicDir, 'images'), '/images/');
  walk(path.join(publicDir, 'sounds'), '/sounds/');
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

/* Shop prices (gold and grains) are set per building in prices.js. This is only the stand-in value for
   art-only buildings that cannot be bought yet. */
const PRICES = require('./prices.js');
const priceOf = (n) => 100 + (n - 1) * 25;

/* Farm: building 30. Each placed farm produces grains (see FARM_RATE in public/game.js); you can own at most FARM_MAX. */
const FARM = 'isometricroomtileset (30).png';
const FARM_MAX = 3;

/* Guild Hall: building 32. Every village starts with it WRECKED (a ruined 3x3 house that cannot be
   bought in the Shop). Paying GUILD_HALL_REPAIR fixes it into the Guild Hall, where the player can
   create or join a guild (supabase/schema.sql: guilds, guild_members). */
const GUILD_HALL = 'isometricroomtileset (32).png';
const GUILD_HALL_REPAIR = { gold: 8000, grains: 2000 };

/* House: raises the population cap. Each placed House adds HOUSE_POP people; you can own at most HOUSE_MAX. */
const HOUSE = 'house.png';
const HOUSE_MAX = 4;
const HOUSE_POP = 5;

/* Bonfire: trained troops gather around it. */
const BONFIRE = 'bonfire.png';
const BONFIRE_MAX = 4;
const BONFIRE_TROOPS = 5;

/* Cannon: defends the base by aiming and firing at attacking troops (health: HP_CANNON in public/game.js). */
const CANNON = 'cannon.png';
const CANNON_MAX = 4;

/* Archer Tower: 2 x 2 defence that shoots arrows at attacking troops (HP_ARCHER_TOWER, ARCHER_TOWER_* in public/game.js). */
const ARCHER_TOWER = 'archer-tower.png';
const ARCHER_TOWER_MAX = 2;

/* Wall (level 1, wood): 1 x 1 tile, cheap, up to WALL_MAX. Troops walk around walls and only
   break them when a wall blocks the way (see the battle code in public/game.js; HP is HP_WALL there). */
const WALL = 'wall.png';
const WALL_MAX = 150;

/* Bank: building 34 (was the Gold Guild). Each finished Bank raises the gold storage cap by BANK_GOLD
   (the starting cap is GOLD_CAP_BASE in public/game.js); you can own at most BANK_MAX. */
const BANK = 'isometricroomtileset (34).png';
const BANK_MAX = 3;
const BANK_GOLD = 20000;

/* Builder's Hut: houses 1 builder peasant each (max 2). Required to construct buildings. */
const BUILDER_HUT = 'builders-hut.png';
const BUILDER_HUT_MAX = 2;

/* Training buildings, by number in images/buildings. space = population/army space per troop, time = seconds, speed = tiles/s. */
const TRAIN = {};
[[22, 'Barracks', 'swordsMan', 'Swordsman', 60, 20, 1, 2.2],
 [16, 'Archery Lodge', 'arcer', 'Archer', 75, 20, 1, 2.4],
 [1, 'Guard Tower', 'pikeman', 'Pikeman', 90, 25, 2, 2],
 [6, 'Courier Post', 'fastFreddy', 'Fast Freddy', 100, 20, 1, 4.5],
 [17, 'Mage Sanctum', 'mage', 'Mage', 150, 35, 3, 2],
 [8, 'Witch Garden', 'witch', 'Witch', 175, 40, 4, 2],
 [42, 'Frost Baths', 'frozenFranky', 'Frozen Franky', 200, 45, 10, 1.6],
 [19, 'Stable', 'horseMan', 'Horseman', 220, 45, 3, 3.8],
 [38, 'Hero Gate', 'invincible', 'Invincible', 500, 90, 5, 2]
].forEach(([n, building, unit, name, cost, time, space, speed]) => {
  TRAIN[`isometricroomtileset (${n}).png`] = { building, unit, name, cost, time, space, speed };
});

/* Construction time in seconds: how long a new building stays "under construction" after it is placed.
   Bigger / stronger buildings take longer. Edit freely. The Town Hall (placed at the start) is built instantly. */
const BUILD_DEFAULT = 20;
const BUILD_TIME = { [GUILD_HALL]: 120, [WALL]: 3, [BONFIRE]: 20, [FARM]: 30, [HOUSE]: 45, [CANNON]: 60, [ARCHER_TOWER]: 60, [BUILDER_HUT]: 0, [BANK]: 45 };
const TRAIN_BUILD_TIME = {
  'Barracks': 60, 'Archery Lodge': 75, 'Guard Tower': 90, 'Courier Post': 90,
  'Mage Sanctum': 120, 'Witch Garden': 150, 'Frost Baths': 180, 'Stable': 180, 'Hero Gate': 300
};
const buildSecondsOf = (file) => file === TOWN_HALL ? 0
  : BUILD_TIME[file] != null ? BUILD_TIME[file]
  : TRAIN[file] && TRAIN_BUILD_TIME[TRAIN[file].building] != null ? TRAIN_BUILD_TIME[TRAIN[file].building]
  : BUILD_DEFAULT;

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
    .filter((f) => /\.(png|webp|jpe?g|gif)$/i.test(f) && !/^bonfire\.jpe?g$/i.test(f)) // the raw upload is not a building
    .sort((a, b) => num(a) - num(b) || a.localeCompare(b));
  return files.map((file, i) => ({
    id: file,
    name: file === WALL ? 'Wall' : file === CANNON ? 'Cannon' : file === ARCHER_TOWER ? 'Archer Tower' : file === BONFIRE ? 'Bonfire' : file === BUILDER_HUT ? "Builder's Hut" : file === BANK ? 'Bank' : TRAIN[file] ? TRAIN[file].building : file === TOWN_HALL ? 'Town Hall' : file === FARM ? 'Farm' : file === HOUSE ? 'House' : file === GUILD_HALL ? 'Guild Hall' : 'Building ' + (num(file) || i + 1),
    price: priceOf(num(file) || i + 1), // replaced from prices.js below
    townHall: file === TOWN_HALL,
    farm: file === FARM,
    house: file === HOUSE,
    guildHall: file === GUILD_HALL,
    builderHut: file === BUILDER_HUT,
    bank: file === BANK,
    goldCap: file === BANK ? BANK_GOLD : 0, // gold storage this building adds once it is finished
    repair: file === GUILD_HALL ? GUILD_HALL_REPAIR : null, // cost to fix the wrecked one
    cannon: file === CANNON,
    archerTower: file === ARCHER_TOWER,
    wall: file === WALL,
    size: file === WALL ? 1 : (file === CANNON || file === ARCHER_TOWER || file === BUILDER_HUT) ? 2 : 3, // footprint in tiles per side
    pop: file === HOUSE ? HOUSE_POP : 0,
    maxOwned: file === WALL ? WALL_MAX : file === FARM ? FARM_MAX : file === CANNON ? CANNON_MAX : file === ARCHER_TOWER ? ARCHER_TOWER_MAX : file === HOUSE ? HOUSE_MAX : file === BONFIRE ? BONFIRE_MAX : file === BUILDER_HUT ? BUILDER_HUT_MAX : file === BANK ? BANK_MAX : TRAIN[file] || file === GUILD_HALL ? 1 : 0,
    troops: file === BONFIRE ? BONFIRE_TROOPS : 0,
    build: buildSecondsOf(file), // seconds of construction after placing
    buildArt: BUILD_ART[file] ? buildArtUrls(file) : null,
    train: TRAIN[file] || null,
    // A building is functional when it does something for the village. The rest are art only:
    // the Shop lists them as "Coming soon" and they cannot be bought (see public/game.js).
    functional: !!(file === TOWN_HALL || file === FARM || file === HOUSE || file === CANNON || file === BONFIRE || file === WALL || file === GUILD_HALL || file === BUILDER_HUT || file === BANK || file === ARCHER_TOWER || TRAIN[file]),
    src: withVer('/images/buildings/' + encodeURIComponent(file), path.join(buildingsDir, file))
  }));
}

const CURRENCY = buildCurrency();
const CATALOG = buildCatalog();
/* Apply prices.js. A missing or mistyped entry is reported at startup rather than silently ignored. */
const amount = (v) => Number.isInteger(v) && v >= 0;
CATALOG.forEach((b) => {
  b.grainPrice = 0;
  if (!b.functional || b.townHall || b.guildHall) return; // the Guild Hall is repaired, never bought
  const p = PRICES[b.name];
  if (!p || !amount(p.gold) || !amount(p.grains)) {
    console.warn(`prices.js: "${b.name}" needs whole numbers for gold and grains. Using ${b.price} gold, 0 grains.`);
    return;
  }
  b.price = p.gold;
  b.grainPrice = p.grains;
});
Object.keys(PRICES).filter((n) => !CATALOG.some((b) => b.name === n))
  .forEach((n) => console.warn(`prices.js: there is no building called "${n}".`));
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
