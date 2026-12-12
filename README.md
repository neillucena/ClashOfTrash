# Clash of Trash - Isometric Plain Grassland 32x32

A plain 32x32 grass field rendered in 2:1 isometric view for a Clash of Clans
style game. All 1024 tiles are buildable grass; up to 8 small trees grow on
their own and block building placement until the player cuts them for 100 gold
each.

## Run locally

```bash
npm install
npm start          # http://localhost:3000  (npm run dev restarts on file changes)
```

Without Supabase settings the game runs offline and saves in the browser.

## Deploy (Supabase + Render)

1. **Supabase:** open SQL Editor, paste all of `supabase/schema.sql` and run it. It is safe to run
   again after updates. In Authentication > Providers keep Email on.
2. **Render:** push this folder to GitHub, then Render Dashboard > New > Blueprint and pick the repo.
   `render.yaml` sets up the web service, the `/healthz` health check and the Singapore region.
3. In the service's Environment tab fill in `SUPABASE_URL` and `SUPABASE_ANON_KEY`
   (Supabase > Project Settings > API), then redeploy.
4. Optional: enable the `pg_cron` extension and schedule `public.prune_messages()` (see the end of
   `schema.sql`) so old chat is cleaned up daily.

Render's free plan sleeps after 15 minutes without visitors, so the first visit after that takes
about 30 to 60 seconds. The Starter plan stays awake.

### What keeps it light
- Cloud saves are written only when gold, buildings, army or trees change, at most once every 10 s,
  plus once when the tab is hidden or closed. Grains are recomputed from `updated_at` on load.
- Friend requests arrive through Supabase Realtime instead of polling.
- Battle history keeps only the newest 5 attacks and 5 defenses per player. Recording a battle
  deletes that player's older `battle_logs` rows, and the local copy inside the cloud save is capped
  the same way (run `supabase/battle_history_limit.sql` once to update an existing database).
- Security policies use `(select auth.uid())`, filtered columns are indexed, and chat usernames and
  the 1 message per second limit are enforced by the database.
- The server gzips text, caches art, sounds and fonts in the browser, serves the Supabase library
  and fonts itself, and puts the Supabase settings in `/config.js` so pages skip a request.

## Interface

The village fills the screen in a Clash of Clans layout: level and XP top-left, resources top-right
(gear menu for volume and log out), **Attack!** bottom-left, **Edit** and **Shop** bottom-right, zoom
on the right edge and chat in a drawer on the left. Styles are in `public/theme.css` (colours,
buttons, panels, shared with the login page) and `public/game.css` (game layout). Fonts are
Lilita One and Nunito (SIL Open Font License), subset and stored in `public/fonts`.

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

## Construction

**Buy, place, confirm.** Buying a building in the Shop closes the Shop and puts the new building on the map
(on the free spot nearest the middle of the screen) with the grid showing: green means you can build there,
red means the spot is taken. Drag it (or tap the ground) to move it, then tap the green **check** to start
construction, or the red **X** to cancel. The X costs nothing: the paid-for building waits in the Edit tray.
Enter and Escape work as check and X. Walls and multi-buys still go to the Edit tray.

When you place a **new** building (this way or from the Edit tray) it becomes a building site and only starts working
when its timer ends (moving a building you already own does not restart anything). An orange bar above the
site shows the time left, and tapping it shows the countdown. While a site is open:

- Farms do not make grains, Houses do not add population, Bonfires do not hold troops, Cannons and
  training buildings are not part of your defence or usable yet.
- The Bonfire uses its own two stage art (`public/images/bonfire-build-1.png` marked ground and stakes,
  `bonfire-build-2.png` stone ring and logs, fading into the finished fire). Every other building gets a
  generic site: dirt plot, corner stakes with rope, and the real sprite rising out of the ground.
- The timer is saved with the base (browser and cloud), keeps running while the game is closed, and a
  Farm that finishes while you are away starts producing only from that moment.
- Other players who attack you do not see buildings that are still under construction.
- Taking a site back into storage cancels its progress.

Durations (seconds) live at the top of `server.js` in `BUILD_TIME`, `TRAIN_BUILD_TIME` and `BUILD_DEFAULT`
and are sent to the game as `build` in `/api/buildings`; the Shop shows each building's build time.

| Building | Time | Building | Time |
| -------- | ---- | -------- | ---- |
| Wall | 3 s | Archery Lodge | 1 m 15 s |
| Bonfire | 20 s | Guard Tower | 1 m 30 s |
| Farm | 30 s | Mage Sanctum | 2 m |
| Peasant Lodge | 30 s | Witch Garden | 2 m 30 s |
| House | 45 s | Frost Baths, Stable | 3 m |
| Bank | 45 s | Hero Gate | 5 m |
| Cannon | 1 m | Barracks | 1 m |
| Magical University | 4 m | Knights University | 4 m |
| Town Hall | instant | Any other building | 20 s |

The **Courier Post** and its **Fast Freddy** troop were removed (the art stays on disk but the building no longer appears in the Shop and old saves drop it).

## Gold storage and Banks

Gold is capped by storage. A village holds **20,000 gold** (`GOLD_CAP_BASE` in `public/game.js`), and each
finished **Bank** adds **+20,000** (`BANK_GOLD` in `server.js`). You can own at most **3** Banks (`BANK_MAX`), for a
maximum of 80,000 gold. Selling grains, Auto-sell and battle loot stop at the cap: while storage is full the market
will not sell, Auto-sell keeps the grains, and loot that does not fit is left behind. Gold you already hold above
the cap is kept, but nothing more comes in until you spend below it. Tap a Bank to see your storage. The Bank
replaced the Gold Guild (same art, building 34), and the Gold Peasant troop was removed.

## Shop prices

Every building has its own **gold** and **grains** price in `game-config.js`. Edit the numbers and restart the server. Training troops is priced separately (`TRAIN` in `server.js`). Auto-sell turns grains into gold as they are collected, so switch it off to save up.

## Unit levels (Universities)

Build a **Magical University** (building 4) or **Knights University** (building 10) to unlock troop levels. Tap a finished university to open its upgrade panel:

- **Magical University:** Mage, Witch, Frozen Franky
- **Knights University:** Swordsman, Pikeman, Archer, Horseman, Invincible

Each upgrade costs gold and is instant; every level above 1 adds **+10% HP and damage** (`UNIT_LEVEL_BONUS` in `public/game.js`). Troops stop at **level 5** (`MAX_UNIT_LEVEL`); the upgrade price is based on the troop's training cost and its current level. Levels are saved per troop type in the save's `inv._unitLv`, so they follow the account across devices. Buildings and troop lists are configured in `game-config.js` and `server.js` (`UNIVERSITIES`).

## Guild Hall

Every village has a **wrecked 3x3 house** (building 32, drawn as a ruin from its own art). Tap it to repair
it for **8,000 gold and 2,000 grains**; it then becomes a building site for **2 minutes** and turns into the
**Guild Hall**. Tap the finished Guild Hall to **create a guild** (name 3 to 24 characters) or **join one**
(search by name, up to 30 members). Members see their guild and can leave; when the leader leaves, the
longest-serving member takes over, and an empty guild is deleted. The Guild Hall is never sold in the Shop,
cannot be put back into storage, and a wrecked one is not part of your base in battles or friend visits.

**Guild chat:** once the Guild Hall is finished, a **Guild** tab appears in the chat drawer next to Global and
Friends. Members see the guild's last 50 messages and new ones arrive live; a red badge counts unread guild
messages. Only members can read or post (enforced by the database), with the same 1 message per second limit.
Old guild messages can be cleaned up with `public.prune_guild_messages()` (see the end of `schema.sql`).

Cost, build time and position: `GUILD_HALL_REPAIR` and `BUILD_TIME` in `server.js`, `GUILD_HALL_POS` in
`public/game.js`. Guilds need an online account and the **Guilds** section of `supabase/schema.sql`
(re-run the file); the database checks that the player's saved Guild Hall is repaired and finished.

## Houses and population

The counter shows **trained troops / maximum**; every troop counts as 1. A new game's maximum is **5**
(`START_POP`) and it can reach **20** (`MAX_POP`). Each placed **House** adds **+5** population, and you can own at
most **3** Houses (placed + unplaced). The House limit and bonus are set
at the top of `server.js` (`HOUSE_MAX`, `HOUSE_POP`; the price is in `prices.js`); its art is
`images/buildings/house.png`. The population counter sits next to the grains in
the toolbar.

## Files

| File                    | Purpose                                                     |
| ----------------------- | ----------------------------------------------------------- |
| `public/guild.js`       | Guild Hall panel: create, join and leave guilds              |
| `public/grassland.js`   | Deterministic 32x32 grass map generator (browser + Node)     |
| `public/wall.js`        | Wooden wall drawing (joins neighbouring walls)               |
| `public/render.js`      | 2:1 isometric renderer (slab, tiles, grid, tile picking)     |
| `public/index.html`     | Game page (HUD markup)                                       |
| `public/theme.css`      | Shared Clash-style theme: colours, buttons, panels, fonts    |
| `public/game.css`       | Game layout: HUD, chat drawer, edit tray, modals, battle     |
| `public/ui.js`          | Chat drawer, settings menu, notification dots                |
| `public/zoom.js`        | Full-screen zoom and pan                                     |
| `public/auth.js`        | Login check and throttled cloud save                         |
| `render.yaml`           | Render Blueprint                                             |
| `supabase/schema.sql`   | Database tables, policies, functions (re-runnable)           |
| `public/grassland.json` | Exported map data for the game                               |
| `generate-map.js`       | Regenerates `public/grassland.json`                          |
| `server.js`             | Express server: API, caching, gzip, health check             |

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

The game opens on `/login.html` (create account or log in) and redirects there when you are signed out; use **Log out** in the gear menu to switch accounts. Progress is saved to
your account automatically (and still to localStorage). Without the env vars the
game works exactly as before, locally.

**One active device:** each login claims the account in Supabase user metadata. Logging in on another device replaces that claim, signs the older device out, and revokes its refresh token; the older device also checks on resume and receives a Realtime hint, so it cannot stay active. Switching devices just means logging in again on the device you want to use.

## Admin panel

Open `/admin` (or the **Admin panel** button that admins see in the gear menu)
and log in with an account from the `admins` table. The panel is backed by the
`SECURITY DEFINER` functions in `supabase/schema.sql`, so no service key or extra
environment variable is needed: every action checks `is_admin()` on the database.

- **Players**: every save, newest activity first, with gold, grains, placed
  buildings, army size and when they were last seen; search by chief name.
- **Give resources**: add gold and grains, or take them away with negative
  numbers. Players who are online see the new values after they reload.
- **Global announcement**: every online player gets the message as a banner at
  once. Players who were offline see the newest one once when they next load the
  game (if it is less than two weeks old).

Make the first admin in the Supabase SQL editor (replace the email):

```sql
insert into public.admins (user_id)
select id from auth.users where email = 'you@example.com'
on conflict do nothing;
```

Select a player and press **Delete game data** to start their village over (login, chief name and friends are kept; there is no undo).

Re-run `supabase/schema.sql` after updating: it creates `admins`,
`announcements` and the `admin_list_players` / `admin_grant` /
`admin_announce` functions.

## Troops and rally flags

Each unit has its own training building (listed in `TRAIN` in `server.js`, with cost, time and speed).
Outside Edit Base, click a training building to train. Trained troops walk to a **Bonfire** and wander around it.
Each Bonfire holds 5 troops and you can own 3 (`BONFIRE_*` in `server.js`), so training needs a free bonfire spot.
The number of troops is also limited by population (build Houses). Logic is in `public/army.js`,
sprites in `public/images/units/`. You can own one of each training building.

## Building status overlays

Every placed building shows an **HP bar** (`HP_DEFAULT`, `HP_TOWN_HALL`, `HP_BONFIRE` at the top of `public/game.js`; HP is saved with each building) only for a moment after it is hit (`HIT_BAR_MS`).
A **Bonfire** shows how many trained troops stand at it (e.g. `4/5`). A training building shows a **training progress bar** with the seconds left (and `x N` when more are queued).
You can own at most **3** Farms (`FARM_MAX` in `server.js`). Each **Farm** stacks `FARM_RATE` grains per second and shows the pile above it; tap the farm to collect.
Training is blocked until a Bonfire is placed on the land (and while all Bonfires are full); the train button explains which.

## Battle stars

Each attack earns up to 3 stars, shown live in the battle bar and on the result screen: 1 star for **50% destruction**, 1 star for destroying the **Town Hall**, and all **3 stars** for destroying every building. Stars are a score only; loot and XP are unchanged.

## Cannons

Buy a **Cannon** in the Shop (500 gold, at most **2**, **300 HP**, covers **2 x 2** tiles; other buildings cover 3 x 3). When a base with Cannons is attacked, each one picks the nearest troop within its attack radius (**8 tiles**, `CANNON_RANGE` in `public/game.js`), turns to face it (four isometric directions) and fires a cannonball. It stays on that troop until it dies or walks out of range. The price is in `prices.js` and the limit is `CANNON_MAX` in `server.js`; health, damage and reload are `HP_CANNON` / `CANNON_DAMAGE` / `CANNON_RELOAD_MS` in `public/game.js`. The radius shows as a dashed circle in Edit Base (which also shows tile gridlines) and when you point at a Cannon. The practice base has two Cannons. Art: `images/buildings/cannon.png` and `public/images/cannon-anim.png`.

## Archer Towers

Buy an **Archer Tower** in the Shop (same price as the Cannon, **1,500 gold + 500 grains**, at most **2**, **800 HP**, covers **2 x 2** tiles, 1 minute to build). In battle it locks onto the nearest troop within **7 tiles** and fires an arrow every **0.8 s** for **12 damage**, using the Archer's arrow art (`images/units/arrow.png`) and attack sound (`archer_sfx.mp3`). Its range shows as a dashed circle in Edit Base, like the Cannon's. Price is in `prices.js`, the limit is `ARCHER_TOWER_MAX` in `server.js`, and health, range, damage and reload are `HP_ARCHER_TOWER` / `ARCHER_TOWER_RANGE` / `ARCHER_TOWER_DAMAGE` / `ARCHER_TOWER_RELOAD_MS` in `public/game.js`. Art: `images/buildings/archer-tower.png` (302 px wide like all building art, but taller than 256 px: the renderer keeps the bottom edge on the footprint and lets tall art reach higher). Practice bases from rank 3 have one, from rank 7 two.

## Walls

Buy **Walls** in the Shop (level 1, wood): **50 gold** each, **1 x 1** tile, at most **100** (price in `prices.js`, `WALL_MAX` in `server.js`, `HP_WALL` = 200 in `public/game.js`). **Buy x10** adds ten at once. Walls join up with their neighbours into a fence (drawn in `public/wall.js`, icon `images/buildings/wall.png`).
Placing: in Edit, **press on empty ground and drag** to lay a row (one wall per tile you sweep over, as many as you own in storage), or drag one from the storage tray for a single piece. Drag a placed wall to move it, or onto the tray to store it.
In battle troops choose real buildings and walk around walls. If walls block every way in, they attack the nearest wall on their route. Troops can only be dropped outside the red line drawn around the opponent's base (`DEPLOY_MARGIN` in `public/game.js`), and walls give no loot, XP or destruction %, as in Clash of Clans. A damaged wall shows a small HP bar for a moment after it is hit. The practice base has a ring of 48 walls.

## Sound effects

During battles the Swordsman, Pikeman and Archer play a sound on each swing, the Mage and Witch play theirs each time they launch a projectile, a Cannon plays one on each shot, and a building plays `building_destruction.mp3` when it falls. The builder hammer loop (`building_sfx.mp3`) plays while a peasant is constructing at home. Files are in `public/sounds/`; volume and how many may overlap are set at the top of `public/sfx.js`.

## Background music

`public/sounds/base_background.mp3` loops on the home base and `attack_background.mp3` plays from **Attack!** until you return home. Browsers may hold the music until the first click. Volume is `VOLUME` in the Music section of `public/sfx.js`.

## Volume

The slider in the gear menu (top-right) sets the volume of music and sound effects together; 0 mutes. The setting is remembered in the browser.

## Global chat and friends

A cloud transition covers the screen when a raid starts, when you return from it, and when you visit or leave a friend's base. Each accepted friend also has a **View** button that shows their base, look only, until you press **Return home**. It needs the `view_friend_base` function: run `supabase/schema.sql` again.

In the Friends tab, a **green dot** marks friends who have the game open right now (Supabase Realtime Presence; no database changes).

A **Chat** drawer opens from the left edge of the screen (tabs: Global Chat / Friends). Messages are shared live between all logged-in players through Supabase Realtime (300 characters max, 1 message per second, enforced by the database). Your chat clears when you go offline (close or reload the page, log out, or lose the connection) and then shows only new messages; other players' chats are not affected and nothing is deleted from the database. Click a player's name in the chat to start a friend request, or press **+ Add Friend** at the bottom and type a username. The **Friends** tab lists incoming requests (Accept / Decline), friends and sent requests.
Run the new section at the bottom of `supabase/schema.sql` (profiles, messages, friend_requests) once in the Supabase SQL Editor. Chat needs an account; when playing locally without Supabase the panel stays disabled.

## Battles

Press **Attack!** (bottom-left; you need at least one trained unit). The game looks for another player's base through the `find_opponent()` database function (run the Battles section of `supabase/schema.sql`); if none exists, or you play locally, you get a practice base. Press **Attack!** to start the **3 minute** timer (`BATTLE_MS` in `public/game.js`), pick a unit in the tray and tap open ground to deploy it. Units walk to the nearest building and attack it; Town Halls, Guard Towers and Archery Lodges shoot back (`DEFENSE`). Every unit you deploy is **deleted from your army** right away. The battle ends when time runs out, the base is destroyed, all your troops die, or you press End Battle. Loot from a real player's base is **up to 50% of the gold and grains they hold** (`BATTLE_LOOT_SHARE`), scaled by how much you destroyed (50% destroyed gives 25% of their stash, 100% gives the full 50%), plus 10 XP per building. `find_opponent()` returns their gold and grains for this, so re-run the Battles section of `supabase/schema.sql` after updating. The practice base has no stash, so it pays 25% of each destroyed building's price in gold instead. Attacks never change the other player's real base: the loot is added to you and nothing is taken from them.

Battle animations use the extra rows of each sprite sheet in `public/images/units/`: 12-row sheets have idle (0), walk (1-4), attack (5-8) and death (11); 24-row sheets have walk (0-7), attack (9-18) and death (23). Units play their attack frames while hitting a building, melee hits throw a spark and shake the building, and fallen units lie down and fade out. Ranged troops also show a projectile: the Archer's `arrow.png`, and the Mage/Witch `mage_projectile.png` / `witch_projectile.png` (8 x 8 sheets of 64 px frames) fly toward the target and rotate with the shot.

## Bandwidth and caching

- Every image, sound, script and stylesheet URL carries `?v=<content hash>` (see `server.js`, `window.assetUrl` in `/config.js`). Versioned URLs are cached by browsers for a year (`immutable`); a deploy that changes a file changes its hash, so players fetch it once. Unversioned URLs are revalidated with ETag.
- Building art loads on demand (placed buildings, the shop when opened, the Edit tray). Cannon/bonfire sheets and unit sprites load only when first drawn. Music starts downloading after the first tap or key press, and the attack track only when a battle starts.
- Art is compressed (256-colour PNG); music is 64 kbps mono. Keep the `.png` filenames: they are the building IDs stored in saves.
