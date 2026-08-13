/* assets.js — optional hand-drawn art that replaces the generated sprites.
 *
 * Nothing here is required: with both tables empty the game runs entirely on
 * the procedural art in art.js. Add an entry and, if the file loads, it takes
 * over; if the file is missing or malformed the generated sprite is kept and a
 * warning is logged, so a half-finished art pass never breaks the build.
 *
 * WORKFLOW
 *   1. In the browser console:  Art.exportSheet('bandit')
 *      -> downloads bandit.png (one row per animation, frames left to right)
 *         and prints the matching manifest.
 *   2. Repaint the PNG in any editor. Keep the grid: same cell size, same row
 *      order, same number of frames. Transparent background.
 *   3. Save it as assets/sprites/bandit.png and register it below.
 *
 * If your redraw needs a different cell size — almost always the case, since
 * hand-drawn art wants more room — give the full form and set fw/fh/ax/ay:
 *
 *   bandit: { src: 'assets/sprites/bandit.png',
 *             fw: 96, fh: 120,     // cell size in art pixels
 *             ax: 48, ay: 112,     // anchor inside the cell: where the feet are
 *             shadow: 18,          // half-width of the drop shadow, 0 for none
 *             rows: [ { name: 'idle_down',  frames: 2 },
 *                     { name: 'walk_down',  frames: 4 },
 *                     { name: 'attack_down', frames: 3 },
 *                     { name: 'dead_down',  frames: 1,
 *                       alias: ['dead_up', 'dead_side'] } ] }
 *
 * Row names are <state>_<facing>, state in idle|walk|attack|dead, facing in
 * down|up|side (side is drawn facing RIGHT and mirrored for left). Missing rows
 * fall back: a set with only *_down works for every direction.
 *
 * Everything is in ART pixels — the same grid the tiles are drawn on, where one
 * tile is TPX (32) across. The screen upscales that by a whole number, so the
 * generated 64x80 hero really is 64x80 pixels of art, not a large image scaled
 * down. Draw at that size or larger; there is no benefit to authoring at 4x and
 * setting `scale`, because the extra detail is thrown away on the way in.
 *
 * `solid` on a prop override is the exception: collision boxes are quoted in
 * WORLD units (RES art pixels each), because they belong to the physics, not
 * the picture.
 */
'use strict';

const Assets = (() => {

  /** actor sprite set name -> path, or a full config object. */
  const SPRITE_OVERRIDES = {
    // player_0_0: 'assets/sprites/player_0_0.png',
    // warden:     { src: 'assets/sprites/warden.png', fw: 76, fh: 82, ax: 38, ay: 82 }
  };

  /** prop name -> path, or { src, ax, ay, solid:[ox,oy,w,h] }. */
  const PROP_OVERRIDES = {
    // well: 'assets/props/well.png'
  };

  let pending = 0;

  function loadImage(src, onOk, onFail) {
    const img = new Image();
    img.onload = () => { pending--; onOk(img); };
    img.onerror = () => {
      pending--;
      console.warn('[assets] could not load ' + src + ' — keeping the generated art');
      if (onFail) onFail();
    };
    pending++;
    img.src = src;
  }

  /** Cut a sheet into per-frame canvases and graft them onto a live set. */
  function applySprite(name, cfg, img) {
    const set = Art.act[name];
    const fw = cfg.fw || set.w, fh = cfg.fh || set.h;
    const rows = cfg.rows || Art.sheetRows(set);
    const cols = rows.reduce((n, r) => Math.max(n, r.frames), 1);

    if (img.width < cols * fw || img.height < rows.length * fh) {
      console.warn('[assets] ' + name + ': sheet is ' + img.width + 'x' + img.height +
                   ' but the layout needs ' + (cols * fw) + 'x' + (rows.length * fh) +
                   ' — keeping the generated art');
      return;
    }

    const anim = {};
    rows.forEach((r, ri) => {
      const frames = [];
      for (let i = 0; i < r.frames; i++) {
        const g = mkCanvas(fw, fh);
        g.drawImage(img, i * fw, ri * fh, fw, fh, 0, 0, fw, fh);
        frames.push(g.canvas);
      }
      anim[r.name] = frames;
      for (const a of r.alias || []) anim[a] = frames;
    });

    // Mutate in place: actors already hold a reference to this object.
    set.anim = anim;
    set.w = fw; set.h = fh;
    set.ax = cfg.ax == null ? fw / 2 : cfg.ax;
    set.ay = cfg.ay == null ? fh - 1 : cfg.ay;
    if (cfg.scale != null) set.scale = cfg.scale;
    if (cfg.shadow != null) set.shadow = cfg.shadow;
    console.log('[assets] ' + name + ' <- ' + cfg.src);
  }

  function applyProp(name, cfg, img) {
    const def = Art.props[name];
    const g = mkCanvas(img.width, img.height);
    g.drawImage(img, 0, 0);
    def.c = g.canvas;
    def.w = img.width; def.h = img.height;
    if (cfg.ax != null) def.ax = cfg.ax; else def.ax = img.width / 2;
    if (cfg.ay != null) def.ay = cfg.ay; else def.ay = img.height - 1;
    if (cfg.solid !== undefined) def.solid = cfg.solid;
    console.log('[assets] prop ' + name + ' <- ' + cfg.src);
  }

  /**
   * Kick off every override. Safe to call right after Art.init(): loads are
   * asynchronous and swap themselves in whenever they arrive.
   *
   * Prop footprints are baked into a map's collision grid when the map is
   * generated, so a prop override that changes `solid` only takes full effect
   * on maps generated after it lands. Overriding art without changing `solid`
   * is always safe.
   */
  function load() {
    for (const name in SPRITE_OVERRIDES) {
      const cfg = normalise(SPRITE_OVERRIDES[name]);
      if (!Art.act[name]) { console.warn('[assets] unknown sprite set: ' + name); continue; }
      (n => loadImage(cfg.src, img => {
        try { applySprite(n, cfg, img); }
        catch (e) { console.warn('[assets] ' + n + ' failed to apply', e); }
      }))(name);
    }
    for (const name in PROP_OVERRIDES) {
      const cfg = normalise(PROP_OVERRIDES[name]);
      if (!Art.props[name]) { console.warn('[assets] unknown prop: ' + name); continue; }
      (n => loadImage(cfg.src, img => {
        try { applyProp(n, cfg, img); }
        catch (e) { console.warn('[assets] prop ' + n + ' failed to apply', e); }
      }))(name);
    }
  }

  function normalise(v) { return typeof v === 'string' ? { src: v } : v; }

  /** Print the sheet a hand-drawn replacement for `name` has to match. */
  function expected(name) {
    const man = Art.spriteManifest(name);
    if (!man) { console.warn('[assets] no such sprite set: ' + name); return null; }
    const cols = man.rows.reduce((n, r) => Math.max(n, r.frames), 1);
    console.log('[assets] ' + name + ': ' + (cols * man.fw) + 'x' + (man.rows.length * man.fh) +
                ' px, cell ' + man.fw + 'x' + man.fh + ', anchor ' + man.ax + ',' + man.ay);
    man.rows.forEach((r, i) => console.log('  row ' + i + ': ' + r.name +
                    ' (' + r.frames + ' frame' + (r.frames > 1 ? 's' : '') + ')' +
                    (r.alias.length ? ' also used for ' + r.alias.join(', ') : '')));
    return man;
  }

  return { load, expected, SPRITE_OVERRIDES, PROP_OVERRIDES,
           get pending() { return pending; } };
})();
