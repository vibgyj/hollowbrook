/* game.js — bootstrap, main loop, rendering and the game state machine. */
'use strict';

const Game = (() => {

  const SAVE_KEY = 'hollowbrook_save_v1';
  const OPT_KEY = 'hollowbrook_opts_v1';

  /* How much world fits on screen, in *world units*. The renderer draws into
     a buffer of art pixels (RES per world unit) that is then integer-scaled to
     fill the window, so "zoom" is just a smaller buffer. These two numbers are
     the framing; RES only decides how many pixels that framing is made of. */
  const VIEW_MIN_W = 200, VIEW_MIN_H = 125;

  /* `canvas` is the visible one and runs at native resolution; `wg` is an
     offscreen buffer at art-pixel density that the world is rasterised into
     and then blitted up by a whole number. Keeping them apart is what lets the
     interface — and in particular the font — use a finer pixel than the world
     does while staying the same size on screen. */
  let canvas, ctx, wg, light;

  /* Four measurements of the same viewport: bw/bh in art pixels, uw/uh in
     world units, iw/ih in interface pixels, and the canvas itself in screen
     pixels. `uiPx` is screen pixels per interface pixel; `uiPerWorld` converts
     a world distance into interface pixels — touch targets are quoted that way
     so a thumb button keeps its physical size whatever else changes. */
  const view = { scale: 3, bw: 320, bh: 180, uw: 160, uh: 90,
                 iw: 320, ih: 180, uiScale: 1, uiPx: 3, uiPerWorld: RES,
                 ox: 0, oy: 0 };
  const scratch = mkCanvas(192, 192);

  // Screen shake presets, cycled from the pause menu.
  const SHAKE_MODES = [
    { label: 'Off', mul: 0 },
    { label: 'Reduced', mul: 0.5 },
    { label: 'Full', mul: 1 }
  ];

  // -------------------------------------------------------------- state

  const G = {
    state: 'title',
    time: 0,
    player: null,
    map: null,
    mapId: 'village',
    enemies: [], npcs: [], projectiles: [], pickups: [], effects: [], floats: [],
    toasts: [], banners: [],
    cam: { x: 0, y: 0 },
    shakeMag: 0, shakeT: 0, shakeDur: 0,
    noiseX: 0, noiseY: 0, noiseR: 0, noiseT: 0,
    opts: { shake: 1 },
    quest: { stage: 0, flags: {} },
    areaState: {},
    mapReturn: {},
    dialogue: null,
    shop: null,
    bossBar: null,
    invSel: 0, menuSel: 0, titleSel: 0, deadSel: 0, endSel: 0,
    deathFade: 0, endFade: 0, endT: 0, introT: 0,
    fade: { a: 0, dir: 0, then: null },
    prompt: null,
    hasSave: false
  };

  // ------------------------------------------------------- presentation

  G.effect = function (name, x, y, o) {
    o = o || {};
    const frames = Art.fx[name];
    if (!frames || !frames.length) return;
    G.effects.push({
      frames, x, y, t: 0, fps: o.fps || 16, scale: o.scale || 1,
      rot: o.rot || 0, follow: o.follow || null,
      ox: o.follow ? x - o.follow.x : 0, oy: o.follow ? y - o.follow.y : 0
    });
  };

  G.float = function (text, x, y, color, scale) {
    G.floats.push({ text, x, y, vy: -26, life: 0.9, color: color || '#fff', scale: scale || 1 });
  };

  G.toast = function (text, color) {
    G.toasts.unshift({ text, life: 3, color });
    if (G.toasts.length > 3) G.toasts.length = 3;
  };

  G.banner = function (text) {
    G.banners.push({ text, life: 4.2, max: 4.2 });
  };

  /**
   * Screen shake as a single decaying impulse rather than a constant offset.
   * The old version held full amplitude for the whole duration and re-armed on
   * every landed hit, which during a boss fight reads as the scene vibrating
   * without pause. Now a knock only replaces the current one if it is stronger
   * than what is left of it, and the amplitude eases to nothing.
   */
  G.shake = function (mag, dur) {
    const mul = SHAKE_MODES[G.opts.shake].mul;
    if (mul <= 0) return;
    mag = Math.min(mag * mul, 6);
    const remaining = G.shakeDur > 0 ? G.shakeMag * (G.shakeT / G.shakeDur) : 0;
    if (mag <= remaining) return;
    G.shakeMag = mag;
    G.shakeDur = dur;
    G.shakeT = dur;
  };

  /** Current shake offset: smooth wobble, not per-frame white noise. */
  function shakeOffset() {
    if (G.shakeT <= 0 || G.shakeDur <= 0) return null;
    const k = G.shakeT / G.shakeDur;
    const amp = G.shakeMag * k * k;
    if (amp < 0.35) return null;
    const t = G.time * 38;
    return {
      x: (Math.sin(t) + Math.sin(t * 2.3 + 1.7) * 0.5) * amp * 0.6,
      y: (Math.sin(t * 1.7 + 0.4) + Math.sin(t * 3.1 + 2.9) * 0.5) * amp * 0.6
    };
  }

  /** Something loud happened here — enemies within `r` may notice it. */
  G.makeNoise = function (x, y, r) {
    G.noiseX = x; G.noiseY = y; G.noiseR = r; G.noiseT = 0.4;
  };

  G.setOpt = function (key, value) {
    G.opts[key] = value;
    Store.set(OPT_KEY, G.opts);
  };

  G.questAdvanced = function (label) {
    Sound.play('quest');
    G.banner('OBJECTIVE — ' + label);
  };

  G.mapHint = function () { /* reserved for future map markers */ };

  G.spawnProjectile = function (o) { G.projectiles.push(new Projectile(o)); };

  // ------------------------------------------------------------- combat

  G.onEnemyKilled = function (e) {
    G.player.kills++;
    G.player.addXp(e.def.xp, G);
    const [g0, g1] = e.def.gold;
    const amount = Math.round(g0 + Math.random() * (g1 - g0));
    const coins = clamp(Math.ceil(amount / 12), 1, 6);
    for (let i = 0; i < coins; i++) {
      G.pickups.push(new Pickup('gold', e.x, e.y, { amount: Math.ceil(amount / coins) }));
    }
    const dropRoll = Math.random();
    if (dropRoll < (e.elite ? 0.75 : 0.13)) G.dropItem('potion_hp', e.x + 6, e.y);
    else if (dropRoll < (e.elite ? 0.95 : 0.19)) G.dropItem('potion_mp', e.x + 6, e.y);
    if (G.bossBar === e) { G.bossBar = null; Sound.setMusic(G.map.music); }
    Quest.onEnemyKilled(e, G);
  };

  G.onBossWake = function (e) {
    G.bossBar = e;
    G.banner(e.name.toUpperCase());
    Sound.setMusic('boss');
    G.shake(3, 0.7);
  };

  G.onPlayerDeath = function () {
    G.state = 'dead';
    G.deathFade = 0;
    G.deadSel = 0;
    Sound.setMusic('none');
  };

  G.dropItem = function (id, x, y) {
    G.pickups.push(new Pickup('item', x, y, { id }));
  };

  G.collect = function (pk) {
    if (pk.kind === 'gold') {
      G.player.gold += pk.data.amount;
      Sound.play('coin');
      G.float('+' + pk.data.amount, pk.x, pk.y - 14, '#f3d060', 0.9);
    } else {
      const it = ITEMS[pk.data.id];
      G.player.give(pk.data.id, 1);
      Sound.play('pickup');
      G.toast('Found: ' + it.name, '#f3d060');
      G.effect('magic', pk.x, pk.y - 6, { fps: 20, scale: 0.8 });
      Quest.onPickup(pk.data.id, G);
      // auto-equip a straight upgrade so the player feels the reward immediately
      if ((it.slot === 'weapon' || it.slot === 'armor')) {
        const cur = ITEMS[G.player.equip[it.slot]];
        if (!cur || it.tier > cur.tier) {
          G.player.equip[it.slot] = pk.data.id;
          G.toast('Equipped ' + it.name);
        }
      } else if (it.slot === 'trinket' && !G.player.equip.trinket) {
        G.player.equip.trinket = pk.data.id;
        G.toast('Equipped ' + it.name);
      }
    }
  };

  G.smashProp = function (p) {
    p.broken = true;
    Sound.play('chest');
    G.effect('dust', p.x, p.y - 8, { fps: 18, scale: 1.2 });
    if (Math.random() < 0.55) {
      const amount = 3 + Math.floor(Math.random() * 12);
      G.pickups.push(new Pickup('gold', p.x, p.y - 4, { amount }));
    } else if (Math.random() < 0.16) {
      G.dropItem('potion_hp', p.x, p.y - 4);
    }
  };

  // --------------------------------------------------------------- loot

  const CHEST_LOOT = {
    crypt_key: [['gold', 70], ['potion_hp', 2], ['potion_mp', 1]],
    c1a:       [['gold', 45], ['potion_hp', 2]],
    c1b:       [['gold', 60], ['potion_mp', 2]],
    c2a:       [['gold', 80], ['item', 'ring_focus'], ['potion_hp', 1]],
    c2b:       [['gold', 160], ['item', 'armor_2'], ['potion_hp', 2], ['potion_mp', 2]]
  };

  G.openChest = function (ch) {
    if (ch.opened) return;
    ch.opened = true;
    Sound.play('chest');
    G.effect('magic', ch.x, ch.y - 12, { fps: 16, scale: 1.3 });
    const table = CHEST_LOOT[ch.id] || [['gold', 40]];
    for (const [kind, val] of table) {
      if (kind === 'gold') {
        const coins = clamp(Math.ceil(val / 20), 1, 5);
        for (let i = 0; i < coins; i++)
          G.pickups.push(new Pickup('gold', ch.x, ch.y - 6, { amount: Math.ceil(val / coins) }));
      } else if (kind === 'item') {
        G.dropItem(val, ch.x, ch.y - 6);
      } else {
        for (let i = 0; i < val; i++) G.dropItem(kind, ch.x, ch.y - 6);
      }
    }
    G.areaState[G.mapId].chests[ch.id] = true;
  };

  // ------------------------------------------------------------- areas

  function snapshotArea() {
    if (!G.map) return;
    const st = G.areaState[G.mapId] || (G.areaState[G.mapId] = { chests: {}, enemies: null });
    st.enemies = G.enemies.filter(e => !e.dead && !e.fromBoss).map(e => ({
      type: e.type, x: Math.round(e.x), y: Math.round(e.y),
      hp: Math.round(e.hp), boss: e.bossTag, elite: e.elite
    }));
  }

  function loadMap(id, spawn) {
    snapshotArea();
    if (G.map) G.mapReturn[G.mapId] = { x: G.player.x, y: G.player.y };

    G.mapId = id;
    G.map = World.get(id);
    const st = G.areaState[id] || (G.areaState[id] = { chests: {}, enemies: null });

    // enemies — re-seat each one on ground its body actually fits, so nothing
    // arrives wedged inside a tree, a pillar or a wall it was knocked into
    G.enemies.length = 0;
    const list = st.enemies || G.map.enemies;
    for (const d of list) {
      const e = new Enemy(d.type, d.x, d.y, d);
      const spot = G.map.nearestFreeFor(d.x, d.y, e.r + 1, 12);
      e.x = spot.x; e.y = spot.y;
      e.homeX = spot.x; e.homeY = spot.y;
      if (d.hp != null) e.hp = Math.min(e.maxHp, d.hp);
      G.enemies.push(e);
    }

    // npcs
    G.npcs = G.map.npcs.map(d => new NPC(d));

    // chests: restore opened flags
    for (const ch of G.map.chests) ch.opened = !!st.chests[ch.id];

    G.projectiles.length = 0;
    G.pickups.length = 0;
    G.effects.length = 0;
    G.floats.length = 0;
    G.bossBar = null;

    const sp = spawn || G.map.spawn;
    const free = G.map.nearestFreeFor(sp.x, sp.y, G.player.r, 10);
    G.player.x = free.x; G.player.y = free.y;
    G.player.kx = G.player.ky = 0;
    G.cam.x = clamp(G.player.x - view.uw / 2, 0, Math.max(0, G.map.pw - view.uw));
    G.cam.y = clamp(G.player.y - view.uh / 2, 0, Math.max(0, G.map.ph - view.uh));

    armPortals();
    Sound.setMusic(G.map.music);
    Quest.onEnterMap(id, G);
  }

  /** Fade out, run `fn`, fade back in. */
  function transition(fn) {
    if (G.fade.dir) return;
    G.fade.dir = 1;
    G.fade.then = fn;
    Sound.play('door');
  }

  // -------------------------------------------------------- interaction

  function findInteractable() {
    const p = G.player;
    let best = null, bestD = 1e9;
    const consider = (obj, kind, range, ox, oy) => {
      const d = dist(p.x, p.y, obj.x + (ox || 0), obj.y + (oy || 0));
      if (d < range && d < bestD) { bestD = d; best = { obj, kind }; }
    };
    for (const n of G.npcs) consider(n, 'npc', 30);
    for (const ch of G.map.chests) if (!ch.opened) consider(ch, 'chest', 26, 0, -6);
    for (const pr of G.map.props) if (pr.sign) consider(pr, 'sign', 26, 0, -10);
    for (const po of G.map.portals) {
      consider({ x: po.x + po.w / 2, y: po.y + po.h / 2, ref: po }, 'portal', 30);
    }
    return best;
  }

  function interact() {
    const hit = findInteractable();
    if (!hit) return false;
    if (hit.kind === 'npc') {
      const n = hit.obj;
      n.talk = 3;
      const d = Quest.dialogueFor(n, G);
      G.dialogue = { lines: d.lines, page: 0, speaker: d.speaker, sprite: d.sprite, then: d.then };
      G.state = 'dialogue';
      Sound.play('ui');
      return true;
    }
    if (hit.kind === 'chest') { G.openChest(hit.obj); return true; }
    if (hit.kind === 'sign') {
      const lines = Quest.SIGNS[hit.obj.sign] || ['The paint has flaked away.'];
      G.dialogue = { lines, page: 0, speaker: 'Signpost', sprite: null };
      G.state = 'dialogue';
      Sound.play('ui');
      return true;
    }
    if (hit.kind === 'portal') { usePortal(hit.obj.ref); return true; }
    return false;
  }

  function usePortal(po) {
    if (po.requires === 'key' && !G.player.inv.key_barrow) {
      G.toast(po.lockedText || 'It is locked.', '#ff8a80');
      Sound.play('denied');
      po.cooldown = 1.2;
      return;
    }
    transition(() => {
      // tx < 0 means "put me back where I left"; 0/absent means the map default
      let spawn = null;
      if (po.tx < 0) spawn = G.mapReturn[po.to] || null;
      else if (po.tx) spawn = { x: po.tx, y: po.ty };
      loadMap(po.to, spawn);
    });
  }

  /**
   * A portal only auto-fires once the player has stepped clear of it. Without
   * this, arriving on the far side of a two-way link (stairs, especially)
   * would immediately send you back and bounce between floors forever.
   */
  function armPortals() {
    const p = G.player;
    for (const po of G.map.portals) {
      po.armed = !aabb(p.x - 6, p.y - 6, 12, 12, po.x, po.y, po.w, po.h);
      po.warned = 0;
    }
  }

  function checkPortals(dt) {
    const p = G.player;
    for (const po of G.map.portals) {
      const over = aabb(p.x - 4, p.y - 4, 8, 8, po.x, po.y, po.w, po.h);
      if (!over) {
        po.armed = true;
        if (po.warned > 0) po.warned -= dt;
        continue;
      }
      if (!po.armed) continue;

      // stairs-up exits only fire while the player is actually climbing
      // (moving north) through them; brushing the band sideways, being
      // knocked into it, or wandering in from a side corridor no longer
      // ejects the player a level up by accident.
      if (po.ascendOnly && G.player.facingY > -0.3) continue;

      if (po.requires === 'key' && !G.player.inv.key_barrow) {
        if (!po.warned) {
          po.warned = 1.5;
          G.toast(po.lockedText || 'It is locked.', '#ff8a80');
          Sound.play('denied');
        }
        // nudge the player back out of the trigger
        const cx = po.x + po.w / 2, cy = po.y + po.h / 2;
        const a = Math.atan2(p.y - cy, p.x - cx);
        moveBody(p, Math.cos(a) * 90 * dt, Math.sin(a) * 90 * dt, G.map);
        continue;
      }
      usePortal(po);
      return;
    }
  }

  // ------------------------------------------------------------ menus

  G.uiAction = function (name) {
    if (name === 'inventory') {
      if (G.state === 'play') { G.state = 'inventory'; G.invSel = 0; Sound.play('ui'); }
      else if (G.state === 'inventory') { G.state = 'play'; Sound.play('uiBack'); }
    } else if (name === 'menu') {
      if (G.state === 'play') { G.state = 'menu'; G.menuSel = 0; Sound.play('ui'); }
      else if (G.state === 'menu') { G.state = 'play'; Sound.play('uiBack'); }
    }
  };

  G.advanceDialogue = function () {
    const d = G.dialogue;
    if (!d) return;
    if (d.page < d.lines.length - 1) { d.page++; Sound.play('ui'); return; }
    G.dialogue = null;
    G.state = 'play';
    Sound.play('uiBack');
    if (d.then) d.then(G);
  };

  G.openShop = function (id) {
    const s = SHOPS[id];
    G.shop = { id, title: s.title, stock: s.stock.slice(), sel: 0 };
    G.state = 'shop';
    Sound.play('ui');
  };
  G.closeShop = function () { G.shop = null; G.state = 'play'; Sound.play('uiBack'); };

  G.buy = function (id) {
    const it = ITEMS[id], p = G.player;
    const owned = p.inv[id] || 0;
    if (it.slot !== 'use' && (owned || p.equip[it.slot] === id)) {
      G.toast('You already own that.'); Sound.play('denied'); return;
    }
    if (p.gold < it.price) { G.toast('Not enough coin.', '#ff8a80'); Sound.play('denied'); return; }
    p.gold -= it.price;
    p.give(id, 1);
    Sound.play('coin');
    G.toast('Bought ' + it.name, '#f3d060');
    if (it.slot === 'weapon' || it.slot === 'armor') {
      const cur = ITEMS[p.equip[it.slot]];
      if (!cur || it.tier > cur.tier) { p.equip[it.slot] = id; G.toast('Equipped ' + it.name); }
    } else if (it.slot === 'trinket' && !p.equip.trinket) {
      p.equip.trinket = id; G.toast('Equipped ' + it.name);
    }
  };

  G.useSelected = function () {
    const p = G.player;
    const ids = Object.keys(p.inv).filter(i => p.inv[i] > 0);
    const id = ids[G.invSel];
    if (!id) return;
    const it = ITEMS[id];
    if (it.slot === 'use') { p.useItem(id, G); }
    else if (it.slot === 'quest') { G.toast(it.desc); Sound.play('ui'); }
    else {
      p.equip[it.slot] = p.equip[it.slot] === id ? (it.slot === 'trinket' ? null : p.equip[it.slot]) : id;
      Sound.play('ui');
      G.toast('Equipped ' + it.name);
    }
  };

  G.endChapter = function () {
    G.state = 'chapterEnd';
    G.endT = 0; G.endFade = 0; G.endSel = 0;
    Sound.setMusic('village');
    save();
  };

  // ---------------------------------------------------------- save/load

  function save() {
    snapshotArea();
    const p = G.player;
    const data = {
      v: 1, t: Date.now(),
      mapId: G.mapId, x: Math.round(p.x), y: Math.round(p.y),
      quest: G.quest,
      areaState: G.areaState,
      mapReturn: G.mapReturn,
      player: {
        level: p.level, xp: p.xp, xpNext: p.xpNext, hp: p.hp, mp: p.mp,
        gold: p.gold, inv: p.inv, equip: p.equip, kills: p.kills
      }
    };
    const ok = Store.set(SAVE_KEY, data);
    G.hasSave = ok || G.hasSave;
    G.toast(ok ? 'Game saved.' : 'Could not save (storage blocked).', ok ? '#7ee08a' : '#ff8a80');
    return ok;
  }

  function loadGame() {
    const data = Store.get(SAVE_KEY, null);
    if (!data || data.v !== 1) return false;
    World.reset();
    G.quest = data.quest || { stage: 0, flags: {} };
    G.areaState = data.areaState || {};
    G.mapReturn = data.mapReturn || {};
    G.player = new Player(0, 0);
    Object.assign(G.player, data.player);
    G.player.inv = Object.assign({}, data.player.inv);
    G.player.equip = Object.assign({ weapon: 'weapon_0', armor: 'armor_0', trinket: null }, data.player.equip);
    loadMap(data.mapId, { x: data.x, y: data.y });
    G.player.hp = clamp(data.player.hp, 1, G.player.get_maxHp());
    G.player.mp = clamp(data.player.mp, 0, G.player.get_maxMp());
    G.state = 'play';
    return true;
  }

  function newGame() {
    World.reset();
    G.quest = { stage: 0, flags: {} };
    G.areaState = {};
    G.mapReturn = {};
    G.player = new Player(0, 0);
    loadMap('village', null);
    G.state = 'intro';
    G.introT = 0;
  }

  function respawn() {
    const p = G.player;
    const lost = Math.floor(p.gold * 0.15);
    p.gold -= lost;
    p.dead = false;
    p.state = 'idle';
    p.hp = Math.round(p.get_maxHp() * 0.6);
    p.mp = Math.round(p.get_maxMp() * 0.5);
    p.invuln = 2;
    p.kx = p.ky = 0;
    // wipe the area's live enemies so the player isn't killed on arrival
    G.state = 'play';
    G.deathFade = 0;
    transition(() => {
      loadMap('village', null);
      if (lost > 0) G.toast('You lost ' + lost + ' crowns on the road home.', '#ff8a80');
    });
  }

  // --------------------------------------------------------- menu data

  G.titleItems = [
    { label: () => 'Continue', disabled: () => !G.hasSave, act: () => { if (loadGame()) Sound.play('ui'); } },
    { label: () => 'New Game', act: () => { Sound.play('ui'); newGame(); } },
    { label: () => 'Sound: ' + (Sound.enabled ? 'ON' : 'OFF'), act: () => { Sound.toggle(); Sound.play('ui'); } }
  ];

  G.menuItems = [
    { label: () => 'Resume', act: () => { G.state = 'play'; Sound.play('uiBack'); } },
    { label: () => 'Character & Pack', act: () => { G.state = 'inventory'; G.invSel = 0; Sound.play('ui'); } },
    { label: () => 'Save Game', act: () => { save(); Sound.play('ui'); } },
    { label: () => 'Sound: ' + (Sound.enabled ? 'ON' : 'OFF'), act: () => { Sound.toggle(); Sound.play('ui'); } },
    { label: () => 'Screen Shake: ' + SHAKE_MODES[G.opts.shake].label,
      act: () => {
        G.setOpt('shake', (G.opts.shake + 1) % SHAKE_MODES.length);
        G.shakeT = 0; G.shakeMag = 0; G.shakeDur = 0;
        Sound.play('ui');
        G.shake(3, 0.4);       // preview whatever was just chosen
      } },
    { label: () => 'Quit to Title', act: () => { snapshotArea(); G.state = 'title'; G.titleSel = 0; Sound.setMusic('none'); Sound.play('uiBack'); } }
  ];

  G.deadItems = [
    { label: () => 'Wake in Hollowbrook', act: () => respawn() },
    { label: () => 'Load Last Save', disabled: () => !G.hasSave, act: () => { if (loadGame()) Sound.play('ui'); } },
    { label: () => 'Quit to Title', act: () => { G.state = 'title'; G.titleSel = 0; Sound.setMusic('none'); } }
  ];

  G.endItems = [
    { label: () => 'Keep Playing', act: () => { G.state = 'play'; Sound.setMusic(G.map.music); } },
    { label: () => 'Quit to Title', act: () => { G.state = 'title'; G.titleSel = 0; Sound.setMusic('none'); } }
  ];

  /** Shared keyboard handling for the list-based screens. */
  function listNav(items, selKey) {
    if (Input.justPressed('up')) { G[selKey] = (G[selKey] - 1 + items.length) % items.length; Sound.play('ui'); }
    if (Input.justPressed('down')) { G[selKey] = (G[selKey] + 1) % items.length; Sound.play('ui'); }
    if (Input.justPressed('interact') || Input.justPressed('attack')) {
      const it = items[G[selKey]];
      if (it && !(it.disabled && it.disabled(G))) it.act(G);
      else Sound.play('denied');
    }
  }

  // ------------------------------------------------------------ update

  function update(dt) {
    G.time += dt;

    // screen fade drives area transitions
    if (G.fade.dir) {
      G.fade.a += dt * 3.2 * G.fade.dir;
      if (G.fade.dir > 0 && G.fade.a >= 1) {
        G.fade.a = 1; G.fade.dir = -1;
        if (G.fade.then) { G.fade.then(); G.fade.then = null; }
      } else if (G.fade.dir < 0 && G.fade.a <= 0) { G.fade.a = 0; G.fade.dir = 0; }
    }

    for (let i = G.toasts.length - 1; i >= 0; i--) {
      G.toasts[i].life -= dt;
      if (G.toasts[i].life <= 0) G.toasts.splice(i, 1);
    }
    for (let i = G.banners.length - 1; i >= 0; i--) {
      G.banners[i].life -= dt;
      if (G.banners[i].life <= 0) G.banners.splice(i, 1);
    }

    switch (G.state) {
      case 'title':
        listNav(G.titleItems, 'titleSel');
        return;

      case 'intro':
        G.introT += dt;
        if (Input.confirm()) {
          if (G.introT < Quest.INTRO.length * 2.2) G.introT = Quest.INTRO.length * 2.2;
          else { G.state = 'play'; Sound.startMusic(); Sound.setMusic('village'); }
        }
        return;

      case 'dead':
        G.deathFade = Math.min(1, G.deathFade + dt * 1.4);
        updateWorld(dt, true);
        if (G.deathFade >= 0.6) listNav(G.deadItems, 'deadSel');
        return;

      case 'chapterEnd':
        G.endT += dt;
        G.endFade = Math.min(1, G.endFade + dt * 0.8);
        if (G.endT > Quest.OUTRO.length * 2.6 + 1) listNav(G.endItems, 'endSel');
        else if (Input.confirm()) G.endT = Quest.OUTRO.length * 2.6 + 1.01;
        return;

      case 'dialogue':
        if (Input.justPressed('interact') || Input.justPressed('attack')) G.advanceDialogue();
        if (Input.justPressed('menu')) { G.dialogue = null; G.state = 'play'; }
        updateWorld(dt, true);
        return;

      case 'shop': {
        const n = G.shop.stock.length + 1;
        if (Input.justPressed('up')) { G.shop.sel = (G.shop.sel - 1 + n) % n; Sound.play('ui'); }
        if (Input.justPressed('down')) { G.shop.sel = (G.shop.sel + 1) % n; Sound.play('ui'); }
        if (Input.justPressed('interact') || Input.justPressed('attack')) {
          if (G.shop.sel >= G.shop.stock.length) G.closeShop();
          else G.buy(G.shop.stock[G.shop.sel]);
        }
        if (Input.justPressed('menu') || Input.justPressed('inventory')) G.closeShop();
        updateWorld(dt, true);
        return;
      }

      case 'inventory': {
        const ids = Object.keys(G.player.inv).filter(i => G.player.inv[i] > 0);
        if (ids.length) {
          if (Input.justPressed('up')) { G.invSel = (G.invSel - 1 + ids.length) % ids.length; Sound.play('ui'); }
          if (Input.justPressed('down')) { G.invSel = (G.invSel + 1) % ids.length; Sound.play('ui'); }
          if (Input.justPressed('interact')) G.useSelected();
        }
        if (Input.justPressed('inventory') || Input.justPressed('menu')) { G.state = 'play'; Sound.play('uiBack'); }
        updateWorld(dt, true);
        return;
      }

      case 'menu':
        listNav(G.menuItems, 'menuSel');
        if (Input.justPressed('menu')) { G.state = 'play'; Sound.play('uiBack'); }
        updateWorld(dt, true);
        return;

      case 'play':
        if (Input.justPressed('menu')) { G.state = 'menu'; G.menuSel = 0; Sound.play('ui'); return; }
        if (Input.justPressed('inventory')) { G.state = 'inventory'; G.invSel = 0; Sound.play('ui'); return; }
        if (Input.justPressed('sound')) { G.toast('Sound: ' + (Sound.toggle() ? 'ON' : 'OFF')); }

        if (!G.fade.dir) {
          if (Input.justPressed('interact')) { if (interact()) return; }
          if (Input.justPressed('attack')) G.player.startAttack(G);
          if (Input.justPressed('spell')) G.player.castSpell(G);
          if (Input.justPressed('potion') && G.player.potionCd <= 0) {
            G.player.potionCd = 0.4;
            if (!G.player.useItem('potion_hp', G)) {
              if (!G.player.inv.potion_hp) { G.toast('No draughts left.'); Sound.play('denied'); }
            }
          }
        }
        updateWorld(dt, false);
        if (!G.fade.dir) checkPortals(dt);
        return;
    }
  }

  function updateWorld(dt, frozen) {
    if (!frozen) {
      G.player.update(dt, G);

      for (const n of G.npcs) n.update(dt, G);

      for (let i = G.enemies.length - 1; i >= 0; i--) {
        const e = G.enemies[i];
        e.update(dt, G);
        if (e.remove) { G.enemies.splice(i, 1); continue; }
      }
      separate(dt);

      for (let i = G.projectiles.length - 1; i >= 0; i--) {
        G.projectiles[i].update(dt, G);
        if (G.projectiles[i].remove) G.projectiles.splice(i, 1);
      }
      for (let i = G.pickups.length - 1; i >= 0; i--) {
        G.pickups[i].update(dt, G);
        if (G.pickups[i].remove) G.pickups.splice(i, 1);
      }
      if (G.bossBar && G.bossBar.dead) G.bossBar = null;
    }

    // effects and floats are paused with the world, but the camera still eases
    const vdt = frozen ? 0 : dt;
    for (let i = G.effects.length - 1; i >= 0; i--) {
      const fx = G.effects[i];
      fx.t += vdt;
      if (fx.follow) { fx.x = fx.follow.x + fx.ox; fx.y = fx.follow.y + fx.oy; }
      if (Math.floor(fx.t * fx.fps) >= fx.frames.length) G.effects.splice(i, 1);
    }
    for (let i = G.floats.length - 1; i >= 0; i--) {
      const f = G.floats[i];
      f.life -= vdt; f.y += f.vy * vdt; f.vy += 40 * vdt;
      if (f.life <= 0) G.floats.splice(i, 1);
    }

    if (G.shakeT > 0) { G.shakeT -= vdt; if (G.shakeT <= 0) { G.shakeMag = 0; G.shakeDur = 0; } }
    if (G.noiseT > 0) G.noiseT -= vdt;

    // camera
    const tx = clamp(G.player.x - view.uw / 2, 0, Math.max(0, G.map.pw - view.uw));
    const ty = clamp(G.player.y - 8 - view.uh / 2, 0, Math.max(0, G.map.ph - view.uh));
    const k = 1 - Math.exp(-dt * 9);
    G.cam.x += (tx - G.cam.x) * k;
    G.cam.y += (ty - G.cam.y) * k;

    G.prompt = G.state === 'play' ? findInteractable() : null;
  }

  /**
   * Push overlapping enemies apart so packs don't collapse into one sprite.
   *
   * The push is collision-aware, and has to be: this runs after every enemy has
   * moved, so an unchecked shove could park a body inside a tree and leave it
   * there until the next frame's unstick() pulled it out — which the shove then
   * undid, forever. Blocked pushes slide along whichever axis is still open.
   */
  function separate(dt) {
    const list = G.enemies;
    const nudge = (e, dx, dy) => {
      if (!G.map.boxBlocked(e.x + dx, e.y + dy, e.r)) { e.x += dx; e.y += dy; return; }
      if (!G.map.boxBlocked(e.x + dx, e.y, e.r)) e.x += dx;
      else if (!G.map.boxBlocked(e.x, e.y + dy, e.r)) e.y += dy;
    };
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.dead || a.isBoss) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (b.dead) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const minD = a.r + b.r;
        const d2 = dx * dx + dy * dy;
        if (d2 > minD * minD || d2 < 0.001) continue;
        const d = Math.sqrt(d2);
        const push = (minD - d) * 0.5;
        const nx = dx / d * push, ny = dy / d * push;
        if (!b.isBoss) nudge(b, nx, ny);
        nudge(a, -nx, -ny);
      }
    }
  }

  // ------------------------------------------------------------ render

  /** Blit an actor sprite, honouring facing, scale, flash and shadow. */
  function drawActor(g, a, set, camX, camY) {
    if (!set) return;
    const state = a.dead ? 'dead' : a.state;
    const c = set.get(state, a.dir, a.frame);
    if (!c) return;
    const s = (a.scale || 1) * (set.scale || 1);
    const w = Math.round(c.width * s), h = Math.round(c.height * s);
    const dx = Math.round(a.x * RES - camX - set.ax * s);
    const dy = Math.round(a.y * RES - camY - set.ay * s - (a.z || 0) * RES);

    if (set.shadow && !a.dead) {
      const sw = Math.round(set.shadow * 2 * s);
      ELL(g, Math.round(a.x * RES - camX), Math.round(a.y * RES - camY - RES),
          sw / 2, Math.max(2, sw / 4), 'rgba(0,0,0,0.28)');
    }

    const flip = a.dir === 'left';
    let src = c;

    if (a.hitFlash > 0) {
      const sc = scratch;
      // hand-drawn overrides may be bigger than anything generated
      if (sc.canvas.width < c.width || sc.canvas.height < c.height) {
        sc.canvas.width = Math.max(sc.canvas.width, c.width);
        sc.canvas.height = Math.max(sc.canvas.height, c.height);
        sc.imageSmoothingEnabled = false;
      }
      sc.clearRect(0, 0, sc.canvas.width, sc.canvas.height);
      sc.globalCompositeOperation = 'source-over';
      sc.drawImage(c, 0, 0);
      sc.globalCompositeOperation = 'source-atop';
      sc.globalAlpha = clamp(a.hitFlash * 6, 0, 0.9);
      sc.fillStyle = '#ffffff';
      sc.fillRect(0, 0, c.width, c.height);
      sc.globalCompositeOperation = 'source-over';
      sc.globalAlpha = 1;
      src = sc.canvas;
    }

    if (flip) {
      g.save();
      g.translate(dx + w, dy);
      g.scale(-1, 1);
      g.drawImage(src, 0, 0, c.width, c.height, 0, 0, w, h);
      g.restore();
    } else {
      g.drawImage(src, 0, 0, c.width, c.height, dx, dy, w, h);
    }
  }

  const drawList = [];

  /**
   * Draw the interface. UI code is authored in interface pixels and blitted at
   * `view.uiScale`, which is what decides how much of the screen the HUD and
   * its panels take up. Input reports pointers in the same units, so
   * hit-testing inside here needs no conversion.
   */
  function uiLayer(g, fn) {
    g.save();
    g.scale(view.uiPx, view.uiPx);
    UI.setScale(view.uiPerWorld, view.uiPx);
    fn();
    g.restore();
  }

  function render() {
    const bw = view.bw, bh = view.bh;     // art pixels
    const uw = view.uw, uh = view.uh;     // the same viewport, world units
    const iw = view.iw, ih = view.ih;     // and again, interface pixels
    const g = wg;                         // the world goes into the art buffer
    g.imageSmoothingEnabled = false;

    if (G.state === 'title' || G.state === 'intro') {
      UI.beginFrame();
      ctx.fillStyle = '#07060a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const draw = G.state === 'title' ? UI.drawTitle : UI.drawIntro;
      uiLayer(ctx, () => draw(ctx, G, iw, ih));
      return;
    }
    if (!G.map) return;

    UI.beginFrame();

    // The camera is snapped to whole art pixels so scrolling never blurs a
    // texture; camU/camV are that same position expressed in world units.
    let camX = Math.round(G.cam.x * RES), camY = Math.round(G.cam.y * RES);
    const sh = shakeOffset();
    if (sh) { camX += Math.round(sh.x * RES); camY += Math.round(sh.y * RES); }
    const camU = camX / RES, camV = camY / RES;

    // ---- ground
    const map = G.map;
    const wf = Math.floor(G.time * 3) % 3;
    const t0x = Math.max(0, Math.floor(camX / TPX));
    const t0y = Math.max(0, Math.floor(camY / TPX));
    const t1x = Math.min(map.w - 1, Math.floor((camX + bw) / TPX));
    const t1y = Math.min(map.h - 1, Math.floor((camY + bh) / TPX));

    g.fillStyle = '#07060a';
    g.fillRect(0, 0, bw, bh);

    const edges = map.edges;
    for (let ty = t0y; ty <= t1y; ty++) {
      for (let tx = t0x; tx <= t1x; tx++) {
        const i = ty * map.w + tx;
        const id = map.ground[i];
        const dx = tx * TPX - camX, dy = ty * TPX - camY;
        Art.drawTile(g, id, dx, dy, id === T.WATER ? wf : 0);
        // neighbouring terrain spilling over the tile boundary — this is what
        // keeps grass, sand and moss from reading as a checkerboard
        const ov = edges && edges[i];
        if (ov) for (let k = 0; k < ov.length; k++) g.drawImage(ov[k], dx, dy);
      }
    }

    // ---- gather sortable drawables
    drawList.length = 0;
    const pad = 80;
    const vx0 = camU - pad, vy0 = camV - pad, vx1 = camU + uw + pad, vy1 = camV + uh + pad;

    for (const p of map.props) {
      if (p.broken) continue;
      const pw = p.def.w / RES, ph = p.def.h / RES;
      if (p.x < vx0 - pw || p.x > vx1 + pw || p.y < vy0 - ph || p.y > vy1) continue;
      drawList.push(p);
    }
    for (const ch of map.chests) {
      if (ch.x < vx0 || ch.x > vx1 || ch.y < vy0 || ch.y > vy1) continue;
      drawList.push(ch);
    }
    for (const n of G.npcs) drawList.push(n);
    for (const e of G.enemies) {
      if (e.x < vx0 || e.x > vx1 || e.y < vy0 || e.y > vy1) continue;
      drawList.push(e);
    }
    for (const pk of G.pickups) drawList.push(pk);
    drawList.push(G.player);

    drawList.sort((a, b) => (a.y - (a.dead ? 1000 : 0)) - (b.y - (b.dead ? 1000 : 0)));

    for (const o of drawList) {
      if (o === G.player) {
        const p = G.player;
        // blink while invulnerable
        if (p.invuln > 0 && Math.floor(G.time * 18) % 2 === 0 && !p.dead) continue;
        drawActor(g, p, p.spriteSet(), camX, camY);
      } else if (o instanceof Enemy) {
        drawActor(g, o, o.set, camX, camY);
        const topY = Math.round(o.y * RES - camY - o.set.h * (o.scale || 1));
        if (!o.dead && (o.elite || o.isBoss) && o !== G.bossBar) {
          const w = 22 * RES;
          UI.bar(g, Math.round(o.x * RES - camX - w / 2), topY - 6 * RES,
                 w, 3 * RES, o.hp / o.maxHp, '#8e2b32', '#c4423f');
        }
        // "!" the moment something spots you — so aggro is readable, not a mystery
        if (!o.dead && o.alertT > 0) {
          const c = Art.fx.exclaim;
          const pop = Math.round(Math.max(0, o.alertT - 0.6) * 12) * RES;
          g.globalAlpha = clamp(o.alertT * 3, 0, 1);
          g.drawImage(c, Math.round(o.x * RES - camX - c.width / 2), topY - 14 * RES - pop);
          g.globalAlpha = 1;
        }
      } else if (o instanceof NPC) {
        drawActor(g, o, o.set, camX, camY);
        // quest marker
        const marker = questMarker(o);
        if (marker) {
          const bob = Math.round(Math.sin(G.time * 3) * 2) * RES;
          const c = Art.fx[marker];
          g.drawImage(c, Math.round(o.x * RES - camX - c.width / 2),
                         Math.round(o.y * RES - camY - o.set.h - 8 * RES + bob));
        }
      } else if (o instanceof Pickup) {
        drawPickup(g, o, camX, camY);
      } else if (o.def) {
        // prop
        g.drawImage(o.def.c, Math.round(o.x * RES - camX - o.def.ax),
                             Math.round(o.y * RES - camY - o.def.ay));
      } else {
        // chest
        const d = Art.props[o.opened ? 'chestOpen' : 'chestClosed'];
        g.drawImage(d.c, Math.round(o.x * RES - camX - d.ax), Math.round(o.y * RES - camY - d.ay));
        if (!o.opened) {
          const glow = 0.35 + Math.sin(G.time * 3) * 0.15;
          g.globalAlpha = glow;
          ELL(g, Math.round(o.x * RES - camX), Math.round(o.y * RES - camY - 8 * RES),
              9 * RES, 5 * RES, '#f3d060');
          g.globalAlpha = 1;
        }
      }
    }

    // ---- projectiles
    for (const pr of G.projectiles) {
      const spr = Art.fx[pr.sprite];
      const c = Array.isArray(spr) ? spr[pr.frame % spr.length] : spr;
      if (!c) continue;
      g.save();
      g.translate(Math.round(pr.x * RES - camX), Math.round(pr.y * RES - camY));
      g.rotate(pr.spin ? pr.rot : pr.angle);
      g.drawImage(c, -Math.round(c.width / 2), -Math.round(c.height / 2));
      g.restore();
    }

    // ---- effects
    for (const fx of G.effects) {
      const idx = Math.floor(fx.t * fx.fps);
      const c = fx.frames[Math.min(idx, fx.frames.length - 1)];
      if (!c) continue;
      g.save();
      g.translate(Math.round(fx.x * RES - camX), Math.round(fx.y * RES - camY));
      if (fx.rot) g.rotate(fx.rot);
      if (fx.scale !== 1) g.scale(fx.scale, fx.scale);
      g.drawImage(c, -Math.round(c.width / 2), -Math.round(c.height / 2));
      g.restore();
    }

    // ---- lighting & tint
    if (map.tint) { g.fillStyle = map.tint; g.fillRect(0, 0, bw, bh); }
    if (map.dark > 0.02) drawLighting(g, map, camX, camY, bw, bh);

    // ---- the world is finished; blit it up to the screen
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(wg.canvas, 0, 0, bw, bh,
                  view.ox, view.oy, bw * view.scale, bh * view.scale);

    /* Prompts and floating text are placed in the world but drawn on top of
       the finished frame, so a damage number is never swallowed by the dark
       of a dungeon — and so it gets the interface's finer pixel. */
    uiLayer(ctx, () => {
      const k = view.uiPerWorld;                       // world units -> interface px
      const cix = (camX * view.scale - view.ox) / view.uiPx;
      const ciy = (camY * view.scale - view.oy) / view.uiPx;
      if (G.prompt && G.state === 'play') {
        const o = G.prompt.obj;
        const label = G.prompt.kind === 'portal' ? (o.ref.label || 'Enter')
                    : G.prompt.kind === 'chest' ? 'Open'
                    : G.prompt.kind === 'sign' ? 'Read' : o.name || 'Talk';
        const px = Math.round(o.x * k - cix);
        const py = Math.round(o.y * k - ciy - (G.prompt.kind === 'npc' ? 30 : 22) * k);
        const w = UI.textW(ctx, label, 7) + 10;
        R(ctx, px - w / 2, py - 2, w, 11, 'rgba(14,10,22,0.82)');
        R(ctx, px - w / 2, py - 2, w, 1, 'rgba(217,165,32,0.5)');
        UI.text(ctx, label, px, py + 1, { align: 'center', size: 7, color: '#f3d060' });
        if (!Input.touchMode) UI.text(ctx, 'E', px + w / 2 + 4, py + 1, { size: 7, color: UI.CO.faint });
        // the tap target follows the label but stays generous around it
        if (UI.tapped(px - w / 2 - 8 * k, py - 8 * k, w + 16 * k, 11 + 16 * k)) interact();
      }

      for (const f of G.floats) {
        ctx.globalAlpha = clamp(f.life * 2.2, 0, 1);
        UI.text(ctx, f.text, f.x * k - cix, f.y * k - ciy,
                { align: 'center', size: Math.round(8 * f.scale), color: f.color,
                  outline: 'rgba(0,0,0,0.9)' });
        ctx.globalAlpha = 1;
      }
    });

    // ---- HUD & overlays
    uiLayer(ctx, () => {
      UI.drawHUD(ctx, G, iw, ih);
      if (G.state === 'dialogue') UI.drawDialogue(ctx, G, iw, ih);
      else if (G.state === 'shop') UI.drawShop(ctx, G, iw, ih);
      else if (G.state === 'inventory') UI.drawInventory(ctx, G, iw, ih);
      else if (G.state === 'menu') UI.drawMenu(ctx, G, iw, ih);
      else if (G.state === 'dead') UI.drawGameOver(ctx, G, iw, ih);
      else if (G.state === 'chapterEnd') UI.drawChapterEnd(ctx, G, iw, ih);
    });

    if (G.fade.a > 0) {
      ctx.fillStyle = 'rgba(0,0,0,' + clamp(G.fade.a, 0, 1) + ')';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  }

  function questMarker(npc) {
    const q = G.quest;
    if (npc.id === 'maera') {
      if (q.stage === 0 || q.stage === 5) return 'exclaim';
      return null;
    }
    if (npc.id === 'jorun' && q.stage === 1 && !q.flags.jorunTold) return 'question';
    return null;
  }

  function drawPickup(g, pk, camX, camY) {
    const x = Math.round(pk.x * RES - camX), y = Math.round(pk.y * RES - camY - pk.z * RES);
    ELL(g, x, Math.round(pk.y * RES - camY), 4 * RES, 2 * RES, 'rgba(0,0,0,0.25)');
    if (pk.kind === 'gold') {
      const frames = Art.fx.coin;
      const c = frames[Math.floor(pk.animT) % frames.length];
      g.drawImage(c, x - c.width / 2, y - 10 * RES);
    } else {
      const it = ITEMS[pk.data.id];
      const c = Art.icons[it.icon];
      const bob = Math.round(Math.sin(pk.animT * 0.6) * 1.5) * RES;
      g.globalAlpha = 0.5;
      ELL(g, x, y - 6 * RES, 8 * RES, 8 * RES, 'rgba(243,208,96,0.25)');
      g.globalAlpha = 1;
      g.drawImage(c, x - c.width / 2, y - 12 * RES + bob);
    }
  }

  function drawLighting(g, map, camX, camY, bw, bh) {
    const lg = light;
    lg.canvas.width === bw || (lg.canvas.width = bw);
    lg.canvas.height === bh || (lg.canvas.height = bh);
    lg.globalCompositeOperation = 'source-over';
    lg.clearRect(0, 0, bw, bh);
    lg.fillStyle = 'rgba(4,3,10,' + map.dark + ')';
    lg.fillRect(0, 0, bw, bh);
    lg.globalCompositeOperation = 'destination-out';

    const punch = (x, y, r, strength) => {
      if (x < -r || y < -r || x > bw + r || y > bh + r) return;
      const grd = lg.createRadialGradient(x, y, r * 0.12, x, y, r);
      grd.addColorStop(0, 'rgba(0,0,0,' + strength + ')');
      grd.addColorStop(0.5, 'rgba(0,0,0,' + strength * 0.72 + ')');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      lg.fillStyle = grd;
      lg.fillRect(x - r, y - r, r * 2, r * 2);
    };

    // Light radii are authored in world units but read as "how much of the
    // screen is lit", so they track the viewport — otherwise a zoomed-in view
    // would light the whole room and flatten the dungeons. The trailing RES
    // converts the result into the art pixels this buffer is measured in.
    const lk = clamp((bh / RES) / 250, 0.5, 1.1) * RES;

    const p = G.player;
    const flick = 1 + Math.sin(G.time * 11) * 0.02 + Math.sin(G.time * 6.3) * 0.015;
    punch(p.x * RES - camX, p.y * RES - camY - 10 * RES, 104 * lk * flick, 1);

    for (const l of map.lights) {
      const f = 1 + Math.sin(G.time * 8 + l.x * 0.1) * 0.06 + Math.sin(G.time * 13.7 + l.y) * 0.04;
      punch(l.x * RES - camX, l.y * RES - camY, l.r * lk * f, 0.95);
    }
    // fireballs and glowing projectiles light the room
    for (const pr of G.projectiles) {
      if (pr.sprite === 'fireball' || pr.sprite === 'glob')
        punch(pr.x * RES - camX, pr.y * RES - camY, 34 * lk, 0.8);
    }

    lg.globalCompositeOperation = 'source-over';
    g.drawImage(lg.canvas, 0, 0);

    // warm additive glow on top of the torches
    g.globalCompositeOperation = 'lighter';
    for (const l of map.lights) {
      const x = l.x * RES - camX, y = l.y * RES - camY, r = l.r * 0.55 * lk;
      if (x < -r || y < -r || x > bw + r || y > bh + r) continue;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(242,163,60,0.20)');
      grd.addColorStop(1, 'rgba(242,163,60,0)');
      g.fillStyle = grd;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    g.globalCompositeOperation = 'source-over';
  }

  // ------------------------------------------------------------ resize

  function resize() {
    const cw = Math.max(1, window.innerWidth);
    const ch = Math.max(1, window.innerHeight);

    // Integer scale, in screen pixels per art pixel, aiming to show about
    // VIEW_MIN_W x VIEW_MIN_H world units. A world unit is RES art pixels, so
    // the usable zoom steps are coarse: taking the largest scale that is
    // *guaranteed* to clear the minimum can overshoot badly — a 768x1024
    // tablet would land a step short and show half again as much world as
    // intended. Rounding up once two thirds of the way to the next step keeps
    // the framing honest; a viewport a few percent under the minimum is much
    // better than one fifty percent over it.
    const ideal = Math.min(cw / (VIEW_MIN_W * RES), ch / (VIEW_MIN_H * RES));
    let scale = clamp(Math.floor(ideal + 0.35), 1, 12);
    let bw = Math.ceil(cw / scale), bh = Math.ceil(ch / scale);
    // keep the buffer sane on unusual aspect ratios
    const budget = 200000 * RES * RES;
    while (bw * bh > budget && scale < 16) { scale++; bw = Math.ceil(cw / scale); bh = Math.ceil(ch / scale); }

    view.scale = scale; view.bw = bw; view.bh = bh;
    view.uw = bw / RES; view.uh = bh / RES;

    /* An interface pixel spans `uiScale` art pixels — below RES, so the HUD and
       its panels take up less of the screen than the world does. Only a display
       small enough that the world is barely upscaled keeps the second art
       pixel, or the interface would be unreadable.

       Resist the urge to raise this to buy the font more room: it scales every
       panel, bar and menu row with it, and doubles the whole interface on any
       window where `scale` lands on 2. The font gets its resolution from its
       own pixel instead — see UI.setScale(). */
    const uiScale = scale >= 2 ? 1 : 2;
    view.uiScale = uiScale;
    view.uiPx = uiScale * scale;
    view.uiPerWorld = RES / uiScale;
    view.iw = cw / view.uiPx; view.ih = ch / view.uiPx;
    view.ox = Math.floor((cw - bw * scale) / 2);
    view.oy = Math.floor((ch - bh * scale) / 2);

    canvas.width = cw; canvas.height = ch;
    canvas.style.width = cw + 'px';
    canvas.style.height = ch + 'px';
    ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    wg.canvas.width = bw; wg.canvas.height = bh;
    wg.imageSmoothingEnabled = false;

    light.canvas.width = bw;
    light.canvas.height = bh;

    document.body.classList.toggle('too-small', cw < 240 || ch < 180);
  }

  // -------------------------------------------------------------- boot

  let lastT = 0, acc = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    const t = now / 1000;
    let dt = lastT ? t - lastT : 1 / 60;
    lastT = t;
    // clamp so a tab-out (or a non-monotonic clock) can't teleport anyone
    dt = clamp(dt, 0, 1 / 20);

    Input.update(view);
    update(dt);
    render();
    Input.endFrame();
  }

  function start() {
    canvas = document.getElementById('screen');
    ctx = canvas.getContext('2d');
    wg = mkCanvas(640, 360);
    light = mkCanvas(640, 360);

    Art.init();
    Assets.load();          // hand-drawn overrides, if any are registered
    Input.init(canvas);

    const saved = Store.get(OPT_KEY, null);
    if (saved && typeof saved.shake === 'number') {
      G.opts.shake = clamp(saved.shake | 0, 0, SHAKE_MODES.length - 1);
    }

    resize();
    addEventListener('resize', resize);
    addEventListener('orientationchange', () => setTimeout(resize, 120));

    G.hasSave = !!Store.get(SAVE_KEY, null);
    G.titleSel = G.hasSave ? 0 : 1;
    G.player = new Player(0, 0);

    // start music on the first real interaction (browser autoplay policy)
    const kick = () => { Sound.unlock(); Sound.startMusic(); };
    addEventListener('pointerdown', kick, { once: true });
    addEventListener('keydown', kick, { once: true });
    addEventListener('touchstart', kick, { once: true });

    requestAnimationFrame(frame);
  }

  return { start, G, save, view };
})();

if (document.readyState === 'loading') addEventListener('DOMContentLoaded', Game.start);
else Game.start();
