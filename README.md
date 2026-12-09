# Clash of Trash - Isometric Plain Grassland 32x32

A plain 32x32 grass field rendered in 2:1 isometric view for a Clash of Clans
style game. There are no obstacles, water or decorations: all 1024 tiles are
buildable grass.

## Run the preview

```bash
npm start          # http://localhost:3000
```

The page shows the isometric land. Hovering a tile highlights it, and the
browser tab keeps a shareable seed via `?seed=1337`.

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
