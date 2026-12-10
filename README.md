# Clash of Trash - Isometric Plain Grassland 32x32

A plain 32x32 grass field rendered in 2:1 isometric view for a Clash of Clans
style game. All 1024 tiles are buildable grass; up to 8 small trees grow on
their own and block building placement until the player cuts them for 100 gold
each.

## Run the preview

```bash
npm start          # http://localhost:3000
```

The page shows the isometric land. Hovering a tile highlights it, and the
browser tab keeps a shareable seed via `?seed=1337`.

## Trees

Trees grow automatically at **3 per day** (one every 8 hours) until 8 are
standing; the first 3 appear when a fresh world starts. Growth uses a saved
timestamp, so time spent offline is caught up on the next load. A tree occupies
one tile and blocks building placement. Clicking a tree opens a confirmation
dialog; paying **100 gold** starts a **10 second** cut with an on-map countdown,
after which the tree disappears. Trees and cuts in progress are stored with the
rest of the save, so they survive reloads and follow the account to the cloud.
The gameplay values are at the top of `public/game.js` (`TREE_COST`, `TREE_MAX`,
`TREE_PER_DAY`, `TREE_DESTROY_MS`, `TREE_START`).

## Town Hall: auto-sell grains

Click the Town Hall to open the market. The **Auto-sell** toggle converts every
grain your Farms make into gold at the market rate (`GRAINS_PER_GOLD` in
`public/game.js`). The setting is saved with the game and also sells what the
Farms produced while the game was closed.

## Houses and population

A new game starts with **5 population** (`START_POP`); the cap is **20**
(`MAX_POP`). Each placed **House** adds **+5** population, and you can own at
most **3** Houses (placed + unplaced). The House price, limit and bonus are set
at the top of `server.js` (`HOUSE_PRICE`, `HOUSE_MAX`, `HOUSE_POP`); its art is
`images/buildings/house.png`. The population counter sits next to the grains in
the toolbar.

## Files

| File                    | Purpose                                                     |
| ----------------------- | ----------------------------------------------------------- |
| `public/grassland.js`   | Deterministic 32x32 grass map generator (browser + Node)     |
| `public/render.js`      | 2:1 isometric renderer (slab, tiles, grid, tile picking)     |
| `public/index.html`     | Preview page                                                 |
| `public/grassland.json` | Exported map data for the game                               |
| `generate-map.js`       | Regenerates `public/grassland.json`                          |
| `server.js`             | Tiny Express static server                                   |

The Town Hall art is kept in `public/images/` but is not drawn on the map.

## Regenerate the map data

```bash
npm run generate            # seed 1337
node generate-map.js 4242   # any seed
```

## Map data format

`grassland.json` holds a `tiles` array of 32 rows x 32 columns. Each cell is one
integer: `code = type * 4 + variant`. Only type `0` (grass) is used right now;
the variant (0-2) is a softly different green shade.

| Type | Name  | Blocking |
| ---- | ----- | -------- |
| 0    | Grass | no       |

## Isometric projection

- Tile footprint: **64 x 32 px** (2:1)
- Tile `(x, y)` centre on screen:
  `X = originX + (x - y) * 32`, `Y = originY + (x + y) * 16`
- Screen point to tile (used for hover/picking in `render.js`):
  `fx = (u + v + 1) / 2`, `fy = (v - u + 1) / 2`, then floor both, where
  `u = (X - originX) / 32` and `v = (Y - originY) / 16`.

Draw the land back to front by `x + y` so taller sprites (buildings, units) can
be layered correctly as they are added.

## Accounts and cloud save (Supabase)

1. Create a project at supabase.com.
2. Open **SQL Editor**, paste `supabase/schema.sql` and run it. This creates the
   `saves` table (gold, owned buildings, placed buildings) with Row Level
   Security, so each player can only read and write their own row.
3. In **Authentication > Providers** keep Email enabled. For quick testing you
   can turn off "Confirm email".
4. Copy `.env.example` values (Project Settings > API) and start the server:

```bash
SUPABASE_URL=https://YOUR-PROJECT.supabase.co SUPABASE_ANON_KEY=your-anon-key npm start
```

The game opens on `/login.html` (create account or log in) and redirects there when you are signed out; use **Log out** in the top bar to switch accounts. Progress is saved to
your account automatically (and still to localStorage). Without the env vars the
game works exactly as before, locally.

## Troops and rally flags

Each unit has its own training building (listed in `TRAIN` in `server.js`, with cost, time, army space and speed).
Outside Edit Base, click a training building to train. Trained troops walk to a **Bonfire** and wander around it.
Each Bonfire holds 5 troops and you can own 2 (`BONFIRE_*` in `server.js`), so training needs a free bonfire spot.
Army space is also limited by population (build Houses). Logic is in `public/army.js`,
sprites in `public/images/units/`. You can own one of each training building.

## Building status overlays

Every placed building shows an **HP bar** (`HP_DEFAULT`, `HP_TOWN_HALL`, `HP_BONFIRE` at the top of `public/game.js`; HP is saved with each building).
A **Bonfire** shows how many trained troops stand at it (e.g. `4/5`). A training building shows a **training progress bar** with the seconds left (and `x N` when more are queued).
Each **Farm** pops up `+10 grains` every time it produces 10 (`FARM_POP_GRAINS`).
Training is blocked until a Bonfire is placed on the land (and while all Bonfires are full); the train button explains which.

## Battle stars

Each attack earns up to 3 stars, shown live in the battle bar and on the result screen: 1 star for **50% destruction**, 1 star for destroying the **Town Hall**, and all **3 stars** for destroying every building. Stars are a score only; loot and XP are unchanged.

## Cannons

Buy a **Cannon** in the Shop (500 gold, at most **2**, **300 HP**, covers **2 x 2** tiles; other buildings cover 3 x 3). When a base with Cannons is attacked, each one picks the nearest troop within its attack radius (**8 tiles**, `CANNON_RANGE` in `public/game.js`), turns to face it (four isometric directions) and fires a cannonball. It stays on that troop until it dies or walks out of range. Price and limit are `CANNON_PRICE` / `CANNON_MAX` in `server.js`; health, damage and reload are `HP_CANNON` / `CANNON_DAMAGE` / `CANNON_RELOAD_MS` in `public/game.js`. The radius shows as a dashed circle in Edit Base (which also shows tile gridlines) and when you point at a Cannon. The practice base has two Cannons. Art: `images/buildings/cannon.png` and `public/images/cannon-anim.png`.

## Sound effects

During battles the Swordsman and Pikeman play a sound on each swing, and a Cannon plays one on each shot. Files are in `public/sounds/`; volume and how many may overlap are set at the top of `public/sfx.js`.

## Background music

`public/sounds/base_background.mp3` loops on the home base and `attack_background.mp3` plays from **Attack!** until you return home. Browsers may hold the music until the first click. Volume is `VOLUME` in the Music section of `public/sfx.js`.

## Volume

The slider beside the title sets the volume of music and sound effects together; 0 mutes. The setting is remembered in the browser.

## Global chat and friends

A **Global Chat** panel sits on the left of the page (tabs: Global Chat / Friends). Messages are shared live between all logged-in players through Supabase Realtime (300 characters max, 1 message per second). Your chat clears when you go offline (close or reload the page, log out, or lose the connection) and then shows only new messages; other players' chats are not affected and nothing is deleted from the database. Click a player's name in the chat to start a friend request, or press **+ Add Friend** at the bottom and type a username. The **Friends** tab lists incoming requests (Accept / Decline), friends and sent requests.
Run the new section at the bottom of `supabase/schema.sql` (profiles, messages, friend_requests) once in the Supabase SQL Editor. Chat needs an account; when playing locally without Supabase the panel stays disabled.

## Battles

Press **Search Battle** (right side of the page; you need at least one trained unit). The game looks for another player's base through the `find_opponent()` database function (run the Battles section of `supabase/schema.sql`); if none exists, or you play locally, you get a practice base. Press **Attack!** to start the **1 minute** timer (`BATTLE_MS` in `public/game.js`), pick a unit in the tray and tap open ground to deploy it. Units walk to the nearest building and attack it; Town Halls, Guard Towers and Archery Lodges shoot back (`DEFENSE`). Every unit you deploy is **deleted from your army** right away. The battle ends when time runs out, the base is destroyed, all your troops die, or you press End Battle. Loot is 25% of each destroyed building's price in gold plus 10 XP per building. Attacks never change the other player's real base.

Battle animations use the extra rows of each sprite sheet in `public/images/units/`: 12-row sheets have idle (0), walk (1-4), attack (5-8) and death (11); 24-row sheets have walk (0-7), attack (9-18) and death (23). Units play their attack frames while hitting a building, melee hits throw a spark and shake the building, and fallen units lie down and fade out.
