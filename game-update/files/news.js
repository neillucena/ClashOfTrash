/* News button: patch notes. To announce an update, add a new entry at the TOP of NOTES with a new id;
   players then see a red dot on the button until they open it. */
(function () {
  'use strict';

  var NOTES = [
    {
      id: '2026-12-14', date: 'December 14, 2026', title: 'New scenery: the village meadow',
      items: [
        'The bare green around your village is now a meadow: trees, bushes, boulders, flowers and grass tufts surround your island on every side, and the meadow fades into a real forest at its edges.',
        'The village now sits directly on the ground, with no floating shadow between it and the scenery.',
        'The meadow is generated from your village map, so it stays the same every time you come back.',
        'It moves and zooms with the map, so you can drag around the edges to explore it.',
        'The scenery is painted once when your village opens, so it adds no work while you build, train or fight.',
        'Low-end phones get a lighter version of the meadow to keep the game smooth.'
      ]
    },
    {
      id: '2026-12-13-g', date: 'December 13, 2026', title: 'New defence: the Mortar',
      items: [
        'New building: the Mortar (player level 14). It lobs shells over walls from 11 tiles away, but it cannot hit troops closer than 3 tiles.',
        'Each shell explodes where it lands and damages every enemy troop within 1.5 tiles of the impact point. The shell takes a moment to arrive, so fast troops can walk out of the blast.',
        'The Mortar has 700 HP and hits for 55 damage per shell. It costs 2,200 gold and 900 grains, takes 90 seconds to build, and you may own 2.',
        'Level 2 needs Town Hall level 2: 1,150 HP and 85 damage per shell. Upgrading costs 6,000 gold and 2,500 grains and takes 20 minutes.',
        'Bot bases start using Mortars from rank 4, and higher ranks get a second one.',
        'In Edit Base the Mortar shows its range as a ring with a hole in the middle, so the blind spot is easy to see.'
      ]
    },
    {
      id: '2026-12-13-f', date: 'December 13, 2026', title: 'Witch skill: Summon Skeletons',
      items: [
        'The Witch now raises 5 skeletons next to her as soon as she joins a battle. Every time all of her skeletons are dead, she raises 5 new ones after a short pause. If the Witch dies, no more skeletons come.',
        'Skeletons rise out of the ground for about a second before they move. They are melee fighters, as fast as a Swordsman, and smaller than the Witch.',
        'Skeletons level up with the Witch, from level 1 to level 5 at the Magical University. Skeleton stats by level (HP / damage per hit, one hit per second): level 1: 110 / 10, level 2: 125 / 12, level 3: 140 / 14, level 4: 155 / 16, level 5: 170 / 18. Each batch is 5 skeletons.',
        'The Witch\'s walk animation was fixed: she no longer glides along the ground.'
      ]
    },
    {
      id: '2026-12-13-e', date: 'December 13, 2026', title: 'Balance update: troops, upgrades and halls',
      items: [
        'Troop attack speeds changed. Mage and Witch now hit every 1.5 seconds, Archer every 0.8 seconds, and all other troops every second.',
        'Swordsman: 170 HP, 11 damage per hit, 1 population. Upgrades: 120 / 1,000 / 1,200 / 1,700 gold.',
        'Archer: 193 HP, 12.5 damage per hit, 1 population. Upgrades: 150 / 2,000 / 2,300 / 3,000 gold.',
        'Pikeman: 215 HP, 14 damage per hit, 2 population. Upgrades: 180 / 2,000 / 2,300 / 3,200 gold.',
        'Mage: 305 HP, 30 damage per hit, 3 population. Upgrades: 300 / 3,000 / 3,100 / 4,100 gold.',
        'Witch: 343 HP, 34 damage per hit, 4 population. Upgrades: 350 / 3,000 / 3,100 / 4,100 gold.',
        'Frozen Franky: 1,000 HP, 60 damage per hit, 10 population. Upgrades: 400 / 5,000 / 5,500 / 7,000 gold.',
        'Horseman: 410 HP, 27 damage per hit, 3 population. Upgrades: 440 / 2,500 / 3,000 / 4,000 gold.',
        'Invincible: 830 HP, 55 damage per hit, 5 population. Upgrades: 1,000 / 4,000 / 4,500 / 5,000 gold.',
        'Sagebloom: 90 HP, 6 damage per hit, 10 population. Upgrades: 1,600 / 3,500 / 4,000 / 5,000 gold.',
        'Troop upgrade times changed: level 2 takes 5 minutes, level 3 takes 16m 40s, level 4 takes 25 minutes and level 5 takes 30 minutes. Prices are listed above, in order from level 2 to level 5.',
        'Town Hall level 2: needs player level 30. It costs 10,000 gold and 2,000 grains and takes 5h 33m 20s. HP goes from 2,000 to 3,500 and damage from 8 to 12.',
        'Guild Hall level 2: needs player level 30. It costs 8,000 gold and 2,500 grains and takes 5 hours. HP goes from 500 to 1,000 and guild troop space from 10 to 15 population. Repairing the wrecked Guild Hall costs 8,000 gold and 2,000 grains.'
      ]
    },
    {
      id: '2026-12-13-d', date: 'December 13, 2026', title: 'New troop: Sagebloom the healer',
      items: [
        'New building: the Church (player level 22). Train Sagebloom there for 800 gold. She takes 10 population.',
        'Sagebloom heals allies: every 4 seconds she restores 15% of the max HP of every wounded ally within 10x10 tiles of her. She does not heal herself.',
        'She also fights, but only for low damage: she shoots a green bolt from 3 tiles away at buildings and enemy defenders.',
        'Level her up at the Magical University, like the Mage, Witch and Frozen Franky.',
        'Healing has its own sound, a green pulse on the ground and a green plus over every healed troop.',
        'Guildmates can donate Sagebloom too. She fills the whole 10 population of a level 1 Guild Hall.'
      ]
    },
    {
      id: '2026-12-13-c', date: 'December 13, 2026', title: 'Stronger bot bases and raids',
      items: [
        'From rank 6, bot bases use level 2 buildings, including Cannons, Archer Towers, Houses and Bonfires.',
        'From rank 3, bot bases have a Guild Hall with troops that come out to defend. Their troops get stronger as your rank goes up.',
        'Bot bases now have Banks from rank 3.',
        'Bot raids now depend on the size of the bot army, and the raid report shows which troops attacked.',
        'At higher ranks bots can field more than 20 population of troops.'
      ]
    },
    {
      id: '2026-12-13-b', date: 'December 13, 2026', title: 'Level 2 House and Bonfire',
      items: [
        'The House has a new look at level 2. It adds 10 population (up from 5) and has 800 HP (up from 500). Your total population limit is now 40 (up from 20). You no longer start with 5 free population: it all comes from Houses, so build one before training troops.',
        'The Bonfire has a new look at level 2: a bigger camp with a tent, bench, cooking stove and stone fire pit. It holds 10 troops (up from 5) and has 500 HP (up from 300).',
        'Reach Town Hall level 2, then tap the blue Lv pill over a House or Bonfire to upgrade it. You need a free builder.',
        'Each upgrade costs 3,000 gold and 1,000 grains and takes 10 minutes.',
        'An upgraded House or Bonfire cannot go back into the Edit tray, so it keeps its level.'
      ]
    },
    {
      id: '2026-12-13', date: 'December 13, 2026', title: 'Level 2 Cannon, Archer Tower and Farm',
      items: [
        'The Cannon has a new look at level 2, with its own aiming, firing and smoke animations. It has 1,300 HP (up from 800) and each cannonball hits for 50 damage (up from 30).',
        'The Archer Tower has a new look at level 2. It has 1,300 HP (up from 800) and each arrow hits for 20 damage (up from 12).',
        'The Farm has a new look at level 2. It makes 20 grains per second (up from 10) and stores up to 30,000 grains (up from 20,000), with 800 HP.',
        'Reach Town Hall level 2, then tap the blue Lv pill over a Cannon, Archer Tower or Farm to upgrade it. You need a free builder.',
        'Cannon and Archer Tower upgrades cost 5,000 gold and 2,000 grains and take 15 minutes. A Farm upgrade costs 3,000 gold and 1,000 grains and takes 10 minutes.',
        'An upgraded building cannot go back into the Edit tray, so it keeps its level.',
        'You can see other players\' level 2 defences when you visit or attack their bases.',
        'Recruit window: hover a troop to see its HP, attack and damage per second, plus what each becomes at its next level.',
        'A building that is being upgraded is out of action: a Cannon, Archer Tower or hall does not shoot while attackers are in your base, and bot raids do not count it as a defence. Attackers see an Upgrading tag with the time left above it.',
        'Farms now show only a grain icon. Tap it to collect, and the grains you gathered pop up over the Farm.',
        'Times of 60 minutes or more now show hours, like 5h 33m 14s.',
        'The Bank has a new look at level 2: a stone vault with a forge, a safe, stacks of gold and a hanging coin sign. Each level 2 Bank stores 40,000 gold (up from 20,000) and has 900 HP. Upgrading costs 6,000 gold and 2,500 grains and takes 20 minutes. It needs Town Hall level 2 and a free builder.'
      ]
    },
    {
      id: '2026-12-12-e', date: 'December 12, 2026', title: 'Level 2 Guild Hall',
      items: [
        'The Guild Hall has a new look at level 2: a brick lodge with a balcony study, a fireplace, a flower garden, a fountain and a hanging guild banner.',
        'Upgrade your Guild Hall to level 2 to get the new look. It also holds up to 15 population of guild troops.',
        'You can see other players\' level 2 Guild Halls when you visit or attack their bases.'
      ]
    },
    {
      id: '2026-12-12-d', date: 'December 12, 2026', title: 'Level 2 Town Hall',
      items: [
        'The Town Hall has a new look at level 2: a clock tower with bells, stone walls, a balcony courtyard with a meeting table, banners and a hanging scales sign.',
        'Upgrade your Town Hall to level 2 to get the new look, more HP and damage, and to unlock level 2 Walls and the Hero Gate.',
        'You can see other players\' level 2 Town Halls when you visit or attack their bases.'
      ]
    },
    {
      id: '2026-12-12-c', date: 'December 12, 2026', title: 'Level 2 Walls',
      items: [
        'Walls can now be upgraded to level 2: stone pillars with wooden caps and spiked, iron-banded plank panels.',
        'Reach Town Hall level 2, then tap any wall in your village to upgrade it.',
        'Level 2 walls have 400 HP, double the 200 HP of a level 1 wall.',
        'Upgrade one wall, or tap Upgrade all to upgrade every level 1 wall at once. Walls upgrade instantly and need no builder.',
        'The price is 150 gold and 150 grains per wall.',
        'Level 2 walls also show up in battles and when friends visit your base. Bots at Town Hall level 2 or higher now build them too.',
        'If you store an upgraded wall in the Edit tray, it stays level 2 when you place it again.'
      ]
    },
    {
      id: '2026-12-12-b', date: 'December 12, 2026', title: 'Universities and Protection shields',
      items: [
        'New buildings: Magical University and Knights University (player level 20). Tap a finished one to level up your troops with gold.',
        'Magical University upgrades the Mage, Witch and Frozen Franky. Knights University upgrades the Swordsman, Archer, Pikeman, Horseman and Invincible.',
        'Each troop level adds 10% HP and damage, up to level 5.',
        'Troop upgrades take time: 5 minutes for level 2, 10 for level 3, 15 for level 4 and 20 for level 5. Each university can upgrade one troop at a time.',
        'New Protection tab in the Shop. While a shield is active, you are safe from player attacks and bot raids. The time left shows beside your level bar.',
        'Wood Shield: 5 hours for 5,000 gold and 2,000 grains. Iron Shield: 10 hours for 8,000 gold and 4,000 grains. Gold Shield: 24 hours for 15,000 gold and 6,000 grains.',
        'Troops now hit one strike at a time. Mage and Witch attack every 0.5 seconds, Archer 1.5, and other troops every second.',
        'Fixed: enemy building HP bars now go down from the first hit.',
        'Troop pictures now show in the university upgrade windows.',
        'Removed: the Courier Post and Fast Freddy.'
      ]
    },
    {
      id: '2026-12-12', date: 'December 12, 2026', title: 'Bigger Guild Hall',
      items: [
        'Guild Hall level 2 now holds up to 15 population of guild troops (level 1 still holds 10). Upgrade your Guild Hall, then request troops again to fill the extra space.',
        'Donating follows the Guild Hall level of the player who asked: a level 2 player can receive up to 15 population, and the request shows how many spaces are left.',
        'Bot raids now take into account the Guild Hall level of the player being raided: a level 2 Guild Hall can hold more guild troops, so bots can take more from it.',
      ]
    },
    {
      id: '2026-12-11-b', date: 'December 11, 2026', title: 'Bot raids, tougher bases and a new Bonfire',
      items: [
        'Bot raids: if you are away for 1 hour or more, bots raid your village. You get one raid for every full hour away, up to 3. Each raid can take up to 30% of your stored gold and grains, and you can win or lose trophies.',
        'When you come back, a report shows what the bots took. The raids also appear under Defenses in History.',
        'Strong defences (Cannons, Archer Towers, Guard Towers, Archery Lodges, Walls) protect you from raids, so build them before you log off.',
        'Tougher enemy bases: bots now place more Cannons, Towers and Lodges around their Town Hall, cover every side of the base, build thicker walls, and get stronger as your rank goes up.',
        'Bots follow the same building limits as players.',
        'Bots now build Bonfires too.',
        'New Bonfire art: a camp with a tent, seat and fire pit. It now sits properly on its tiles.',
        'Guild Hall window: see the troops guildmates donated to you and who gave them, and request troops without opening the chat.',
        'Guild chat: troop requests now appear in the chat with a Donate button. Tap it to see all your trained troops and choose which to give.'
      ]
    },
    {
      id: '2026-12-11', date: 'December 11, 2026', title: 'Guild troops update',
      items: [
        'Request troops from your guild: open Chat, then the Guild tab.',
        'Donate your trained troops to guildmates. Each player can hold up to 10 population of guild troops, on top of their own army.',
        'Guild troops appear in battle marked (Guild).',
        'Chat now fills the full height of the screen.',
        'Smoother play on low-end phones.',
        'New: this News button, for patch notes.'
      ]
    }
  ];

  var KEY = 'clashoftrash.news';
  var btn = document.getElementById('newsBtn');
  var dot = document.getElementById('newsDot');
  var modal = document.getElementById('news');
  var body = document.getElementById('newsBody');

  function seen() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function el(tag, text) { var e = document.createElement(tag); if (text) e.textContent = text; return e; }

  NOTES.forEach(function (n) {
    var box = el('section');
    box.appendChild(el('h3', n.title));
    box.appendChild(el('small', n.date));
    var list = el('ul');
    n.items.forEach(function (t) { list.appendChild(el('li', t)); });
    box.appendChild(list);
    body.appendChild(box);
  });
  dot.hidden = seen() === NOTES[0].id;

  function close() { modal.hidden = true; }

  /* "Seen" is remembered in localStorage on this device only (key clashoftrash.news). */
  var latest = NOTES[0].id;
  function markSeen() {
    try { localStorage.setItem(KEY, latest); } catch (e) { /* storage blocked: the popup comes back next login */ }
  }

  function open() {
    modal.hidden = false;
    body.scrollTop = 0;
    dot.hidden = true;
    markSeen();
  }
  btn.addEventListener('click', open);
  document.getElementById('newsClose').addEventListener('click', close);
  modal.addEventListener('pointerdown', function (e) { if (e.target === modal) close(); });
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !modal.hidden) close(); });

  /* After login (auth.js adds body.ready and sets window.SB only for logged-in players), pop the News up
     only when there is an update this device has not seen yet. Skipped during the first-time tutorial so it
     does not cover Seto's card. */
  function autoOpen() {
    if (!window.SB || seen() === latest) return;
    setTimeout(function () {
      var c = document.body.classList;
      if (c.contains('in-tutorial') || c.contains('battle') || c.contains('visiting')) return;
      open();
    }, 800);
  }
  if (document.body.classList.contains('ready')) autoOpen();
  else {
    var watch = new MutationObserver(function () {
      if (!document.body.classList.contains('ready')) return;
      watch.disconnect();
      autoOpen();
    });
    watch.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }
})();
