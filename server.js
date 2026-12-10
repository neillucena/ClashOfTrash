const express = require('express');
const path = require('path');

const app = express();
const port = process.env.PORT || 3000;

const fs = require('fs');

/* Supabase settings for the browser (the anon key is public by design; RLS protects data). */
app.get('/api/config', (req, res) => {
  res.json({
    supabaseUrl: process.env.SUPABASE_URL || null,
    supabaseAnonKey: process.env.SUPABASE_ANON_KEY || null
  });
});

const buildingsDir = path.join(__dirname, 'images', 'buildings');

/* Lists every image in images/buildings, sorted by the number in its name. */
const TOWN_HALL = 'isometricroomtileset (67).png';
const currencyDir = path.join(__dirname, 'images', 'assets', 'currency');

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

/* First image found in images/assets/currency is used as the gold icon. */
app.get('/api/currency', (req, res) => {
  let icon = null;
  try {
    const f = fs.readdirSync(currencyDir).filter((x) => /\.(png|webp|jpe?g|gif|svg)$/i.test(x)).sort()[0];
    if (f) icon = '/images/assets/currency/' + encodeURIComponent(f);
  } catch (e) { /* folder missing: client draws a default coin */ }
  res.json({ icon });
});

app.use('/images/assets', express.static(path.join(__dirname, 'images', 'assets')));

app.get('/api/buildings', (req, res) => {
  const num = (f) => Number((/\((\d+)\)/.exec(f) || [0, 0])[1]);
  const files = fs
    .readdirSync(buildingsDir)
    .filter((f) => /\.(png|webp|jpe?g|gif)$/i.test(f) && !/^bonfire\.jpe?g$/i.test(f)) // the raw upload is not a building
    .sort((a, b) => num(a) - num(b) || a.localeCompare(b));
  res.json(
    files.map((file, i) => ({
      id: file,
      name: file === CANNON ? 'Cannon' : file === BONFIRE ? 'Bonfire' : TRAIN[file] ? TRAIN[file].building : file === TOWN_HALL ? 'Town Hall' : file === FARM ? 'Farm' : file === HOUSE ? 'House' : 'Building ' + (num(file) || i + 1),
      price: file === CANNON ? CANNON_PRICE : file === BONFIRE ? BONFIRE_PRICE : file === FARM ? FARM_PRICE : file === HOUSE ? HOUSE_PRICE : priceOf(num(file) || i + 1),
      townHall: file === TOWN_HALL,
      farm: file === FARM,
      house: file === HOUSE,
      cannon: file === CANNON,
      size: file === CANNON ? 2 : 3, // footprint in tiles per side
      pop: file === HOUSE ? HOUSE_POP : 0,
      maxOwned: file === CANNON ? CANNON_MAX : file === HOUSE ? HOUSE_MAX : file === BONFIRE ? BONFIRE_MAX : TRAIN[file] ? 1 : 0,
      troops: file === BONFIRE ? BONFIRE_TROOPS : 0,
      train: TRAIN[file] || null,
      src: '/images/buildings/' + encodeURIComponent(file)
    }))
  );
});

app.use('/images/buildings', express.static(buildingsDir));
app.use(express.static(path.join(__dirname, 'public')));

app.listen(port, () => {
  console.log(`Grassland preview running at http://localhost:${port}`);
});
