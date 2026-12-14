'use strict';

/* BUILDING CONFIG: edit any number, save, then restart the server (npm start).
 *
 * One entry per building. The key must match the name shown in the Shop.
 *
 *   gold, grains   price of the FIRST one (each one already owned adds 20% to the next; walls keep a flat price).
 *                  Guild Hall: this is the REPAIR price. Town Hall: not sold, ignored.
 *                  Tip: leave the Farm at 0 grains, new players have no grains and need a Farm to get them.
 *   hp             max hit points at level 1.
 *   damage         attack strength at level 1. Only buildings that shoot use it:
 *                    Town Hall, Guard Tower, Archery Lodge = damage per second
 *                    Cannon = damage of one cannonball      Mortar = damage of one shell (splashes)
 *                    Archer Tower = damage of one arrow
 *                  Every other building ignores it (leave 0).
 *   range          (Mortar only) attack range in tiles: how far from its centre it can hit. Decimals allowed (11.5).
 *   splashRadius   (Mortar only) tiles around the spot where a shell lands that take its damage. Decimals allowed (1.5).
 *                  Both can also be set inside an upgrade entry to change them at that level; an upgrade that leaves them out keeps
 *                  the previous level's value. If left out entirely, the built-in values (range 11, splashRadius 1.5) are used.
 *   unlockLevel    PLAYER level (the XP level in the HUD) needed before it can be bought. 1 = from the start.
 *   needTownHall   Town Hall level needed before it can be bought. 1 = no requirement.
 *   needGuildHall  Guild Hall level needed before it can be bought. 0 = no requirement.
 *   maxOwned       how many you may own at once. 0 = unlimited.
 *   buildSeconds   construction time in seconds after placing it. 0 = built instantly.
 *   upgrades       (Town Hall, Guild Hall, Farm, Bank, House, Bonfire, Cannon, Mortar and Archer Tower) one entry per extra level. The first entry is the
 *                  upgrade to level 2, the second to level 3, and so on. Each entry has:
 *                    hp, damage        the new stats at that level
 *                    goldCap           (Bank only) gold storage of this one Bank at that level
 *                    pop               (House only) population this one House adds at that level
 *                    troops            (Bonfire only) troop spots of this one Bonfire at that level
 *                    gold, grains      what the upgrade costs
 *                    seconds           how long the upgrade takes (it needs a free builder)
 *                    playerLevel       (optional) player level needed to start this upgrade
 *                    needTownHall      (optional) Town Hall level needed to start this upgrade
 *                  Walls also have upgrades: every wall upgrades on its own, instantly (seconds is ignored,
 *                  no builder needed). Tap a wall in the village to upgrade it or all of them at once.
 *                  Guild Hall only: troopCapacity = how much population of donated guild troops it can hold
 *                  (set it on the base entry for level 1 and on an upgrade entry to change it at that level).
 *                  Add another entry to allow another level.
 *
 * Use whole numbers. Buildings that are not listed use the defaults at the bottom of this file.
 * Walls: gold / grains of an upgrade are the price PER WALL.
 */
module.exports = {
  /* TROOP STATS: save, then restart the server. The key is the troop's name.
   *   hp           health at level 1
   *   attack       damage of ONE hit at level 1
   *   attackSpeed  seconds between hits (smaller = faster; 1.5 = every 1.5 seconds)
   *   population   army space one troop takes (whole number, 1 or more). If you change it, also change
   *                guild_troop_space in supabase/guild_troops.sql and run that file again (donated guild troops).
   *   upgrades     university upgrade price and time, one entry per level. The first entry is the upgrade to
   *                level 2, the second to level 3, and so on, up to level 5 (4 entries).
   *                  gold      what the upgrade costs (whole number)
   *                  seconds   how long the upgrade takes (whole number, 300 = 5 minutes)
   *                A missing or broken entry falls back to the old rule (gold = training cost x current level x 2,
   *                time = 5 minutes x current level).
   * Damage per second = attack / attackSpeed. University levels add 10% of hp and attack each.
   *
   * Witch skill (summon): she raises skeletons when she lands and again each time ALL of hers are dead (while she lives).
   *   summon.count            skeletons per batch
   *   summon.hp, attack       skeleton hp and damage of ONE hit at level 1 (the Witch's university level adds 10% each)
   *   summon.attackSpeed      seconds between skeleton hits
   *   summon.riseSeconds      seconds a skeleton takes to rise from the ground (it cannot act meanwhile)
   *   summon.resummonSeconds  pause after the last skeleton dies before the next batch
   *   summon.levels           skeleton count, hp and attack for Witch level 1 to 5 (entry 0 = level 1). The skeletons level up
   *                           with the Witch at the Magical University. A level with no entry uses the plain hp / attack above
   *                           plus 10% per level.
   */
  troops: {
    'Swordsman': { population: 1, hp: 170, attack: 13, attackSpeed: 1,
      upgrades: [ { gold: 120, seconds: 300 }, { gold: 1000, seconds: 1000 }, { gold: 1200, seconds: 1500 }, { gold: 1700, seconds: 1800 } ] },
    'Archer': { population: 1, hp: 193, attack: 15.5, attackSpeed: 0.8,
      upgrades: [ { gold: 150, seconds: 300 }, { gold: 2000, seconds: 1000 }, { gold: 2300, seconds: 1500 }, { gold: 3000, seconds: 1800 } ] },
    'Pikeman': { population: 2, hp: 215, attack: 20, attackSpeed: 1,
      upgrades: [ { gold: 180, seconds: 300 }, { gold: 2000, seconds: 1000 }, { gold: 2300, seconds: 1500 }, { gold: 3200, seconds: 1800 } ] },
    'Mage': { population: 3, hp: 305, attack: 30, attackSpeed: 1.5,
      upgrades: [ { gold: 300, seconds: 300 }, { gold: 3000, seconds: 1000 }, { gold: 3100, seconds: 1500 }, { gold: 4100, seconds: 1800 } ] },
    'Witch': { population: 4, hp: 343, attack: 12, attackSpeed: 1.5,
      summon: { count: 3, hp: 70, attack: 20, attackSpeed: 1, riseSeconds: 0.9, resummonSeconds: 1.2,
        levels: [ { count: 5, hp: 110, attack: 10 }, { count: 5, hp: 125, attack: 12 }, { count: 5, hp: 140, attack: 14 }, { count: 5, hp: 155, attack: 16 }, { count: 5, hp: 170, attack: 18 } ] },
      upgrades: [ { gold: 350, seconds: 300 }, { gold: 3000, seconds: 1000 }, { gold: 3100, seconds: 1500 }, { gold: 4100, seconds: 1800 } ] },
    'Frozen Franky': { population: 8, hp: 1000, attack: 60, attackSpeed: 1,
      upgrades: [ { gold: 400, seconds: 300 }, { gold: 5000, seconds: 1000 }, { gold: 5500, seconds: 1500 }, { gold: 7000, seconds: 1800 } ] },
    'Horseman': { population: 3, hp: 410, attack: 27, attackSpeed: 1,
      upgrades: [ { gold: 440, seconds: 300 }, { gold: 2500, seconds: 1000 }, { gold: 3000, seconds: 1500 }, { gold: 4000, seconds: 1800 } ] },
    'Invincible': { population: 5, hp: 830, attack: 55, attackSpeed: 1,
      upgrades: [ { gold: 1000, seconds: 300 }, { gold: 4000, seconds: 1000 }, { gold: 4500, seconds: 1500 }, { gold: 5000, seconds: 1800 } ] },
    /* Sagebloom (healer, trained at the Church, upgraded at the Magical University). Low damage on purpose.
     *   heal.percent       share of each ally's MAX hp restored per pulse (10 = 10%)
     *   heal.everySeconds  seconds between pulses
     *   heal.tiles         the heal covers a square of tiles x tiles centred on her (10 = 10x10)
     * A pulse heals every wounded ally in the square at once (not herself), then waits everySeconds. */
    'Sagebloom': { population: 5, hp: 90, attack: 6, attackSpeed: 1.5,
      heal: { percent: 15, everySeconds: 4, tiles: 10 },
      upgrades: [ { gold: 1600, seconds: 300 }, { gold: 3500, seconds: 1000 }, { gold: 4000, seconds: 1500 }, { gold: 5000, seconds: 1800 } ] }
  },

  buildings: {
    'Town Hall': {
      hp: 2000, damage: 8, maxOwned: 1, buildSeconds: 0,
      upgrades: [
        { hp: 3500, damage: 12, gold: 10000, grains: 2000, seconds: 20000, playerLevel: 30 }   // -> level 2 (needs player level 30)
      ]
    },
    'Guild Hall': {
      gold: 8000, grains: 2000,                          // repair price
      hp: 500, damage: 0, maxOwned: 1, buildSeconds: 120, troopCapacity: 15,
      upgrades: [
        { hp: 1000, damage: 0, troopCapacity: 20, gold: 8000, grains: 2500, seconds: 18000, playerLevel: 30 }    // -> level 2: holds 20 guild troops (needs player level 30)
      ]
    },

    // Economy and village
    'Farm':          { gold: 500,  grains: 0,    hp: 500, damage: 0, unlockLevel: 1,  needTownHall: 1, needGuildHall: 0, maxOwned: 3,   buildSeconds: 30,
      upgrades: [
        { hp: 800, gold: 3000, grains: 1000, seconds: 600, needTownHall: 2 }   // -> level 2 (needs Town Hall level 2; needs a free builder)
      ]
    },
    'House':         { gold: 1000, grains: 200,  hp: 500, damage: 0, unlockLevel: 3,  needTownHall: 1, needGuildHall: 0, maxOwned: 4,   buildSeconds: 45,
      upgrades: [
        { hp: 800, pop: 15, gold: 3000, grains: 1000, seconds: 600, needTownHall: 2 }   // -> level 2: adds 10 population instead of 5 (needs Town Hall level 2; needs a free builder)
      ]
    },
    'Bonfire':       { gold: 1200, grains: 300,  hp: 300, damage: 0, unlockLevel: 5,  needTownHall: 1, needGuildHall: 0, maxOwned: 4,   buildSeconds: 20,
      upgrades: [
        { hp: 500, troops: 15, gold: 3000, grains: 1000, seconds: 600, needTownHall: 2 }   // -> level 2: holds 10 troops instead of 5 (needs Town Hall level 2; needs a free builder)
      ]
    },
    'Bank':          { gold: 925,  grains: 450,  hp: 500, damage: 0, unlockLevel: 10, needTownHall: 1, needGuildHall: 0, maxOwned: 3,   buildSeconds: 45,
      upgrades: [
        { hp: 900, goldCap: 40000, gold: 6000, grains: 2500, seconds: 1200, needTownHall: 2 }   // -> level 2: each Bank stores 40,000 gold instead of 20,000 (needs Town Hall level 2; needs a free builder)
      ]
    },
    "Builder's Hut": { gold: 500,  grains: 0,    hp: 500, damage: 0, unlockLevel: 15, needTownHall: 1, needGuildHall: 0, maxOwned: 2,   buildSeconds: 0 },  // the first hut is free; this gates the second one

    // Defences
    'Cannon':        { gold: 1500, grains: 500,  hp: 800, damage: 30, unlockLevel: 10, needTownHall: 1, needGuildHall: 0, maxOwned: 4,   buildSeconds: 60,
      upgrades: [
        { hp: 1300, damage: 50, gold: 5000, grains: 2000, seconds: 900, needTownHall: 2 }   // -> level 2 (needs Town Hall level 2; needs a free builder)
      ]
    },
    'Archer Tower':  { gold: 1500, grains: 500,  hp: 800, damage: 12, unlockLevel: 12, needTownHall: 1, needGuildHall: 0, maxOwned: 2,   buildSeconds: 60,
      upgrades: [
        { hp: 1300, damage: 20, gold: 5000, grains: 2000, seconds: 900, needTownHall: 2 }   // -> level 2 (needs Town Hall level 2; needs a free builder)
      ]
    },
    'Mortar':        { gold: 2200, grains: 900,  hp: 700, damage: 55, range: 15, splashRadius: 2, unlockLevel: 14, needTownHall: 1, needGuildHall: 0, maxOwned: 2,   buildSeconds: 90,
      upgrades: [
        { hp: 1150, damage: 85, range: 15, splashRadius: 2, gold: 6000, grains: 2500, seconds: 1200, needTownHall: 2 }   // -> level 2 (needs Town Hall level 2; needs a free builder)
      ]
    },
    'Wall':          { gold: 100,  grains: 100,  hp: 200, damage: 0,  unlockLevel: 3,  needTownHall: 1, needGuildHall: 0, maxOwned: 150, buildSeconds: 3,
      upgrades: [
        { hp: 400, gold: 150, grains: 150, seconds: 0, needTownHall: 2 }   // -> level 2 stone wall (needs Town Hall level 2), price per wall
      ]
    },

    // Training buildings
    'Barracks':      { gold: 1300, grains: 600,  hp: 500, damage: 0,  unlockLevel: 5,  needTownHall: 1, needGuildHall: 0, maxOwned: 1, buildSeconds: 60 },
    'Archery Lodge': { gold: 1400, grains: 800,  hp: 500, damage: 12, unlockLevel: 12, needTownHall: 1, needGuildHall: 0, maxOwned: 1, buildSeconds: 75 },
    'Guard Tower':   { gold: 2000, grains: 1000, hp: 500, damage: 14, unlockLevel: 15, needTownHall: 1, needGuildHall: 0, maxOwned: 1, buildSeconds: 90 },
    'Stable':        { gold: 1800, grains: 800,  hp: 500, damage: 0,  unlockLevel: 20, needTownHall: 1, needGuildHall: 0, maxOwned: 1, buildSeconds: 180 },
    'Mage Sanctum':  { gold: 2250, grains: 1500, hp: 500, damage: 0,  unlockLevel: 25, needTownHall: 1, needGuildHall: 0, maxOwned: 1, buildSeconds: 120 },
    'Witch Garden':  { gold: 2750, grains: 1600, hp: 500, damage: 0,  unlockLevel: 27, needTownHall: 1, needGuildHall: 0, maxOwned: 1, buildSeconds: 150 },
    'Frost Baths':   { gold: 3200, grains: 1800, hp: 500, damage: 0,  unlockLevel: 1,  needTownHall: 2, needGuildHall: 2, maxOwned: 1, buildSeconds: 180 },  // needs Guild Hall level 2
    'Hero Gate':     { gold: 5000, grains: 2000, hp: 500, damage: 0,  unlockLevel: 1,  needTownHall: 2, needGuildHall: 2, maxOwned: 1, buildSeconds: 300 },  // needs Town Hall level 2
    'Church':        { gold: 2500, grains: 1200, hp: 500, damage: 0,  unlockLevel: 22, needTownHall: 2, needGuildHall: 2, maxOwned: 1, buildSeconds: 150 },  // trains the Sagebloom healer

    // Unit leveling: tapping a finished university opens the upgrade panel (troop lists are in server.js)
    'Magical University': { gold: 4000, grains: 2000, hp: 700, damage: 0, unlockLevel: 20, needTownHall: 1, needGuildHall: 0, maxOwned: 1, buildSeconds: 240 },
    'Knights University': { gold: 4000, grains: 2000, hp: 700, damage: 0, unlockLevel: 20, needTownHall: 1, needGuildHall: 0, maxOwned: 1, buildSeconds: 240 }
  },

  /* Used for any building (including art-only ones) that has no entry above, or leaves a field out. */
  defaults: {
    hp: 500,
    damage: 0,
    unlockLevel: 1,
    needTownHall: 1,
    needGuildHall: 0,
    maxOwned: 0,
    buildSeconds: 20
  }
};
