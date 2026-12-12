'use strict';

/* Prices moved: everything (prices, HP, damage, level limits, build times) now lives in game-config.js.
 * This file only re-exports the prices in the old format so nothing that still imports it breaks.
 * Do not edit it, edit game-config.js instead.
 */
const buildings = require('./game-config.js').buildings;
const out = {};
Object.keys(buildings).forEach((name) => {
  const b = buildings[name];
  if (b.gold != null) out[name] = { gold: b.gold, grains: b.grains || 0 };
});
module.exports = out;
