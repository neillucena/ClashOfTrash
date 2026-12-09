#!/usr/bin/env node
/* Generates the 32x32 grassland map data file used by the game. */
'use strict';

const fs = require('fs');
const path = require('path');
const { generateGrassland, TILE_TYPES } = require('./public/grassland.js');

const seed = Number(process.argv[2] || 1337) >>> 0;
const map = generateGrassland(seed, 32);

const counts = {};
for (const row of map.tiles) {
  for (const code of row) {
    const type = Math.floor(code / map.variants);
    counts[type] = (counts[type] || 0) + 1;
  }
}

const out = {
  name: map.name,
  size: map.size,
  seed: map.seed,
  projection: map.projection,
  tileSize: { width: 64, height: 32 },
  codeFormat: 'code = type * 4 + variant',
  tileTypes: TILE_TYPES.map((t) => ({ id: t.id, name: t.name })),
  counts: Object.fromEntries(TILE_TYPES.map((t) => [t.name, counts[t.id] || 0])),
  tiles: map.tiles
};

const file = path.join(__dirname, 'public', 'grassland.json');
fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n');

console.log(`Wrote ${path.relative(process.cwd(), file)} (seed ${map.seed})`);
for (const t of TILE_TYPES) {
  console.log(`  ${t.name.padEnd(12)} ${String(counts[t.id] || 0).padStart(4)} tiles`);
}
