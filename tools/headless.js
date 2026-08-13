/* headless.js — run the actual game in node, with no browser.
 *
 *   const H = require('./tools/headless.js').boot();
 *   H.step(60);                       // advance one second of real game loop
 *   H.hold('KeyW', 120);              // hold a key for two seconds
 *   H.shot('out.png', 3);             // screenshot the frame buffer, 3x
 *
 * Development only — nothing here ships, and index.html never loads it. The
 * point is that a change to movement, AI or rendering can be checked without
 * clicking through the game by hand.
 *
 * `render: false` swaps the software canvas for no-op stubs, which is much
 * faster when a test only cares about world state.
 */
'use strict';
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const sw = require('./swcanvas.js');

const ROOT = path.join(__dirname, '..');
const FILES = ['util.js', 'art.js', 'assets.js', 'audio.js', 'input.js', 'world.js',
               'entities.js', 'quest.js', 'ui.js', 'game.js'];

/** A canvas that accepts every call and remembers nothing but its listeners. */
function stubCanvas(w, h) {
  const noop = () => {};
  const c = { width: w || 300, height: h || 150, style: {}, nodeName: 'CANVAS',
              on: {},
              addEventListener(n, f) { (c.on[n] = c.on[n] || []).push(f); },
              removeEventListener() {},
              toDataURL: () => 'data:image/png;base64,' };
  const ctx = {
    canvas: c, fillStyle: '#000', font: '', textAlign: '', textBaseline: '',
    globalAlpha: 1, globalCompositeOperation: 'source-over', imageSmoothingEnabled: false,
    fillRect: noop, clearRect: noop, fillText: noop, save: noop, restore: noop,
    translate: noop, scale: noop, rotate: noop, setTransform: noop,
    beginPath: noop, closePath: noop,
    fill: noop, stroke: noop, arc: noop, moveTo: noop, lineTo: noop,
    drawImage(img) { if (!img || img.width === undefined) throw new Error('drawImage on a non-image'); },
    measureText: s => ({ width: String(s).length * 5 }),
    createRadialGradient: () => ({ addColorStop: noop }),
    createLinearGradient: () => ({ addColorStop: noop })
  };
  c.getContext = () => ctx;
  return c;
}

function boot(opts) {
  opts = opts || {};
  const render = opts.render !== false;
  const W = opts.width || 1280, H = opts.height || 720;
  const mk = render ? sw.createCanvas : stubCanvas;

  const listeners = {};
  const store = {};
  let pendingFrame = null, now = 0, screen = null;

  const sandbox = {
    console, Math, Date, JSON, Set, Map, Object, Array, String, Number, Boolean, Error,
    Uint8Array, Uint8ClampedArray, Float32Array, isNaN, parseInt, parseFloat,
    setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {},
    document: {
      readyState: 'complete',
      body: { classList: { toggle: () => {} }, appendChild: () => {}, removeChild: () => {} },
      createElement: tag => (tag === 'canvas' ? mk(300, 150)
                                             : { style: {}, click() {}, remove() {} }),
      getElementById: () => (screen = screen || mk(W, H)),
      addEventListener: () => {}
    },
    localStorage: {
      getItem: k => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: k => { delete store[k]; }
    },
    window: { innerWidth: W, innerHeight: H },
    innerWidth: W, innerHeight: H,
    addEventListener: (n, f) => { (listeners[n] = listeners[n] || []).push(f); },
    removeEventListener: () => {},
    requestAnimationFrame: f => { pendingFrame = f; return 1; },
    Image: function () { this.width = 0; this.height = 0; },
    URL: { createObjectURL: () => 'blob:' },
    Blob: function () {}
  };
  sandbox.window.addEventListener = sandbox.addEventListener;
  sandbox.globalThis = sandbox;
  sandbox.EXPORTS = {};
  vm.createContext(sandbox);

  // One script, not ten: top-level const/let is script-scoped in vm, and the
  // browser gives these files a shared global scope.
  const src = FILES.map(f => fs.readFileSync(path.join(ROOT, 'js', f), 'utf8')).join('\n') +
    '\n;EXPORTS.Game=Game; EXPORTS.Art=Art; EXPORTS.Assets=Assets; EXPORTS.World=World;' +
    ' EXPORTS.UI=UI; EXPORTS.Input=Input; EXPORTS.Sound=Sound; EXPORTS.Quest=Quest;' +
    ' EXPORTS.Enemy=Enemy; EXPORTS.Player=Player; EXPORTS.NPC=NPC; EXPORTS.Projectile=Projectile;' +
    ' EXPORTS.ENEMY_DEF=ENEMY_DEF; EXPORTS.ITEMS=ITEMS; EXPORTS.TILE=TILE; EXPORTS.T=T;' +
    ' EXPORTS.SOLID_TILES=SOLID_TILES; EXPORTS.mkCanvas=mkCanvas;' +
    ' EXPORTS.RES=RES; EXPORTS.TPX=TPX; EXPORTS.moveBody=moveBody;';
  vm.runInContext(src, sandbox, { filename: 'game-bundle.js' });

  const api = {
    E: sandbox.EXPORTS,
    G: sandbox.EXPORTS.Game.G,
    sandbox, listeners,

    /** Advance the real requestAnimationFrame loop by n frames at 60fps. */
    step(n) {
      for (let i = 0; i < (n || 1); i++) {
        const f = pendingFrame;
        if (!f) throw new Error('no frame callback registered');
        pendingFrame = null;
        now += 1000 / 60;
        f(now);
      }
      return api;
    },

    key(code, down) {
      for (const f of listeners[down ? 'keydown' : 'keyup'] || []) f({ code, preventDefault() {} });
      return api;
    },

    /* Mouse events bind to the canvas, not the window, so they need the fake
       canvas's own listener table. Coordinates are screen pixels — the same
       thing a browser would report — which is what makes this a real test of
       the interface-pixel maths rather than a restatement of it. */
    click(sx, sy) {
      const ev = { clientX: sx, clientY: sy, button: 0, preventDefault() {} };
      const on = (screen && screen.on) || {};
      for (const f of on.mousemove || []) f(ev);
      for (const f of on.mousedown || []) f(ev);
      api.step(1);
      for (const f of listeners.mouseup || []) f(ev);
      api.step(1);
      return api;
    },

    /** Hold one or more key codes down for n frames. */
    hold(codes, n) {
      codes = [].concat(codes);
      for (const c of codes) api.key(c, true);
      api.step(n);
      for (const c of codes) api.key(c, false);
      return api;
    },

    /** Start a new game and drop straight into play. */
    newGame() {
      api.G.titleItems[1].act();
      api.step(3);
      api.G.state = 'play';
      api.step(10);
      return api;
    },

    screen: () => screen,
    /** Write the frame buffer to a PNG (requires render:true). */
    shot(file, zoom) {
      if (!render) throw new Error('boot({render:true}) is needed for screenshots');
      return sw.writePNG(screen, file, zoom || 1);
    }
  };
  return api;
}

module.exports = { boot, stubCanvas };
