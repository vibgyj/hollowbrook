/* util.js — math, RNG and small helpers shared by every module. */
'use strict';

/* Two units of length, and it matters which one you are holding.

   A *world unit* is the game's coordinate space: positions, speeds, collision
   radii, sight ranges. A tile is TILE of them. Nothing about the physics has
   ever depended on how many pixels a unit is drawn with.

   An *art pixel* is what the art is actually rasterised at. RES of them fit in
   a world unit, so one tile is TPX art pixels of texture. Raising RES buys
   detail without changing a single gameplay number: the renderer multiplies by
   RES on its way to the screen and the view scale drops to match, so the world
   keeps the size it had on screen and simply gains pixels. */
const TILE = 16;
const RES  = 2;
const TPX  = TILE * RES;

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp  = (a, b, t) => a + (b - a) * t;
const sign  = v => v < 0 ? -1 : v > 0 ? 1 : 0;
const TAU   = Math.PI * 2;

function dist(ax, ay, bx, by) { return Math.hypot(bx - ax, by - ay); }
function dist2(ax, ay, bx, by) { const dx = bx - ax, dy = by - ay; return dx * dx + dy * dy; }

/** Shortest signed difference between two angles, in (-PI, PI]. */
function angDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

/** Move `v` toward `target` by at most `step`. */
function approach(v, target, step) {
  return v < target ? Math.min(v + step, target) : Math.max(v - step, target);
}

/** Deterministic PRNG (mulberry32) so every map generates identically each run. */
function RNG(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    float: next,
    range: (a, b) => a + next() * (b - a),
    int: (a, b) => a + Math.floor(next() * (b - a + 1)),   // inclusive
    pick: arr => arr[Math.floor(next() * arr.length)],
    chance: p => next() < p,
    shuffle(arr) {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    }
  };
}

/** Smooth value noise on a 2D grid — used for scattering forest density. */
function makeNoise(seed) {
  const rng = RNG(seed);
  const size = 256, mask = 255;
  const g = new Float32Array(size * size);
  for (let i = 0; i < g.length; i++) g[i] = rng.float();
  const at = (x, y) => g[((y & mask) * size) + (x & mask)];
  const fade = t => t * t * (3 - 2 * t);
  return function noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = fade(x - xi), yf = fade(y - yi);
    const a = lerp(at(xi, yi), at(xi + 1, yi), xf);
    const b = lerp(at(xi, yi + 1), at(xi + 1, yi + 1), xf);
    return lerp(a, b, yf);
  };
}

/** Create an offscreen canvas, measured in art pixels, with smoothing off. */
function mkCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  return g;
}

/**
 * Canvas for art still authored on the one-pixel-per-world-unit grid: the
 * bitmap is RES times larger and the context pre-scaled, so every fillRect
 * lands on an exact RES x RES block. Such art gains no detail, it just stops
 * being half the size of everything else — which is all a barrel needs.
 */
function mkCanvasUp(w, h) {
  const g = mkCanvas(w * RES, h * RES);
  g.scale(RES, RES);
  return g;
}

// --- tiny pixel drawing primitives, all operating on integer coordinates ---

function R(g, x, y, w, h, c) { g.fillStyle = c; g.fillRect(x | 0, y | 0, w | 0, h | 0); }
function P(g, x, y, c) { g.fillStyle = c; g.fillRect(x | 0, y | 0, 1, 1); }

/** Bresenham line with square caps of `t` pixels — keeps diagonals crisp. */
function LINE(g, x0, y0, x1, y1, c, t) {
  t = t || 1;
  x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0;
  const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  g.fillStyle = c;
  for (;;) {
    g.fillRect(x0, y0, t, t);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

/** Filled ellipse rasterised to whole pixels (no antialiasing). */
function ELL(g, cx, cy, rx, ry, c) {
  g.fillStyle = c;
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    const dy = (y + 0.5 - cy) / ry;
    if (Math.abs(dy) > 1) continue;
    const half = Math.sqrt(1 - dy * dy) * rx;
    const x0 = Math.round(cx - half), x1 = Math.round(cx + half);
    if (x1 > x0) g.fillRect(x0, y, x1 - x0, 1);
  }
}

/** Shade a colour toward black (`amt` < 0) or white (`amt` > 0). */
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, gg = (n >> 8) & 255, b = n & 255;
  const t = amt < 0 ? 0 : 255, k = Math.abs(amt);
  r = Math.round(lerp(r, t, k)); gg = Math.round(lerp(gg, t, k)); b = Math.round(lerp(b, t, k));
  return '#' + ((1 << 24) | (r << 16) | (gg << 8) | b).toString(16).slice(1);
}

/** Axis-aligned rectangle overlap test. */
function aabb(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

/** Store/load a JSON blob, tolerating browsers with storage disabled. */
const Store = {
  get(key, fallback) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
    catch (e) { return fallback; }
  },
  set(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; }
    catch (e) { return false; }
  },
  del(key) { try { localStorage.removeItem(key); } catch (e) {} }
};
