/* art.js — every pixel in this game is generated here at load time.
   No image files: tiles, actors, props, effects and icons are all rasterised
   onto offscreen canvases so the whole game is a handful of text files. */
'use strict';

/* Tile ids. Anything listed in SOLID_TILES blocks movement. */
const T = {
  VOID: 0, GRASS: 1, GRASS2: 2, FLOWERS: 3, DIRT: 4, PATH: 5, WATER: 6, SHORE: 7,
  STONE: 8, STONE2: 9, WALLTOP: 10, WALLFACE: 11, WOOD: 12, RUBBLE: 13,
  GRAVEL: 14, BRIDGE: 15, TALLGRASS: 16, CRACK: 17, MOSS: 18, CARPET: 19, PIT: 20
};
const TILE_COUNT = 21;
const SOLID_TILES = new Set([T.VOID, T.WATER, T.WALLTOP, T.WALLFACE, T.PIT]);
const WATER_TILES = new Set([T.WATER]);

const Art = (() => {

  const tiles = { canvas: null, frames: 3 };
  const act = {};      // animated actor sprite sets
  const props = {};    // static world decorations
  const fx = {};       // combat / feedback effects
  const icons = {};    // 12x12 UI glyphs

  // ---------------------------------------------------------------- palettes

  const C = {
    grass:  '#3e6b3a', grassLo: '#335a30', grassHi: '#4f8046',
    dirt:   '#7a5c3c', dirtLo: '#654a2f', dirtHi: '#8d6d49',
    path:   '#9c8055', pathLo: '#846a45',
    water:  '#2b5c8a', waterLo: '#20456a', waterHi: '#3f7cb0',
    sand:   '#c2ad7c',
    stone:  '#565064', stoneLo: '#413c4d', stoneHi: '#6b6479',
    wall:   '#3a3546', wallLo: '#2a2634', wallHi: '#4d4760',
    wood:   '#6b4a2a', woodLo: '#523822', woodHi: '#8a6238',
    moss:   '#4a6b3e',
    bark:   '#5a3f28', barkLo: '#422e1d',
    leaf:   '#3d8446', leafLo: '#2c6432', leafHi: '#55a55c',
    pine:   '#2d6446', pineHi: '#3d8659',
    bone:   '#ddd6c0', boneLo: '#b0a88e', boneDk: '#7d7660',
    blood:  '#8e2b32',
    gold:   '#d9a520', goldHi: '#f3d060', goldLo: '#9c7414',
    steel:  '#b9c2d4', steelHi: '#e4ebf7', steelLo: '#7d879b',
    dark:   '#171320', night: '#0d0b12',
    flame:  '#f2a33c', flameHi: '#ffe08a', flameLo: '#d1622a',
    magic:  '#6fd4e8', magicHi: '#c4f4ff', magicLo: '#2f7fa8',
    poison: '#7fc23f', poisonLo: '#4d7d24',
    cloth:  '#8c3f4a', clothLo: '#6a2b35'
  };

  // ------------------------------------------------------------------ tiles
  /* Tiles are TPX square. At 32 that is four times the pixels a 16px tile had,
     so the textures below are not the old ones scaled up: grass grows actual
     blades, flagstones get mortar joints and a bevel, water gets fine crests.
     Everything is drawn from a seeded RNG, so a tile looks the same each run. */

  /** Scatter deterministic speckles over a tile to break up flat colour. */
  function speckle(g, x, y, rng, color, n, size) {
    for (let i = 0; i < n; i++) {
      const px = x + rng.int(0, TPX - 1), py = y + rng.int(0, TPX - 1);
      R(g, px, py, size || 1, size || 1, color);
    }
  }

  /** Short upright strokes — grass, moss fuzz, reed stubble. */
  function blades(g, x, y, rng, n, colors, hMin, hMax, yMin) {
    for (let i = 0; i < n; i++) {
      const px = x + rng.int(1, TPX - 2);
      const py = y + rng.int(yMin == null ? 4 : yMin, TPX - 2);
      const h = rng.int(hMin, hMax);
      LINE(g, px, py, px + rng.int(-1, 1), py - h, rng.pick(colors));
    }
  }

  /** A rough stone block with a lit top-left and a shaded bottom-right. */
  function block(g, bx, by, bw, bh, base, hi, lo) {
    R(g, bx, by, bw, bh, base);
    R(g, bx, by, bw, 1, hi);
    R(g, bx, by, 1, bh, hi);
    R(g, bx, by + bh - 1, bw, 1, lo);
    R(g, bx + bw - 1, by, 1, bh, lo);
  }

  function drawTile(g, id, x, y, frame, rng) {
    const S = TPX;
    switch (id) {
      case T.VOID:
        R(g, x, y, S, S, C.night);
        speckle(g, x, y, rng, '#141120', 20);
        speckle(g, x, y, rng, '#0a0810', 14);
        break;

      case T.GRASS:
        R(g, x, y, S, S, C.grass);
        speckle(g, x, y, rng, C.grassLo, 40);
        speckle(g, x, y, rng, C.grassHi, 26);
        speckle(g, x, y, rng, '#2b4d29', 12);
        blades(g, x, y, rng, 14, [C.grassHi, '#5c9450', C.grassLo], 2, 4, 2);
        break;

      case T.GRASS2:
        R(g, x, y, S, S, C.grassLo);
        speckle(g, x, y, rng, C.grass, 46);
        speckle(g, x, y, rng, '#2b4d29', 20);
        speckle(g, x, y, rng, C.grassHi, 8);
        blades(g, x, y, rng, 10, [C.grass, '#2b4d29'], 2, 4, 2);
        break;

      case T.FLOWERS: {
        R(g, x, y, S, S, C.grass);
        speckle(g, x, y, rng, C.grassHi, 30);
        speckle(g, x, y, rng, C.grassLo, 20);
        blades(g, x, y, rng, 8, [C.grassHi, '#5c9450'], 2, 4, 2);
        const petals = ['#e8d15a', '#dc6f8e', '#e2e6ef', '#c98adf'];
        for (let i = 0; i < 7; i++) {
          const px = x + rng.int(4, S - 5), py = y + rng.int(5, S - 6);
          const col = rng.pick(petals), lo = shade(col, -0.25);
          LINE(g, px, py + 5, px, py + 1, '#3f7a3c');    // stem
          // five petals rounded off at the corners, lit centre
          R(g, px - 2, py, 2, 1, col); R(g, px + 1, py, 2, 1, lo);
          R(g, px, py - 2, 1, 2, col); R(g, px, py + 1, 1, 2, lo);
          P(g, px - 1, py - 1, col); P(g, px + 1, py - 1, col);
          P(g, px - 1, py + 1, lo);  P(g, px + 1, py + 1, lo);
          P(g, px, py, '#f6efb8');
        }
        break;
      }

      case T.TALLGRASS:
        R(g, x, y, S, S, C.grass);
        speckle(g, x, y, rng, C.grassLo, 30);
        speckle(g, x, y, rng, C.grassHi, 14);
        for (let i = 0; i < 20; i++) {
          const px = x + rng.int(1, S - 2), py = y + rng.int(18, S - 2);
          const h = rng.int(5, 10), tip = px + rng.int(-2, 2);
          const col = rng.chance(0.5) ? C.grassHi : '#5c9450';
          const mid = Math.round(h * 0.55);
          LINE(g, px, py, Math.round((px + tip) / 2), py - mid, col);
          LINE(g, Math.round((px + tip) / 2), py - mid, tip, py - h, col);
          if (rng.chance(0.25)) P(g, tip, py - h - 1, '#7fb46a');
        }
        break;

      case T.DIRT:
        R(g, x, y, S, S, C.dirt);
        speckle(g, x, y, rng, C.dirtLo, 42);
        speckle(g, x, y, rng, C.dirtHi, 24);
        for (let i = 0; i < 5; i++)   // small stones pressed into the earth
          R(g, x + rng.int(1, S - 4), y + rng.int(1, S - 4), rng.int(2, 3), 2, '#9a7c58');
        break;

      case T.PATH:
        R(g, x, y, S, S, C.path);
        speckle(g, x, y, rng, C.pathLo, 44);
        speckle(g, x, y, rng, '#b19768', 26);
        for (let i = 0; i < 6; i++) {   // trodden pebbles, lit from above
          const px = x + rng.int(1, S - 6), py = y + rng.int(1, S - 5);
          const w = rng.int(3, 5), h = rng.int(2, 3);
          R(g, px, py, w, h, '#8a7350');
          R(g, px, py, w, 1, '#c0a77a');
        }
        break;

      case T.GRAVEL:
        // village square: warm crushed stone, not the cold dungeon grey
        R(g, x, y, S, S, '#8e8574');
        for (let i = 0; i < 20; i++) {
          const px = x + rng.int(0, S - 4), py = y + rng.int(0, S - 3);
          const w = rng.int(2, 4), h = rng.int(1, 2);
          R(g, px, py, w, h, rng.pick(['#988f7d', '#837b6b', '#9e9482']));
        }
        speckle(g, x, y, rng, '#a89e88', 12);
        speckle(g, x, y, rng, '#786f61', 8);
        break;

      case T.WATER: {
        R(g, x, y, S, S, C.water);
        speckle(g, x, y, rng, C.waterLo, 26);
        speckle(g, x, y, rng, '#356e9c', 18);
        // Wave crests shift horizontally with the animation frame.
        for (let i = 0; i < 5; i++) {
          const wy = y + 4 + i * 6 + ((frame + i) % 2) * 2;
          const wx = x + ((frame * 9 + i * 11) % (S - 4));
          R(g, wx, wy, 7, 1, C.waterHi);
          R(g, wx + 1, wy + 1, 5, 1, '#4e8fc0');
          R(g, x + (wx + 15 - x) % (S - 6), wy + 4, 5, 1, '#356e9c');
        }
        break;
      }

      case T.SHORE:
        R(g, x, y, S, S, C.sand);
        speckle(g, x, y, rng, '#a8935f', 40);
        speckle(g, x, y, rng, '#d6c493', 26);
        for (let i = 0; i < 4; i++)   // shells and grit
          P(g, x + rng.int(0, S - 1), y + rng.int(0, S - 1), '#efe6c4');
        break;

      case T.BRIDGE:
        R(g, x, y, S, S, C.wood);
        for (let i = 0; i < 4; i++) {          // four planks across the tile
          const py = y + i * 8;
          R(g, x, py, S, 1, C.woodLo);
          R(g, x, py + 1, S, 1, shade(C.wood, 0.06));
          R(g, x, py + 7, S, 1, '#42301c');
          speckle(g, x, py + 2, rng, C.woodHi, 3);
          for (const nx of [x + 3, x + S - 5]) P(g, nx, py + 4, '#3a3444');   // nails
        }
        R(g, x, y, 1, S, C.woodLo); R(g, x + S - 1, y, 1, S, C.woodLo);
        break;

      case T.STONE: {
        // flagstones: two courses of offset blocks with mortar between
        R(g, x, y, S, S, '#3b3746');
        const off = rng.chance(0.5) ? 0 : 8;
        for (let r = 0; r < 2; r++) {
          for (let bx = -off + (r ? 8 : 0); bx < S; bx += 16) {
            const w = Math.min(15, S - Math.max(0, bx)) - (bx < 0 ? 0 : 1);
            if (w < 3) continue;
            block(g, x + Math.max(0, bx), y + r * 16 + 1,
                  w, 14, C.stone, C.stoneHi, C.stoneLo);
          }
        }
        speckle(g, x, y, rng, C.stoneLo, 22);
        speckle(g, x, y, rng, C.stoneHi, 10);
        break;
      }

      case T.STONE2:
        R(g, x, y, S, S, C.stoneLo);
        speckle(g, x, y, rng, C.stone, 46);
        speckle(g, x, y, rng, '#33303c', 26);
        speckle(g, x, y, rng, C.stoneHi, 8);
        break;

      case T.CRACK: {
        R(g, x, y, S, S, C.stone);
        speckle(g, x, y, rng, C.stoneLo, 24);
        // a fissure that wanders down the tile, with two hairline branches
        let cx = x + rng.int(4, S - 5);
        for (let py = y; py < y + S; py++) {
          P(g, cx, py, '#2e2b38');
          if (rng.chance(0.35)) P(g, cx + 1, py, '#443f52');
          cx = clamp(cx + rng.int(-1, 1), x + 1, x + S - 2);
          if (rng.chance(0.10)) LINE(g, cx, py, cx + rng.int(-6, 6), py + rng.int(2, 5), '#3a3644');
        }
        break;
      }

      case T.MOSS:
        R(g, x, y, S, S, C.stone);
        speckle(g, x, y, rng, C.stoneLo, 18);
        for (let i = 0; i < 26; i++) {
          const px = x + rng.int(0, S - 4), py = y + rng.int(0, S - 3);
          R(g, px, py, rng.int(2, 4), rng.int(1, 3), rng.chance(0.5) ? C.moss : '#3d5c33');
        }
        blades(g, x, y, rng, 8, ['#5c8a46', '#3d5c33'], 2, 4, 2);
        break;

      case T.CARPET: {
        R(g, x, y, S, S, '#5c2230');
        speckle(g, x, y, rng, '#6d2a3a', 34);
        speckle(g, x, y, rng, '#4a1b26', 18);
        R(g, x, y, S, 2, '#7d3446'); R(g, x, y + S - 2, S, 2, '#41161f');
        // woven gold diamonds down the middle
        const dia = [1, 3, 5, 3, 1];
        for (let i = 3; i < S - 6; i += 10)
          for (let k = 0; k < 5; k++)
            R(g, x + i + 2 - (dia[k] - 1) / 2, y + S / 2 - 2 + k, dia[k], 1,
              k < 2 ? C.gold : C.goldLo);
        break;
      }

      case T.WOOD:
        R(g, x, y, S, S, C.wood);
        for (let i = 0; i < S; i += 8) {
          R(g, x, y + i, S, 1, C.woodLo);
          R(g, x, y + i + 1, S, 1, shade(C.wood, 0.08));
          // grain
          for (let k = 0; k < 3; k++) {
            const gx = x + rng.int(1, S - 8), gy = y + i + rng.int(3, 6);
            R(g, gx, gy, rng.int(4, 7), 1, shade(C.wood, -0.12));
          }
        }
        speckle(g, x, y, rng, C.woodHi, 14);
        break;

      case T.RUBBLE:
        R(g, x, y, S, S, C.stoneLo);
        speckle(g, x, y, rng, '#33303c', 20);
        for (let i = 0; i < 14; i++) {
          const px = x + rng.int(0, S - 7), py = y + rng.int(0, S - 6);
          const w = rng.int(3, 7), h = rng.int(3, 5);
          const base = rng.pick([C.stone, C.stoneHi, '#443f52']);
          R(g, px, py, w, h, base);
          R(g, px, py, w, 1, shade(base, 0.2));
          R(g, px, py + h - 1, w, 1, shade(base, -0.25));
        }
        break;

      case T.WALLTOP:
        R(g, x, y, S, S, C.wall);
        speckle(g, x, y, rng, C.wallLo, 34);
        speckle(g, x, y, rng, C.wallHi, 16);
        R(g, x, y, S, 2, C.wallHi);
        R(g, x, y + S - 1, S, 1, C.wallLo);
        break;

      case T.WALLFACE: {
        // Dungeon wall seen from the front: courses of bevelled blocks.
        R(g, x, y, S, S, C.wallLo);
        R(g, x, y, S, 3, C.wallHi);
        for (let r = 0; r < 2; r++) {
          const ry = y + 4 + r * 14, off = r * 8;
          for (let bx = -off; bx < S; bx += 16) {
            const px = x + Math.max(0, bx);
            const w = Math.min(15, S - Math.max(0, bx));
            if (w < 3) continue;
            block(g, px, ry, w, 12, C.wall, '#565068', '#241f2e');
            speckle(g, px, ry, rng, '#322e3e', 5);
          }
        }
        R(g, x, y + S - 2, S, 2, '#1d1a26');
        break;
      }

      case T.PIT:
        R(g, x, y, S, S, '#0a0810');
        R(g, x, y, S, 3, '#1b1826');
        R(g, x, y + 3, S, 1, '#12101c');
        speckle(g, x, y, rng, '#12101c', 16);
        break;
    }
  }

  function buildTiles() {
    const g = mkCanvas(TILE_COUNT * TPX, tiles.frames * TPX);
    for (let f = 0; f < tiles.frames; f++) {
      for (let id = 0; id < TILE_COUNT; id++) {
        // Same seed per tile id across frames keeps static texture stable.
        drawTile(g, id, id * TPX, f * TPX, f, RNG(id * 7919 + 13));
      }
    }
    tiles.canvas = g.canvas;
  }

  // ------------------------------------------------------ terrain blending

  /* A square grid reads as squares wherever two terrains meet. For every tile
     that borders a "higher" terrain we blit an overlay: the neighbour's own
     texture, masked by a ragged edge that spills a few pixels into this tile
     plus a few detached tufts. Grass therefore grows over the lip of a path, moss
     creeps across flagstones, and sand feathers into water.

     `prio` decides who spills onto whom (higher wins; equal means no seam, so
     GRASS/GRASS2 stay interchangeable). `src` is the texture to sample, which
     lets FLOWERS bleed as plain grass instead of scattering petals on a road.
     Tiles missing from this table — walls, void, wood, bridge, carpet — never
     bleed and never receive, because their hard edges are intentional. */
  const TERRAIN = {
    [T.WATER]:     { prio: 1, src: T.WATER },
    [T.SHORE]:     { prio: 2, src: T.SHORE },
    [T.PATH]:      { prio: 3, src: T.PATH },
    [T.GRAVEL]:    { prio: 3, src: T.GRAVEL },
    [T.DIRT]:      { prio: 4, src: T.DIRT },
    [T.STONE]:     { prio: 5, src: T.STONE },
    [T.STONE2]:    { prio: 5, src: T.STONE2 },
    [T.CRACK]:     { prio: 5, src: T.CRACK },
    [T.RUBBLE]:    { prio: 5, src: T.RUBBLE },
    [T.GRASS]:     { prio: 6, src: T.GRASS },
    [T.GRASS2]:    { prio: 6, src: T.GRASS2 },
    [T.FLOWERS]:   { prio: 6, src: T.GRASS },
    [T.MOSS]:      { prio: 6, src: T.MOSS },
    [T.TALLGRASS]: { prio: 7, src: T.TALLGRASS }
  };

  // sides 0..3 = N/E/S/W, 4..7 = NE/SE/SW/NW
  const EDGE_VARIANTS = 4;
  const edges = {};

  /** Map (i along the edge, j into the tile) onto a pixel for the given side. */
  function edgePut(g, side, i, j) {
    const N = TPX - 1;
    if (i < 0 || i > N || j < 0 || j > N) return;
    if (side === 0) P(g, i, j, '#fff');
    else if (side === 1) P(g, N - j, i, '#fff');
    else if (side === 2) P(g, i, N - j, '#fff');
    else P(g, j, i, '#fff');
  }

  function edgeMask(side, variant) {
    const g = mkCanvas(TPX, TPX);
    const rng = RNG(side * 977 + variant * 131 + 7);
    if (side < 4) {
      // A ragged band hugging one edge, its depth wandering column by column.
      // At TPX=32 the wander is finer-grained than the band is deep, which is
      // what stops the seam reading as a row of teeth.
      const depth = [];
      let d = rng.int(8, 12);
      for (let i = 0; i < TPX; i++) {
        d = clamp(d + rng.int(-2, 2), 4, 16);
        depth.push(d);
      }
      for (let i = 0; i < TPX; i++)
        for (let j = 0; j < depth[i]; j++) edgePut(g, side, i, j);
      // stragglers: clumps that reach past the band into the neighbouring tile
      for (let k = 0; k < 5; k++) {
        const i = rng.int(2, TPX - 6), wdt = rng.int(2, 4), extra = rng.int(3, 8);
        for (let w = 0; w < wdt; w++)
          for (let j = 0; j < extra; j++) edgePut(g, side, i + w, depth[i + w] + j);
      }
    } else {
      // diagonal: a lumpy blob tucked into the corner
      const cx = (side === 4 || side === 5) ? TPX : 0;
      const cy = (side === 5 || side === 6) ? TPX : 0;
      const r = rng.range(9, 14);
      for (let y = 0; y < TPX; y++)
        for (let x = 0; x < TPX; x++) {
          const wob = (rng.float() - 0.5) * 3.2;
          if (dist(x + 0.5, y + 0.5, cx, cy) + wob <= r) P(g, x, y, '#fff');
        }
    }
    return g.canvas;
  }

  function buildTileEdges() {
    const masks = [];
    for (let s = 0; s < 8; s++) {
      masks[s] = [];
      for (let v = 0; v < EDGE_VARIANTS; v++) masks[s][v] = edgeMask(s, v);
    }
    for (const key in TERRAIN) {
      const src = TERRAIN[key].src;
      const per = [];
      for (let s = 0; s < 8; s++) {
        const arr = [];
        for (let v = 0; v < EDGE_VARIANTS; v++) {
          const g = mkCanvas(TPX, TPX);
          g.drawImage(tiles.canvas, src * TPX, 0, TPX, TPX, 0, 0, TPX, TPX);
          g.globalCompositeOperation = 'destination-in';
          g.drawImage(masks[s][v], 0, 0);
          g.globalCompositeOperation = 'source-over';
          arr.push(g.canvas);
        }
        per.push(arr);
      }
      edges[key] = per;
    }
  }

  // ----------------------------------------------------------------- actors

  /* Humanoids are drawn into a 32x40 body box — two art pixels per world unit,
     which is what buys room for a brow, a nose, a cuff and a belt buckle. The
     canvas is padded all round so a swinging weapon is never clipped. */
  const HBW = 32, HBH = 40;
  const HW = 64, HH = 80, HOX = 16, HOY = 20;

  /** Draw a sword/axe blade from a pivot, at an arbitrary angle. */
  function drawWeapon(g, px, py, ang, o) {
    // weapon `len` is quoted in world units so the actor definitions stay legible
    const len = (o.len || 11) * RES;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const gx = px + ca * 6, gy = py + sa * 6;           // top of the grip
    const bx = px + ca * len, by = py + sa * len;       // point
    const perp = ang + Math.PI / 2, pc = Math.cos(perp), ps = Math.sin(perp);

    // grip, wrapped
    LINE(g, px - ca, py - sa, gx, gy, C.woodLo, 2);
    LINE(g, px + ca, py + sa, gx - ca * 2, gy - sa * 2, shade(C.wood, -0.1), 1);
    P(g, Math.round(px - ca * 2), Math.round(py - sa * 2), C.goldLo);   // pommel

    // crossguard, perpendicular to the blade
    LINE(g, gx + pc * 4, gy + ps * 4, gx - pc * 4, gy - ps * 4, o.guard || C.goldLo, 2);
    P(g, Math.round(gx + pc * 4), Math.round(gy + ps * 4), shade(o.guard || C.goldLo, 0.25));

    if (o.type === 'axe') {
      const hx = px + ca * (len - 6), hy = py + sa * (len - 6);
      LINE(g, gx, gy, hx, hy, C.woodLo, 2);
      // head: a crescent bit with a bevelled edge, not a disc
      ELL(g, hx, hy, 6, 6, o.blade || C.steel);
      ELL(g, hx - ca * 2.5, hy - sa * 2.5, 4.5, 4.5, C.stoneLo);
      ELL(g, hx + pc * 2, hy + ps * 2, 2.5, 2.5, shade(o.blade || C.steel, 0.3));
      LINE(g, hx + ca * 3 + pc * 4, hy + sa * 3 + ps * 4,
              hx + ca * 3 - pc * 4, hy + sa * 3 - ps * 4, o.edge || C.steelHi, 1);
    } else {
      LINE(g, gx, gy, bx, by, o.blade || C.steel, 2);
      // a lit edge down one side and a fuller down the middle
      LINE(g, gx + pc * 2, gy + ps * 2, bx + pc, by + ps, o.edge || C.steelHi, 1);
      LINE(g, gx - pc, gy - ps, bx - pc * 0.5, by - ps * 0.5, shade(o.blade || C.steel, -0.28), 1);
      P(g, Math.round(bx), Math.round(by), o.edge || C.steelHi);
      P(g, Math.round(bx + ca), Math.round(by + sa), o.edge || C.steelHi);
    }
  }

  /**
   * Parametric pixel humanoid. Used for the player, every NPC, bandits and
   * skeletons — the palette and head style are what make them distinct.
   * dir: 'down' | 'up' | 'side' (side is drawn facing right and flipped for left)
   *
   * Landmarks in the 32x40 box: head 10..22 across, torso 10..22, legs from
   * y=32 to the feet at y=40. Everything else hangs off those.
   */
  function drawHuman(g, o, dir, state, f) {
    const skin = o.skin, sk2 = o.skin2 || shade(o.skin, -0.25);
    const sk3 = shade(sk2, -0.22);
    const hair = o.hair, hr2 = o.hair2 || shade(o.hair, -0.3);
    const sh = o.shirt, sh2 = o.shirt2 || shade(o.shirt, -0.22);
    const shHi = shade(sh, 0.16);
    const pt = o.pants, bt = o.boot || shade(o.pants, -0.35);
    const be = o.belt || '#3a2a1a';
    const eye = o.eye || '#20161a';
    const head = o.head || 'human';

    const walking = state === 'walk';
    const attacking = state === 'attack';
    const bob = (walking && (f === 1 || f === 3)) ? -2 : (state === 'idle' && f === 1 ? -2 : 0);

    // Leg lift (walk) and stride offset (side view).
    const liftL = walking && f === 1 ? 2 : 0;
    const liftR = walking && f === 3 ? 2 : 0;
    const strideL = walking ? (f === 1 ? 4 : f === 3 ? -4 : 0) : 0;
    const strideR = -strideL;

    // Attack: lean into the swing.
    const lean = attacking ? [0, 2, 2][f] : 0;
    const ty = 20 + bob + lean;          // torso top
    const hy = 6 + bob + lean;           // head top

    const drawCape = () => {
      if (!o.cape) return;
      const cp = o.cape, cpLo = shade(cp, -0.25), cpHi = shade(cp, 0.14);
      const cy = ty + (dir === 'up' ? 0 : 2);
      const ch = 16 - lean;
      R(g, 8, cy, 16, ch, cp);
      R(g, 8, cy, 16, 2, cpHi);
      R(g, 8, cy, 2, ch, cpLo);
      R(g, 22, cy, 2, ch, cpLo);
      // folds, and a ragged hem
      for (const fx of [12, 16, 20]) R(g, fx, cy + 3, 1, ch - 5, cpLo);
      for (let i = 0; i < 5; i++) R(g, 9 + i * 3, cy + ch, 3, (i % 2) + 1, cpLo);
    };

    const drawHead = (x0, w, faceDir) => {
      const cx = x0 + w / 2;

      if (head === 'skull') {
        // cranium, then the narrower jaw below it
        R(g, x0, hy + 1, w, 10, C.bone);
        R(g, x0 + 1, hy, w - 2, 1, shade(C.bone, 0.18));
        R(g, x0 - 1, hy + 3, 1, 5, C.boneLo);
        R(g, x0 + w, hy + 3, 1, 5, C.boneLo);
        R(g, x0 + 2, hy + 11, w - 4, 3, C.boneLo);
        if (faceDir !== 'up') {
          const ex = faceDir === 'down' ? [x0 + 2, x0 + w - 6] : [x0 + w - 7];
          for (const e of ex) {
            R(g, e, hy + 5, 4, 4, '#0e0c14');
            R(g, e, hy + 5, 4, 1, '#241f2c');       // browridge shadow inside the socket
            if (o.glow) { R(g, e + 1, hy + 6, 2, 2, o.glow); P(g, e + 1, hy + 6, shade(o.glow, 0.4)); }
          }
          R(g, Math.round(cx - 1), hy + 9, 2, 2, '#0e0c14');   // nasal cavity
          for (let i = 0; i < (faceDir === 'down' ? 4 : 2); i++)
            R(g, x0 + 3 + i * 3, hy + 12, 2, 2, C.boneDk);     // teeth
        }
        return;
      }

      // skull, with the sides of the face a shade darker
      R(g, x0, hy, w, 13, skin);
      R(g, x0, hy, 1, 13, sk2);
      R(g, x0 + w - 1, hy, 1, 13, sk2);
      R(g, x0 - 1, hy + 6, 1, 4, skin);          // ears
      R(g, x0 + w, hy + 6, 1, 4, skin);
      R(g, x0, hy + 12, w, 2, sk2);              // jaw shadow

      if (head === 'hood') {
        const hd = o.hood || C.clothLo, hdLo = shade(hd, -0.25), hdHi = shade(hd, 0.14);
        R(g, x0 - 2, hy - 2, w + 4, 8, hd);      // cowl over the crown
        R(g, x0 - 2, hy - 2, w + 4, 2, hdHi);
        R(g, x0 - 2, hy + 5, 3, 9, hd);          // and down both cheeks
        R(g, x0 + w - 1, hy + 5, 3, 9, hd);
        R(g, x0 - 2, hy + 5, 1, 9, hdLo);
        R(g, x0 + w + 1, hy + 5, 1, 9, hdLo);
        if (faceDir !== 'up') {
          R(g, x0 + 1, hy + 4, w - 2, 7, '#1b1622');       // face lost in shadow
          const e = o.glow || '#c96a3a';
          if (faceDir === 'down') { R(g, x0 + 2, hy + 6, 2, 2, e); R(g, x0 + w - 4, hy + 6, 2, 2, e); }
          else R(g, x0 + w - 4, hy + 6, 2, 2, e);
        }
        R(g, x0 - 1, hy + 13, w + 2, 2, hdLo);   // the cowl's shoulder line
        return;
      }

      // hair
      if (faceDir === 'up') {
        R(g, x0 - 2, hy - 2, w + 4, 15, hair);
        R(g, x0 - 1, hy - 2, w + 2, 3, shade(hair, 0.12));
        R(g, x0 + 2, hy + 8, w - 4, 6, hr2);
        for (let i = 0; i < 3; i++) R(g, x0 + 1 + i * 4, hy + 2, 1, 8, hr2);   // strands
      } else {
        R(g, x0 - 2, hy - 2, w + 4, 7, hair);
        R(g, x0 - 1, hy - 2, w + 2, 2, shade(hair, 0.15));
        R(g, x0 - 2, hy + 4, 2, 6, hr2);
        R(g, x0 + w, hy + 4, 2, 6, hr2);
        R(g, x0 + 1, hy + 4, w - 2, 1, shade(hair, -0.45));    // fringe shadow on the brow
        if (o.longHair) { R(g, x0 - 2, hy + 8, 2, 8, hr2); R(g, x0 + w, hy + 8, 2, 8, hr2); }
      }

      if (faceDir === 'down') {
        R(g, x0 + 2, hy + 6, 2, 2, eye); R(g, x0 + w - 4, hy + 6, 2, 2, eye);
        P(g, x0 + 2, hy + 6, shade(eye, 0.45)); P(g, x0 + w - 4, hy + 6, shade(eye, 0.45));
        R(g, Math.round(cx - 1), hy + 8, 2, 2, sk3);           // nose
        if (o.beard) {
          R(g, x0, hy + 9, w, 5, o.beard);
          R(g, x0 + 1, hy + 9, w - 2, 1, shade(o.beard, 0.18));
          R(g, x0 + 2, hy + 10, w - 4, 1, shade(o.beard, -0.3));
        } else {
          R(g, Math.round(cx - 2), hy + 11, 4, 1, sk3);        // mouth
        }
      } else if (faceDir === 'side') {
        R(g, x0 + w - 5, hy + 6, 2, 2, eye);
        P(g, x0 + w - 5, hy + 6, shade(eye, 0.45));
        R(g, x0 + w, hy + 7, 2, 2, skin);                      // nose in profile
        P(g, x0 + w + 1, hy + 9, sk3);
        if (o.beard) {
          R(g, x0 + 2, hy + 9, w - 1, 5, o.beard);
          R(g, x0 + 2, hy + 9, w - 1, 1, shade(o.beard, 0.18));
        } else {
          R(g, x0 + w - 4, hy + 11, 3, 1, sk3);
        }
      }

      if (o.helm) {
        const hm = o.helm, hmHi = shade(hm, 0.25), hmLo = shade(hm, -0.2);
        R(g, x0 - 2, hy - 4, w + 4, 8, hm);
        R(g, x0 - 1, hy - 4, w + 2, 2, hmHi);
        R(g, x0 - 2, hy + 3, w + 4, 1, hmLo);
        R(g, x0 - 2, hy + 4, 2, 7, hm);        // cheek guards
        R(g, x0 + w, hy + 4, 2, 7, hm);
        R(g, x0 - 2, hy + 4, 1, 7, hmLo);
        R(g, x0 + w + 1, hy + 4, 1, 7, hmLo);
        if (faceDir === 'down') R(g, Math.round(cx - 1), hy - 3, 2, 8, hmLo);   // nasal bar
        if (o.plume) {
          const px = faceDir === 'side' ? x0 : Math.round(cx - 2);
          R(g, px, hy - 9, 4, 6, o.plume);
          R(g, px, hy - 9, 1, 6, shade(o.plume, 0.25));
        }
      }
    };

    // ---- side view -------------------------------------------------------
    if (dir === 'side') {
      // back leg / arm first so the front ones overlap them
      R(g, 10 + strideR, 32 - liftR, 8, 8, shade(pt, -0.2));
      R(g, 10 + strideR, 36 - liftR, 9, 4, shade(bt, -0.15));

      drawCape();

      // torso, thicker at the chest than the waist
      R(g, 10, ty, 12, 12, sh);
      R(g, 10, ty, 2, 12, sh2);
      R(g, 20, ty, 2, 12, shHi);
      R(g, 11, ty, 10, 1, shHi);
      R(g, 10, ty + 10, 12, 3, be);
      R(g, 14, ty + 11, 4, 2, shade(be, 0.5));      // buckle

      // front leg
      R(g, 12 + strideL, 32 - liftL, 8, 8, pt);
      R(g, 12 + strideL, 32 - liftL, 2, 8, shade(pt, 0.12));
      R(g, 12 + strideL, 36 - liftL, 9, 4, bt);
      R(g, 12 + strideL, 36 - liftL, 9, 1, shade(bt, 0.2));

      drawHead(10, 12, 'side');

      // front arm + weapon
      let armAng = null;
      if (attacking) armAng = [-0.5 * Math.PI, -0.05 * Math.PI, 0.45 * Math.PI][f];
      const armSwing = walking ? (f === 1 ? -2 : f === 3 ? 2 : 0) : 0;
      if (armAng !== null) {
        const hx = 21, hyy = ty + 5;
        LINE(g, 18, ty + 2, hx, hyy, sh2, 3);
        R(g, hx - 1, hyy - 1, 4, 4, skin);
        R(g, hx - 1, hyy - 1, 4, 1, sk2);          // cuff
        if (o.weapon) drawWeapon(g, hx + 1, hyy + 1, armAng, o.weapon);
      } else {
        R(g, 18 + armSwing, ty + 2, 4, 9, sh2);
        R(g, 18 + armSwing, ty + 2, 1, 9, shade(sh2, 0.15));
        R(g, 18 + armSwing, ty + 10, 4, 4, skin);
      }
      return;
    }

    // ---- front / back view ----------------------------------------------
    const facing = dir === 'up' ? 'up' : 'down';

    // legs
    R(g, 10, 32 - liftL, 6, 8, pt);
    R(g, 16, 32 - liftR, 6, 8, pt);
    R(g, 10, 36 - liftL, 6, 4, bt);
    R(g, 16, 36 - liftR, 6, 4, bt);
    R(g, 10, 36 - liftL, 6, 1, shade(bt, 0.2));
    R(g, 16, 36 - liftR, 6, 1, shade(bt, 0.2));
    R(g, 15, 32 - liftR, 2, 8, shade(pt, -0.25));    // gap between the legs

    drawCape();

    // torso
    R(g, 10, ty, 12, 12, sh);
    R(g, 10, ty, 12, 2, shHi);                        // lit shoulders
    R(g, 10, ty, 2, 12, sh2);
    R(g, 20, ty, 2, 12, sh2);
    R(g, 10, ty + 10, 12, 3, be);
    R(g, 14, ty + 11, 4, 2, shade(be, 0.5));          // buckle
    if (o.armorTrim) {
      R(g, 14, ty + 2, 4, 8, o.armorTrim);
      R(g, 14, ty + 2, 1, 8, shade(o.armorTrim, 0.3));
    }

    // neck
    R(g, 14, ty - 2, 4, 2, sk2);

    // arms
    const swing = walking ? (f === 1 ? 2 : f === 3 ? -2 : 0) : 0;
    let atkAng = null;
    if (attacking) {
      atkAng = facing === 'down'
        ? [0.12 * Math.PI, 0.5 * Math.PI, 0.88 * Math.PI][f]
        : [-0.12 * Math.PI, -0.5 * Math.PI, -0.88 * Math.PI][f];
    }

    if (atkAng !== null) {
      // both arms swing across the body holding the weapon
      const hx = 16 + Math.cos(atkAng) * 10, hyy = ty + 4 + Math.sin(atkAng) * 6;
      R(g, 6, ty, 4, 8, sh2);
      R(g, 22, ty, 4, 8, sh2);
      LINE(g, 16, ty + 4, hx, hyy, skin, 4);
      if (o.weapon) drawWeapon(g, hx, hyy, atkAng, o.weapon);
    } else {
      R(g, 6, ty + swing, 4, 10, sh2);
      R(g, 22, ty - swing, 4, 10, sh2);
      R(g, 6, ty + swing, 1, 10, shade(sh2, 0.15));
      R(g, 6, ty + 10 + swing, 4, 4, skin);
      R(g, 22, ty + 10 - swing, 4, 4, skin);
    }

    drawHead(10, 12, facing);
  }

  /** Corpse pose reused by every humanoid. */
  function drawHumanDead(g, o) {
    const sh = o.shirt, pt = o.pants;
    R(g, 4, 30, 22, 8, sh);
    R(g, 4, 30, 22, 2, shade(sh, 0.12));
    R(g, 4, 36, 22, 2, shade(sh, -0.3));
    R(g, 22, 32, 8, 6, pt);
    R(g, 26, 36, 6, 3, o.boot || shade(pt, -0.35));
    if ((o.head || 'human') === 'skull') {
      R(g, 2, 26, 8, 8, C.bone);
      R(g, 3, 30, 3, 3, '#0e0c14');
      R(g, 2, 33, 8, 2, C.boneLo);
    } else {
      R(g, 2, 26, 8, 8, o.skin);
      R(g, 0, 24, 10, 4, o.hair);
      R(g, 3, 30, 2, 1, shade(o.skin, -0.45));
    }
    R(g, 6, 37, 18, 2, 'rgba(0,0,0,0.55)');
  }

  /** Build a full animation set for a humanoid definition. */
  function humanSet(o) {
    const anim = {};
    const dirs = ['down', 'up', 'side'];
    const states = { idle: 2, walk: 4, attack: 3 };
    for (const d of dirs) {
      for (const s in states) {
        const arr = [];
        for (let f = 0; f < states[s]; f++) {
          const g = mkCanvas(HW, HH);
          g.translate(HOX, HOY);
          drawHuman(g, o, d, s, f);
          arr.push(g.canvas);
        }
        anim[s + '_' + d] = arr;
      }
    }
    const dg = mkCanvas(HW, HH);
    dg.translate(HOX, HOY);
    drawHumanDead(dg, o);
    anim.dead_down = anim.dead_up = anim.dead_side = [dg.canvas];
    const set = makeSet(anim, HW, HH, HOX + HBW / 2, HOY + HBH);
    set.shadow = 14;   // humanoids need a ground shadow drawn under them
    return set;
  }

  /**
   * Wrap a table of frame arrays in the sprite-set interface everything else
   * draws through. The lookups go via `this.anim` on purpose: Assets swaps a
   * hand-drawn sheet in by overwriting the fields of a live set, and actors
   * hold a direct reference to that object.
   *
   * w/h are the frame box, ax/ay the anchor inside it (feet, usually).
   */
  function makeSet(anim, w, h, ax, ay) {
    return {
      w, h, ax, ay, anim, scale: 1, shadow: 0, name: '',
      get(state, dir, f) {
        const a = this.anim;
        const d = dir === 'left' || dir === 'right' ? 'side' : dir;
        const arr = a[state + '_' + d] || a[state + '_down'] ||
                    a['idle_' + d] || a.idle_down;
        return arr[((f | 0) % arr.length + arr.length) % arr.length];
      },
      len(state, dir) {
        const a = this.anim;
        const d = dir === 'left' || dir === 'right' ? 'side' : dir;
        const arr = a[state + '_' + d] || a[state + '_down'] || a.idle_down;
        return arr.length;
      },
      has(state, dir) {
        const a = this.anim;
        const d = dir === 'left' || dir === 'right' ? 'side' : dir;
        return !!(a[state + '_' + d] || a[state + '_down']);
      }
    };
  }

  // --- slime -------------------------------------------------------------

  function blobSet(o) {
    const W = 32, H = 28, cx = 16;
    const body = o.color, hi = shade(body, 0.28), lo = shade(body, -0.3);
    const rim = shade(body, 0.5);
    const frames = [];
    // 4 frames: squash -> stretch -> land -> rest
    const shapes = [[14, 10, 0], [12, 14, -6], [14, 12, -2], [16, 8, 0]];
    for (let f = 0; f < 4; f++) {
      const g = mkCanvas(W, H);
      const [rx, ry, lift] = shapes[f];
      const cy = H - 2 - ry + lift;
      // shadow stays on the ground while the blob hops
      ELL(g, cx, H - 3, rx - 2, 3, 'rgba(0,0,0,0.30)');
      ELL(g, cx, cy, rx, ry, lo);
      ELL(g, cx, cy - 1, rx - 1, ry - 1, body);
      ELL(g, cx, cy - 2, rx - 3, ry - 3, shade(body, 0.1));
      // wet rim along the top, gloss above the eyes
      ELL(g, cx, cy - ry + 2, rx - 4, 2, rim);
      ELL(g, cx - rx * 0.4, cy - ry * 0.5, 4, 3, hi);
      R(g, Math.round(cx - rx * 0.45), Math.round(cy - ry * 0.6), 2, 2, '#fff');
      // eyes
      for (const ex of [cx - 6, cx + 4]) {
        R(g, ex, cy - 1, 3, 4, '#141018');
        P(g, ex, cy - 1, '#5a5470');
      }
      if (o.core) {
        ELL(g, cx, cy + 2, 5, 4, o.core);
        ELL(g, cx, cy + 2, 3, 2, shade(o.core, 0.25));
      }
      // a drip or two off the underside
      for (let i = 0; i < 2; i++)
        R(g, cx - 6 + i * 11, cy + ry - 3, 2, 3 + f % 2, lo);
      frames.push(g.canvas);
    }
    const dead = mkCanvas(W, H);
    ELL(dead, cx, H - 5, 14, 4, lo);
    ELL(dead, cx, H - 6, 11, 3, body);
    ELL(dead, cx - 5, H - 7, 3, 1, rim);
    for (let i = 0; i < 4; i++) P(dead, cx - 9 + i * 6, H - 3, lo);
    const anim = {
      idle_down: [frames[0], frames[3]],
      walk_down: frames,
      attack_down: [frames[1], frames[2], frames[0]],
      dead_down: [dead.canvas]
    };
    return makeSet(anim, W, H, cx, H);
  }

  // --- quadruped ---------------------------------------------------------

  function beastSet(o) {
    const W = 44, H = 32;
    const fur = o.fur, lo = shade(fur, -0.28), hi = shade(fur, 0.2), belly = o.belly || shade(fur, 0.35);
    const claw = '#efe9dc';
    /** Ragged fur along an edge, so the silhouette isn't a clean rectangle. */
    const ruff = (g, x, y, w, seed, col) => {
      const rng = RNG(seed);
      for (let i = 0; i < w; i += 2) R(g, x + i, y - rng.int(0, 2), 2, 3, col);
    };

    function drawSide(g, f, attacking) {
      const bob = f === 1 || f === 3 ? -2 : 0;
      const y = 8 + bob;
      const lunge = attacking ? 2 : 0;
      // legs
      const legPhase = [[0, 0], [4, -4], [0, 0], [-4, 4]][f];
      for (let i = 0; i < 2; i++) {
        const lx = 10 + legPhase[i], rx = 28 - legPhase[i];
        for (const px of [lx, rx]) {
          R(g, px, y + 14, 4, 10, lo);
          R(g, px, y + 14, 1, 10, shade(fur, -0.1));
          R(g, px - 1, y + 22, 6, 2, '#2a2028');       // paw
          P(g, px - 1, y + 21, claw); P(g, px + 4, y + 21, claw);
        }
      }
      // body
      ELL(g, 22, y + 12, 14, 8, fur);
      R(g, 12, y + 8, 22, 10, fur);
      R(g, 12, y + 8, 22, 2, hi);
      R(g, 14, y + 16, 18, 2, belly);
      ruff(g, 12, y + 8, 22, f + 11, hi);              // hackles along the spine
      for (let i = 0; i < 5; i++) R(g, 14 + i * 4, y + 11, 1, 4, lo);   // fur breakup
      // tail
      LINE(g, 8, y + 10, 2, y + 4 - (f % 2) * 2, lo, 4);
      LINE(g, 4, y + 6, 0, y + 2, hi, 2);
      // head
      const hx = 30 + lunge;
      R(g, hx, y + 4, 12, 10, fur);
      R(g, hx, y + 4, 12, 2, hi);
      R(g, hx + 8, y + 8, 6, 6, fur);                  // snout
      R(g, hx + 8, y + 8, 6, 1, hi);
      R(g, hx + 11, y + 10, 3, 2, '#241c22');          // nose
      // ears
      LINE(g, hx + 2, y + 4, hx, y - 2, lo, 3);
      LINE(g, hx + 8, y + 4, hx + 10, y - 2, lo, 3);
      P(g, hx + 1, y - 1, shade(fur, -0.5)); P(g, hx + 10, y - 1, shade(fur, -0.5));
      R(g, hx + 6, y + 8, 2, 2, o.eye || '#e8c33a');
      P(g, hx + 6, y + 8, '#fff');
      R(g, hx + 4, y + 7, 4, 1, shade(fur, -0.5));     // brow
      if (attacking) { // bared teeth
        R(g, hx + 8, y + 12, 6, 2, claw);
        R(g, hx + 8, y + 14, 2, 2, claw); R(g, hx + 12, y + 14, 2, 2, claw);
      }
      ELL(g, 22, H - 2, 16, 4, 'rgba(0,0,0,0.25)');
    }

    function drawFront(g, f, back) {
      const bob = f === 1 || f === 3 ? -2 : 0;
      const y = 8 + bob;
      const sway = [0, 2, 0, -2][f];
      for (const px of [12, 26]) {
        R(g, px, y + 16, 6, 8, lo);
        R(g, px - 1, y + 22, 8, 2, '#2a2028');
        P(g, px - 1, y + 21, claw); P(g, px + 6, y + 21, claw);
      }
      ELL(g, 22, y + 12, 12, 10, fur);
      R(g, 12, y + 6, 20, 12, fur);
      R(g, 12, y + 6, 20, 2, hi);
      R(g, 16, y + 14, 12, 3, belly);
      const hx = 14 + sway;
      R(g, hx, y - 2, 16, 12, fur);
      R(g, hx, y - 2, 16, 2, hi);
      LINE(g, hx + 2, y - 2, hx, y - 8, lo, 3);
      LINE(g, hx + 12, y - 2, hx + 14, y - 8, lo, 3);
      ruff(g, hx, y + 9, 16, f + 3, lo);
      if (!back) {
        R(g, hx + 3, y + 2, 2, 2, o.eye || '#e8c33a');
        R(g, hx + 11, y + 2, 2, 2, o.eye || '#e8c33a');
        P(g, hx + 3, y + 2, '#fff'); P(g, hx + 11, y + 2, '#fff');
        R(g, hx + 5, y + 5, 6, 5, shade(fur, 0.1));    // muzzle
        R(g, hx + 6, y + 6, 4, 2, '#241c22');
      }
      ELL(g, 22, H - 2, 14, 4, 'rgba(0,0,0,0.25)');
    }

    const anim = {};
    const mk4 = (fn) => { const a = []; for (let f = 0; f < 4; f++) { const g = mkCanvas(W, H); fn(g, f); a.push(g.canvas); } return a; };
    anim.walk_side = mk4((g, f) => drawSide(g, f, false));
    anim.idle_side = [anim.walk_side[0], anim.walk_side[2]];
    anim.attack_side = mk4((g, f) => drawSide(g, f % 2 === 0 ? 1 : 3, true)).slice(0, 3);
    anim.walk_down = mk4((g, f) => drawFront(g, f, false));
    anim.idle_down = [anim.walk_down[0], anim.walk_down[2]];
    anim.attack_down = anim.walk_down.slice(0, 3);
    anim.walk_up = mk4((g, f) => drawFront(g, f, true));
    anim.idle_up = [anim.walk_up[0], anim.walk_up[2]];
    anim.attack_up = anim.walk_up.slice(0, 3);
    const dg = mkCanvas(W, H);
    ELL(dg, 22, H - 6, 16, 6, lo);
    ELL(dg, 22, H - 8, 13, 4, fur);
    R(dg, 8, H - 10, 8, 6, fur);
    R(dg, 6, H - 8, 4, 3, shade(fur, 0.1));
    for (let i = 0; i < 3; i++) R(dg, 26 + i * 4, H - 4, 3, 4, lo);   // legs sticking up
    anim.dead_down = anim.dead_side = anim.dead_up = [dg.canvas];
    return makeSet(anim, W, H, 22, H);
  }

  // --- bat ---------------------------------------------------------------

  function batSet(o) {
    const W = 36, H = 28, body = o.color, lo = shade(body, -0.3), hi = shade(body, 0.22);
    const cx = 18;
    const frames = [];
    const spread = [12, 4, -2, 4];   // wing tip height per frame
    for (let f = 0; f < 4; f++) {
      const g = mkCanvas(W, H);
      const cy = 14;
      const s = spread[f];
      for (const dir of [-1, 1]) {
        const tipX = cx + dir * 16, tipY = cy - s;
        // membrane: a leading edge, a scalloped trailing edge, and finger bones
        LINE(g, cx, cy - 1, tipX, tipY, hi, 2);
        LINE(g, cx, cy + 4, tipX, tipY + 6, body, 2);
        for (let i = 1; i <= 4; i++) {
          const t = i / 4;
          const bx = Math.round(lerp(cx, tipX, t));
          LINE(g, bx, Math.round(lerp(cy, tipY, t)),
                  bx, Math.round(lerp(cy + 4, tipY + 6, t)), i % 2 ? lo : body, 1);
        }
        for (let i = 0; i < 3; i++) {      // scallops on the trailing edge
          const t = (i + 0.5) / 3;
          const bx = Math.round(lerp(cx, tipX, t)), by = Math.round(lerp(cy + 4, tipY + 6, t));
          ELL(g, bx, by, 3, 2, body);
        }
        P(g, tipX, tipY, hi);
      }
      ELL(g, cx, cy + 2, 6, 8, body);
      ELL(g, cx, cy, 4, 4, hi);
      R(g, cx - 1, cy + 6, 2, 4, lo);                      // tucked feet
      LINE(g, cx - 3, cy - 6, cx - 2, cy - 2, lo, 2);      // ears
      LINE(g, cx + 3, cy - 6, cx + 2, cy - 2, lo, 2);
      R(g, cx - 4, cy - 1, 2, 2, o.eye || '#ff5a4a');
      R(g, cx + 2, cy - 1, 2, 2, o.eye || '#ff5a4a');
      R(g, cx - 1, cy + 2, 2, 1, '#efe9dc');               // fangs
      frames.push(g.canvas);
    }
    const dg = mkCanvas(W, H);
    ELL(dg, cx, H - 5, 9, 4, lo);
    LINE(dg, 6, H - 6, cx, H - 5, body, 2);
    LINE(dg, cx, H - 5, 30, H - 7, body, 2);
    ELL(dg, cx, H - 6, 5, 2, body);
    const anim = {
      idle_down: frames, walk_down: frames,
      attack_down: [frames[2], frames[3], frames[0]],
      dead_down: [dg.canvas]
    };
    return makeSet(anim, W, H, cx, H - 2);
  }

  // --- boss --------------------------------------------------------------

  function wardenSet() {
    // The body is 60 wide; the canvas is padded so the antlers have headroom
    // and a swung cleaver has somewhere to be.
    const W = 76, H = 82, PAD = 8, cx = 30;
    const rot = '#5d6b47', rotLo = '#414d31', rotHi = '#77875b';
    const rag = '#3c3348', ragLo = '#2b2436';
    const glow = '#9ad14a', glowHi = '#dcffa0';

    /** Recursive antler: a beam that forks into progressively finer tines. */
    function antler(g, x, y, ang, len, w, rng) {
      if (len < 3 || w < 1) return;
      const ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len;
      LINE(g, x, y, ex, ey, w > 2 ? C.boneLo : C.bone, w);
      antler(g, ex, ey, ang - rng.range(0.35, 0.7), len * rng.range(0.5, 0.7), w - 1, rng);
      antler(g, ex, ey, ang + rng.range(0.2, 0.5), len * rng.range(0.45, 0.65), w - 1, rng);
    }

    function draw(g, state, f) {
      const bob = (state === 'walk' && (f === 1 || f === 3)) ? -2 : 0;
      const rear = state === 'attack' ? [0, -4, 2][f] : 0;
      const y = bob + rear + 6;      // everything sits 6px down so a rearing
                                     // attack frame cannot clip the antlers
      ELL(g, cx, H - 4, 22, 6, 'rgba(0,0,0,0.35)');

      // legs
      const l1 = state === 'walk' && f === 1 ? -4 : 0;
      const l2 = state === 'walk' && f === 3 ? -4 : 0;
      for (const [lx, li] of [[18, l1], [32, l2]]) {
        R(g, lx, 54 + y + li, 10, 18 - li, rotLo);
        R(g, lx, 54 + y + li, 2, 18 - li, rot);
        R(g, lx + 2, 60 + y + li, 6, 1, shade(rotLo, -0.3));   // knee joint
      }
      R(g, 16, 68 + y, 14, 6, '#2c2620');
      R(g, 32, 68 + y, 14, 6, '#2c2620');
      for (let i = 0; i < 3; i++) {   // hooked claws
        P(g, 16 + i * 5, 74 + y, C.boneLo); P(g, 32 + i * 5, 74 + y, C.boneLo);
      }

      // tattered cloak
      R(g, 10, 28 + y, 40, 30, rag);
      R(g, 10, 28 + y, 40, 3, shade(rag, 0.18));
      R(g, 10, 28 + y, 4, 30, ragLo);
      R(g, 46, 28 + y, 4, 30, ragLo);
      for (let i = 0; i < 6; i++) R(g, 14 + i * 6, 34 + y, 1, 20, ragLo);   // hanging folds
      for (let i = 0; i < 10; i++) R(g, 11 + i * 4, 54 + y, 4, RNG(i + f * 7).int(2, 9), ragLo);

      // torso / exposed ribs
      R(g, 18, 26 + y, 24, 26, rot);
      R(g, 18, 26 + y, 24, 3, rotHi);
      R(g, 18, 26 + y, 3, 26, rotLo);
      for (let i = 0; i < 5; i++) {
        const ry = 32 + y + i * 5;
        R(g, 20, ry, 20, 2, i % 2 ? C.bone : C.boneLo);
        R(g, 20, ry + 2, 20, 1, shade(C.boneDk, -0.2));
      }
      R(g, 26, 30 + y, 8, 20, '#2a2b1e');   // hollow chest cavity
      ELL(g, cx, 40 + y, 5, 7, glow);       // glowing core
      ELL(g, cx, 40 + y, 3, 4, glowHi);
      P(g, cx, 38 + y, '#fff');

      // head — antlered skull
      R(g, 22, 8 + y, 16, 14, C.bone);
      R(g, 23, 7 + y, 14, 1, shade(C.bone, 0.2));
      R(g, 22, 20 + y, 16, 4, C.boneLo);
      R(g, 24, 14 + y, 5, 6, '#0e0c14');
      R(g, 34, 14 + y, 5, 6, '#0e0c14');
      R(g, 25, 16 + y, 3, 3, glow); R(g, 35, 16 + y, 3, 3, glow);
      P(g, 25, 16 + y, glowHi); P(g, 35, 16 + y, glowHi);
      R(g, 29, 19 + y, 3, 3, '#0e0c14');    // nasal cavity
      for (let i = 0; i < 5; i++) R(g, 24 + i * 3, 22 + y, 2, 2, C.boneDk);
      // antlers — same shape every frame, different from left to right
      antler(g, 24, 8 + y, -Math.PI * 0.78, 11, 3, RNG(4001));
      antler(g, 36, 8 + y, -Math.PI * 0.22, 11, 3, RNG(9173));

      // arms + cleaver
      const ang = state === 'attack' ? [-0.6 * Math.PI, 0.05 * Math.PI, 0.6 * Math.PI][f] : 0.35 * Math.PI;
      const swingArm = state === 'attack' || state === 'idle';
      R(g, 10, 28 + y, 8, 18, rot);
      R(g, 10, 28 + y, 8, 2, rotHi);
      R(g, 10, 44 + y, 8, 4, C.boneLo);
      const hx = 44 + Math.cos(ang) * 8, hy = 40 + y + Math.sin(ang) * 8;
      LINE(g, 42, 30 + y, hx, hy, rot, 6);
      LINE(g, 42, 30 + y, hx, hy, rotHi, 2);
      if (swingArm) {
        drawWeapon(g, hx + 2, hy + 2, ang, { type: 'axe', len: 13, blade: '#8f96a6', guard: '#4a3324' });
      }
    }

    const anim = {};
    const mk = (state, n) => {
      const a = [];
      for (let f = 0; f < n; f++) {
        const g = mkCanvas(W, H);
        g.translate(PAD, 0);
        draw(g, state, f);
        a.push(g.canvas);
      }
      return a;
    };
    anim.idle_down = mk('idle', 2);
    anim.walk_down = mk('walk', 4);
    anim.attack_down = mk('attack', 3);
    const dg = mkCanvas(W, H);
    dg.translate(PAD, 0);
    ELL(dg, cx, H - 10, 24, 8, rag);
    R(dg, 12, H - 18, 18, 10, rot);
    for (let i = 0; i < 3; i++) R(dg, 14, H - 16 + i * 3, 14, 1, C.boneLo);
    R(dg, 8, H - 24, 14, 12, C.bone);
    R(dg, 10, H - 20, 4, 4, '#0e0c14');
    antler(dg, 10, H - 24, -Math.PI * 0.85, 9, 2, RNG(4001));
    anim.dead_down = [dg.canvas];
    return makeSet(anim, W, H, cx + PAD, H);
  }

  // ------------------------------------------------------------------ props

  /* Vegetation is drawn in art pixels, so `w`/`h`/`canopy` in the definitions
     below are twice what the old 16px-tile art used. `solid` stays in world
     units — it is a collision box, not a picture. */

  /**
   * Leafy tree. The canopy is not a circle of blobs any more: a recursive limb
   * structure is grown from the trunk, foliage is clustered onto whichever
   * limbs ended up as tips, and the outline follows from that. Every tree from
   * a given seed is identical run to run, but no two seeds branch alike.
   */
  function tree(seed, o) {
    const rng = RNG(seed);
    const W = o.w, H = o.h;
    const g = mkCanvas(W, H);
    const cx = Math.round(W / 2);
    const leafDk = shade(o.leafLo, -0.3);
    ELL(g, cx, H - 5, W * 0.30, 5, 'rgba(0,0,0,0.28)');

    // --- limbs ------------------------------------------------------------
    const tips = [];
    (function limb(x, y, ang, len, w, depth) {
      const ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len;
      const t = Math.max(1, Math.round(w));
      LINE(g, x, y, ex, ey, t > 3 ? C.bark : C.barkLo, t);
      if (t > 2) {
        // lit side of the limb, and a couple of bark scars
        LINE(g, x - t / 3, y, ex - t / 3, ey, shade(C.bark, 0.18), 1);
        if (depth === 0) for (let i = 0; i < 4; i++)
          P(g, cx - 1 + rng.int(0, 2), y - rng.int(4, Math.max(5, len - 2)), C.barkLo);
      }
      if (depth >= (o.depth || 3) || len < 6) { tips.push([ex, ey, w, depth]); return; }
      const spread = rng.range(0.4, 0.75);
      const shrink = () => rng.range(0.58, 0.76);
      limb(ex, ey, ang - spread, len * shrink(), w * 0.62, depth + 1);
      limb(ex, ey, ang + spread * rng.range(0.7, 1.2), len * shrink(), w * 0.62, depth + 1);
      // an occasional third shoot, which is what stops the silhouette looking
      // like a tuning fork
      if (rng.chance(0.4))
        limb(ex, ey, ang + rng.range(-0.25, 0.25), len * rng.range(0.45, 0.62), w * 0.5, depth + 1);
    })(cx, H - 6, -Math.PI / 2, o.trunkH, o.trunk || 10, 0);

    // --- foliage ----------------------------------------------------------
    // three passes back-to-front: shadowed underside, body, then sunlit crown
    const clump = (x, y, r, col) => {
      for (let i = 0; i < 4; i++) {
        const a = rng.range(0, TAU), d = rng.range(0, r * 0.55);
        ELL(g, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8,
            r * rng.range(0.55, 0.9), r * rng.range(0.5, 0.8), col);
      }
    };
    const R0 = o.canopy * 0.24;
    for (const [x, y] of tips) clump(x, y + R0 * 0.35, R0 * 1.05, leafDk);
    for (const [x, y] of tips) clump(x, y, R0, o.leafLo);
    for (const [x, y] of tips) clump(x - R0 * 0.2, y - R0 * 0.3, R0 * 0.72, o.leaf);
    for (const [x, y] of tips) {
      if (y > H - o.trunkH * 0.7) continue;          // only the crown catches light
      clump(x - R0 * 0.35, y - R0 * 0.5, R0 * 0.4, o.leafHi);
    }
    // leaf speckle over the whole canopy, biased to the lit side
    for (const [x, y] of tips) {
      for (let i = 0; i < 7; i++) {
        const a = rng.range(0, TAU), d = rng.range(0, R0 * 1.1);
        const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d * 0.85;
        R(g, px, py, 2, 2, rng.chance(0.45) ? o.leafHi : leafDk);
      }
    }
    return { c: g.canvas, w: W, h: H, ax: cx, ay: H - 1, solid: [-3, -3, 6, 4] };
  }

  function pine(seed, o) {
    const rng = RNG(seed);
    const W = o.w, H = o.h, g = mkCanvas(W, H), cx = Math.round(W / 2);
    const dark = '#1c4029';
    ELL(g, cx, H - 5, W * 0.28, 5, 'rgba(0,0,0,0.28)');
    R(g, cx - 4, H - 18, 8, 18, C.barkLo);
    R(g, cx - 4, H - 18, 2, 18, C.bark);
    const tiers = o.tiers || 4;
    for (let i = 0; i < tiers; i++) {
      const t = i / tiers;
      const yy = H - 16 - t * (H - 28);
      const wd = (1 - t) * W * 0.46 + 8;
      // each tier is a skirt of needle rows, darkest at the bottom
      for (let j = 0; j < 6; j++) {
        R(g, cx - wd + j * 1.5, yy - j * 3 - 6, wd * 2 - j * 3, 4,
          j === 0 ? dark : shade(C.pine, 0.05 * j));
      }
      LINE(g, cx - wd, yy, cx, yy - 14, shade(C.pine, -0.25), 2);
      LINE(g, cx + wd, yy, cx, yy - 14, C.pineHi, 2);
      // needle tufts hanging off the tier edges
      for (let k = 0; k < 12; k++) {
        const nx = cx + rng.range(-wd, wd), ny = yy - rng.range(0, 12);
        LINE(g, nx, ny, nx + rng.int(-2, 2), ny + rng.int(2, 4),
             rng.chance(0.5) ? C.pineHi : dark, 1);
      }
    }
    R(g, cx - 2, 2, 4, 10, C.pine);
    R(g, cx - 1, 0, 2, 4, C.pineHi);
    return { c: g.canvas, w: W, h: H, ax: cx, ay: H - 1, solid: [-3, -3, 6, 4] };
  }

  function deadTree(seed) {
    const rng = RNG(seed);
    const W = 60, H = 88, g = mkCanvas(W, H), cx = 30;
    ELL(g, cx, H - 5, 16, 5, 'rgba(0,0,0,0.28)');
    const bark = '#4a3f38', barkHi = '#5d5148', barkLo = '#332b26';
    R(g, cx - 6, H - 52, 12, 52, bark);
    R(g, cx + 2, H - 52, 4, 52, barkHi);
    R(g, cx - 6, H - 52, 2, 52, barkLo);
    for (let i = 0; i < 10; i++)   // bark splits
      R(g, cx - 5 + rng.int(0, 9), H - 50 + rng.int(0, 44), 1, rng.int(3, 7), barkLo);
    function branch(x, y, a, len, w) {
      if (len < 5) return;
      const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
      LINE(g, x, y, ex, ey, w > 2 ? bark : barkHi, w);
      if (w > 2) LINE(g, x - 1, y, ex - 1, ey, barkLo, 1);
      branch(ex, ey, a - rng.range(0.3, 0.8), len * rng.range(0.5, 0.7), Math.max(1, w - 1));
      branch(ex, ey, a + rng.range(0.3, 0.8), len * rng.range(0.5, 0.7), Math.max(1, w - 1));
    }
    branch(cx, H - 48, -Math.PI / 2, 24, 5);
    branch(cx - 4, H - 40, -Math.PI * 0.85, 17, 4);
    branch(cx + 4, H - 36, -Math.PI * 0.15, 17, 4);
    return { c: g.canvas, w: W, h: H, ax: cx, ay: H - 1, solid: [-3, -3, 6, 4] };
  }

  function bush(seed, color) {
    const rng = RNG(seed);
    const W = 40, H = 32, g = mkCanvas(W, H);
    const lo = shade(color, -0.18), dk = shade(color, -0.35), hi = shade(color, 0.2);
    ELL(g, 20, H - 4, 14, 4, 'rgba(0,0,0,0.22)');
    for (let i = 0; i < 7; i++)
      ELL(g, 8 + i * 3.6, H - 11 + rng.range(-4, 2), rng.range(6, 9), rng.range(5, 8), dk);
    for (let i = 0; i < 5; i++)
      ELL(g, 10 + i * 4.4, H - 13 + rng.range(-3, 2), rng.range(5, 8), rng.range(4, 7), lo);
    ELL(g, 20, H - 15, 13, 9, color);
    ELL(g, 15, H - 18, 6, 4, hi);
    // leaf flecks, and berries on some bushes
    for (let i = 0; i < 26; i++)
      R(g, rng.range(5, 34), rng.range(H - 24, H - 6), 2, 2, rng.chance(0.5) ? hi : dk);
    if (rng.chance(0.6)) for (let i = 0; i < 5; i++) {
      const bx = rng.range(8, 32), by = rng.range(H - 20, H - 8);
      R(g, bx, by, 2, 2, '#c4423f'); P(g, bx, by, '#e8807a');
    }
    return { c: g.canvas, w: W, h: H, ax: 20, ay: H - 1, solid: [-6, -3, 12, 4] };
  }

  function rock(seed, big) {
    const rng = RNG(seed);
    const W = big ? 52 : 32, H = big ? 44 : 26, g = mkCanvas(W, H), cx = Math.round(W / 2);
    ELL(g, cx, H - 4, W * 0.4, 5, 'rgba(0,0,0,0.28)');
    const base = '#6a6474', hi = '#88819a', lo = '#484353', edge = '#a29ab4';
    ELL(g, cx, H - 10, W * 0.42, H * 0.36, lo);
    ELL(g, cx, H - 12, W * 0.40, H * 0.33, base);
    ELL(g, cx - 2, H - 15, W * 0.28, H * 0.22, hi);
    ELL(g, cx + W * 0.18, H - 8, W * 0.18, H * 0.16, lo);
    // facets: a couple of straight highlights read as flat planes of stone
    LINE(g, cx - W * 0.22, H - 20, cx + W * 0.05, H - 24, edge, 1);
    LINE(g, cx - W * 0.3, H - 14, cx - W * 0.1, H - 21, lo, 2);
    LINE(g, cx + W * 0.08, H - 22, cx + W * 0.3, H - 13, lo, 2);
    for (let i = 0; i < 26; i++)
      R(g, rng.range(5, W - 5), rng.range(H - 22, H - 5), rng.int(1, 2), 1, rng.chance(0.5) ? hi : lo);
    if (rng.chance(0.5)) for (let i = 0; i < 12; i++)
      R(g, rng.range(7, W - 7), rng.range(H - 20, H - 11), 2, 2, C.moss);
    return { c: g.canvas, w: W, h: H, ax: cx, ay: H - 1, solid: [-W * 0.35 / RES, -4, W * 0.7 / RES, 5] };
  }

  function buildHouse(o) {
    const rng = RNG(o.w * 31 + o.roofH);
    const bw = o.w, wallH = o.wallH, roofH = o.roofH, over = 10;
    const W = bw + over * 2, H = wallH + roofH + 8;
    const g = mkCanvas(W, H);
    const x0 = over, yWall = roofH;
    const wall = o.wall, wallLo = shade(wall, -0.2), wallHi = shade(wall, 0.14);
    R(g, x0 - 2, H - 4, bw + 4, 4, 'rgba(0,0,0,0.3)');
    // walls, with a little plaster grain so they aren't flat colour
    R(g, x0, yWall, bw, wallH, wall);
    R(g, x0, yWall, bw, 3, wallHi);
    R(g, x0, yWall + wallH - 6, bw, 6, wallLo);
    for (let i = 0; i < bw * wallH / 90; i++)
      R(g, x0 + rng.int(2, bw - 4), yWall + rng.int(3, wallH - 4), rng.int(2, 4), 1,
        rng.chance(0.5) ? wallHi : wallLo);
    if (o.timber) {
      const tLo = shade(o.timber, -0.3);
      for (let i = 0; i < 4; i++) {
        const tx = x0 + 6 + i * ((bw - 16) / 3);
        R(g, tx, yWall + 4, 4, wallH - 8, o.timber);
        R(g, tx, yWall + 4, 1, wallH - 8, tLo);
      }
      R(g, x0, yWall + Math.floor(wallH * 0.55), bw, 4, o.timber);
      R(g, x0, yWall + Math.floor(wallH * 0.55) + 3, bw, 1, tLo);
    }
    // door
    const dw = 20, dx = x0 + Math.floor((bw - dw) / 2) + (o.doorOff || 0) * RES;
    const dh = Math.min(32, wallH - 6);
    const dy = H - 8 - dh;
    R(g, dx - 2, dy, dw + 4, dh + 2, shade(C.wood, -0.35));
    R(g, dx, dy + 2, dw, dh, C.wood);
    R(g, dx, dy + 2, dw, 2, C.woodHi);
    for (let i = 1; i < 4; i++) R(g, dx + i * (dw / 4), dy + 2, 1, dh, shade(C.wood, -0.25));
    R(g, dx, dy + 2, 2, dh, shade(C.wood, 0.1));
    R(g, dx + dw - 5, dy + dh / 2, 3, 3, C.gold);          // handle
    R(g, dx - 2, dy, dw + 4, 2, shade(C.wood, -0.5));      // lintel
    // windows
    const wy = yWall + 10;
    for (const wx of (o.windows || [x0 + 8, x0 + bw - 24]).map(v => v)) {
      R(g, wx - 1, wy - 1, 18, 18, shade(C.wood, -0.5));
      R(g, wx, wy, 16, 16, shade(C.wood, -0.4));
      R(g, wx + 2, wy + 2, 12, 12, o.lit ? '#f0c463' : '#2b3450');
      if (o.lit) {
        R(g, wx + 2, wy + 2, 12, 4, '#ffe9a8');
        R(g, wx + 2, wy + 12, 12, 2, '#d8a03a');
      }
      R(g, wx + 7, wy + 2, 2, 12, shade(C.wood, -0.4));    // mullions
      R(g, wx + 2, wy + 7, 12, 2, shade(C.wood, -0.4));
      R(g, wx - 2, wy + 15, 20, 3, C.woodLo);              // sill
    }
    // roof — shingled trapezoid
    const roof = o.roof, roofLo = shade(roof, -0.25), roofHi = shade(roof, 0.16);
    for (let i = 0; i < roofH; i++) {
      const t = i / roofH;
      const halfW = lerp(bw * 0.12, bw / 2 + over, t);
      R(g, W / 2 - halfW, i, halfW * 2, 1, i % 6 < 3 ? roof : shade(roof, -0.06));
      if (i < 3) R(g, W / 2 - halfW, i, halfW * 2, 1, roofHi);
    }
    // individual shingles: staggered courses of little tabs
    for (let i = 5; i < roofH; i += 5) {
      const t = i / roofH, halfW = lerp(bw * 0.12, bw / 2 + over, t);
      const stagger = (i / 5) % 2 ? 6 : 0;
      R(g, W / 2 - halfW, i, halfW * 2, 1, roofLo);
      for (let sx = -halfW + stagger; sx < halfW; sx += 12) {
        R(g, W / 2 + sx, i, 1, 5, roofLo);
        R(g, W / 2 + sx + 1, i + 1, 1, 1, roofHi);
      }
    }
    R(g, W / 2 - (bw / 2 + over), roofH - 3, bw + over * 2, 4, roofLo);
    R(g, W / 2 - (bw / 2 + over), roofH - 3, bw + over * 2, 1, shade(roof, 0.25));
    // chimney
    if (o.chimney) {
      const cxp = x0 + bw - 28;
      R(g, cxp, 4, 12, roofH - 4, '#6b5a52');
      R(g, cxp, 4, 3, roofH - 4, '#82706a');
      for (let i = 0; i < 4; i++) R(g, cxp, 8 + i * 6, 12, 1, '#4e403a');
      R(g, cxp - 2, 2, 16, 5, '#7d6b62');
      R(g, cxp - 2, 2, 16, 1, '#948079');
    }
    return { c: g.canvas, w: W, h: H, ax: W / 2, ay: H - 1,
             solid: [-bw / 2 / RES, (-wallH + 4) / RES, bw / RES, (wallH - 2) / RES] };
  }

  /**
   * A prop still authored on the old one-pixel-per-world-unit grid. The canvas
   * comes out RES times larger so it sits at the same scale as everything
   * else; `solid` is untouched because collision boxes are in world units.
   */
  function simpleProp(W, H, fn, solid, ax, ay) {
    const g = mkCanvasUp(W, H);
    fn(g);
    return { c: g.canvas, w: W * RES, h: H * RES,
             ax: (ax == null ? W / 2 : ax) * RES,
             ay: (ay == null ? H - 1 : ay) * RES,
             solid: solid || null };
  }

  function buildProps() {
    // --- vegetation
    props.tree1 = tree(11, { w: 88, h: 112, canopy: 68, trunkH: 32, trunk: 12, depth: 3,
                             leaf: C.leaf, leafLo: C.leafLo, leafHi: C.leafHi });
    props.tree2 = tree(23, { w: 76, h: 96, canopy: 58, trunkH: 28, trunk: 10, depth: 3,
                             leaf: '#469253', leafLo: '#336e3c', leafHi: '#61b268' });
    props.tree3 = tree(47, { w: 96, h: 120, canopy: 74, trunkH: 34, trunk: 14, depth: 4,
                             leaf: '#357640', leafLo: '#26592e', leafHi: '#4d9a58' });
    props.treeAutumn = tree(59, { w: 80, h: 100, canopy: 60, trunkH: 30, trunk: 10, depth: 3,
                                  leaf: '#a8632a', leafLo: '#83481d', leafHi: '#cf8a3c' });
    props.pine1 = pine(31, { w: 68, h: 112, tiers: 5 });
    props.pine2 = pine(67, { w: 56, h: 92, tiers: 4 });
    props.deadTree = deadTree(83);
    props.bush1 = bush(13, '#43824a');
    props.bush2 = bush(29, '#3a7040');
    props.rock1 = rock(17, false);
    props.rock2 = rock(37, true);

    props.stump = simpleProp(16, 12, g => {
      ELL(g, 8, 10, 6, 2, 'rgba(0,0,0,0.25)');
      ELL(g, 8, 6, 6, 4, C.bark);
      ELL(g, 8, 5, 5, 3, '#8a6a44');
      ELL(g, 8, 5, 2, 1.4, '#6f5334');
      R(g, 2, 6, 12, 4, C.barkLo);
    }, [-5, -3, 10, 4]);

    props.reeds = simpleProp(16, 18, g => {
      const rng = RNG(91);
      for (let i = 0; i < 8; i++) {
        const x = rng.int(2, 13), h = rng.int(8, 15);
        LINE(g, x, 17, x + rng.int(-2, 2), 17 - h, rng.chance(0.5) ? '#4a7a45' : '#5d8f52', 1);
        if (rng.chance(0.4)) R(g, x - 1, 17 - h - 2, 2, 3, '#7a5f38');
      }
    }, null);

    props.flowerbed = simpleProp(18, 10, g => {
      const rng = RNG(97);
      for (let i = 0; i < 12; i++) {
        const x = rng.int(1, 16), y = rng.int(3, 8);
        LINE(g, x, 9, x, y, '#3f7a3c', 1);
        const c = rng.pick(['#e8d15a', '#dc6f8e', '#c98adf', '#e2e6ef']);
        P(g, x, y, c); P(g, x - 1, y, c); P(g, x + 1, y, c); P(g, x, y - 1, c);
      }
    }, null);

    // --- village furniture
    props.fenceH = simpleProp(16, 16, g => {
      R(g, 0, 8, 16, 2, C.wood);
      R(g, 0, 12, 16, 2, C.wood);
      R(g, 0, 8, 16, 1, C.woodHi);
      R(g, 2, 5, 3, 11, C.woodLo);
      R(g, 11, 5, 3, 11, C.woodLo);
      R(g, 2, 5, 3, 1, C.woodHi); R(g, 11, 5, 3, 1, C.woodHi);
    }, [-8, -4, 16, 5], 8, 15);

    props.fenceV = simpleProp(10, 20, g => {
      R(g, 3, 0, 3, 20, C.wood);
      R(g, 3, 0, 1, 20, C.woodHi);
      R(g, 0, 4, 10, 2, C.woodLo);
      R(g, 0, 12, 10, 2, C.woodLo);
    }, [-4, -18, 8, 19], 5, 19);

    props.well = simpleProp(28, 34, g => {
      ELL(g, 14, 32, 11, 3, 'rgba(0,0,0,0.3)');
      ELL(g, 14, 24, 11, 5, '#6a6474');
      ELL(g, 14, 23, 9, 4, '#2b3546');
      ELL(g, 14, 23, 7, 3, '#17202e');
      R(g, 3, 24, 22, 7, '#6a6474');
      R(g, 3, 24, 22, 1, '#88819a');
      R(g, 3, 30, 22, 1, '#484353');
      for (let i = 0; i < 5; i++) R(g, 4 + i * 4, 25, 1, 6, '#4f4a5c');
      R(g, 4, 4, 3, 21, C.wood); R(g, 21, 4, 3, 21, C.wood);
      for (let i = 0; i < 8; i++) R(g, 2 + i * 3, 2 - (i > 3 ? 7 - i : i), 4, 3, i % 2 ? '#8d5f38' : C.wood);
      R(g, 2, 2, 24, 3, C.woodLo);
      R(g, 13, 6, 2, 8, '#3a3038');
      R(g, 11, 13, 6, 5, C.wood);
      R(g, 11, 13, 6, 1, C.woodHi);
    }, [-11, -9, 22, 10]);

    props.barrel = simpleProp(14, 18, g => {
      ELL(g, 7, 16, 5, 2, 'rgba(0,0,0,0.28)');
      R(g, 1, 3, 12, 13, C.wood);
      R(g, 1, 3, 2, 13, C.woodLo);
      R(g, 10, 3, 2, 13, shade(C.wood, 0.1));
      R(g, 0, 6, 14, 2, '#4a4450');
      R(g, 0, 12, 14, 2, '#4a4450');
      ELL(g, 7, 3, 6, 2.5, '#8d6238');
      ELL(g, 7, 3, 5, 1.8, '#a07344');
    }, null);   // breakables are walk-through so smashing them can't strand you

    props.crate = simpleProp(16, 16, g => {
      R(g, 1, 14, 14, 2, 'rgba(0,0,0,0.25)');
      R(g, 1, 2, 14, 13, C.wood);
      R(g, 1, 2, 14, 1, C.woodHi);
      R(g, 1, 2, 1, 13, C.woodHi);
      R(g, 14, 2, 1, 13, C.woodLo);
      R(g, 1, 14, 14, 1, C.woodLo);
      LINE(g, 2, 3, 13, 13, C.woodLo, 1);
      LINE(g, 13, 3, 2, 13, C.woodLo, 1);
      R(g, 1, 7, 14, 2, C.woodLo);
    }, null);

    props.sack = simpleProp(14, 14, g => {
      ELL(g, 7, 12, 5, 2, 'rgba(0,0,0,0.25)');
      ELL(g, 7, 8, 6, 5, '#a3915f');
      R(g, 2, 8, 10, 4, '#a3915f');
      ELL(g, 7, 6, 3, 2, '#8a7a4d');
      R(g, 5, 2, 4, 4, '#8a7a4d');
      R(g, 4, 4, 6, 1, '#6b5f3b');
    }, null);

    props.sign = simpleProp(18, 22, g => {
      R(g, 8, 10, 3, 12, C.woodLo);
      R(g, 1, 2, 16, 10, C.wood);
      R(g, 1, 2, 16, 1, C.woodHi);
      R(g, 1, 11, 16, 1, C.woodLo);
      R(g, 1, 2, 1, 10, C.woodLo);
      for (let i = 0; i < 3; i++) R(g, 3, 5 + i * 2, 12 - i * 3, 1, '#4a3626');
    }, [-3, -3, 6, 4]);

    props.cart = simpleProp(34, 24, g => {
      ELL(g, 17, 22, 14, 3, 'rgba(0,0,0,0.28)');
      R(g, 3, 6, 28, 10, C.wood);
      R(g, 3, 6, 28, 1, C.woodHi);
      R(g, 3, 15, 28, 1, C.woodLo);
      for (let i = 0; i < 6; i++) R(g, 5 + i * 4, 7, 1, 8, C.woodLo);
      for (const wx of [8, 25]) {
        ELL(g, wx, 18, 5, 5, '#4a3826');
        ELL(g, wx, 18, 3, 3, C.wood);
        P(g, wx, 18, '#2e241c');
      }
      R(g, 0, 10, 5, 2, C.woodLo);
    }, [-14, -8, 28, 9]);

    props.tent = simpleProp(40, 32, g => {
      ELL(g, 20, 30, 16, 3, 'rgba(0,0,0,0.3)');
      const cloth = '#7a6a4a', clothLo = '#5d5038';
      for (let i = 0; i < 22; i++) {
        const t = i / 22, half = t * 17 + 2;
        R(g, 20 - half, 8 + i, half * 2, 1, i % 4 === 0 ? clothLo : cloth);
      }
      R(g, 4, 29, 32, 2, clothLo);
      // entrance flap
      R(g, 15, 18, 10, 12, '#2e2820');
      LINE(g, 20, 18, 14, 30, clothLo, 2);
      LINE(g, 20, 18, 26, 30, clothLo, 2);
      LINE(g, 20, 4, 20, 9, C.woodLo, 1);
      R(g, 19, 2, 3, 3, '#8e2b32');
    }, [-16, -12, 32, 13]);

    props.campfire = simpleProp(20, 18, g => {
      ELL(g, 10, 15, 8, 3, 'rgba(0,0,0,0.25)');
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU;
        ELL(g, 10 + Math.cos(a) * 7, 14 + Math.sin(a) * 2.5, 2, 1.5, '#6a6474');
      }
      LINE(g, 5, 14, 15, 10, C.barkLo, 2);
      LINE(g, 15, 14, 5, 10, '#3a3028', 2);
      ELL(g, 10, 9, 4, 5, C.flameLo);
      ELL(g, 10, 9, 2.5, 4, C.flame);
      ELL(g, 10, 9, 1.2, 2.5, C.flameHi);
      P(g, 10, 3, C.flameHi);
    }, [-5, -3, 10, 4]);

    props.chestClosed = simpleProp(20, 18, g => {
      ELL(g, 10, 16, 8, 2, 'rgba(0,0,0,0.3)');
      R(g, 2, 8, 16, 8, '#6b4a2a');
      R(g, 2, 8, 16, 1, '#8a6238');
      R(g, 2, 15, 16, 1, '#3f2a17');
      for (let i = 0; i < 12; i++) R(g, 4 + i * 5, 9, 1, 6, '#523822');
      // domed lid
      for (let i = 0; i < 6; i++) R(g, 2 + (i < 2 ? 0 : 1), 2 + i, 16 - (i < 2 ? 0 : 2), 1, i < 2 ? '#8a6238' : '#6b4a2a');
      R(g, 2, 7, 16, 2, '#a89060');
      R(g, 1, 2, 2, 14, '#a89060');
      R(g, 17, 2, 2, 14, '#a89060');
      R(g, 8, 6, 4, 5, C.gold);
      R(g, 9, 8, 2, 2, '#4a3a12');
      P(g, 9, 5, C.goldHi); P(g, 10, 5, C.goldHi);
    }, [-8, -4, 16, 5]);

    props.chestOpen = simpleProp(20, 20, g => {
      ELL(g, 10, 18, 8, 2, 'rgba(0,0,0,0.3)');
      R(g, 2, 10, 16, 8, '#6b4a2a');
      R(g, 2, 17, 16, 1, '#3f2a17');
      R(g, 3, 9, 14, 3, '#241a12');
      for (let i = 0; i < 6; i++) R(g, 1 + (i < 2 ? 0 : 1), 1 + i, 18 - (i < 2 ? 0 : 2), 1, i < 2 ? '#6b4a2a' : '#523822');
      R(g, 1, 7, 18, 2, '#a89060');
      R(g, 2, 11, 16, 1, '#a89060');
    }, [-8, -4, 16, 5]);

    props.torch = simpleProp(10, 24, g => {
      R(g, 4, 8, 2, 16, C.barkLo);
      R(g, 3, 6, 4, 4, '#4a4450');
      ELL(g, 5, 5, 3, 4, C.flameLo);
      ELL(g, 5, 4, 2, 3, C.flame);
      ELL(g, 5, 3, 1, 1.6, C.flameHi);
    }, null, 5, 23);

    props.brazier = simpleProp(16, 26, g => {
      ELL(g, 8, 24, 7, 3, 'rgba(0,0,0,0.3)');
      R(g, 6, 12, 4, 12, '#4a4450');
      R(g, 3, 22, 10, 2, '#5c5568');
      ELL(g, 8, 12, 7, 3, '#5c5568');
      ELL(g, 8, 11, 6, 2.4, '#3a3444');
      ELL(g, 8, 9, 5, 5, C.flameLo);
      ELL(g, 8, 8, 3.4, 4, C.flame);
      ELL(g, 8, 7, 1.8, 2.4, C.flameHi);
    }, [-5, -4, 10, 5]);

    props.pillar = simpleProp(20, 44, g => {
      ELL(g, 10, 42, 9, 3, 'rgba(0,0,0,0.32)');
      R(g, 2, 38, 16, 5, '#5c5668');
      R(g, 2, 38, 16, 1, '#736b83');
      R(g, 4, 8, 12, 31, '#665f73');
      R(g, 4, 8, 2, 31, '#7d7590');
      R(g, 14, 8, 2, 31, '#4a4456');
      for (let i = 0; i < 4; i++) R(g, 6, 12 + i * 7, 8, 1, '#4a4456');
      R(g, 2, 3, 16, 6, '#5c5668');
      R(g, 2, 3, 16, 1, '#7d7590');
      R(g, 1, 8, 18, 1, '#4a4456');
    }, [-7, -6, 14, 7]);

    props.grave = simpleProp(16, 20, g => {
      ELL(g, 8, 18, 6, 2, 'rgba(0,0,0,0.28)');
      R(g, 3, 6, 10, 13, '#6a6474');
      for (let i = 0; i < 4; i++) R(g, 3 + i, 5 - Math.min(i, 3 - i), 2, 2, '#6a6474');
      R(g, 3, 6, 2, 13, '#7d7590');
      R(g, 11, 6, 2, 13, '#4a4456');
      R(g, 6, 9, 4, 1, '#484353');
      R(g, 7, 8, 2, 5, '#484353');
      for (let i = 0; i < 4; i++) P(g, RNG(i * 3 + 1).int(4, 11), RNG(i * 5 + 2).int(14, 18), C.moss);
    }, [-5, -3, 10, 4]);

    props.bones = simpleProp(18, 12, g => {
      const rng = RNG(41);
      ELL(g, 9, 10, 7, 2, 'rgba(0,0,0,0.2)');
      ELL(g, 5, 7, 3, 2.5, C.bone);
      R(g, 4, 7, 1, 1, '#0e0c14'); R(g, 6, 7, 1, 1, '#0e0c14');
      for (let i = 0; i < 4; i++) {
        const x = rng.int(8, 15), y = rng.int(6, 10);
        LINE(g, x, y, x + rng.int(2, 4), y + rng.int(-1, 1), C.boneLo, 1);
        P(g, x, y, C.bone);
      }
    }, null);

    props.altar = simpleProp(36, 30, g => {
      ELL(g, 18, 28, 15, 3, 'rgba(0,0,0,0.35)');
      R(g, 4, 20, 28, 8, '#4a4456');
      R(g, 4, 20, 28, 1, '#5c5668');
      R(g, 8, 10, 20, 11, '#5c5668');
      R(g, 8, 10, 20, 1, '#736b83');
      R(g, 2, 6, 32, 5, '#665f73');
      R(g, 2, 6, 32, 1, '#8a8299');
      R(g, 2, 10, 32, 1, '#3a3444');
      for (let i = 0; i < 5; i++) { R(g, 6 + i * 5, 13, 3, 5, '#3f3a4d'); P(g, 7 + i * 5, 15, '#9ad14a'); }
      R(g, 14, 2, 8, 5, '#7a2b32');
      ELL(g, 18, 3, 4, 2.5, '#9ad14a');
      ELL(g, 18, 3, 2, 1.4, '#dcffa0');
    }, [-14, -9, 28, 10]);

    props.statue = simpleProp(24, 44, g => {
      ELL(g, 12, 42, 10, 3, 'rgba(0,0,0,0.32)');
      R(g, 2, 36, 20, 7, '#5c5668');
      R(g, 2, 36, 20, 1, '#7d7590');
      R(g, 4, 32, 16, 5, '#4a4456');
      const s = '#8a8299', sl = '#6a6478';
      R(g, 8, 14, 8, 19, s);
      R(g, 8, 14, 2, 19, '#9d95ad');
      R(g, 14, 14, 2, 19, sl);
      R(g, 5, 15, 3, 12, s); R(g, 16, 15, 3, 12, s);
      R(g, 9, 6, 6, 8, s);
      R(g, 9, 6, 6, 1, '#9d95ad');
      R(g, 10, 9, 1, 2, '#4a4456'); R(g, 13, 9, 1, 2, '#4a4456');
      R(g, 8, 4, 8, 3, sl);
      LINE(g, 18, 16, 18, 33, '#6a6478', 2);   // spear
      LINE(g, 18, 10, 18, 17, '#9d95ad', 2);
      for (let i = 0; i < 6; i++) P(g, RNG(i).int(6, 17), RNG(i + 9).int(20, 34), C.moss);
    }, [-8, -7, 16, 8]);

    // Stairs sit on the dungeon floor, so they must not paint an opaque
    // background rectangle — only the steps themselves.
    props.stairsDown = simpleProp(32, 28, g => {
      // descending shaft: steps narrow and darken into the opening
      R(g, 3, 1, 26, 25, '#2e2937');
      for (let i = 0; i < 5; i++) {
        const y = 2 + i * 4, inset = i * 2;
        R(g, 4 + inset, y, 24 - inset * 2, 4, shade('#6a6474', -0.10 - i * 0.14));
        R(g, 4 + inset, y, 24 - inset * 2, 1, shade('#9d95ad', -i * 0.16));
      }
      R(g, 13, 22, 6, 5, '#07060a');
      R(g, 3, 1, 26, 1, '#7d7590');
      R(g, 3, 1, 1, 25, '#544e63'); R(g, 28, 1, 1, 25, '#3d3849');
    }, null, 16, 27);

    props.stairsUp = simpleProp(32, 28, g => {
      for (let i = 0; i < 5; i++) {
        const y = 22 - i * 4, inset = i * 2;
        R(g, 4 + inset, y, 24 - inset * 2, 4, shade('#6a6474', i * 0.05));
        R(g, 4 + inset, y, 24 - inset * 2, 1, '#a49cb4');
        R(g, 4 + inset, y + 3, 24 - inset * 2, 1, '#413c4d');
      }
      R(g, 12, 2, 8, 5, '#1a1622');
      R(g, 3, 22, 1, 4, '#544e63'); R(g, 28, 22, 1, 4, '#3d3849');
    }, null, 16, 27);

    props.caveMouth = simpleProp(56, 46, g => {
      // rocky hillside with a dark arch cut into it
      const rng = RNG(73);
      ELL(g, 28, 30, 28, 18, '#5c5668');
      ELL(g, 28, 26, 26, 15, '#6a6474');
      ELL(g, 18, 22, 12, 8, '#7d7590');
      for (let i = 0; i < 60; i++) {
        const a = rng.range(0, TAU), r = rng.range(0, 1);
        P(g, 28 + Math.cos(a) * 26 * r, 28 + Math.sin(a) * 16 * r,
          rng.chance(0.5) ? '#4a4456' : '#8a8299');
      }
      R(g, 0, 42, 56, 4, '#4a4456');
      // arch
      ELL(g, 28, 34, 13, 15, '#1a1622');
      R(g, 15, 34, 26, 12, '#1a1622');
      ELL(g, 28, 36, 10, 12, '#07060a');
      R(g, 18, 36, 20, 10, '#07060a');
      for (let i = 0; i < 5; i++) {
        R(g, 15 + i * 6, 32 + (i % 2), 4, 3, '#3a3444');
      }
      for (let i = 0; i < 8; i++) P(g, rng.range(4, 52), rng.range(8, 20), C.moss);
    }, [-14, -8, 28, 9]);

    props.gateArch = simpleProp(64, 52, g => {
      const st = '#6a6474', stHi = '#88819a', stLo = '#484353';
      for (const bx of [0, 48]) {
        R(g, bx + 2, 6, 14, 46, st);
        R(g, bx + 2, 6, 3, 46, stHi);
        R(g, bx + 13, 6, 3, 46, stLo);
        for (let i = 0; i < 6; i++) R(g, bx + 2, 10 + i * 7, 14, 1, stLo);
        R(g, bx, 2, 18, 6, st);
        R(g, bx, 2, 18, 1, stHi);
      }
      R(g, 16, 4, 32, 8, st);
      R(g, 16, 4, 32, 1, stHi);
      R(g, 16, 11, 32, 1, stLo);
      R(g, 22, 0, 20, 4, stLo);
      for (let i = 0; i < 4; i++) R(g, 20 + i * 8, 6, 4, 5, stLo);
      // hanging banners
      for (const bx of [18, 42]) {
        R(g, bx, 12, 5, 14, '#7a2b32');
        R(g, bx, 12, 5, 1, '#a03d45');
        LINE(g, bx, 26, bx + 2, 29, '#7a2b32', 1);
        LINE(g, bx + 4, 26, bx + 2, 29, '#7a2b32', 1);
        P(g, bx + 2, 18, C.gold);
      }
    }, null, 32, 51);

    props.doorLocked = simpleProp(28, 34, g => {
      R(g, 0, 2, 28, 32, '#3a3444');
      R(g, 2, 4, 24, 30, '#4a3826');
      R(g, 2, 4, 24, 1, '#6b4a2a');
      for (let i = 0; i < 4; i++) R(g, 4 + i * 6, 5, 1, 28, '#2e2218');
      R(g, 1, 10, 26, 3, '#6a6474');
      R(g, 1, 24, 26, 3, '#6a6474');
      R(g, 1, 10, 26, 1, '#88819a');
      ELL(g, 14, 19, 4, 4, C.gold);
      R(g, 13, 19, 2, 4, '#3a2c0e');
      for (let i = 0; i < 6; i++) { P(g, 3, 12 + i * 3, '#88819a'); P(g, 24, 12 + i * 3, '#88819a'); }
    }, [-13, -8, 26, 9]);

    props.banner = simpleProp(14, 30, g => {
      R(g, 1, 0, 12, 2, '#6a6474');
      R(g, 2, 2, 10, 22, '#4a3f6b');
      R(g, 2, 2, 10, 1, '#5f5287');
      R(g, 2, 2, 2, 22, '#5f5287');
      LINE(g, 2, 24, 7, 29, '#4a3f6b', 1);
      LINE(g, 11, 24, 7, 29, '#4a3f6b', 1);
      ELL(g, 7, 11, 3, 4, C.goldLo);
      ELL(g, 7, 11, 2, 2.6, C.gold);
    }, null, 7, 29);

    props.stall = simpleProp(46, 38, g => {
      ELL(g, 23, 36, 20, 3, 'rgba(0,0,0,0.28)');
      R(g, 3, 24, 40, 10, C.wood);
      R(g, 3, 24, 40, 1, C.woodHi);
      R(g, 3, 33, 40, 2, C.woodLo);
      R(g, 4, 8, 3, 26, C.woodLo);
      R(g, 39, 8, 3, 26, C.woodLo);
      for (let i = 0; i < 6; i++) R(g, 2 + i * 7, 4, 7, 6, i % 2 ? '#b8453f' : '#e8dcc0');
      R(g, 2, 3, 44, 2, C.woodLo);
      for (let i = 0; i < 6; i++) {
        const x = 2 + i * 7;
        LINE(g, x, 10, x + 3, 13, i % 2 ? '#8e332f' : '#c0b696', 1);
        LINE(g, x + 7, 10, x + 3, 13, i % 2 ? '#8e332f' : '#c0b696', 1);
      }
      // wares on the counter
      ELL(g, 12, 22, 3, 3, '#b8453f'); ELL(g, 12, 21, 1.4, 1.4, '#e07a72');
      ELL(g, 19, 22, 3, 3, '#4a7ab8');
      R(g, 26, 18, 5, 6, '#a3915f'); R(g, 26, 18, 5, 1, '#c0b088');
      R(g, 33, 19, 6, 5, C.wood); R(g, 33, 19, 6, 1, C.woodHi);
    }, [-20, -12, 40, 13]);

    props.rubbleProp = simpleProp(20, 12, g => {
      const rng = RNG(53);
      ELL(g, 10, 10, 8, 2, 'rgba(0,0,0,0.22)');
      for (let i = 0; i < 9; i++) {
        const x = rng.int(1, 15), y = rng.int(3, 9);
        R(g, x, y, rng.int(2, 4), rng.int(2, 3), rng.pick(['#6a6474', '#88819a', '#484353']));
      }
    }, null);

    // --- buildings
    props.houseElder = buildHouse({
      w: 132, wallH: 84, roofH: 56, wall: '#cbb896', roof: '#4a5c7a',
      timber: '#6b4a2a', lit: true, chimney: true, windows: [24, 118]
    });
    props.houseSmith = buildHouse({
      w: 116, wallH: 76, roofH: 44, wall: '#8a8478', roof: '#7a3b32',
      timber: '#4a3f38', lit: true, chimney: true, windows: [20, 98]
    });
    props.houseCottage1 = buildHouse({
      w: 96, wallH: 64, roofH: 44, wall: '#c0ab88', roof: '#5c6b4a',
      timber: '#6b4a2a', lit: false, windows: [16, 82]
    });
    props.houseCottage2 = buildHouse({
      w: 88, wallH: 60, roofH: 40, wall: '#b8a382', roof: '#6b5238',
      timber: '#5c4028', lit: true, chimney: true, windows: [14, 74]
    });
    props.houseCottage3 = buildHouse({
      w: 104, wallH: 68, roofH: 48, wall: '#c4b18e', roof: '#4a5c7a',
      timber: '#6b4a2a', lit: false, chimney: true, windows: [18, 90]
    });
  }

  // -------------------------------------------------------------------- FX

  /** Crescent slash arc, baked pointing right (angle 0) and rotated at draw time. */
  function slashFrames(color, hi, radius) {
    const S = 44, cx = S / 2, cy = S / 2;
    const out = [];
    const spans = [[-0.55, 0.15, 0.55], [-0.85, 0.85, 1], [-1.05, 1.05, 0.55]];
    for (let f = 0; f < 3; f++) {
      const g = mkCanvasUp(S, S);
      const [a0, a1, alpha] = spans[f];
      const r0 = radius - 5 + f * 1.5, r1 = radius + 2 + f * 2;
      for (let r = r0; r <= r1; r += 0.7) {
        const t = (r - r0) / Math.max(0.001, r1 - r0);
        const col = t > 0.45 && t < 0.8 ? hi : color;
        for (let a = a0; a <= a1; a += 0.025) {
          // taper the arc toward its ends
          const edge = 1 - Math.abs((a - (a0 + a1) / 2) / ((a1 - a0) / 2));
          if (t > edge * 1.25) continue;
          P(g, Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), col);
        }
      }
      const fg = mkCanvas(S * RES, S * RES);
      fg.globalAlpha = alpha;
      fg.drawImage(g.canvas, 0, 0);
      out.push(fg.canvas);
    }
    return out;
  }

  function burstFrames(colors, size) {
    const out = [];
    for (let f = 0; f < 4; f++) {
      const g = mkCanvasUp(size, size);
      const cx = size / 2, cy = size / 2;
      const rng = RNG(f * 31 + 7);
      const r = (f + 1) / 4 * (size / 2 - 1);
      const alpha = 1 - f / 4.5;
      g.globalAlpha = alpha;
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU + f * 0.2;
        const rr = r * rng.range(0.55, 1);
        const c = colors[Math.min(colors.length - 1, Math.floor(rng.range(0, colors.length)))];
        R(g, cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, rng.int(1, 2), rng.int(1, 2), c);
      }
      if (f < 2) ELL(g, cx, cy, r * 0.5, r * 0.5, colors[0]);
      out.push(g.canvas);
    }
    return out;
  }

  function buildFX() {
    fx.slash = slashFrames('#e8eefc', '#ffffff', 14);
    fx.slashBig = slashFrames('#ffd9a0', '#fff4d8', 20);
    fx.slashDark = slashFrames('#9ad14a', '#dcffa0', 16);
    fx.hit = burstFrames(['#ffffff', '#ffe08a', '#f2a33c'], 18);
    fx.blood = burstFrames(['#c4423f', '#8e2b32', '#6a1f24'], 16);
    fx.goo = burstFrames(['#9ad14a', '#6fa32e', '#4d7d24'], 18);
    fx.dust = burstFrames(['#b5a98d', '#8d8269', '#6d6552'], 16);
    fx.magic = burstFrames(['#c4f4ff', '#6fd4e8', '#2f7fa8'], 20);
    fx.flame = burstFrames(['#ffe08a', '#f2a33c', '#d1622a'], 22);

    // level-up ring
    fx.ring = (() => {
      const out = [];
      for (let f = 0; f < 5; f++) {
        const S = 48, g = mkCanvasUp(S, S), r = 4 + f * 4.5;
        g.globalAlpha = 1 - f / 5.5;
        for (let a = 0; a < TAU; a += 0.04) {
          P(g, S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r * 0.6, f < 2 ? '#fff4d8' : C.goldHi);
          P(g, S / 2 + Math.cos(a) * (r - 1), S / 2 + Math.sin(a) * (r - 1) * 0.6, C.gold);
        }
        out.push(g.canvas);
      }
      return out;
    })();

    // projectiles, all drawn pointing right
    fx.arrow = simpleProp(14, 6, g => {
      LINE(g, 1, 3, 10, 3, '#6b4a2a', 1);
      R(g, 10, 2, 3, 2, '#b9c2d4');
      P(g, 13, 3, '#e4ebf7');
      R(g, 1, 1, 2, 2, '#d8d2c0'); R(g, 1, 3, 2, 2, '#d8d2c0');
    }, null, 7, 3).c;

    fx.bolt = simpleProp(16, 10, g => {
      ELL(g, 6, 5, 5, 3, C.magicLo);
      ELL(g, 7, 5, 4, 2.4, C.magic);
      ELL(g, 8, 5, 2.4, 1.6, C.magicHi);
      LINE(g, 0, 5, 3, 5, C.magicLo, 1);
      P(g, 13, 4, C.magicHi);
    }, null, 8, 5).c;

    fx.fireball = (() => {
      const out = [];
      for (let f = 0; f < 3; f++) {
        const g = mkCanvasUp(18, 12);
        const rng = RNG(f * 17 + 3);
        for (let i = 0; i < 6; i++) ELL(g, 4 + rng.range(-2, 1), 6 + rng.range(-2, 2), rng.range(1, 2.5), rng.range(1, 2), C.flameLo);
        ELL(g, 10, 6, 4.5, 4, C.flameLo);
        ELL(g, 11, 6, 3.4, 3, C.flame);
        ELL(g, 12, 6, 2, 1.8, C.flameHi);
        out.push(g.canvas);
      }
      return out;
    })();

    fx.glob = simpleProp(12, 12, g => {
      ELL(g, 6, 6, 5, 4.5, C.poisonLo);
      ELL(g, 6, 6, 4, 3.5, C.poison);
      ELL(g, 5, 5, 1.6, 1.4, '#dcffa0');
    }, null, 6, 6).c;

    fx.bone = simpleProp(12, 8, g => {
      LINE(g, 2, 4, 9, 4, C.boneLo, 2);
      R(g, 1, 2, 2, 2, C.bone); R(g, 1, 5, 2, 2, C.bone);
      R(g, 9, 2, 2, 2, C.bone); R(g, 9, 5, 2, 2, C.bone);
    }, null, 6, 4).c;

    // ground pickups
    fx.coin = (() => {
      const out = [];
      const widths = [5, 3, 1, 3];
      for (let f = 0; f < 4; f++) {
        const g = mkCanvasUp(12, 12);
        ELL(g, 6, 10, 3, 1.5, 'rgba(0,0,0,0.28)');
        ELL(g, 6, 6, widths[f], 5, C.goldLo);
        ELL(g, 6, 6, Math.max(1, widths[f] - 1), 4, C.gold);
        if (widths[f] > 2) ELL(g, 5, 5, 1.2, 1.6, C.goldHi);
        out.push(g.canvas);
      }
      return out;
    })();

    fx.shadow = (() => {
      const g = mkCanvasUp(24, 10);
      ELL(g, 12, 5, 11, 4, 'rgba(0,0,0,0.32)');
      return g.canvas;
    })();

    fx.exclaim = simpleProp(10, 14, g => {
      R(g, 3, 0, 4, 9, C.goldHi);
      R(g, 3, 11, 4, 3, C.goldHi);
      R(g, 3, 0, 1, 9, C.gold);
      R(g, 3, 11, 1, 3, C.gold);
    }, null, 5, 14).c;

    fx.question = simpleProp(12, 14, g => {
      R(g, 3, 0, 6, 3, C.magicHi);
      R(g, 7, 2, 3, 4, C.magicHi);
      R(g, 5, 5, 3, 4, C.magicHi);
      R(g, 5, 11, 3, 3, C.magicHi);
      R(g, 3, 0, 6, 1, '#fff');
    }, null, 6, 14).c;
  }

  // ------------------------------------------------------------------ icons

  function icon(name, fn) { icons[name] = simpleProp(12, 12, fn, null, 0, 0).c; }

  function buildIcons() {
    icon('sword', g => {
      LINE(g, 2, 10, 9, 3, C.steel, 1);
      LINE(g, 3, 10, 10, 3, C.steelHi, 1);
      P(g, 10, 2, C.steelHi);
      LINE(g, 1, 6, 5, 10, C.goldLo, 1);
      R(g, 1, 9, 3, 3, C.wood);
    });
    icon('shield', g => {
      R(g, 2, 1, 8, 6, C.steelLo);
      for (let i = 0; i < 4; i++) R(g, 2 + i, 7 + i, 8 - i * 2, 1, C.steelLo);
      R(g, 3, 2, 6, 4, C.steel);
      R(g, 3, 2, 6, 1, C.steelHi);
      R(g, 5, 3, 2, 5, C.goldLo);
    });
    icon('potionR', g => {
      R(g, 4, 0, 4, 3, '#7d879b');
      R(g, 3, 3, 6, 2, C.steelLo);
      R(g, 2, 5, 8, 6, '#4a2028');
      R(g, 3, 6, 6, 4, '#c4423f');
      R(g, 3, 6, 6, 1, '#e07a72');
      P(g, 4, 8, '#f0a8a0');
    });
    icon('potionB', g => {
      R(g, 4, 0, 4, 3, '#7d879b');
      R(g, 3, 3, 6, 2, C.steelLo);
      R(g, 2, 5, 8, 6, '#1c3a55');
      R(g, 3, 6, 6, 4, '#3d86c4');
      R(g, 3, 6, 6, 1, '#7dc0ee');
      P(g, 4, 8, '#b0e2ff');
    });
    icon('coin', g => {
      ELL(g, 6, 6, 5, 5, C.goldLo);
      ELL(g, 6, 6, 4, 4, C.gold);
      ELL(g, 4, 4, 1.4, 1.4, C.goldHi);
      R(g, 5, 4, 2, 5, C.goldLo);
    });
    icon('key', g => {
      ELL(g, 3, 4, 3, 3, C.gold);
      ELL(g, 3, 4, 1.4, 1.4, '#3a2c0e');
      LINE(g, 5, 5, 10, 10, C.gold, 1);
      R(g, 7, 9, 3, 1, C.goldHi);
      R(g, 9, 6, 1, 3, C.goldHi);
    });
    icon('heart', g => {
      R(g, 1, 3, 4, 3, '#c4423f'); R(g, 7, 3, 4, 3, '#c4423f');
      R(g, 1, 5, 10, 2, '#c4423f');
      for (let i = 0; i < 4; i++) R(g, 2 + i, 7 + i, 8 - i * 2, 1, '#c4423f');
      R(g, 2, 3, 2, 2, '#e8807a');
    });
    icon('star', g => {
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + i * TAU / 5;
        LINE(g, 6, 6, 6 + Math.cos(a) * 5, 6 + Math.sin(a) * 5, C.gold, 1);
      }
      ELL(g, 6, 6, 2.4, 2.4, C.goldHi);
    });
    icon('scroll', g => {
      R(g, 1, 1, 10, 10, '#d8cca0');
      R(g, 1, 1, 10, 1, '#efe6c4');
      R(g, 1, 0, 10, 2, '#a3915f');
      R(g, 1, 10, 10, 2, '#a3915f');
      for (let i = 0; i < 3; i++) R(g, 3, 4 + i * 2, 7 - i, 1, '#7a6a4a');
    });
    icon('armor', g => {
      R(g, 2, 1, 8, 3, C.steelLo);
      R(g, 3, 4, 6, 7, C.steel);
      R(g, 3, 4, 6, 1, C.steelHi);
      R(g, 1, 3, 2, 4, C.steelLo); R(g, 9, 3, 2, 4, C.steelLo);
      R(g, 5, 5, 2, 5, C.steelLo);
    });
    icon('ring', g => {
      for (let a = 0; a < TAU; a += 0.15) {
        P(g, 6 + Math.cos(a) * 4, 7 + Math.sin(a) * 4, C.gold);
        P(g, 6 + Math.cos(a) * 3, 7 + Math.sin(a) * 3, C.goldLo);
      }
      ELL(g, 6, 2, 2, 2, C.magic);
      P(g, 5, 1, C.magicHi);
    });
    icon('skull', g => {
      R(g, 2, 2, 8, 6, C.bone);
      R(g, 3, 8, 6, 2, C.bone);
      R(g, 3, 4, 2, 2, '#0e0c14'); R(g, 7, 4, 2, 2, '#0e0c14');
      P(g, 5, 7, C.boneDk); P(g, 6, 7, C.boneDk);
      R(g, 3, 10, 1, 1, C.boneLo); R(g, 8, 10, 1, 1, C.boneLo);
    });
    icon('boot', g => {
      R(g, 3, 1, 5, 7, '#6b4a2a');
      R(g, 3, 1, 5, 1, '#8a6238');
      R(g, 2, 8, 8, 3, '#4a3220');
      R(g, 2, 10, 9, 1, '#2e2218');
    });
  }

  // ------------------------------------------------------------------ actors

  function buildActors() {
    // --- player, one set per armour tier -------------------------------
    const playerBase = { skin: '#e0a878', skin2: '#bd8459', hair: '#6b4a2a', hair2: '#4e3419', eye: '#2a1e28' };
    const weapons = [
      { type: 'sword', len: 10, blade: '#9aa3b5', edge: '#c8d0e0', guard: '#6b5a3a' },
      { type: 'sword', len: 12, blade: C.steel, edge: C.steelHi, guard: C.goldLo },
      { type: 'axe',   len: 12, blade: '#c8d0e0', edge: '#fff', guard: C.gold }
    ];
    const armors = [
      { shirt: '#3f6b8c', shirt2: '#2e5170', pants: '#4a4038', boot: '#3a2c20' },
      { shirt: '#7a5a34', shirt2: '#5c4224', pants: '#3f382e', boot: '#2e2418', armorTrim: '#a3865a', helm: null },
      { shirt: '#7d879b', shirt2: '#5c6478', pants: '#3a3a44', boot: '#2a2a32', armorTrim: C.steelHi, helm: '#8f96a6', cape: '#7a2b32' }
    ];
    for (let a = 0; a < 3; a++) {
      for (let w = 0; w < 3; w++) {
        act['player_' + a + '_' + w] = humanSet(
          Object.assign({}, playerBase, armors[a], { weapon: weapons[w] }));
      }
    }

    // --- villagers -----------------------------------------------------
    act.elder = humanSet({ skin: '#dcb18c', hair: '#d8d2c8', hair2: '#a8a29a', beard: '#e2ddd4',
                           shirt: '#4a3f6b', shirt2: '#372e52', pants: '#3a3444', boot: '#2a2634',
                           cape: '#5f5287', longHair: true });
    act.smith = humanSet({ skin: '#c08a5c', hair: '#3a2a1a', hair2: '#241a10', beard: '#3a2a1a',
                           shirt: '#7a2b32', shirt2: '#5c1f25', pants: '#3f382e', boot: '#2e2418',
                           weapon: { type: 'axe', len: 10, blade: '#8f96a6', guard: '#4a3324' } });
    act.merchant = humanSet({ skin: '#e8c49a', hair: '#8a5a2a', hair2: '#6a4220', longHair: true,
                              shirt: '#2f7a5c', shirt2: '#215a43', pants: '#5a4a34', boot: '#3a2c20' });
    act.guard = humanSet({ skin: '#d6a072', hair: '#4a3a2a', hair2: '#33281c',
                           shirt: '#4a5a7a', shirt2: '#38455e', pants: '#3a3a44', boot: '#2a2a32',
                           helm: '#7d879b', plume: '#7a2b32', armorTrim: C.steelLo,
                           weapon: { type: 'sword', len: 11, blade: C.steel, guard: C.steelLo } });
    act.child = (() => {
      const s = humanSet({ skin: '#e8c49a', hair: '#c4a03a', hair2: '#9a7a24',
                           shirt: '#c4823f', shirt2: '#9c6428', pants: '#4a5a7a', boot: '#3a2c20' });
      s.scale = 0.72;
      return s;
    })();
    act.hunter = humanSet({ skin: '#c69264', hair: '#2e2418', hair2: '#1c150e',
                            shirt: '#4a5c34', shirt2: '#374425', pants: '#4a3f2e', boot: '#2e2418',
                            head: 'hood', hood: '#3f5230', glow: '#e8c49a' });

    // --- enemies -------------------------------------------------------
    act.slimeGreen = blobSet({ color: '#5ba83c', core: '#2f6b1e' });
    act.slimeBlue  = blobSet({ color: '#3d86c4', core: '#1c4a72' });
    act.slimeRot   = blobSet({ color: '#8a7a3c', core: '#5c4f1e' });

    act.wolf = beastSet({ fur: '#6a6058', belly: '#98907f', eye: '#e8c33a' });
    act.direwolf = beastSet({ fur: '#3f3a48', belly: '#5c5668', eye: '#ff5a4a' });

    act.bat = batSet({ color: '#4a3a52', eye: '#ff5a4a' });
    act.bloodbat = batSet({ color: '#6b2a30', eye: '#ffcf4a' });

    act.bandit = humanSet({ skin: '#c08a5c', hair: '#2e2418', hair2: '#1c150e',
                            shirt: '#5c4a3a', shirt2: '#42342a', pants: '#3a3228', boot: '#2a2418',
                            head: 'hood', hood: '#3a3040', glow: '#d8a03a',
                            weapon: { type: 'sword', len: 10, blade: '#8f96a6', guard: '#4a3324' } });
    act.banditArcher = humanSet({ skin: '#d6a072', hair: '#5a3a1a', hair2: '#3e2712',
                                  shirt: '#4a5c34', shirt2: '#374425', pants: '#3a3228', boot: '#2a2418' });
    act.banditChief = humanSet({ skin: '#b87e4e', hair: '#3a1e14', hair2: '#241009', beard: '#3a1e14',
                                 shirt: '#6b2a30', shirt2: '#4d1c21', pants: '#3a3228', boot: '#241c14',
                                 helm: '#5c5668', cape: '#3a3040', armorTrim: C.goldLo,
                                 weapon: { type: 'axe', len: 12, blade: '#a8b0c0', guard: C.goldLo } });

    act.skeleton = humanSet({ skin: C.bone, skin2: C.boneLo, hair: C.boneLo, head: 'skull',
                              shirt: '#4a4456', shirt2: '#38334a', pants: C.boneLo, boot: '#3a3444',
                              glow: '#9ad14a',
                              weapon: { type: 'sword', len: 10, blade: '#8f96a6', guard: '#4a3324' } });
    act.skeletonArcher = humanSet({ skin: C.bone, skin2: C.boneLo, hair: C.boneLo, head: 'skull',
                                    shirt: '#3f5230', shirt2: '#2e3d23', pants: C.boneLo, boot: '#2e2418',
                                    glow: '#9ad14a' });
    act.skeletonKnight = humanSet({ skin: C.bone, skin2: C.boneLo, hair: C.boneLo, head: 'skull',
                                    shirt: '#5c5668', shirt2: '#443f52', pants: '#4a4456', boot: '#33303c',
                                    helm: '#6a6474', plume: '#4a3f6b', glow: '#7fd4ff', armorTrim: '#88819a',
                                    weapon: { type: 'sword', len: 12, blade: '#c8d0e0', guard: '#6a6474' } });
    act.ghoul = humanSet({ skin: '#8a9a72', skin2: '#66754f', hair: '#3f4a30', hair2: '#2c3421',
                           shirt: '#5c5442', shirt2: '#443d2f', pants: '#3f3a30', boot: '#2a2620',
                           eye: '#d8ff8a' });
    act.cultist = humanSet({ skin: '#c08a5c', hair: '#2a2030', head: 'hood', hood: '#3a2848',
                             glow: '#c96aef', shirt: '#4a3060', shirt2: '#372347',
                             pants: '#2e2438', boot: '#241c2e', cape: '#2e2438' });

    act.warden = wardenSet();
  }

  // ------------------------------------------------------- sprite sheets
  /* Everything above is generated. Everything below exists so it can be
     replaced by hand: a sprite set can be exported as one PNG + a manifest,
     redrawn in any editor, and dropped back in via js/assets.js. */

  // Canonical row order for exported/imported sheets.
  const ROW_ORDER = [
    'idle_down', 'idle_up', 'idle_side',
    'walk_down', 'walk_up', 'walk_side',
    'attack_down', 'attack_up', 'attack_side',
    'dead_down', 'dead_up', 'dead_side'
  ];

  /**
   * Describe a set as sheet rows. Rows that share a frame array (a skeleton's
   * three identical death poses, say) are emitted once and listed as aliases,
   * so the exported sheet has no duplicated cells.
   */
  function sheetRows(set) {
    const rows = [], seen = new Map();
    for (const key of ROW_ORDER) {
      const arr = set.anim[key];
      if (!arr) continue;
      const prev = seen.get(arr);
      if (prev) { prev.alias.push(key); continue; }
      const row = { name: key, frames: arr.length, alias: [] };
      seen.set(arr, row);
      rows.push(row);
    }
    return rows;
  }

  function spriteManifest(name) {
    const set = act[name];
    if (!set) return null;
    return {
      src: 'assets/sprites/' + name + '.png',
      fw: set.w, fh: set.h, ax: set.ax, ay: set.ay,
      shadow: set.shadow || 0, scale: set.scale || 1,
      rows: sheetRows(set)
    };
  }

  /** Lay a set out as a single sheet: one row per animation, frames across. */
  function sheetCanvas(name) {
    const set = act[name];
    if (!set) return null;
    const rows = sheetRows(set);
    const cols = rows.reduce((n, r) => Math.max(n, r.frames), 1);
    const g = mkCanvas(cols * set.w, rows.length * set.h);
    rows.forEach((r, ri) => set.anim[r.name].forEach((c, ci) => {
      g.drawImage(c, ci * set.w, ri * set.h);
    }));
    return g.canvas;
  }

  function download(filename, url) {
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
  }

  /** Save one sprite sheet as a PNG. Call from the console: Art.exportSheet('bandit') */
  function exportSheet(name) {
    const c = sheetCanvas(name);
    if (!c) { console.warn('[art] no such sprite set: ' + name); return null; }
    const man = spriteManifest(name);
    try { download(name + '.png', c.toDataURL('image/png')); }
    catch (e) { console.warn('[art] could not export (canvas tainted by an override?)', e); }
    console.log('[art] ' + name + ' manifest:\n' + JSON.stringify(man, null, 2));
    return man;
  }

  /** Save every sprite sheet plus a manifest.json describing all of them. */
  function exportAll() {
    const names = Object.keys(act);
    const manifest = {};
    names.forEach((n, i) => {
      manifest[n] = spriteManifest(n);
      setTimeout(() => {
        const c = sheetCanvas(n);
        try { download(n + '.png', c.toDataURL('image/png')); } catch (e) { /* tainted */ }
      }, i * 250);
    });
    setTimeout(() => {
      download('sprites.manifest.json',
               URL.createObjectURL(new Blob([JSON.stringify(manifest, null, 2)],
                                            { type: 'application/json' })));
    }, names.length * 250 + 300);
    console.log('[art] exporting ' + names.length + ' sheets — allow multiple downloads.');
    return names;
  }

  // ---------------------------------------------------------------- public

  let ready = false;

  function init() {
    if (ready) return;
    buildTiles();
    buildTileEdges();
    buildProps();
    buildActors();
    buildFX();
    buildIcons();
    for (const k in act) act[k].name = k;
    ready = true;
  }

  return {
    init, C,
    get tiles() { return tiles; },
    act, props, fx, icons,
    makeSet, sheetRows, spriteManifest, sheetCanvas, exportSheet, exportAll,
    spriteNames: () => Object.keys(act),

    /** Blit one tile from the atlas, in art pixels. */
    drawTile(g, id, dx, dy, frame) {
      g.drawImage(tiles.canvas, id * TPX, ((frame || 0) % tiles.frames) * TPX,
                  TPX, TPX, dx, dy, TPX, TPX);
    },

    /** Blend priority for a tile id; -1 means "never blends". */
    terrainPrio(id) { const t = TERRAIN[id]; return t ? t.prio : -1; },
    /** Overlay of `id`'s texture spilling in from `side`, variant 0..3. */
    edgeFor(id, side, variant) { return edges[id][side][variant % EDGE_VARIANTS]; },
    EDGE_VARIANTS
  };
})();
