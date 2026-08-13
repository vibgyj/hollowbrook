/* input.js — unified keyboard / mouse / multitouch input.
   Touch controls are laid out in buffer (low-res) coordinates so UI can draw
   them with the rest of the HUD. */
'use strict';

const Input = (() => {
  const keys = new Set();
  const pressedNow = new Set();      // cleared at the end of every frame
  const releasedNow = new Set();
  const held = new Set();

  const move = { x: 0, y: 0 };
  const pointer = { x: 0, y: 0, down: false, worldX: 0, worldY: 0 };

  let touchMode = false;             // becomes true after the first touch
  let view = { scale: 1, bw: 320, bh: 180, iw: 320, ih: 180, uiPx: 1, uiPerWorld: 2, ox: 0, oy: 0 };

  const KEYMAP = {
    KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
    KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
    Space: 'attack', KeyJ: 'attack',
    KeyK: 'spell', KeyQ: 'spell',
    KeyE: 'interact', KeyF: 'interact', Enter: 'interact',
    KeyH: 'potion', Digit1: 'potion',
    KeyI: 'inventory', Tab: 'inventory',
    Escape: 'menu', KeyP: 'menu',
    KeyM: 'sound'
  };

  /* Virtual buttons, positioned each frame relative to the buffer. Radius and
     offsets are quoted in WORLD units and converted in layout(): a thumb needs
     the same patch of glass whatever size the rest of the interface is drawn
     at, so these must not shrink with the HUD. `r`/`x`/`y` are the converted
     interface-pixel values everything else reads. */
  const buttons = [
    { name: 'attack',   icon: 'sword',   rw: 21, dx: -30, dy: -34, r: 21, x: 0, y: 0 },
    { name: 'spell',    icon: 'star',    rw: 15, dx: -70, dy: -46, r: 15, x: 0, y: 0 },
    { name: 'potion',   icon: 'potionR', rw: 15, dx: -74, dy: -12, r: 15, x: 0, y: 0 },
    { name: 'interact', icon: 'scroll',  rw: 15, dx: -26, dy: -76, r: 15, x: 0, y: 0 }
  ];

  const JOY_R = 30;   // world units
  const joy = { active: false, cx: 0, cy: 0, x: 0, y: 0, dx: 0, dy: 0, id: null, radius: 60 };
  const touches = new Map();   // identifier -> {role, button}

  function press(action) {
    if (!held.has(action)) pressedNow.add(action);
    held.add(action);
  }
  function release(action) {
    if (held.has(action)) releasedNow.add(action);
    held.delete(action);
  }

  function layout(bw, bh, k) {
    for (const b of buttons) {
      b.x = (b.dx < 0 ? bw : 0) + b.dx * k;
      b.y = (b.dy < 0 ? bh : 0) + b.dy * k;
      b.r = b.rw * k;
    }
    joy.radius = JOY_R * k;
  }

  /* Pointers are reported in interface pixels, the space the interface is laid
     out in. The canvas fills the window at native resolution, so this is just
     the screen position divided by the size of an interface pixel. */
  function toBuffer(clientX, clientY) {
    const k = view.uiPx;
    return { x: clientX / k, y: clientY / k };
  }

  function hitButton(x, y) {
    for (const b of buttons) {
      const pad = 6;   // generous touch target
      if (dist2(x, y, b.x, b.y) <= (b.r + pad) * (b.r + pad)) return b;
    }
    return null;
  }

  function init(canvas) {
    // --- keyboard
    addEventListener('keydown', e => {
      const a = KEYMAP[e.code];
      if (a) { e.preventDefault(); if (!keys.has(e.code)) press(a); keys.add(e.code); }
      if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
      Sound.unlock();
    }, { passive: false });

    addEventListener('keyup', e => {
      const a = KEYMAP[e.code];
      if (a) {
        keys.delete(e.code);
        // a direction may be bound to two physical keys; only release when both are up
        const stillDown = Object.keys(KEYMAP).some(k => KEYMAP[k] === a && keys.has(k));
        if (!stillDown) release(a);
      }
    });

    addEventListener('blur', () => { keys.clear(); held.clear(); joy.active = false; touches.clear(); });

    // --- mouse
    canvas.addEventListener('mousedown', e => {
      Sound.unlock();
      const p = toBuffer(e.clientX, e.clientY);
      pointer.x = p.x; pointer.y = p.y; pointer.down = true;
      if (e.button === 2) press('spell'); else press('attack');
      press('click');
      e.preventDefault();
    });
    canvas.addEventListener('mousemove', e => {
      const p = toBuffer(e.clientX, e.clientY);
      pointer.x = p.x; pointer.y = p.y;
    });
    addEventListener('mouseup', e => {
      pointer.down = false;
      if (e.button === 2) release('spell'); else release('attack');
      release('click');
    });
    canvas.addEventListener('contextmenu', e => e.preventDefault());

    // --- touch
    const onStart = e => {
      Sound.unlock();
      touchMode = true;
      for (const t of e.changedTouches) {
        const p = toBuffer(t.clientX, t.clientY);
        const b = hitButton(p.x, p.y);
        if (b) {
          touches.set(t.identifier, { role: 'button', button: b });
          press(b.name);
        } else if (p.x < view.iw * 0.52 && !joy.active) {
          joy.active = true; joy.id = t.identifier;
          joy.cx = p.x; joy.cy = p.y; joy.x = p.x; joy.y = p.y; joy.dx = 0; joy.dy = 0;
          touches.set(t.identifier, { role: 'joy' });
        } else {
          touches.set(t.identifier, { role: 'tap' });
          press('click');
        }
        pointer.x = p.x; pointer.y = p.y; pointer.down = true;
      }
      e.preventDefault();
    };

    const onMove = e => {
      for (const t of e.changedTouches) {
        const rec = touches.get(t.identifier);
        if (!rec) continue;
        const p = toBuffer(t.clientX, t.clientY);
        if (rec.role === 'joy') {
          joy.x = p.x; joy.y = p.y;
          let dx = p.x - joy.cx, dy = p.y - joy.cy;
          const d = Math.hypot(dx, dy);
          if (d > joy.radius) {
            // drag the stick origin along so the thumb never runs out of travel
            joy.cx += dx * (1 - joy.radius / d);
            joy.cy += dy * (1 - joy.radius / d);
            dx = p.x - joy.cx; dy = p.y - joy.cy;
          }
          joy.dx = dx / joy.radius; joy.dy = dy / joy.radius;
        } else if (rec.role === 'button') {
          // sliding off a button releases it
          const b = hitButton(p.x, p.y);
          if (b !== rec.button) { release(rec.button.name); rec.role = 'tap'; }
        }
        pointer.x = p.x; pointer.y = p.y;
      }
      e.preventDefault();
    };

    const onEnd = e => {
      for (const t of e.changedTouches) {
        const rec = touches.get(t.identifier);
        if (!rec) continue;
        if (rec.role === 'joy') { joy.active = false; joy.dx = joy.dy = 0; joy.id = null; }
        else if (rec.role === 'button') release(rec.button.name);
        else release('click');
        touches.delete(t.identifier);
      }
      if (touches.size === 0) pointer.down = false;
      e.preventDefault();
    };

    canvas.addEventListener('touchstart', onStart, { passive: false });
    canvas.addEventListener('touchmove', onMove, { passive: false });
    canvas.addEventListener('touchend', onEnd, { passive: false });
    canvas.addEventListener('touchcancel', onEnd, { passive: false });
  }

  /** Recompute derived state. Call once per frame BEFORE game logic. */
  function update(v) {
    view = v;
    layout(v.iw, v.ih, v.uiPerWorld);

    let mx = 0, my = 0;
    if (held.has('left')) mx -= 1;
    if (held.has('right')) mx += 1;
    if (held.has('up')) my -= 1;
    if (held.has('down')) my += 1;

    if (joy.active && (Math.abs(joy.dx) > 0.18 || Math.abs(joy.dy) > 0.18)) {
      mx = joy.dx; my = joy.dy;
    }

    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; }
    move.x = mx; move.y = my;
  }

  /** Clear per-frame edge events. Call at the very end of the frame. */
  function endFrame() {
    pressedNow.clear();
    releasedNow.clear();
  }

  return {
    init, update, endFrame,
    move, pointer, buttons, joy,
    down: a => held.has(a),
    justPressed: a => pressedNow.has(a),
    justReleased: a => releasedNow.has(a),
    /** Any of the "accept" inputs — used by menus and dialogue. */
    confirm: () => pressedNow.has('interact') || pressedNow.has('attack') || pressedNow.has('click'),
    get touchMode() { return touchMode; },
    set touchMode(v) { touchMode = v; }
  };
})();
