/* ui.js — immediate-mode HUD and menus drawn onto the low-resolution buffer,
   so the interface stays in the same pixel grid as the world. */
'use strict';

const UI = (() => {

  const CO = {
    ink:      '#e8e2f0',
    dim:      '#9a92b0',
    faint:    '#6b6480',
    panel:    '#1a1524',
    panelHi:  '#4a4262',
    panelLo:  '#0c0912',
    gold:     '#d9a520',
    goldHi:   '#f3d060',
    hp:       '#c4423f',
    hpHi:     '#e8706a',
    mp:       '#3d86c4',
    mpHi:     '#7dc0ee',
    xp:       '#8ad14a',
    bad:      '#ff8a80',
    good:     '#7ee08a',
    sel:      '#3a3060'
  };

  // Rects registered this frame that respond to taps/clicks.
  let clickConsumed = false;

  /* Set by the renderer before it draws this layer.
       worldPer — interface pixels per world unit. Touch geometry is quoted
         through it, so a thumb button keeps its physical size.
       uiPx    — screen pixels per interface pixel.
       fontPx  — screen pixels per FONT pixel, which is finer. Because the
         interface is drawn onto the native canvas rather than the upscaled
         world buffer, text can use a grid the rest of the layout cannot
         address; see setScale(). */
  let worldPer = 1, uiPx = 3, fontPx = 3;

  function setScale(w, u) {
    worldPer = w || 1;
    uiPx = u || 1;
    /* Aim at the screen height the old six-row face had. That face drew one
       row per interface pixel, so the target is CAP_UNITS * uiPx screen
       pixels, and eight rows have to share it. The +0.25 stops an odd view
       scale from rounding away a fifth of its size; the floor of 2 is the
       smallest windows, where a twelve-pixel capital cannot be made of eight
       rows at all and the larger of the two is the readable one. */
    fontPx = Math.max(2, Math.floor(uiPx * CAP_UNITS / FONT_CAP + 0.25));
  }

  function beginFrame() { clickConsumed = false; }

  function tapped(x, y, w, h) {
    if (clickConsumed) return false;
    if (!Input.justPressed('click')) return false;
    const p = Input.pointer;
    if (p.x >= x && p.x < x + w && p.y >= y && p.y < y + h) { clickConsumed = true; return true; }
    return false;
  }

  function hovered(x, y, w, h) {
    const p = Input.pointer;
    return !Input.touchMode && p.x >= x && p.x < x + w && p.y >= y && p.y < y + h;
  }

  // ------------------------------------------------------------ text
  /* A hand-drawn bitmap font, because the browser's own is the one thing here
     that isn't pixel art: at these sizes it antialiases every glyph into grey
     mush, and the buffer's integer upscale then magnifies that mush into soft
     blocks. These glyphs are solid pixels, so they stay hard-edged at any zoom.

     Each is authored in a 10-row cell: capitals and digits fill rows 0-7,
     lowercase sits on rows 3-7, and rows 8-9 carry the descenders. Blank
     columns are trimmed at load, which is what makes the font proportional —
     'i' costs one column and 'm' costs seven.

     Eight rows of capital rather than six is the whole point: at five rows of
     x-height 'a', 'e', 'o' and 's' can each have a real counter, which is what
     stopped them looking alike. It costs nothing on screen because the font is
     drawn at a finer pixel than the rest of the interface. */

  const FONT_ROWS = 10;   // rows in a glyph cell
  const FONT_CAP = 8;     // of which a capital fills this many, from the top
  const CAP_UNITS = 6;    // interface pixels a capital is meant to occupy
  const SPACE_W = 2;

  const GLYPHS = {
    A: '..#../.#.#./#...#/#...#/#####/#...#/#...#/#...#',
    B: '####./#...#/#...#/####./#...#/#...#/#...#/####.',
    C: '.###./#...#/#..../#..../#..../#..../#...#/.###.',
    D: '####./#...#/#...#/#...#/#...#/#...#/#...#/####.',
    E: '#####/#..../#..../####./#..../#..../#..../#####',
    F: '#####/#..../#..../####./#..../#..../#..../#....',
    G: '.###./#...#/#..../#..../#..##/#...#/#...#/.###.',
    H: '#...#/#...#/#...#/#####/#...#/#...#/#...#/#...#',
    I: '###/.#./.#./.#./.#./.#./.#./###',
    J: '..###/...#./...#./...#./...#./#..#./#..#./.##..',
    K: '#...#/#..#./#.#../##.../##.../#.#../#..#./#...#',
    L: '#..../#..../#..../#..../#..../#..../#..../#####',
    M: '#...#/##.##/#.#.#/#.#.#/#...#/#...#/#...#/#...#',
    N: '#...#/##..#/##..#/#.#.#/#.#.#/#..##/#..##/#...#',
    O: '.###./#...#/#...#/#...#/#...#/#...#/#...#/.###.',
    P: '####./#...#/#...#/#...#/####./#..../#..../#....',
    Q: '.###./#...#/#...#/#...#/#...#/#.#.#/#..#./.##.#',
    R: '####./#...#/#...#/#...#/####./#..#./#...#/#...#',
    S: '.###./#...#/#..../.###./....#/....#/#...#/.###.',
    T: '#####/..#../..#../..#../..#../..#../..#../..#..',
    U: '#...#/#...#/#...#/#...#/#...#/#...#/#...#/.###.',
    V: '#...#/#...#/#...#/#...#/#...#/.#.#./.#.#./..#..',
    W: '#...#/#...#/#...#/#.#.#/#.#.#/#.#.#/##.##/#...#',
    X: '#...#/#...#/.#.#./..#../..#../.#.#./#...#/#...#',
    Y: '#...#/#...#/.#.#./..#../..#../..#../..#../..#..',
    Z: '#####/....#/...#./..#../..#../.#.../#..../#####',

    a: '...../...../...../.###./....#/.####/#...#/.####',
    b: '#..../#..../#..../####./#...#/#...#/#...#/####.',
    c: '...../...../...../.###./#...#/#..../#...#/.###.',
    d: '....#/....#/....#/.####/#...#/#...#/#...#/.####',
    e: '...../...../...../.###./#...#/#####/#..../.###.',
    f: '..##./.#..#/.#.../####./.#.../.#.../.#.../.#...',
    g: '...../...../...../.####/#...#/#...#/#...#/.####/....#/####.',
    h: '#..../#..../#..../####./#...#/#...#/#...#/#...#',
    i: './#/./#/#/#/#/#',
    j: '.../..#/.../..#/..#/..#/..#/..#/..#/##.',
    k: '#..../#..../#..../#...#/#..#./###../#..#./#...#',
    l: '##./.#./.#./.#./.#./.#./.#./.##',
    m: '......./......./......./######./#..#..#/#..#..#/#..#..#/#..#..#',
    n: '..../..../..../###./#..#/#..#/#..#/#..#',
    o: '...../...../...../.###./#...#/#...#/#...#/.###.',
    p: '...../...../...../####./#...#/#...#/#...#/####./#..../#....',
    q: '...../...../...../.####/#...#/#...#/#...#/.####/....#/....#',
    r: '...../...../...../#.##./##..#/#..../#..../#....',
    s: '...../...../...../.####/#..../.###./....#/####.',
    t: '...../.#.../.#.../####./.#.../.#.../.#..#/..##.',
    u: '...../...../...../#...#/#...#/#...#/#...#/.####',
    v: '...../...../...../#...#/#...#/#...#/.#.#./..#..',
    w: '......./......./......./#..#..#/#..#..#/#..#..#/#..#..#/.##.##.',
    x: '...../...../...../#...#/.#.#./..#../.#.#./#...#',
    y: '...../...../...../#...#/#...#/#...#/.####/....#/....#/####.',
    z: '...../...../...../#####/...#./..#../.#.../#####',

    0: '.###./#...#/#..##/#.#.#/#.#.#/##..#/#...#/.###.',
    1: '..#../.##../..#../..#../..#../..#../..#../.###.',
    2: '.###./#...#/....#/...#./..#../.#.../#..../#####',
    3: '.###./#...#/....#/..##./....#/....#/#...#/.###.',
    4: '...#./..##./.#.#./#..#./#####/...#./...#./...#.',
    5: '#####/#..../#..../####./....#/....#/#...#/.###.',
    6: '..##./.#.../#..../####./#...#/#...#/#...#/.###.',
    7: '#####/....#/...#./...#./..#../..#../.#.../.#...',
    8: '.###./#...#/#...#/.###./#...#/#...#/#...#/.###.',
    9: '.###./#...#/#...#/#...#/.####/....#/...#./.##..',

    '!': '#/#/#/#/#/#/./#',
    '"': '#.#/#.#/#.#',
    "'": '#/#/#',
    '(': '..#/.#./#../#../#../#../.#./..#',
    ')': '#../.#./..#/..#/..#/..#/.#./#..',
    '*': '...../..#../#.#.#/.###./#.#.#/..#..',
    '+': '...../...../...../..#../#####/..#..',
    ',': '...../...../...../...../...../...../...../.#.../#..../....',
    '-': '...../...../...../...../.####',
    '.': '...../...../...../...../...../...../...../#',
    '/': '....#/....#/...#./...#./..#../.#.../.#.../#....',
    ':': '...../...../...../#/...../...../...../#',
    ';': '...../...../...../.#/...../...../...../.#/#./....',
    '<': '...../...#./..#../.#.../.#.../..#../...#.',
    '=': '...../...../...../.####/...../.####',
    '>': '...../.#.../..#../...#./...#./..#../.#...',
    '?': '.###./#...#/....#/...#./..#../..#../...../..#..',
    '[': '##/#./#./#./#./#./#./##',
    '\\': '#..../#..../.#.../.#.../..#../...#./...#./....#',
    ']': '##/.#/.#/.#/.#/.#/.#/##',
    '_': '...../...../...../...../...../...../...../...../...../#####',
    '|': '#/#/#/#/#/#/#/#',
    '%': '##..#/##.#./...#./..#../.#.../.#.##/#..##',
    '&': '.##../#..#./#..#./.##../#.#.#/#..#./#..#./.##.#',
    '#': '...../.#.#./#####/.#.#./.#.#./#####/.#.#.',
    '·': '...../...../...../...../...../#',
    '—': '...../...../...../...../######',
    '…': '...../...../...../...../...../...../...../#.#.#',
    '↑': '..#../.###./#.#.#/..#../..#../..#../..#../..#..',
    '↓': '..#../..#../..#../..#../..#../#.#.#/.###./..#..',
    '■': '...../#####/#####/#####/#####/#####/#####/#####',
    '▼': '...../...../#####/#####/.###./.###./..#..'
  };

  // Compiled on first use: { w, bits } with one bitmask per row, columns
  // trimmed so the advance is the glyph's real width plus one pixel of gap.
  const glyphCache = new Map();

  function glyph(ch) {
    if (glyphCache.has(ch)) return glyphCache.get(ch);
    const src = GLYPHS[ch];
    let gl = null;
    if (src) {
      const rows = src.split('/');
      let lo = 99, hi = -1;
      for (const r of rows) for (let i = 0; i < r.length; i++)
        if (r[i] === '#') { if (i < lo) lo = i; if (i > hi) hi = i; }
      if (hi >= lo) {
        const w = hi - lo + 1;
        const bits = [];
        for (let r = 0; r < FONT_ROWS; r++) {
          let m = 0;
          const row = rows[r] || '';
          for (let i = 0; i < w; i++) if (row[lo + i] === '#') m |= 1 << i;
          bits.push(m);
        }
        gl = { w, bits };
      }
    }
    glyphCache.set(ch, gl);
    return gl;
  }

  /** Whole-glyph multiplier for a requested point size. 7/8/9 all mean "body". */
  function fontScale(size) { return Math.max(1, Math.round((size || 8) / 8)); }

  function advance(ch) {
    if (ch === ' ') return SPACE_W + 1;
    const gl = glyph(ch);
    return gl ? gl.w + 1 : SPACE_W + 1;
  }

  /** Width in screen pixels, for a glyph multiplier. */
  function textWDev(str, m) {
    const s = m * fontPx;
    let w = 0;
    for (const ch of String(str)) w += advance(ch) * s;
    return w > 0 ? w - s : 0;      // no trailing gap after the last glyph
  }

  /** Width in interface pixels — the space callers lay out in. */
  function textW(g, str, size) {
    return textWDev(str, fontScale(size)) / uiPx;
  }

  /**
   * Height of one line of body text, in interface pixels. This is not a
   * constant: the glyph cell is a whole number of *font* pixels, so how much
   * interface space a line takes depends on how the two grids divide. It is
   * about 6.7 on a typical desktop and 10 on a small window, which is enough
   * of a difference that a panel packing rows against its bottom edge has to
   * ask rather than assume.
   */
  function lineH() { return FONT_ROWS * fontPx / uiPx; }

  /** Blit one string in screen pixels, merging runs to stay a few fillRects. */
  function blitText(g, str, x, y, s, color) {
    g.fillStyle = color;
    for (const ch of String(str)) {
      const gl = ch === ' ' ? null : glyph(ch);
      if (gl) {
        for (let r = 0; r < FONT_ROWS; r++) {
          const row = gl.bits[r];
          if (!row) continue;
          let c = 0;
          while (c < gl.w) {
            if (row & (1 << c)) {
              let e = c;
              while (e + 1 < gl.w && (row & (1 << (e + 1)))) e++;
              g.fillRect(x + c * s, y + r * s, (e - c + 1) * s, s);
              c = e + 1;
            } else c++;
          }
        }
      }
      x += advance(ch) * s;
    }
  }

  /**
   * Draw text with a hard one-pixel shadow. `align` may be
   * 'left' | 'center' | 'right'; `size` is quoted in the old point sizes.
   *
   * x/y arrive in interface pixels but the glyphs are rasterised with the
   * transform reset, so they land on the screen's own grid — that is the whole
   * point of the finer font pixel, and it keeps every rect on a whole pixel.
   */
  function text(g, str, x, y, o) {
    o = o || {};
    const m = fontScale(o.size);
    const s = m * fontPx;
    const wDev = textWDev(str, m);
    let dx = Math.round(x * uiPx);
    if (o.align === 'center') dx = Math.round(x * uiPx - wDev / 2);
    else if (o.align === 'right') dx = Math.round(x * uiPx - wDev);
    const dy = Math.round(y * uiPx);

    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (o.shadow !== false) blitText(g, str, dx + s, dy + s, s, o.shadowColor || 'rgba(0,0,0,0.85)');
    if (o.outline) {
      for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]])
        blitText(g, str, dx + ox * s, dy + oy * s, s, o.outline);
    }
    blitText(g, str, dx, dy, s, o.color || CO.ink);
    g.restore();
    return wDev / uiPx;
  }

  /** Truncate to fit, with an ellipsis. Returns the string, not the width. */
  function fit(g, str, maxW, size) {
    str = String(str);
    if (textW(g, str, size) <= maxW) return str;
    while (str.length > 1 && textW(g, str + '…', size) > maxW) str = str.slice(0, -1);
    return str + '…';
  }

  function wrap(g, str, maxW, size) {
    const words = String(str).split(' ');
    const lines = [];
    let cur = '';
    for (const w of words) {
      const test = cur ? cur + ' ' + w : w;
      if (textW(g, test, size) > maxW && cur) { lines.push(cur); cur = w; }
      else cur = test;
    }
    if (cur) lines.push(cur);
    return lines;
  }

  // ----------------------------------------------------------- widgets

  function panel(g, x, y, w, h, o) {
    o = o || {};
    x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    R(g, x + 2, y + 3, w, h, 'rgba(0,0,0,0.45)');
    R(g, x, y, w, h, o.fill || CO.panel);
    if (o.gradient !== false) R(g, x, y, w, 6, 'rgba(255,255,255,0.035)');
    R(g, x, y, w, 1, o.hi || CO.panelHi);
    R(g, x, y, 1, h, o.hi || CO.panelHi);
    R(g, x, y + h - 1, w, 1, CO.panelLo);
    R(g, x + w - 1, y, 1, h, CO.panelLo);
    if (o.accent) {
      R(g, x + 2, y + 2, w - 4, 1, o.accent);
      R(g, x + 2, y + h - 3, w - 4, 1, o.accent);
    }
    // corner studs
    for (const [cx, cy] of [[x + 1, y + 1], [x + w - 3, y + 1], [x + 1, y + h - 3], [x + w - 3, y + h - 3]]) {
      R(g, cx, cy, 2, 2, o.stud || CO.gold);
    }
  }

  function bar(g, x, y, w, h, frac, col, colHi, o) {
    o = o || {};
    R(g, x - 1, y - 1, w + 2, h + 2, '#0c0912');
    R(g, x, y, w, h, '#2a2338');
    const fw = Math.max(0, Math.round(w * clamp(frac, 0, 1)));
    if (fw > 0) {
      R(g, x, y, fw, h, col);
      R(g, x, y, fw, Math.max(1, (h / 2) | 0), colHi);
      R(g, x + fw - 1, y, 1, h, 'rgba(255,255,255,0.35)');
    }
    if (o.ghost != null && o.ghost > frac) {
      const gw = Math.round(w * clamp(o.ghost, 0, 1));
      R(g, x + fw, y, gw - fw, h, 'rgba(255,255,255,0.18)');
    }
    R(g, x - 1, y - 1, w + 2, 1, '#4a4262');
  }

  /* Icons are art-pixel canvases drawn at RES pixels per authored pixel, so
     the RES divide is what makes a 12-pixel icon occupy 12 interface pixels.
     When the interface is drawn at one art pixel each that halves the icon
     again — exactly, and by dropping every other pixel, which for art built
     out of 2x2 blocks recovers the original drawing rather than blurring it. */
  function icon(g, name, x, y, scale) {
    const c = Art.icons[name];
    if (!c) return;
    const s = (scale || 1) / RES;
    g.drawImage(c, Math.round(x), Math.round(y), c.width * s, c.height * s);
  }

  /** A menu row. Returns 'activate' when clicked/tapped. */
  function row(g, x, y, w, h, selected, draw) {
    if (selected) {
      R(g, x, y, w, h, CO.sel);
      R(g, x, y, 2, h, CO.gold);
      R(g, x, y, w, 1, 'rgba(255,255,255,0.08)');
    } else if (hovered(x, y, w, h)) {
      R(g, x, y, w, h, 'rgba(255,255,255,0.05)');
    }
    draw(x, y);
    return tapped(x, y, w, h);
  }

  // -------------------------------------------------------------- HUD

  function drawHUD(g, G, bw, bh) {
    const p = G.player;

    // thin XP strip across the very top
    const xpFrac = p.xp / p.xpNext;
    R(g, 0, 0, bw, 3, '#120e1c');
    R(g, 0, 0, Math.round(bw * xpFrac), 2, CO.xp);
    R(g, 0, 0, Math.round(bw * xpFrac), 1, '#c0f090');

    const x = 5, y = 6;

    // level badge
    R(g, x, y, 15, 15, '#0c0912');
    R(g, x + 1, y + 1, 13, 13, '#2a2338');
    R(g, x + 1, y + 1, 13, 1, CO.panelHi);
    text(g, String(p.level), x + 8, y + 4, { align: 'center', size: 8, color: CO.goldHi });

    // health / aether — the bars give up width before they crowd the purse,
    // and the numeric readout is dropped entirely when there is no room
    const bx = x + 20, RIGHT_W = 44;
    const bw2 = clamp(bw - bx - RIGHT_W - 30, 30, 66);
    bar(g, bx, y + 1, bw2, 7, p.hp / p.get_maxHp(), CO.hp, CO.hpHi);
    bar(g, bx, y + 11, bw2 * 0.82, 5, p.mp / p.get_maxMp(), CO.mp, CO.mpHi);
    const hpTxt = Math.ceil(p.hp) + '/' + p.get_maxHp();
    if (bx + bw2 + 4 + textW(g, hpTxt, 7) < bw - RIGHT_W)
      text(g, hpTxt, bx + bw2 + 4, y + 1, { size: 7, color: CO.dim });

    // gold — on touch it drops below the chips that share the top-right corner
    const goldY = y + (Input.touchMode ? 34 * worldPer : 1);
    icon(g, 'coin', bw - RIGHT_W, goldY);
    text(g, String(p.gold), bw - 30, goldY + 2, { size: 8, color: CO.goldHi });

    // potion count (desktop shows it here; touch shows it on the button)
    if (!Input.touchMode) {
      icon(g, 'potionR', bw - RIGHT_W, y + 13);
      text(g, 'x' + (p.inv.potion_hp || 0), bw - 30, y + 15, { size: 7, color: CO.dim });
    }

    // objective ticker
    const obj = Quest.objective(G);
    const oy = y + 20;
    text(g, G.map.name, x, oy, { size: 7, color: CO.faint });
    const objLines = wrap(g, obj, Math.min(150, bw - 60), 7);
    text(g, objLines[0] + (objLines.length > 1 ? '…' : ''), x, oy + 9, { size: 7, color: CO.gold });

    // boss bar
    if (G.bossBar && !G.bossBar.dead) {
      const b = G.bossBar;
      const w = Math.min(180, bw - 40), bx2 = (bw - w) / 2;
      text(g, b.name, bw / 2, bh - 42, { align: 'center', size: 8, color: '#ffd0c0' });
      bar(g, bx2, bh - 32, w, 6, b.hp / b.maxHp, '#8e2b32', '#c4423f');
    }

    // the game-over and chapter-end screens own the lower half of the screen
    if (G.state !== 'dead' && G.state !== 'chapterEnd') drawToasts(g, G, bw, bh);
    if (Input.touchMode) drawTouch(g, G, bw, bh);
    if (G.banners.length) drawBanner(g, G, bw, bh);
  }

  function drawToasts(g, G, bw, bh) {
    const baseY = bh - (Input.touchMode ? 96 * worldPer : 34);
    G.toasts.forEach((t, i) => {
      const a = clamp(t.life, 0, 1);
      const w = textW(g, t.text, 8) + 14;
      g.globalAlpha = a;
      panel(g, (bw - w) / 2, baseY - i * 15, w, 13, { fill: 'rgba(14,10,22,0.9)' });
      text(g, t.text, bw / 2, baseY - i * 15 + 3, { align: 'center', size: 8, color: t.color || CO.ink });
      g.globalAlpha = 1;
    });
  }

  function drawBanner(g, G, bw, bh) {
    const b = G.banners[0];
    const a = clamp(Math.min(b.life, b.max - b.life) * 2, 0, 1);
    g.globalAlpha = a;
    const lines = wrap(g, b.text, bw - 40, 8);
    const h = lines.length * 11 + 12;
    R(g, 0, bh * 0.30, bw, h, 'rgba(8,6,14,0.78)');
    R(g, 0, bh * 0.30, bw, 1, CO.gold);
    R(g, 0, bh * 0.30 + h - 1, bw, 1, CO.gold);
    lines.forEach((l, i) => text(g, l, bw / 2, bh * 0.30 + 7 + i * 11, { align: 'center', size: 8, color: CO.goldHi }));
    g.globalAlpha = 1;
  }

  // ---------------------------------------------------- touch controls

  function drawTouch(g, G, bw, bh) {
    g.globalAlpha = 0.55;
    for (const b of Input.buttons) {
      const pressed = Input.down(b.name);
      const r = b.r;
      // ring
      for (let a = 0; a < TAU; a += 0.09) {
        P(g, b.x + Math.cos(a) * r, b.y + Math.sin(a) * r, '#c8c2d8');
      }
      ELL(g, b.x, b.y, r - 1, r - 1, pressed ? 'rgba(120,100,180,0.55)' : 'rgba(20,16,32,0.45)');
      const c = Art.icons[b.icon];
      const s = (b.rw > 18 ? 1.6 : 1.1) * worldPer / RES;
      g.globalAlpha = 0.95;
      g.drawImage(c, Math.round(b.x - c.width * s / 2), Math.round(b.y - c.height * s / 2),
                  c.width * s, c.height * s);
      g.globalAlpha = 0.55;
      if (b.name === 'potion') {
        g.globalAlpha = 1;
        text(g, String(G.player.inv.potion_hp || 0), b.x + r - 3 * worldPer, b.y + r - 9 * worldPer,
             { size: 7, color: CO.goldHi });
        g.globalAlpha = 0.55;
      }
      if (b.name === 'spell') {
        const cost = G.player.spellCost();
        g.globalAlpha = 1;
        text(g, String(cost), b.x + r - 3 * worldPer, b.y + r - 9 * worldPer,
             { size: 7, color: G.player.mp >= cost ? CO.mpHi : CO.bad });
        g.globalAlpha = 0.55;
      }
    }

    // joystick
    const j = Input.joy;
    if (j.active) {
      g.globalAlpha = 0.4;
      for (let a = 0; a < TAU; a += 0.06) P(g, j.cx + Math.cos(a) * j.radius, j.cy + Math.sin(a) * j.radius, '#c8c2d8');
      ELL(g, j.cx, j.cy, j.radius - 2, j.radius - 2, 'rgba(20,16,32,0.35)');
      g.globalAlpha = 0.8;
      const kx = j.cx + j.dx * j.radius, ky = j.cy + j.dy * j.radius;
      ELL(g, kx, ky, 11 * worldPer, 11 * worldPer, 'rgba(150,130,210,0.7)');
      ELL(g, kx, ky, 8 * worldPer, 8 * worldPer, 'rgba(200,190,235,0.8)');
    } else {
      g.globalAlpha = 0.16;
      const cx = 46 * worldPer, cy = bh - 46 * worldPer, rr = 26 * worldPer;
      for (let a = 0; a < TAU; a += 0.08) P(g, cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, '#c8c2d8');
      text(g, 'MOVE', cx, cy - 3, { align: 'center', size: 7, color: '#c8c2d8', shadow: false });
    }
    g.globalAlpha = 1;

    // pause / inventory chips top-right
    const chipY = 22 * worldPer, chipR = 10 * worldPer;
    for (const [i, chip] of [['inventory', 'BAG'], ['menu', '||']].entries()) {
      const cx = bw - (20 + i * 26) * worldPer;
      g.globalAlpha = 0.55;
      ELL(g, cx, chipY, chipR, chipR, 'rgba(20,16,32,0.5)');
      g.globalAlpha = 1;
      text(g, chip[1], cx, chipY - 3, { align: 'center', size: 7, color: CO.dim });
      if (tapped(cx - chipR - 2, chipY - chipR - 2, chipR * 2 + 4, chipR * 2 + 4)) G.uiAction(chip[0]);
    }
  }

  // --------------------------------------------------------- dialogue

  function drawDialogue(g, G, bw, bh) {
    const d = G.dialogue;
    if (!d) return;
    const m = 6;
    const w = bw - m * 2;
    // Measure first: the box wraps its text rather than reserving a fixed
    // third of the screen, so a one-line answer doesn't get a hall to sit in.
    const portraitBox = d.sprite && Art.act[d.sprite] ? 30 : 0;
    const textX = portraitBox ? m + portraitBox + 12 : m + 6;
    const maxW = bw - m * 2 - (textX - m) - 10;
    const lines = wrap(g, d.lines[d.page], maxW, 8).slice(0, 4);
    const h = clamp(lines.length * 11 + 16, portraitBox ? portraitBox + 14 : 34, bh * 0.4);
    const y = bh - h - m;
    panel(g, m, y, w, h, { accent: 'rgba(217,165,32,0.25)' });

    // portrait
    let tx = m + 6;
    const set = d.sprite && Art.act[d.sprite];
    if (set) {
      const box = 30;
      R(g, m + 5, y + 5, box, box + 4, '#0c0912');
      R(g, m + 6, y + 6, box - 2, box + 2, '#241d33');
      const c = set.get('idle', 'down', 0);
      const s = Math.min((box - 4) / c.width, (box + 2) / c.height) * 1.15;
      g.drawImage(c, Math.round(m + 5 + box / 2 - c.width * s / 2),
                     Math.round(y + 7 + (box + 2) - c.height * s),
                     Math.round(c.width * s), Math.round(c.height * s));
      tx = m + box + 12;
    }

    if (d.speaker) {
      const nw = textW(g, d.speaker, 8) + 8;
      R(g, tx - 3, y - 6, nw, 12, CO.panel);
      R(g, tx - 3, y - 6, nw, 1, CO.panelHi);
      R(g, tx - 3, y - 6, 1, 12, CO.panelHi);
      R(g, tx - 3 + nw - 1, y - 6, 1, 12, CO.panelLo);
      text(g, d.speaker, tx + 1, y - 3, { size: 8, color: CO.goldHi });
    }

    lines.forEach((l, i) => text(g, l, tx, y + 8 + i * 11, { size: 8, color: CO.ink }));

    // continue caret
    const last = d.page >= d.lines.length - 1;
    const bounce = Math.sin(G.time * 6) > 0 ? 0 : 1;
    text(g, last ? '■' : '▼', bw - m - 10, y + h - 12 + bounce,
         { size: 8, color: CO.gold });
    text(g, Input.touchMode ? 'tap' : 'E / SPACE', bw - m - 18, y + h - 11,
         { size: 7, color: CO.faint, align: 'right' });

    if (tapped(m, y, w, h)) G.advanceDialogue();
  }

  // ------------------------------------------------------------- shop

  function drawShop(g, G, bw, bh) {
    const s = G.shop;
    const w = Math.min(210, bw - 16), h = Math.min(150, bh - 24);
    const x = (bw - w) / 2, y = (bh - h) / 2;
    R(g, 0, 0, bw, bh, 'rgba(6,4,10,0.72)');
    panel(g, x, y, w, h, { accent: 'rgba(217,165,32,0.3)' });
    text(g, s.title, x + w / 2, y + 6, { align: 'center', size: 9, color: CO.goldHi });
    R(g, x + 8, y + 18, w - 16, 1, CO.panelHi);

    icon(g, 'coin', x + 8, y + 21);
    text(g, String(G.player.gold), x + 22, y + 23, { size: 8, color: CO.goldHi });
    text(g, Input.touchMode ? 'tap to buy' : '↑↓ select · E buy · ESC leave',
         x + w - 8, y + 23, { align: 'right', size: 7, color: CO.faint });

    // Rows shrink so the stock plus the Leave button always fit the panel.
    const listY = y + 34, listBottom = y + h - 20;
    const rowH = clamp(Math.floor((listBottom - listY) / Math.max(1, s.stock.length)), 16, 22);
    s.stock.forEach((id, i) => {
      const it = ITEMS[id];
      const ry = listY + i * rowH;
      const owned = G.player.inv[id] || 0;
      const equipped = G.player.equip[it.slot] === id;
      const afford = G.player.gold >= it.price;
      const act = row(g, x + 6, ry, w - 12, rowH - 2, i === s.sel, (rx, ryy) => {
        icon(g, it.icon, rx + 4, ryy + 4);
        text(g, it.name, rx + 20, ryy + 2, { size: 8, color: afford ? CO.ink : CO.faint });
        const sub = equipped ? 'equipped' : owned ? 'owned x' + owned : it.desc;
        text(g, fit(g, sub, w - 96, 7), rx + 20, ryy + 12, { size: 7, color: CO.faint });
        text(g, equipped || (owned && it.slot !== 'use') ? '—' : String(it.price),
             rx + w - 18, ryy + 6, { align: 'right', size: 8, color: afford ? CO.goldHi : CO.bad });
        if (!(equipped || (owned && it.slot !== 'use'))) icon(g, 'coin', rx + w - 16, ryy + 5, 0.75);
      });
      if (act) { s.sel = i; G.buy(id); }
    });

    const by = y + h - 16;
    if (row(g, x + 6, by, w - 12, 13, s.sel === s.stock.length, (rx, ry) => {
      text(g, 'Leave', rx + w / 2 - 6, ry + 2, { align: 'center', size: 8, color: CO.dim });
    })) G.closeShop();
  }

  // -------------------------------------------------------- inventory

  function drawInventory(g, G, bw, bh) {
    const p = G.player;
    const w = Math.min(230, bw - 12), h = Math.min(178, bh - 12);
    const x = (bw - w) / 2, y = (bh - h) / 2;
    /* Lay the bottom out from the text upward. The left column wants eleven
       rows at one line apiece; the hint takes the last line; the description
       strip gets whatever is left, two lines if it fits and one if it does
       not. All of it in terms of lineH(), because that is what actually
       varies between window sizes. */
    const lh = lineH();
    const rowPitch = lh + 1;
    const hintY = y + h - lh - 2;
    const colBottom = y + 22 + 11 * rowPitch + 2;
    const descRoom = hintY - 4 - colBottom;
    const descLines = descRoom >= lh * 2 + 4 ? 2 : descRoom >= lh + 4 ? 1 : 0;
    const descY = hintY - 4 - descLines * lh;
    R(g, 0, 0, bw, bh, 'rgba(6,4,10,0.75)');
    panel(g, x, y, w, h, { accent: 'rgba(217,165,32,0.3)' });
    text(g, 'ALDRIC', x + 8, y + 6, { size: 9, color: CO.goldHi });
    text(g, 'Level ' + p.level, x + w - 8, y + 7, { align: 'right', size: 8, color: CO.dim });
    R(g, x + 8, y + 18, w - 16, 1, CO.panelHi);

    const narrow = w < 190;
    const colW = narrow ? w - 16 : (w - 24) / 2;
    const lx = x + 8, rx0 = narrow ? lx : x + 16 + colW;

    // --- stats column
    let sy = y + 22;
    const stats = [
      ['Health', Math.ceil(p.hp) + ' / ' + p.get_maxHp(), CO.hpHi],
      ['Aether', Math.ceil(p.mp) + ' / ' + p.get_maxMp(), CO.mpHi],
      ['Damage', p.weapon.min + '-' + p.weapon.max + ' (+' + Math.round(p.level * 1.6) + ')', CO.ink],
      ['Defence', String(p.get_def()), CO.ink],
      ['Spell', String(p.spellDamage()) + ' / ' + p.spellCost() + ' aether', CO.ink],
      ['XP', p.xp + ' / ' + p.xpNext, CO.xp],
      ['Slain', String(p.kills), CO.dim]
    ];
    if (!narrow) {
      for (const [k, v, c] of stats) {
        text(g, k, lx, sy, { size: 7, color: CO.faint });
        text(g, v, lx + colW - 2, sy, { align: 'right', size: 7, color: c });
        sy += rowPitch;
      }
      text(g, 'EQUIPPED', lx, sy, { size: 7, color: CO.gold }); sy += rowPitch;
      for (const slot of ['weapon', 'armor', 'trinket']) {
        const id = p.equip[slot];
        icon(g, id ? ITEMS[id].icon : 'ring', lx, sy - 2, 0.85);
        text(g, id ? ITEMS[id].name : '(none)', lx + 13, sy,
             { size: 7, color: id ? CO.ink : CO.faint });
        sy += rowPitch;
      }
    }

    // --- item list
    const ids = Object.keys(p.inv).filter(id => p.inv[id] > 0);
    G.invSel = clamp(G.invSel, 0, Math.max(0, ids.length - 1));
    text(g, narrow ? 'PACK' : 'PACK', rx0, y + 22, { size: 7, color: CO.gold });
    const listY = y + 32, rowH = Math.max(15, lh + 5);
    const maxRows = Math.max(1, Math.floor((descY - 4 - listY) / rowH));
    const start = clamp(G.invSel - maxRows + 2, 0, Math.max(0, ids.length - maxRows));

    if (!ids.length) text(g, '(empty)', rx0, listY + 4, { size: 7, color: CO.faint });

    ids.slice(start, start + maxRows).forEach((id, i) => {
      const it = ITEMS[id];
      const idx = start + i;
      const ry = listY + i * rowH;
      const equipped = p.equip[it.slot] === id;
      const tag = p.inv[id] > 1 ? 'x' + p.inv[id] : equipped ? 'E' : '';
      const act = row(g, rx0 - 2, ry, colW + 4, rowH - 1, idx === G.invSel, (bx, by) => {
        icon(g, it.icon, bx + 3, by + 1, 0.9);
        const room = colW - 20 - (tag ? textW(g, tag, 7) + 3 : 0);
        text(g, fit(g, it.name, room, 7), bx + 16, by + 2,
             { size: 7, color: equipped ? CO.goldHi : CO.ink });
        if (tag) text(g, tag, bx + colW - 2, by + 2,
                      { align: 'right', size: 7, color: p.inv[id] > 1 ? CO.dim : CO.gold });
      });
      if (act) { G.invSel = idx; G.useSelected(); }
    });

    // description of the selection
    const selId = ids[G.invSel];
    if (selId && descLines > 0) {
      R(g, x + 6, descY - 3, w - 12, 1, CO.panelHi);
      const lines = wrap(g, ITEMS[selId].desc, w - 16, 7);
      text(g, lines[0] + (descLines === 1 && lines[1] ? '…' : ''), x + 8, descY,
           { size: 7, color: CO.dim });
      if (descLines > 1 && lines[1]) text(g, lines[1], x + 8, descY + lh, { size: 7, color: CO.dim });
    }

    text(g, Input.touchMode ? 'tap an item to use / equip · BAG to close'
                            : '↑↓ select · E use/equip · I close',
         x + w / 2, hintY, { align: 'center', size: 7, color: CO.faint });
  }

  // ------------------------------------------------------------- menus

  function drawMenu(g, G, bw, bh) {
    const items = G.menuItems;
    const w = Math.min(140, bw - 30);
    // the buffer is small when the view is zoomed in — shrink rows to fit
    const rowH = clamp(Math.floor((bh - 34) / items.length), 11, 17);
    const h = items.length * rowH + 30;
    const x = (bw - w) / 2, y = (bh - h) / 2;
    R(g, 0, 0, bw, bh, 'rgba(6,4,10,0.78)');
    panel(g, x, y, w, h, { accent: 'rgba(217,165,32,0.3)' });
    text(g, 'PAUSED', x + w / 2, y + 7, { align: 'center', size: 9, color: CO.goldHi });
    R(g, x + 8, y + 20, w - 16, 1, CO.panelHi);
    items.forEach((it, i) => {
      const ry = y + 24 + i * rowH;
      if (row(g, x + 6, ry, w - 12, rowH - 2, i === G.menuSel, (rx, ryy) => {
        text(g, it.label(G), rx + w / 2 - 6, ryy + 3, { align: 'center', size: 8, color: CO.ink });
      })) { G.menuSel = i; it.act(G); }
    });
  }

  function vignette(g, bw, bh, strength) {
    const grd = g.createRadialGradient(bw / 2, bh / 2, Math.min(bw, bh) * 0.2,
                                       bw / 2, bh / 2, Math.max(bw, bh) * 0.72);
    grd.addColorStop(0, 'rgba(0,0,0,0)');
    grd.addColorStop(1, 'rgba(0,0,0,' + strength + ')');
    g.fillStyle = grd;
    g.fillRect(0, 0, bw, bh);
  }

  // ------------------------------------------------------- title wordmark
  /* HOLLOWBROOK on the title screen deliberately breaks from the crisp,
     hard-edged font used everywhere else. This game used to draw ALL of its
     text with the browser's own fillText, straight onto the small buffer
     that then got integer-scaled to fill the window — and a real font,
     antialiased at a handful of pixels and then blown up blocky, produces a
     soft, slightly bleeding halo around every stroke that no amount of
     careful pixel art quite reproduces on purpose. That is the look this
     rebuilds, on purpose, only for this one line: draw with fillText onto a
     small offscreen canvas, then blit it up with nearest-neighbour scaling
     (the visible ctx already has imageSmoothingEnabled off). The shadow,
     outline and fill below are the exact three passes the very first
     version of text() did.

     Cached after the first draw — the bitmap doesn't change frame to frame,
     only the size it's blown up to does. */
  let wordmarkCache = null;

  function buildWordmark(str, size) {
    const probe = mkCanvas(1, 1);
    probe.font = 'bold ' + size + 'px ui-monospace, "DejaVu Sans Mono", monospace';
    const tw = Math.ceil(probe.measureText(str).width);
    const pad = 3;
    const w = tw + pad * 2 + 2, h = Math.ceil(size * 1.3) + pad * 2;

    const g = mkCanvas(w, h);
    g.font = probe.font;
    g.textBaseline = 'top';
    g.textAlign = 'left';
    const x = pad, y = pad;
    g.fillStyle = 'rgba(0,0,0,0.85)';
    g.fillText(str, x + 1, y + 1);
    g.fillStyle = '#2a1c08';
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) g.fillText(str, x + dx, y + dy);
    g.fillStyle = CO.goldHi;
    g.fillText(str, x, y);

    return { c: g.canvas, w, h };
  }

  function getWordmark() {
    // Rendered small on purpose — the whole effect is what a real font
    // looks like once there isn't much of it to work with.
    return wordmarkCache || (wordmarkCache = buildWordmark('HOLLOWBROOK', 15));
  }

  /** Draw the cached wordmark centred at `cx`, top edge at `topY`, scaled to
      `targetW`. Returns the rendered height, for laying out what follows. */
  function drawWordmark(g, cx, topY, targetW) {
    const wm = getWordmark();
    const s = targetW / wm.w;
    const dw = wm.w * s, dh = wm.h * s;
    g.drawImage(wm.c, Math.round(cx - dw / 2), Math.round(topY), dw, dh);
    return dh;
  }

  function drawTitle(g, G, bw, bh) {
    // backdrop
    const grd = g.createLinearGradient(0, 0, 0, bh);
    grd.addColorStop(0, '#120d1e');
    grd.addColorStop(0.55, '#1b1428');
    grd.addColorStop(1, '#0b0812');
    g.fillStyle = grd; g.fillRect(0, 0, bw, bh);

    // distant treeline silhouette
    const rng = RNG(7);
    for (let layer = 0; layer < 2; layer++) {
      const base = bh * (0.62 + layer * 0.12);
      g.fillStyle = layer === 0 ? '#151024' : '#0e0a18';
      for (let x = -20; x < bw + 20; x += 9) {
        const hgt = 14 + rng.float() * 26 + layer * 8;
        g.fillRect(x, base - hgt, 10, hgt + 40);
        // crude conifer tops
        for (let i = 0; i < 3; i++) g.fillRect(x + 1 + i, base - hgt - (3 - i) * 3, 8 - i * 2, 4);
      }
    }
    // moon
    ELL(g, bw - 40, 26, 11, 11, '#2a2440');
    ELL(g, bw - 40, 26, 10, 10, '#d8d2ea');
    ELL(g, bw - 36, 23, 7, 7, '#1b1428');

    const logoTop = bh * 0.14;
    const targetW = clamp(bw * 0.66, 130, 300);
    const logoH = drawWordmark(g, bw / 2, logoTop, targetW);

    const subY = logoTop + logoH + 4;
    text(g, 'C H A P T E R   I', bw / 2, subY, { align: 'center', size: 8, color: CO.dim });
    text(g, 'The Blight of Hollowbrook', bw / 2, subY + 12, { align: 'center', size: 8, color: CO.faint });

    // Short buffers are the common case on a wide monitor, so the rows shrink
    // and then slide up rather than running into the hint line at the bottom.
    const items = G.titleItems;
    const w = Math.min(130, bw - 40);
    const rowH = clamp(Math.floor((bh * 0.40 - 14) / items.length), 12, 16);
    const hintY = bh - 12;
    const x = (bw - w) / 2;
    const y = Math.max(subY + 24, Math.min(bh * 0.56, hintY - 6 - items.length * rowH));
    items.forEach((it, i) => {
      const ry = y + i * rowH;
      if (row(g, x, ry, w, rowH - 2, i === G.titleSel, (rx, ryy) => {
        text(g, it.label(G), rx + w / 2, ryy + 3, { align: 'center', size: 9,
             color: it.disabled && it.disabled(G) ? CO.faint : CO.ink });
      })) { G.titleSel = i; if (!(it.disabled && it.disabled(G))) it.act(G); }
    });

    text(g, Input.touchMode ? 'tap to choose' : 'arrows / mouse · E or SPACE to choose',
         bw / 2, hintY, { align: 'center', size: 7, color: CO.faint });
    vignette(g, bw, bh, 0.5);
  }

  function drawGameOver(g, G, bw, bh) {
    R(g, 0, 0, bw, bh, 'rgba(40,4,8,' + clamp(G.deathFade, 0, 0.72) + ')');
    if (G.deathFade < 0.5) return;
    const titleY = bh * 0.26, subY = titleY + 20;
    text(g, 'YOU HAVE FALLEN', bw / 2, titleY,
         { align: 'center', size: Math.min(16, bw / 14), color: '#ff8a80', outline: '#2a0608' });
    text(g, 'Hollowbrook waits. It has waited before.', bw / 2, subY,
         { align: 'center', size: 8, color: CO.dim });
    // as on the title screen, the rows shrink and slide rather than collide
    const items = G.deadItems;
    const w = Math.min(150, bw - 40);
    const rowH = clamp(Math.floor((bh - subY - 22) / items.length), 12, 17);
    const x = (bw - w) / 2;
    const y = Math.max(subY + 14, bh - 8 - items.length * rowH);
    items.forEach((it, i) => {
      const ry = y + i * rowH;
      const off = it.disabled && it.disabled(G);
      if (row(g, x, ry, w, rowH - 2, i === G.deadSel, (rx, ryy) => {
        text(g, it.label(G), rx + w / 2, ryy + 3, { align: 'center', size: 8, color: off ? CO.faint : CO.ink });
      })) { G.deadSel = i; if (!off) it.act(G); else Sound.play('denied'); }
    });
  }

  function drawChapterEnd(g, G, bw, bh) {
    R(g, 0, 0, bw, bh, 'rgba(6,5,12,' + clamp(G.endFade, 0, 0.94) + ')');
    if (G.endFade < 0.3) return;
    const lines = Quest.OUTRO;
    const shown = clamp(Math.floor(G.endT / 2.6), 0, lines.length);
    let y = bh * 0.16;
    for (let i = 0; i < shown; i++) {
      const isLast = i === lines.length - 1;
      const wrapped = wrap(g, lines[i], bw - 40, isLast ? 12 : 8);
      const alpha = clamp((G.endT - i * 2.6) / 0.9, 0, 1);
      g.globalAlpha = alpha;
      wrapped.forEach(l => {
        text(g, l, bw / 2, y, { align: 'center', size: isLast ? 12 : 8,
             color: isLast ? CO.goldHi : CO.ink });
        y += isLast ? 16 : 11;
      });
      g.globalAlpha = 1;
      y += 6;
    }
    if (shown >= lines.length && G.endT > lines.length * 2.6 + 1) {
      const items = G.endItems;
      const w = Math.min(160, bw - 40), rowH = 17;
      const x = (bw - w) / 2;
      const by = Math.min(y + 8, bh - items.length * rowH - 14);
      items.forEach((it, i) => {
        const ry = by + i * rowH;
        if (row(g, x, ry, w, rowH - 2, i === G.endSel, (rx, ryy) => {
          text(g, it.label(G), rx + w / 2, ryy + 3, { align: 'center', size: 8, color: CO.ink });
        })) { G.endSel = i; it.act(G); }
      });
    }
  }

  function drawIntro(g, G, bw, bh) {
    R(g, 0, 0, bw, bh, '#08060e');
    const lines = Quest.INTRO;
    const shown = clamp(Math.floor(G.introT / 2.2) + 1, 0, lines.length);
    let y = bh * 0.24;
    for (let i = 0; i < shown; i++) {
      const alpha = clamp((G.introT - i * 2.2) / 0.8, 0, 1);
      g.globalAlpha = alpha;
      wrap(g, lines[i], bw - 44, 8).forEach(l => {
        text(g, l, bw / 2, y, { align: 'center', size: 8, color: i === 0 ? CO.goldHi : CO.ink });
        y += 11;
      });
      g.globalAlpha = 1;
      y += 7;
    }
    text(g, Input.touchMode ? 'tap to continue' : 'press E / SPACE to continue',
         bw / 2, bh - 18, { align: 'center', size: 7, color: CO.faint });
    vignette(g, bw, bh, 0.55);
  }

  return {
    CO, beginFrame, setScale, text, textW, lineH, wrap, fit, panel, bar, icon, row, tapped, hovered, vignette,
    drawHUD, drawDialogue, drawShop, drawInventory, drawMenu, drawTitle,
    drawGameOver, drawChapterEnd, drawIntro
  };
})();
