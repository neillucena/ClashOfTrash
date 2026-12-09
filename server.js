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
    .filter((f) => /\.(png|webp|jpe?g|gif)$/i.test(f))
    .sort((a, b) => num(a) - num(b) || a.localeCompare(b));
  res.json(
    files.map((file, i) => ({
      id: file,
      name: file === TOWN_HALL ? 'Town Hall' : file === FARM ? 'Farm' : 'Building ' + (num(file) || i + 1),
      price: file === FARM ? FARM_PRICE : priceOf(num(file) || i + 1),
      townHall: file === TOWN_HALL,
      farm: file === FARM,
      src: '/images/buildings/' + encodeURIComponent(file)
    }))
  );
});

app.use('/images/buildings', express.static(buildingsDir));
app.use(express.static(path.join(__dirname, 'public')));

app.listen(port, () => {
  console.log(`Grassland preview running at http://localhost:${port}`);
});
