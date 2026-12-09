/* Plain grassland generator - deterministic 32x32 isometric-ready tile map.
 * Works in the browser (window.Grassland) and in Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Grassland = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VARIANTS = 4;

  var TYPE = Object.freeze({
    GRASS: 0
  });

  var TILE_TYPES = [{ id: TYPE.GRASS, name: 'Grass' }];

  /* A cell is stored as one integer: type * 4 + variant.
   * The variant only changes the shade of the grass tile. */
  function encode(type, variant) {
    return type * VARIANTS + (variant & (VARIANTS - 1));
  }

  function decode(code) {
    return { type: (code / VARIANTS) | 0, variant: code % VARIANTS };
  }

  function hash2(x, y, seed) {
    var h =
      Math.imul(x | 0, 374761393) ^
      Math.imul(y | 0, 668265263) ^
      Math.imul(seed | 0, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function valueNoise(x, y, seed) {
    var x0 = Math.floor(x);
    var y0 = Math.floor(y);
    var tx = x - x0;
    var ty = y - y0;
    tx = tx * tx * (3 - 2 * tx);
    ty = ty * ty * (3 - 2 * ty);

    var a = hash2(x0, y0, seed);
    var b = hash2(x0 + 1, y0, seed);
    var c = hash2(x0, y0 + 1, seed);
    var d = hash2(x0 + 1, y0 + 1, seed);

    var top = a + (b - a) * tx;
    var bottom = c + (d - c) * tx;
    return top + (bottom - top) * ty;
  }

  function fbm(x, y, seed) {
    return (
      0.6 * valueNoise(x, y, seed) +
      0.3 * valueNoise(x * 2.1, y * 2.1, seed + 91) +
      0.1 * valueNoise(x * 4.3, y * 4.3, seed + 311)
    );
  }

  /* Plain land: every cell is grass. The seed only shifts the soft shade
   * patches so two maps do not look identical, nothing else is placed. */
  function generateGrassland(seed, size) {
    seed = (seed === undefined ? 1337 : seed) >>> 0;
    size = size || 32;
    var noiseSeed = (seed ^ 0x9e3779b9) >>> 0;
    var tiles = [];

    for (var y = 0; y < size; y++) {
      var row = [];
      for (var x = 0; x < size; x++) {
        var n = fbm(x * 0.14, y * 0.14, noiseSeed);
        var variant = n < 0.44 ? 0 : n < 0.6 ? 1 : 2;
        row.push(encode(TYPE.GRASS, variant));
      }
      tiles.push(row);
    }

    return {
      name: 'Plain Grassland',
      size: size,
      seed: seed,
      projection: 'isometric',
      variants: VARIANTS,
      tileTypes: TILE_TYPES.map(function (t) {
        return { id: t.id, name: t.name };
      }),
      tiles: tiles
    };
  }

  return {
    TYPE: TYPE,
    TILE_TYPES: TILE_TYPES,
    VARIANTS: VARIANTS,
    encode: encode,
    decode: decode,
    hash2: hash2,
    generateGrassland: generateGrassland
  };
});
