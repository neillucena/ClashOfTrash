'use strict';

/* SHOP PRICES: edit any number, save, then restart the server.
 *
 *   gold   = gold needed to buy the FIRST one. Each one the player already owns adds 20% of this
 *            to the next (PRICE_STEP in public/game.js). Walls keep a flat price.
 *   grains = grains needed to buy one (0 = no grains needed)
 *
 * Use whole numbers. Keep the names as they are: they must match the names shown in the Shop.
 * Tip: leave the Farm at 0 grains. New players have no grains and need a Farm to get them.
 */
module.exports = {
  'Farm':          { gold: 500,  grains: 0 },
  'House':         { gold: 1000,  grains: 200 },
  'Bonfire':       { gold: 1200,  grains: 300 },
  'Cannon':        { gold: 1500,  grains: 500 },
  'Archer Tower':  { gold: 1500,  grains: 500 },
  'Wall':          { gold: 100,   grains: 100 },
  "Builder's Hut": { gold: 500,   grains: 0 },
  'Bank':          { gold: 925,  grains: 450 },

  // Training buildings
  'Barracks':      { gold: 1300,  grains: 600 },
  'Archery Lodge': { gold: 1400,  grains: 800 },
  'Guard Tower':   { gold: 2000,  grains: 1000 },
  'Courier Post':  { gold: 2100,  grains: 1300 },
  'Mage Sanctum':  { gold: 2250,  grains: 1500 },
  'Witch Garden':  { gold: 2750,  grains: 1600 },
  'Frost Baths':   { gold: 3200, grains: 1800 },
  'Stable':        { gold: 1800,  grains: 800 },
  'Hero Gate':     { gold: 5000, grains: 2000 }
};
