'use strict';

const express = require('express');
const compression = require('compression');
const path = require('path');
const fs = require('fs');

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

/* ---------- health check (Render pings this, see render.yaml) ---------- */
app.get('/healthz', (req, res) => res.type('text').send('ok'));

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
app.get('/config.js', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.type('application/javascript').send('window.__CONFIG__=' + JSON.stringify(CONFIG) + ';');
});

/* Self-hosted Supabase client (same origin, gzipped, cached) instead of a third-party CDN. */
const SUPABASE_UMD = path.join(path.dirname(require.resolve('@supabase/supabase-js/package.json')), 'dist', 'umd', 'supabase.js');
app.get('/vendor/supabase.js', (req, res) => {
  res.set('Cache-Control', 'public, max-age=604800');
  res.sendFile(SUPABASE_UMD);
});

/* ---------- game catalog ---------- */

const buildingsDir = path.join(__dirname, 'images', 'buildings');
const currencyDir = path.join(__dirname, 'images', 'assets', 'currency');

const TOWN_HALL = 'isometricroomtileset (67).png';

/* Price of a building: 100 gold for #1, +25 per number (edit freely). */
const priceOf = (n) => 100 + (n - 1) * 25;

/* Farm: building 30. Each placed farm produces grains (see FARM_RATE in public/game.js). */
const FARM = 'isometricroomtileset (30).png';
const FARM_PRICE = 200;

/* House: raises the population cap. Each placed House adds HOUSE_POP people; you can own at most HOUSE_MAX. */
const HOUSE = 'house.png';
const HOUSE_PRICE = 400;
const HOUSE_MAX = 3;
const HOUSE_POP = 5;

/* Bonfire: trained troops gather around it. */
const BONFIRE = 'bonfire.png';
const BONFIRE_PRICE = 300;
const BONFIRE_MAX = 2;
const BONFIRE_TROOPS = 5;

/* Cannon: defends the base by aiming and firing at attacking troops (health: HP_CANNON in public/game.js). */
const CANNON = 'cannon.png';
const CANNON_PRICE = 500;
const CANNON_MAX = 2;

/* Wall (level 1, wood): 1 x 1 tile, cheap, up to WALL_MAX. Troops walk around walls and only
   break them when a wall blocks the way (see the battle code in public/game.js; HP is HP_WALL there). */
const WALL = 'wall.png';
const WALL_PRICE = 50;
const WALL_MAX = 50;

/* Training buildings, by number in images/buildings. space = population used, time = seconds, speed = tiles/s. */
const TRAIN = {};
[[31, 'Peasant Lodge', 'peasant', 'Peasant', 25, 10, 1, 2],
 [34, 'Gold Guild', 'peasantGold', 'Gold Peasant', 50, 15, 1, 2],
 [22, 'Barracks', 'swordsMan', 'Swordsman', 60, 20, 1, 2.2],
 [16, 'Archery Lodge', 'arcer', 'Archer', 75, 20, 1, 2.4],
 [1, 'Guard Tower', 'pikeman', 'Pikeman', 90, 25, 1, 2],
 [6, 'Courier Post', 'fastFreddy', 'Fast Freddy', 100, 20, 1, 4.5],
 [17, 'Mage Sanctum', 'mage', 'Mage', 150, 35, 2, 2],
 [8, 'Witch Garden', 'witch', 'Witch', 175, 40, 2, 2],
 [42, 'Frost Baths', 'frozenFranky', 'Frozen Franky', 200, 45, 3, 1.6],
 [19, 'Stable', 'horseMan', 'Horseman', 220, 45, 3, 3.8],
 [38, 'Hero Gate', 'invincible', 'Invincible', 500, 90, 5, 2]
].forEach(([n, building, unit, name, cost, time, space, speed]) => {
  TRAIN[`isometricroomtileset (${n}).png`] = { building, unit, name, cost, time, space, speed };
});

/* Construction time in seconds: how long a new building stays "under construction" after it is placed.
   Bigger / stronger buildings take longer. Edit freely. The Town Hall (placed at the start) is built instantly. */
const BUILD_DEFAULT = 20;
const BUILD_TIME = { [WALL]: 3, [BONFIRE]: 20, [FARM]: 30, [HOUSE]: 45, [CANNON]: 60 };
const TRAIN_BUILD_TIME = {
  'Peasant Lodge': 30, 'Gold Guild': 45, 'Barracks': 60, 'Archery Lodge': 75, 'Guard Tower': 90, 'Courier Post': 90,
  'Mage Sanctum': 120, 'Witch Garden': 150, 'Frost Baths': 180, 'Stable': 180, 'Hero Gate': 300
};
const buildSecondsOf = (file) => file === TOWN_HALL ? 0
  : BUILD_TIME[file] != null ? BUILD_TIME[file]
  : TRAIN[file] && TRAIN_BUILD_TIME[TRAIN[file].building] != null ? TRAIN_BUILD_TIME[TRAIN[file].building]
  : BUILD_DEFAULT;

/* Art shown while a building is under construction (frames of public/images). Buildings without it get a generic site. */
const BUILD_ART = { [BONFIRE]: ['/images/bonfire-build-1.png', '/images/bonfire-build-2.png'] };

/* The image folders never change while the server runs, so both API answers are built once at startup
   instead of reading the disk on every request. */
function buildCurrency() {
  let icon = null;
  try {
    const f = fs.readdirSync(currencyDir).filter((x) => /\.(png|webp|jpe?g|gif|svg)$/i.test(x)).sort()[0];
    if (f) icon = '/images/assets/currency/' + encodeURIComponent(f);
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
    name: file === WALL ? 'Wall' : file === CANNON ? 'Cannon' : file === BONFIRE ? 'Bonfire' : TRAIN[file] ? TRAIN[file].building : file === TOWN_HALL ? 'Town Hall' : file === FARM ? 'Farm' : file === HOUSE ? 'House' : 'Building ' + (num(file) || i + 1),
    price: file === WALL ? WALL_PRICE : file === CANNON ? CANNON_PRICE : file === BONFIRE ? BONFIRE_PRICE : file === FARM ? FARM_PRICE : file === HOUSE ? HOUSE_PRICE : priceOf(num(file) || i + 1),
    townHall: file === TOWN_HALL,
    farm: file === FARM,
    house: file === HOUSE,
    cannon: file === CANNON,
    wall: file === WALL,
    size: file === WALL ? 1 : file === CANNON ? 2 : 3, // footprint in tiles per side
    pop: file === HOUSE ? HOUSE_POP : 0,
    maxOwned: file === WALL ? WALL_MAX : file === CANNON ? CANNON_MAX : file === HOUSE ? HOUSE_MAX : file === BONFIRE ? BONFIRE_MAX : TRAIN[file] ? 1 : 0,
    troops: file === BONFIRE ? BONFIRE_TROOPS : 0,
    build: buildSecondsOf(file), // seconds of construction after placing
    buildArt: BUILD_ART[file] || null,
    train: TRAIN[file] || null,
    src: '/images/buildings/' + encodeURIComponent(file)
  }));
}

const CURRENCY = buildCurrency();
const CATALOG = buildCatalog();
const CATALOG_JSON = JSON.stringify(CATALOG);

const shortCache = (res) => res.set('Cache-Control', 'public, max-age=300');
app.get('/api/currency', (req, res) => { shortCache(res); res.json(CURRENCY); });
app.get('/api/buildings', (req, res) => { shortCache(res); res.type('json').send(CATALOG_JSON); });

/* ---------- static files ----------
   Art and sounds rarely change: browsers keep them for a week.
   HTML/JS/CSS are revalidated (ETag) so a new deploy shows up right away. */
const assetOpts = { maxAge: '7d', etag: true };
app.use('/images/assets', express.static(path.join(__dirname, 'images', 'assets'), assetOpts));
app.use('/images/buildings', express.static(buildingsDir, assetOpts));
app.use('/images', express.static(path.join(__dirname, 'public', 'images'), assetOpts));
app.use('/fonts', express.static(path.join(__dirname, 'public', 'fonts'), { maxAge: '30d', immutable: true }));
app.use('/sounds', express.static(path.join(__dirname, 'public', 'sounds'), assetOpts));
app.use(express.static(path.join(__dirname, 'public'), {
  etag: true,
  setHeaders(res, file) {
    if (/\.(html|js|css|json)$/i.test(file)) res.setHeader('Cache-Control', 'no-cache');
  }
}));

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
