/* world.js — map data structure plus the generators for Chapter I's four areas.
   Terrain is a tile grid; decorations are free-positioned props whose footprint
   is baked into the collision grid as they are placed. */
'use strict';

function GameMap(w, h, fillTile) {
  this.w = w; this.h = h;
  this.pw = w * TILE; this.ph = h * TILE;
  this.ground = new Uint8Array(w * h).fill(fillTile);
  this.solid = new Uint8Array(w * h);
  this.props = [];
  this.portals = [];
  this.npcs = [];
  this.enemies = [];
  this.chests = [];
  this.lights = [];
  this.id = '';
  this.name = '';
  this.music = 'village';
  this.dark = 0;          // 0 = full daylight, 1 = pitch black outside torchlight
  this.tint = null;
}

GameMap.prototype = {
  idx(tx, ty) { return ty * this.w + tx; },
  inBounds(tx, ty) { return tx >= 0 && ty >= 0 && tx < this.w && ty < this.h; },
  tileAt(tx, ty) { return this.inBounds(tx, ty) ? this.ground[ty * this.w + tx] : T.VOID; },
  setTile(tx, ty, t) { if (this.inBounds(tx, ty)) this.ground[ty * this.w + tx] = t; },

  isSolid(tx, ty) {
    if (!this.inBounds(tx, ty)) return true;
    const i = ty * this.w + tx;
    return this.solid[i] === 1 || SOLID_TILES.has(this.ground[i]);
  },
  isSolidPx(x, y) { return this.isSolid(Math.floor(x / TILE), Math.floor(y / TILE)); },
  isWater(x, y) {
    const t = this.tileAt(Math.floor(x / TILE), Math.floor(y / TILE));
    return WATER_TILES.has(t);
  },
  setSolid(tx, ty, v) { if (this.inBounds(tx, ty)) this.solid[ty * this.w + tx] = v ? 1 : 0; },

  /**
   * Would a body of radius `r` standing at (x, y) overlap anything solid?
   * The box is the actor's feet: full width, but only 0.85r tall so heads can
   * pass in front of walls. This is the same test movement uses, which is why
   * spawning has to use it too — a tile-centre check alone happily drops a
   * wide monster half inside a pillar.
   */
  boxBlocked(x, y, r) {
    const t0x = Math.floor((x - r) / TILE), t1x = Math.floor((x + r - 0.01) / TILE);
    const t0y = Math.floor((y - r * 0.85) / TILE), t1y = Math.floor((y - 0.01) / TILE);
    for (let ty = t0y; ty <= t1y; ty++)
      for (let tx = t0x; tx <= t1x; tx++)
        if (this.isSolid(tx, ty)) return true;
    return false;
  },

  /** Find a walkable pixel position near (x, y), spiralling outward. */
  nearestFree(x, y, maxR) {
    if (!this.isSolidPx(x, y)) return { x, y };
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    for (let r = 1; r <= (maxR || 12); r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (!this.isSolid(tx + dx, ty + dy)) {
            return { x: (tx + dx + 0.5) * TILE, y: (ty + dy + 0.5) * TILE };
          }
        }
      }
    }
    return { x, y };
  },

  /** As nearestFree, but for a body of radius `r` — used by every spawn. */
  nearestFreeFor(x, y, r, maxR) {
    if (!this.boxBlocked(x, y, r)) return { x, y };
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    for (let ring = 1; ring <= (maxR || 10); ring++) {
      let best = null, bestD = Infinity;
      for (let dy = -ring; dy <= ring; dy++)
        for (let dx = -ring; dx <= ring; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
          // stand near the bottom of the tile so the feet box sits inside it
          const px = (tx + dx + 0.5) * TILE, py = (ty + dy) * TILE + TILE - 2;
          if (this.boxBlocked(px, py, r)) continue;
          const d = dist2(px, py, x, y);
          if (d < bestD) { bestD = d; best = { x: px, y: py }; }
        }
      if (best) return best;
    }
    return { x, y };
  },

  /**
   * Can a straight line from A to B be drawn without crossing a solid tile?
   * Amanatides & Woo grid traversal over the collision grid, so it accounts
   * for walls and for props whose footprint was baked into that grid.
   * The starting tile is not tested: an actor nudged half into a wall should
   * still be able to see out.
   */
  hasLOS(x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0;
    let tx = Math.floor(x0 / TILE), ty = Math.floor(y0 / TILE);
    const etx = Math.floor(x1 / TILE), ety = Math.floor(y1 / TILE);
    if (tx === etx && ty === ety) return true;
    const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1;
    const dtX = dx !== 0 ? TILE / Math.abs(dx) : Infinity;
    const dtY = dy !== 0 ? TILE / Math.abs(dy) : Infinity;
    let tMaxX = dx !== 0 ? (dx > 0 ? (tx + 1) * TILE - x0 : x0 - tx * TILE) / Math.abs(dx) : Infinity;
    let tMaxY = dy !== 0 ? (dy > 0 ? (ty + 1) * TILE - y0 : y0 - ty * TILE) / Math.abs(dy) : Infinity;
    for (let guard = 0; guard < 512; guard++) {
      if (tMaxX < tMaxY) { if (tMaxX > 1) return true; tMaxX += dtX; tx += stepX; }
      else { if (tMaxY > 1) return true; tMaxY += dtY; ty += stepY; }
      if (tx === etx && ty === ety) return true;
      if (this.isSolid(tx, ty)) return false;
    }
    return true;
  },

  /** LOS for something with width — three rays, so shots don't clip corners. */
  hasClearShot(x0, y0, x1, y1, pad) {
    if (!this.hasLOS(x0, y0, x1, y1)) return false;
    const d = Math.hypot(x1 - x0, y1 - y0) || 1;
    const nx = -(y1 - y0) / d * (pad || 5), ny = (x1 - x0) / d * (pad || 5);
    return this.hasLOS(x0 + nx, y0 + ny, x1 + nx, y1 + ny) &&
           this.hasLOS(x0 - nx, y0 - ny, x1 - nx, y1 - ny);
  }
};

const World = (() => {

  // ------------------------------------------------------------- builder

  function Builder(w, h, fill, seed) {
    this.m = new GameMap(w, h, fill);
    this.rng = RNG(seed);
  }

  Builder.prototype = {
    rect(tx, ty, tw, th, tile, solid) {
      for (let y = ty; y < ty + th; y++)
        for (let x = tx; x < tx + tw; x++) {
          if (!this.m.inBounds(x, y)) continue;
          if (tile != null) this.m.setTile(x, y, tile);
          if (solid != null) this.m.setSolid(x, y, solid);
        }
      return this;
    },

    disc(cx, cy, r, tile, wobble) {
      const rng = this.rng;
      for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++)
        for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
          const d = dist(x, y, cx, cy);
          const jitter = wobble ? (rng.float() - 0.5) * wobble : 0;
          if (d + jitter <= r) this.m.setTile(x, y, tile);
        }
      return this;
    },

    /** Carve a path of `width` tiles through a list of [tx,ty] waypoints. */
    path(points, width, tile, edgeTile) {
      const half = width / 2;
      for (let i = 0; i < points.length - 1; i++) {
        const [x0, y0] = points[i], [x1, y1] = points[i + 1];
        const steps = Math.ceil(dist(x0, y0, x1, y1) * 2);
        for (let s = 0; s <= steps; s++) {
          const t = steps ? s / steps : 0;
          const cx = lerp(x0, x1, t), cy = lerp(y0, y1, t);
          const wob = (this.rng.float() - 0.5) * 0.9;
          for (let dy = -half - 1; dy <= half + 1; dy++)
            for (let dx = -half - 1; dx <= half + 1; dx++) {
              const d = Math.hypot(dx, dy) + wob;
              const px = Math.round(cx + dx), py = Math.round(cy + dy);
              if (!this.m.inBounds(px, py)) continue;
              // a null `tile` means "only widen the edge band, leave the
              // middle alone" — writing null here used to stamp T.VOID (0),
              // which lined the Wildwood stream with solid black tiles
              if (d <= half) { if (tile != null) this.m.setTile(px, py, tile); }
              else if (edgeTile != null && d <= half + 0.9 &&
                       this.m.tileAt(px, py) !== tile) this.m.setTile(px, py, edgeTile);
            }
        }
      }
      return this;
    },

    /** Two-tone terrain variation driven by smooth noise. */
    texture(noise, scale, pairs) {
      for (let y = 0; y < this.m.h; y++)
        for (let x = 0; x < this.m.w; x++) {
          const cur = this.m.tileAt(x, y);
          const rule = pairs[cur];
          if (!rule) continue;
          const n = noise(x * scale, y * scale);
          for (const [thresh, tile] of rule) {
            if (n > thresh) { this.m.setTile(x, y, tile); break; }
          }
        }
      return this;
    },

    /** Place a prop at pixel position and bake its footprint into the grid. */
    prop(name, px, py, opts) {
      const def = Art.props[name];
      if (!def) return this;
      const p = { name, x: px, y: py, def };
      if (opts) Object.assign(p, opts);
      this.m.props.push(p);
      if (def.solid && !(opts && opts.ghost)) {
        const [ox, oy, sw, sh] = def.solid;
        const x0 = px + ox, y0 = py + oy;
        const t0x = Math.floor(x0 / TILE), t0y = Math.floor(y0 / TILE);
        const t1x = Math.floor((x0 + sw - 1) / TILE), t1y = Math.floor((y0 + sh - 1) / TILE);
        for (let ty = t0y; ty <= t1y; ty++)
          for (let tx = t0x; tx <= t1x; tx++) {
            // only claim a tile if the footprint covers most of its centre
            const cx = tx * TILE + 8, cy = ty * TILE + 8;
            if (cx >= x0 - 5 && cx <= x0 + sw + 5 && cy >= y0 - 5 && cy <= y0 + sh + 5) {
              this.m.setSolid(tx, ty, 1);
            }
          }
      }
      if (opts && opts.light) this.m.lights.push({ x: px, y: py - (opts.lightY || 12), r: opts.light, flicker: 1 });
      return this;
    },

    /** Scatter props into an area, skipping tiles that are already occupied. */
    scatter(names, count, box, opts) {
      const rng = this.rng;
      const [x0, y0, x1, y1] = box;
      let placed = 0, guard = count * 30;
      while (placed < count && guard-- > 0) {
        const tx = rng.int(x0, x1), ty = rng.int(y0, y1);
        if (this.m.isSolid(tx, ty)) continue;
        const t = this.m.tileAt(tx, ty);
        if (opts && opts.on && !opts.on.includes(t)) continue;
        if (opts && opts.avoid && opts.avoid.includes(t)) continue;
        // keep a little breathing room around each prop
        let clear = true;
        for (let dy = -1; dy <= 1 && clear; dy++)
          for (let dx = -1; dx <= 1; dx++)
            if (this.m.isSolid(tx + dx, ty + dy)) { clear = false; break; }
        if (!clear) continue;
        this.prop(rng.pick(names), tx * TILE + rng.int(2, 14), ty * TILE + rng.int(8, 15),
                  opts && opts.propOpts);
        placed++;
      }
      return this;
    },

    npc(def) { this.m.npcs.push(def); return this; },
    enemy(type, px, py, opts) {
      this.m.enemies.push(Object.assign({ type, x: px, y: py }, opts || {}));
      return this;
    },

    /** Sprinkle enemies over an area, avoiding walls and a safe radius. */
    spawnPack(types, count, box, opts) {
      const rng = this.rng;
      const [x0, y0, x1, y1] = box;
      let placed = 0, guard = count * 40;
      while (placed < count && guard-- > 0) {
        const tx = rng.int(x0, x1), ty = rng.int(y0, y1);
        if (this.m.isSolid(tx, ty)) continue;
        const px = tx * TILE + 8, py = ty * TILE + 8;
        if (opts && opts.awayFrom &&
            dist(px, py, opts.awayFrom[0], opts.awayFrom[1]) < opts.awayFrom[2]) continue;
        this.enemy(rng.pick(types), px, py, opts && opts.each);
        placed++;
      }
      return this;
    },

    chest(px, py, def) {
      this.m.chests.push(Object.assign({ x: px, y: py, opened: false }, def));
      return this;
    },

    portal(def) {
      this.m.portals.push(def);
      // portals must always be walkable
      const t0x = Math.floor(def.x / TILE), t0y = Math.floor(def.y / TILE);
      const t1x = Math.floor((def.x + def.w) / TILE), t1y = Math.floor((def.y + def.h) / TILE);
      for (let ty = t0y; ty <= t1y; ty++)
        for (let tx = t0x; tx <= t1x; tx++) this.m.setSolid(tx, ty, 0);
      return this;
    },

    done(props) {
      Object.assign(this.m, props);
      placeSpawns(this.m);
      buildEdges(this.m);
      return this.m;
    }
  };

  // ------------------------------------------------------- post-processing

  const ORTHO = [[0, -1, 0], [1, 0, 1], [0, 1, 2], [-1, 0, 3]];   // N E S W
  const DIAG = [[1, -1, 4], [1, 1, 5], [-1, 1, 6], [-1, -1, 7]];  // NE SE SW NW

  /** Pick an edge variant from the tile position so the seam never repeats. */
  function variantAt(x, y, s) {
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(s, 83492791)) >>> 0;
    h = (h ^ (h >>> 13)) >>> 0;
    return h % Art.EDGE_VARIANTS;
  }

  /**
   * Work out, once per map, which blend overlays each tile needs (see the
   * TERRAIN table in art.js). Stored as a flat array of canvas lists so the
   * render loop is nothing but drawImage calls.
   */
  function buildEdges(m) {
    m.edges = new Array(m.w * m.h).fill(null);
    for (let y = 0; y < m.h; y++) {
      for (let x = 0; x < m.w; x++) {
        const mine = Art.terrainPrio(m.ground[y * m.w + x]);
        if (mine < 0) continue;
        let list = null;
        const side = [false, false, false, false];
        for (const [dx, dy, s] of ORTHO) {
          const n = m.tileAt(x + dx, y + dy);
          if (Art.terrainPrio(n) > mine) {
            side[s] = true;
            (list || (list = [])).push(Art.edgeFor(n, s, variantAt(x, y, s)));
          }
        }
        for (const [dx, dy, s] of DIAG) {
          // a corner blob is only needed when neither flanking side already spilled
          const a = s - 4;
          if (side[a] || side[(a + 1) % 4]) continue;
          const n = m.tileAt(x + dx, y + dy);
          if (Art.terrainPrio(n) > mine)
            (list || (list = [])).push(Art.edgeFor(n, s, variantAt(x, y, s)));
        }
        m.edges[y * m.w + x] = list;
      }
    }
  }

  /**
   * Generators place spawns on a tile that isn't solid, which is not the same
   * as a tile a *body* fits on: a wolf dropped one pixel from a tree trunk
   * spends the whole game shouldering it. Re-seat every spawn using the same
   * body test movement uses.
   */
  function placeSpawns(m) {
    for (const e of m.enemies) {
      const def = ENEMY_DEF[e.type];
      const f = m.nearestFreeFor(e.x, e.y, (def ? def.r : 7) + 1, 12);
      e.x = f.x; e.y = f.y;
    }
    for (const n of m.npcs) {
      const f = m.nearestFreeFor(n.x, n.y, 8, 10);
      n.x = f.x; n.y = f.y;
    }
  }

  // --------------------------------------------------------- dungeon rooms

  /** Non-overlapping rectangular rooms joined by L-shaped corridors. */
  function carveRooms(b, rng, opts) {
    const rooms = [];
    const { w, h } = b.m;
    const maxX = opts.maxX || w;
    let guard = opts.count * 60;
    while (rooms.length < opts.count && guard-- > 0) {
      const rw = rng.int(opts.min, opts.max);
      const rh = rng.int(opts.min, opts.max);
      if (maxX - rw - 3 < 2) continue;
      const rx = rng.int(2, maxX - rw - 3);
      const ry = rng.int(2, h - rh - 3);
      const pad = 2;
      if (rooms.some(r => aabb(rx - pad, ry - pad, rw + pad * 2, rh + pad * 2, r.x, r.y, r.w, r.h))) continue;
      rooms.push({ x: rx, y: ry, w: rw, h: rh, cx: rx + (rw >> 1), cy: ry + (rh >> 1) });
    }
    // sort left-to-right so the level reads as a journey rather than a knot
    rooms.sort((a, c) => (a.cx + a.cy) - (c.cx + c.cy));
    for (const r of rooms) b.rect(r.x, r.y, r.w, r.h, T.STONE, 0);

    const corridor = (x0, y0, x1, y1) => {
      const cw = opts.corridor || 3, half = cw >> 1;
      const stepX = x0 < x1 ? 1 : -1, stepY = y0 < y1 ? 1 : -1;
      for (let x = x0; x !== x1 + stepX; x += stepX) b.rect(x - half, y0 - half, cw, cw, T.STONE, 0);
      for (let y = y0; y !== y1 + stepY; y += stepY) b.rect(x1 - half, y - half, cw, cw, T.STONE, 0);
    };
    for (let i = 1; i < rooms.length; i++) corridor(rooms[i - 1].cx, rooms[i - 1].cy, rooms[i].cx, rooms[i].cy);
    // a couple of loops so the layout isn't a pure chain
    for (let i = 0; i < opts.loops && rooms.length > 3; i++) {
      const a = rng.int(0, rooms.length - 1), c = rng.int(0, rooms.length - 1);
      if (Math.abs(a - c) > 1) corridor(rooms[a].cx, rooms[a].cy, rooms[c].cx, rooms[c].cy);
    }
    return rooms;
  }

  /** Turn rock adjacent to floor into wall tiles; front faces get WALLFACE. */
  function dressWalls(b, rng) {
    const m = b.m, floor = new Set([T.STONE, T.STONE2, T.CRACK, T.MOSS, T.CARPET, T.RUBBLE]);
    const out = new Uint8Array(m.w * m.h);
    for (let y = 0; y < m.h; y++)
      for (let x = 0; x < m.w; x++) {
        if (floor.has(m.tileAt(x, y))) continue;
        let touching = false;
        for (let dy = -1; dy <= 1 && !touching; dy++)
          for (let dx = -1; dx <= 1; dx++)
            if (floor.has(m.tileAt(x + dx, y + dy))) { touching = true; break; }
        if (touching) out[y * m.w + x] = floor.has(m.tileAt(x, y + 1)) ? 2 : 1;
      }
    for (let i = 0; i < out.length; i++) {
      if (out[i] === 2) m.ground[i] = T.WALLFACE;
      else if (out[i] === 1) m.ground[i] = T.WALLTOP;
    }
    // scuff the floor so it isn't a uniform slab
    for (let y = 0; y < m.h; y++)
      for (let x = 0; x < m.w; x++) {
        if (m.tileAt(x, y) !== T.STONE) continue;
        const r = rng.float();
        if (r < 0.10) m.setTile(x, y, T.STONE2);
        else if (r < 0.15) m.setTile(x, y, T.CRACK);
        else if (r < 0.19) m.setTile(x, y, T.MOSS);
        else if (r < 0.21) m.setTile(x, y, T.RUBBLE);
      }
  }

  // ------------------------------------------------------------- village

  function genVillage() {
    const W = 56, H = 46;
    const b = new Builder(W, H, T.GRASS, 1337);
    const rng = b.rng;
    const noise = makeNoise(5150);

    b.texture(noise, 0.16, { [T.GRASS]: [[0.66, T.TALLGRASS], [0.52, T.GRASS2]] });

    // pond in the south-west
    b.disc(9, 35, 5.5, T.SHORE, 1.6);
    b.disc(9, 35, 4.2, T.WATER, 1.2);

    // roads: main north-south spine plus an east-west market street
    b.path([[28, 45], [28, 34], [28, 24], [28, 8]], 3, T.PATH, T.DIRT);
    b.path([[9, 22], [20, 22], [28, 22], [38, 22], [47, 22]], 3, T.PATH, T.DIRT);
    b.path([[28, 22], [22, 14], [17, 13]], 2, T.PATH, T.DIRT);
    b.path([[28, 22], [38, 16], [41, 15]], 2, T.PATH, T.DIRT);
    b.path([[28, 30], [21, 33]], 2, T.PATH, T.DIRT);
    b.path([[28, 30], [39, 30]], 2, T.PATH, T.DIRT);

    // village square
    b.disc(28, 22, 4.5, T.GRAVEL, 1.4);

    // --- tree wall around the settlement, with a gap at the north gate
    const border = [];
    for (let x = 1; x < W - 1; x++) {
      for (let d = 0; d < 3; d++) {
        if (!(x > 24 && x < 32 && d < 2)) border.push([x, 1 + d]);
        border.push([x, H - 2 - d]);
      }
    }
    for (let y = 1; y < H - 1; y++)
      for (let d = 0; d < 3; d++) { border.push([1 + d, y]); border.push([W - 2 - d, y]); }
    for (const [tx, ty] of border) {
      if (rng.chance(0.55)) continue;
      if (b.m.tileAt(tx, ty) === T.PATH || b.m.tileAt(tx, ty) === T.WATER) continue;
      b.prop(rng.pick(['tree1', 'tree2', 'tree3', 'pine1', 'pine2']),
             tx * TILE + rng.int(0, 15), ty * TILE + rng.int(10, 15));
      b.m.setSolid(tx, ty, 1);
    }
    // solid ring so nothing escapes through gaps in the foliage
    for (let x = 0; x < W; x++) { b.m.setSolid(x, 0, 1); b.m.setSolid(x, H - 1, 1); }
    for (let y = 0; y < H; y++) { b.m.setSolid(0, y, 1); b.m.setSolid(W - 1, y, 1); }
    for (let x = 0; x < W; x++)
      for (let d = 1; d < 3; d++) {
        if (!(x > 24 && x < 32)) b.m.setSolid(x, d, 1);
        b.m.setSolid(x, H - 1 - d, 1);
      }
    for (let y = 0; y < H; y++)
      for (let d = 1; d < 3; d++) { b.m.setSolid(d, y, 1); b.m.setSolid(W - 1 - d, y, 1); }

    // --- buildings
    b.prop('houseElder', 17 * TILE, 12 * TILE);
    b.prop('houseSmith', 42 * TILE, 15 * TILE);
    b.prop('houseCottage1', 20 * TILE + 8, 35 * TILE);
    b.prop('houseCottage2', 41 * TILE, 32 * TILE);
    b.prop('houseCottage3', 12 * TILE, 17 * TILE);

    b.prop('stall', 14 * TILE, 24 * TILE);
    b.prop('well', 28 * TILE + 8, 21 * TILE + 8);
    b.prop('gateArch', 28 * TILE + 8, 7 * TILE + 8, { ghost: true });
    // gate posts block the sides of the arch
    b.m.setSolid(26, 6, 1); b.m.setSolid(26, 7, 1);
    b.m.setSolid(30, 6, 1); b.m.setSolid(30, 7, 1);

    b.prop('cart', 34 * TILE, 26 * TILE);
    b.prop('barrel', 45 * TILE, 20 * TILE);
    b.prop('barrel', 45 * TILE + 12, 21 * TILE + 4);
    b.prop('crate', 44 * TILE, 24 * TILE);
    b.prop('sack', 16 * TILE, 26 * TILE + 6);
    // kept clear of the 3-tile roads at x=27..29 and y=21..23
    b.prop('campfire', 33 * TILE, 27 * TILE, { light: 56 });
    b.prop('banner', 24 * TILE, 20 * TILE);
    b.prop('banner', 32 * TILE + 12, 20 * TILE);
    b.prop('statue', 31 * TILE + 8, 18 * TILE);
    b.prop('sign', 31 * TILE, 10 * TILE, { sign: 'north' });
    b.prop('sign', 20 * TILE, 25 * TILE, { sign: 'market' });

    // smithy yard
    b.prop('brazier', 39 * TILE, 18 * TILE, { light: 60 });
    b.prop('crate', 45 * TILE, 17 * TILE);

    // fenced garden
    for (let x = 34; x <= 40; x++) { b.prop('fenceH', x * TILE + 8, 36 * TILE); }
    for (let y = 33; y <= 36; y++) { b.prop('fenceV', 34 * TILE + 3, y * TILE + 8); b.prop('fenceV', 40 * TILE + 13, y * TILE + 8); }
    for (let i = 0; i < 6; i++) b.prop('flowerbed', (35 + (i % 3) * 2) * TILE, (33 + Math.floor(i / 3) * 2) * TILE);

    b.scatter(['bush1', 'bush2'], 14, [5, 5, W - 6, H - 6], { on: [T.GRASS, T.GRASS2, T.TALLGRASS] });
    b.scatter(['rock1'], 6, [5, 5, W - 6, H - 6], { on: [T.GRASS, T.GRASS2] });
    b.scatter(['reeds'], 10, [4, 30, 15, 40], { on: [T.SHORE] });
    b.scatter(['flowerbed'], 10, [5, 5, W - 6, H - 6], { on: [T.GRASS, T.TALLGRASS] });
    b.scatter(['tree1', 'tree2', 'treeAutumn'], 10, [5, 5, W - 6, H - 6],
              { on: [T.GRASS, T.GRASS2, T.TALLGRASS] });

    // --- inhabitants
    b.npc({ id: 'maera', sprite: 'elder', name: 'Elder Maera', x: 17 * TILE + 4, y: 15 * TILE + 4, dir: 'down' });
    b.npc({ id: 'bram', sprite: 'smith', name: 'Bram Ironhand', x: 42 * TILE - 6, y: 19 * TILE, dir: 'down', shop: 'smith' });
    b.npc({ id: 'tilda', sprite: 'merchant', name: 'Tilda', x: 14 * TILE, y: 26 * TILE + 2, dir: 'down', shop: 'general' });
    b.npc({ id: 'corwin', sprite: 'guard', name: 'Watchman Corwin', x: 31 * TILE + 6, y: 9 * TILE, dir: 'down' });
    b.npc({ id: 'nia', sprite: 'child', name: 'Nia', x: 30 * TILE + 6, y: 24 * TILE, dir: 'left', wander: 34 });
    b.npc({ id: 'jorun', sprite: 'hunter', name: 'Jorun the Hunter', x: 24 * TILE, y: 31 * TILE, dir: 'right' });

    b.portal({ x: 26 * TILE, y: 5 * TILE, w: 4 * TILE, h: 2 * TILE,
               to: 'wild', tx: 36 * TILE + 8, ty: 56 * TILE, label: 'The Wildwood' });

    return b.done({
      id: 'village', name: 'Hollowbrook', music: 'village', dark: 0,
      spawn: { x: 28 * TILE + 8, y: 26 * TILE }
    });
  }

  // ------------------------------------------------------------ wildwood

  function genWildwood() {
    const W = 74, H = 60;
    const b = new Builder(W, H, T.GRASS, 90210);
    const rng = b.rng;
    const noise = makeNoise(777);

    b.texture(noise, 0.13, { [T.GRASS]: [[0.62, T.TALLGRASS], [0.46, T.GRASS2]] });

    // stream from the north-east down to the south-west
    const streamPts = [[70, 4], [58, 14], [50, 22], [44, 30], [34, 38], [22, 44], [10, 52], [2, 58]];
    b.path(streamPts, 4, T.WATER, T.SHORE);
    b.path(streamPts, 5.6, null, T.SHORE);
    // re-carve the water so shore stays outside it
    b.path(streamPts, 3.4, T.WATER, null);

    // trails
    const trailPts = [
      [[36, 59], [36, 50], [34, 44], [36, 38], [36, 32]],       // from village
      [[36, 32], [28, 26], [20, 20], [14, 14], [12, 11]],       // to the barrow
      [[36, 32], [46, 28], [54, 22], [58, 18]],                 // to the camp
      [[36, 32], [30, 36], [26, 42]]                            // side trail
    ];
    for (const pts of trailPts) b.path(pts, 2.4, T.DIRT, null);

    // bridge where the trail meets the stream
    for (let x = 33; x <= 39; x++)
      for (let y = 36; y <= 40; y++)
        if (b.m.tileAt(x, y) === T.WATER || b.m.tileAt(x, y) === T.SHORE) b.m.setTile(x, y, T.BRIDGE);
    b.rect(34, 36, 5, 5, T.BRIDGE, 0);

    // clearings
    const clearings = [[36, 32, 5], [20, 20, 4], [54, 22, 5], [26, 42, 4], [58, 44, 5], [16, 34, 4]];
    for (const [cx, cy, r] of clearings) b.disc(cx, cy, r, T.GRASS2, 1.5);
    b.disc(12, 11, 5, T.GRAVEL, 1.6);
    b.disc(58, 18, 6, T.DIRT, 1.6);

    // --- dense forest: trees everywhere the ground is untouched grass
    const treeNames = ['tree1', 'tree2', 'tree3', 'pine1', 'pine2', 'treeAutumn'];
    for (let ty = 1; ty < H - 1; ty++) {
      for (let tx = 1; tx < W - 1; tx++) {
        const t = b.m.tileAt(tx, ty);
        if (t !== T.GRASS && t !== T.TALLGRASS && t !== T.GRASS2) continue;
        const edge = Math.min(tx, ty, W - 1 - tx, H - 1 - ty);
        const density = edge < 4 ? 0.9 : noise(tx * 0.09, ty * 0.09) * 0.72;
        if (!rng.chance(density * 0.44)) continue;
        // keep trails clear
        let nearPath = false;
        for (let dy = -2; dy <= 2 && !nearPath; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            const n = b.m.tileAt(tx + dx, ty + dy);
            if (n === T.DIRT || n === T.BRIDGE || n === T.GRAVEL) { nearPath = true; break; }
          }
        if (nearPath && edge > 3) continue;
        if (b.m.isSolid(tx, ty)) continue;
        b.prop(rng.pick(treeNames), tx * TILE + rng.int(2, 14), ty * TILE + rng.int(10, 15));
      }
    }
    for (let x = 0; x < W; x++) { b.m.setSolid(x, 0, 1); b.m.setSolid(x, H - 1, 1); }
    for (let y = 0; y < H; y++) { b.m.setSolid(0, y, 1); b.m.setSolid(W - 1, y, 1); }

    b.scatter(['bush1', 'bush2'], 55, [3, 3, W - 4, H - 4], { on: [T.GRASS, T.GRASS2, T.TALLGRASS] });
    b.scatter(['rock1', 'rock2', 'stump', 'deadTree'], 32, [3, 3, W - 4, H - 4],
              { on: [T.GRASS, T.GRASS2, T.TALLGRASS, T.GRAVEL] });
    b.scatter(['reeds'], 26, [2, 2, W - 3, H - 3], { on: [T.SHORE] });
    b.scatter(['flowerbed'], 16, [3, 3, W - 4, H - 4], { on: [T.GRASS2, T.TALLGRASS] });
    b.scatter(['bones'], 8, [3, 3, W - 4, H - 4], { on: [T.GRASS, T.GRASS2, T.DIRT] });

    // --- the barrow entrance (north-west)
    b.prop('caveMouth', 12 * TILE + 8, 10 * TILE + 8);
    b.prop('pillar', 9 * TILE, 12 * TILE);
    b.prop('pillar', 16 * TILE, 12 * TILE);
    b.prop('grave', 8 * TILE, 14 * TILE);
    b.prop('grave', 17 * TILE + 8, 14 * TILE + 4);
    b.prop('brazier', 10 * TILE, 13 * TILE + 8, { light: 60 });
    b.prop('brazier', 15 * TILE + 8, 13 * TILE + 8, { light: 60 });
    b.prop('sign', 13 * TILE + 8, 15 * TILE, { sign: 'barrow' });

    // --- bandit camp (north-east)
    b.prop('tent', 56 * TILE, 15 * TILE);
    b.prop('tent', 62 * TILE, 18 * TILE);
    b.prop('campfire', 59 * TILE, 19 * TILE + 8, { light: 64 });
    b.prop('crate', 54 * TILE, 20 * TILE);
    b.prop('barrel', 63 * TILE, 14 * TILE);
    b.prop('sack', 57 * TILE + 8, 21 * TILE);
    b.prop('cart', 52 * TILE, 17 * TILE);
    for (let x = 51; x <= 65; x += 1) if (x % 2 === 0) b.prop('fenceH', x * TILE + 8, 23 * TILE);

    b.chest(60 * TILE, 16 * TILE, { id: 'crypt_key', locked: false, loot: 'key' });

    // --- enemies
    b.spawnPack(['slimeGreen', 'slimeGreen', 'slimeBlue'], 14, [6, 24, W - 7, H - 6],
                { awayFrom: [36 * TILE, 56 * TILE, 190] });
    b.spawnPack(['wolf', 'wolf', 'slimeGreen'], 11, [6, 6, 44, 40],
                { awayFrom: [36 * TILE, 56 * TILE, 190] });
    b.spawnPack(['wolf', 'direwolf'], 5, [6, 6, 26, 24]);
    b.spawnPack(['slimeRot', 'slimeGreen'], 6, [6, 6, 22, 22]);

    // camp garrison
    b.enemy('bandit', 55 * TILE, 20 * TILE);
    b.enemy('bandit', 61 * TILE + 8, 21 * TILE);
    b.enemy('banditArcher', 64 * TILE, 17 * TILE);
    b.enemy('bandit', 53 * TILE, 14 * TILE);
    b.enemy('banditArcher', 57 * TILE, 12 * TILE);
    b.enemy('banditChief', 59 * TILE, 16 * TILE + 8, { boss: 'chief' });

    b.npc({ id: 'strayDog', sprite: 'wolf', name: 'Scruff', x: 26 * TILE, y: 43 * TILE, dir: 'down',
            harmless: true, wander: 40 });

    b.portal({ x: 34 * TILE, y: 58 * TILE, w: 5 * TILE, h: 2 * TILE,
               to: 'village', tx: 28 * TILE + 8, ty: 8 * TILE + 8, label: 'Hollowbrook' });
    b.portal({ x: 11 * TILE, y: 10 * TILE, w: 3 * TILE, h: 2 * TILE,
               to: 'crypt1', tx: 0, ty: 0, label: 'The Barrow', requires: 'key',
               lockedText: 'A rusted iron grate bars the way. The bandits must have the key.' });

    return b.done({
      id: 'wild', name: 'The Wildwood', music: 'wild', dark: 0.05,
      tint: 'rgba(24,34,26,0.06)',
      spawn: { x: 36 * TILE + 8, y: 56 * TILE }
    });
  }

  // --------------------------------------------------------------- crypt

  function genCrypt1() {
    const W = 56, H = 50;
    const b = new Builder(W, H, T.VOID, 4242);
    const rng = b.rng;
    const rooms = carveRooms(b, rng, { count: 11, min: 6, max: 12, corridor: 3, loops: 2 });
    dressWalls(b, rng);

    const at = i => rooms[clamp(i | 0, 0, rooms.length - 1)];
    const first = rooms[0], last = rooms[rooms.length - 1];

    // entry hall
    b.rect(first.x + 1, first.y + 1, first.w - 2, 2, T.CARPET, 0);
    b.prop('stairsUp', (first.cx + 0.5) * TILE, (first.y + 1.6) * TILE, { ghost: true });
    b.prop('brazier', (first.x + 1) * TILE, (first.y + 3) * TILE, { light: 76 });
    b.prop('brazier', (first.x + first.w - 1) * TILE, (first.y + 3) * TILE, { light: 76 });

    // stairs down in the last room
    b.prop('stairsDown', (last.cx + 0.5) * TILE, (last.cy + 0.5) * TILE, { ghost: true });
    b.prop('brazier', (last.cx - 2) * TILE, (last.cy + 1) * TILE, { light: 76 });
    b.prop('brazier', (last.cx + 3) * TILE, (last.cy + 1) * TILE, { light: 76 });

    // dress the middle rooms
    for (let i = 1; i < rooms.length - 1; i++) {
      const r = rooms[i];
      if (r.w >= 8 && r.h >= 8) {
        for (const [ox, oy] of [[2, 2], [r.w - 3, 2], [2, r.h - 3], [r.w - 3, r.h - 3]])
          b.prop('pillar', (r.x + ox) * TILE + 8, (r.y + oy) * TILE + 12);
      }
      if (rng.chance(0.65)) b.prop('brazier', (r.x + 1) * TILE + 8, (r.y + 1) * TILE + 12, { light: 70 });
      if (rng.chance(0.5)) b.prop('grave', (r.x + rng.int(1, r.w - 2)) * TILE, (r.y + rng.int(2, r.h - 2)) * TILE);
      const n = rng.int(1, 3);
      for (let k = 0; k < n; k++) {
        const px = (r.x + rng.int(1, r.w - 2)) * TILE + 8, py = (r.y + rng.int(1, r.h - 2)) * TILE + 8;
        if (!b.m.isSolidPx(px, py)) b.prop(rng.pick(['bones', 'rubbleProp', 'barrel', 'crate']), px, py);
      }
    }

    // treasure
    const t1 = at(rooms.length * 0.4), t2 = at(rooms.length * 0.7);
    b.chest((t1.cx + 0.5) * TILE, (t1.y + 1.5) * TILE, { id: 'c1a', loot: 'gear' });
    b.chest((t2.x + 1.5) * TILE, (t2.cy + 0.5) * TILE, { id: 'c1b', loot: 'gold' });

    // populate
    for (let i = 1; i < rooms.length; i++) {
      const r = rooms[i];
      const count = clamp(Math.floor(r.w * r.h / 26), 1, 5);
      b.spawnPack(i < 4 ? ['skeleton', 'bat'] : ['skeleton', 'skeleton', 'bat', 'ghoul'],
                  count, [r.x + 1, r.y + 1, r.x + r.w - 2, r.y + r.h - 2]);
    }
    b.enemy('skeletonKnight', (at(rooms.length - 2).cx + 0.5) * TILE,
            (at(rooms.length - 2).cy + 0.5) * TILE, { elite: true });

    const entryX = (first.cx + 0.5) * TILE, entryY = (first.y + 3.5) * TILE;
    b.portal({ x: entryX - 24, y: (first.y + 1) * TILE, w: 48, h: TILE,
               to: 'wild', tx: 12 * TILE + 8, ty: 13 * TILE + 12, label: 'The Wildwood', ascendOnly: true });
    b.portal({ x: (last.cx - 1) * TILE, y: (last.cy - 0.5) * TILE, w: 3 * TILE, h: TILE * 1.5,
               to: 'crypt2', tx: 0, ty: 0, label: 'Deeper' });

    return b.done({
      id: 'crypt1', name: 'Barrow of Hollowbrook — Upper Vault',
      music: 'crypt', dark: 0.80, tint: 'rgba(10,8,20,0.22)',
      spawn: { x: entryX, y: entryY }
    });
  }

  function genCrypt2() {
    const W = 66, H = 52;
    const b = new Builder(W, H, T.VOID, 8888);
    const rng = b.rng;

    // boss hall is placed by hand at the far east; the rest is generated
    const boss = { x: W - 22, y: Math.floor(H / 2) - 9, w: 19, h: 18 };
    boss.cx = boss.x + (boss.w >> 1); boss.cy = boss.y + (boss.h >> 1);
    b.rect(boss.x, boss.y, boss.w, boss.h, T.STONE, 0);

    // rooms are confined west of the hall so the boss chamber stays distinct
    const rooms = carveRooms(b, rng, { count: 13, min: 6, max: 11, corridor: 3, loops: 3, maxX: boss.x - 2 });
    rooms.sort((a, c) => a.cx - c.cx);

    // link the last generated room into the boss hall
    const link = rooms[rooms.length - 1];
    for (let x = link.cx; x <= boss.x + 2; x++) b.rect(x, boss.cy - 1, 1, 3, T.STONE, 0);
    for (let y = Math.min(link.cy, boss.cy); y <= Math.max(link.cy, boss.cy); y++)
      b.rect(link.cx - 1, y, 3, 1, T.STONE, 0);

    dressWalls(b, rng);

    // boss hall dressing
    b.rect(boss.cx - 3, boss.y + 2, 7, boss.h - 4, T.CARPET, 0);
    for (let i = 0; i < 4; i++) {
      b.prop('pillar', (boss.x + 3) * TILE + 8, (boss.y + 3 + i * 4) * TILE + 12);
      b.prop('pillar', (boss.x + boss.w - 4) * TILE + 8, (boss.y + 3 + i * 4) * TILE + 12);
    }
    b.prop('altar', (boss.cx + 0.5) * TILE, (boss.y + 3) * TILE + 8);
    b.prop('brazier', (boss.cx - 5) * TILE, (boss.y + 2) * TILE + 8, { light: 90 });
    b.prop('brazier', (boss.cx + 6) * TILE, (boss.y + 2) * TILE + 8, { light: 90 });
    b.prop('brazier', (boss.cx - 5) * TILE, (boss.y + boss.h - 3) * TILE, { light: 90 });
    b.prop('brazier', (boss.cx + 6) * TILE, (boss.y + boss.h - 3) * TILE, { light: 90 });
    for (let i = 0; i < 8; i++)
      b.prop('bones', (boss.x + rng.int(2, boss.w - 3)) * TILE, (boss.y + rng.int(3, boss.h - 2)) * TILE);

    const first = rooms[0];
    b.prop('stairsUp', (first.cx + 0.5) * TILE, (first.y + 1.6) * TILE, { ghost: true });
    b.prop('brazier', (first.x + 1) * TILE, (first.y + 3) * TILE, { light: 76 });
    b.prop('brazier', (first.x + first.w - 1) * TILE, (first.y + 3) * TILE, { light: 76 });

    for (let i = 1; i < rooms.length; i++) {
      const r = rooms[i];
      if (r.w >= 8 && r.h >= 8)
        for (const [ox, oy] of [[2, 2], [r.w - 3, 2], [2, r.h - 3], [r.w - 3, r.h - 3]])
          b.prop('pillar', (r.x + ox) * TILE + 8, (r.y + oy) * TILE + 12);
      if (rng.chance(0.7)) b.prop('brazier', (r.x + 1) * TILE + 8, (r.y + 1) * TILE + 12, { light: 70 });
      for (let k = 0, n = rng.int(1, 3); k < n; k++) {
        const px = (r.x + rng.int(1, r.w - 2)) * TILE + 8, py = (r.y + rng.int(1, r.h - 2)) * TILE + 8;
        if (!b.m.isSolidPx(px, py)) b.prop(rng.pick(['bones', 'grave', 'barrel', 'crate']), px, py);
      }
      const count = clamp(Math.floor(r.w * r.h / 17), 3, 7);
      b.spawnPack(['skeleton', 'skeletonArcher', 'ghoul', 'bloodbat', 'skeleton', 'ghoul'],
                  count, [r.x + 1, r.y + 1, r.x + r.w - 2, r.y + r.h - 2]);
    }
    const at2 = i => rooms[clamp(i | 0, 0, rooms.length - 1)];
    b.enemy('cultist', (at2(2).cx + 0.5) * TILE, (at2(2).cy + 0.5) * TILE, { elite: true });
    b.enemy('skeletonKnight', (at2(rooms.length - 1).cx + 0.5) * TILE,
            (at2(rooms.length - 1).cy + 0.5) * TILE, { elite: true });

    const tr = at2(rooms.length / 2);
    b.chest((tr.cx + 0.5) * TILE, (tr.y + 1.5) * TILE, { id: 'c2a', loot: 'gear' });
    b.chest((boss.cx + 0.5) * TILE, (boss.y + boss.h - 2.5) * TILE, { id: 'c2b', loot: 'treasure', hidden: true });

    // the Warden waits in the hall
    b.enemy('warden', (boss.cx + 0.5) * TILE, (boss.cy + 1) * TILE, { boss: 'warden' });

    const entryX = (first.cx + 0.5) * TILE, entryY = (first.y + 3.5) * TILE;
    b.portal({ x: entryX - 24, y: (first.y + 1) * TILE, w: 48, h: TILE,
               to: 'crypt1', tx: -1, ty: -1, label: 'Upper Vault', ascendOnly: true });

    const m = b.done({
      id: 'crypt2', name: 'Barrow of Hollowbrook — The Deep Cell',
      music: 'crypt', dark: 0.84, tint: 'rgba(8,14,8,0.24)',
      spawn: { x: entryX, y: entryY }
    });
    m.bossRoom = { x: boss.x * TILE, y: boss.y * TILE, w: boss.w * TILE, h: boss.h * TILE };
    return m;
  }

  // ------------------------------------------------------------- registry

  const generators = { village: genVillage, wild: genWildwood, crypt1: genCrypt1, crypt2: genCrypt2 };
  const cache = {};

  function get(id) {
    if (!cache[id]) cache[id] = generators[id]();
    return cache[id];
  }

  /** Wipe generated maps (used when starting a new game). */
  function reset() { for (const k in cache) delete cache[k]; }

  return { get, reset, GameMap };
})();
