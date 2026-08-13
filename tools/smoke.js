/* smoke.js — run with `node tools/smoke.js`.
 *
 * Boots the real game headlessly and checks the things that are easy to break
 * and tedious to spot by playing: spawns wedged in scenery, terrain blending,
 * line of sight, perception, and the screen-shake budget during a boss fight.
 * Exits non-zero on the first failure so it can gate a commit.
 */
'use strict';
const { boot } = require('./headless.js');

const H = boot({ render: false, width: 1600, height: 900 });
const E = H.E;
const { Game, World, Enemy, ENEMY_DEF, TILE, T, SOLID_TILES } = E;
const G = H.G;

let fails = 0;
function check(name, ok, detail) {
  if (!ok) fails++;
  console.log('  ' + (ok ? 'ok  ' : 'FAIL') + '  ' + name + (detail ? ' — ' + detail : ''));
}
function section(name) { console.log('\n[' + name + ']'); }

H.newGame();

section('boot');
check('player spawns on walkable ground', !G.map.boxBlocked(G.player.x, G.player.y, G.player.r));
// Framing is measured in world units, which is what decides how much of the
// map you can see; the buffer behind it is RES times denser than that.
check('view shows the intended slice of world', Game.view.uw <= 300 && Game.view.uh <= 180,
      Game.view.uw + 'x' + Game.view.uh + ' world units in a ' +
      Game.view.bw + 'x' + Game.view.bh + ' buffer at scale ' + Game.view.scale);
check('the art buffer is RES times the world viewport',
      Game.view.bw === Game.view.uw * E.RES && Game.view.bh === Game.view.uh * E.RES,
      'RES=' + E.RES + ', ' + E.TPX + 'px tiles');

for (const id of ['village', 'wild', 'crypt1', 'crypt2']) {
  section(id);
  const m = World.get(id);

  let stuck = 0, worst = null;
  for (const e of m.enemies) {
    if (m.boxBlocked(e.x, e.y, ENEMY_DEF[e.type].r)) { stuck++; worst = e; }
  }
  check('no enemy spawn is inside geometry', stuck === 0,
        stuck ? stuck + ' stuck, e.g. ' + worst.type : m.enemies.length + ' checked');

  let npcStuck = 0;
  for (const n of m.npcs) if (m.boxBlocked(n.x, n.y, 7)) npcStuck++;
  check('no NPC spawn is inside geometry', npcStuck === 0, m.npcs.length + ' checked');

  let blended = 0;
  for (let i = 0; i < m.edges.length; i++) if (m.edges[i]) blended++;
  check('terrain blend overlays were built', blended > 0,
        blended + ' / ' + m.edges.length + ' tiles');

  // a solid VOID tile surrounded by open floor means something wrote tile 0 by
  // accident — that used to happen along the Wildwood stream
  let orphanVoid = 0;
  for (let y = 1; y < m.h - 1; y++)
    for (let x = 1; x < m.w - 1; x++) {
      if (m.tileAt(x, y) !== T.VOID) continue;
      let open = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
        if (!SOLID_TILES.has(m.tileAt(x + dx, y + dy))) open++;
      if (open >= 3) orphanVoid++;
    }
  check('no stray solid VOID tiles in open ground', orphanVoid === 0, orphanVoid + ' found');
  check('map spawn is walkable', !m.boxBlocked(m.spawn.x, m.spawn.y, 6));
}

section('corner slipping');
{
  // moveBody helps a body round a corner rather than snagging on the tile
  // edge. The assist probes further than it actually travels, so this walks
  // bodies into walls from every angle to prove the destination is what gets
  // tested — a slip that lands inside a tree is how mobs used to get stuck.
  const m = World.get('crypt1');
  let walks = 0, bad = 0;
  for (let i = 0; i < 500; i++) {
    const e = { x: Math.random() * m.pw, y: Math.random() * m.ph, r: 7 };
    if (m.boxBlocked(e.x, e.y, e.r)) continue;
    walks++;
    for (let k = 0; k < 12; k++) {
      const a = Math.random() * Math.PI * 2;
      E.moveBody(e, Math.cos(a) * 9, Math.sin(a) * 9, m);
      if (m.boxBlocked(e.x, e.y, e.r)) { bad++; break; }
    }
  }
  check('the corner-slip never lands a body inside geometry', bad === 0,
        bad + ' of ' + walks + ' walks ended embedded');
}

section('line of sight');
{
  const m = World.get('crypt1');
  let blocked = 0, clear = 0;
  for (let i = 0; i < 400; i++) {
    const ok = m.hasLOS(Math.random() * m.pw, Math.random() * m.ph,
                        Math.random() * m.pw, Math.random() * m.ph);
    ok ? clear++ : blocked++;
  }
  check('walls block sight', blocked > clear, blocked + ' blocked / ' + clear + ' clear of 400 rays');
  check('a point can see itself', m.hasLOS(100, 100, 100, 100));
  check('sight is symmetric', m.hasLOS(128, 128, 328, 218) === m.hasLOS(328, 218, 128, 128));
}

section('perception');
{
  const m = World.get('crypt1');
  let open = null, wall = null;
  for (let y = 3; y < m.h - 3 && !(open && wall); y++)
    for (let x = 3; x < m.w - 3; x++) {
      if (!open) {
        let run = true;
        for (let d = 0; d <= 5; d++) if (m.isSolid(x + d, y)) { run = false; break; }
        if (run) open = { x, y };
      }
      if (!wall && m.isSolid(x, y) && !m.isSolid(x - 2, y) && !m.isSolid(x + 2, y)) wall = { x, y };
    }

  const trial = (ex, ey, px, py, secs) => {
    G.mapId = 'crypt1'; G.map = m;
    G.enemies.length = 0; G.projectiles.length = 0;
    const e = new Enemy('skeleton', ex, ey);
    G.enemies.push(e);
    G.player.x = px; G.player.y = py;
    G.player.dead = false; G.player.hp = 999;
    H.step(Math.round((secs || 1.5) * 60));
    return e;
  };
  const oy = (open.y + 0.9) * TILE;
  check('wakes with a clear line of sight',
        trial((open.x + 0.5) * TILE, oy, (open.x + 3.5) * TILE, oy).aggroed);
  check('stays asleep with a wall in between',
        !trial((wall.x - 2 + 0.5) * TILE, (wall.y + 0.9) * TILE,
               (wall.x + 2 + 0.5) * TILE, (wall.y + 0.9) * TILE).aggroed);
  check('stays asleep well beyond its sight range',
        !trial((open.x + 0.5) * TILE, oy, (open.x + 0.5) * TILE + 400, oy).aggroed);

  const shot = trial((open.x + 0.5) * TILE, oy, (open.x + 0.5) * TILE + 400, oy);
  shot.hurt(1, G.player.x, G.player.y, G, false);
  check('being hit always wakes it', shot.aggroed);

  const bored = trial((open.x + 0.5) * TILE, oy, (open.x + 3.5) * TILE, oy);
  const woke = bored.aggroed;
  G.player.x += 3000; G.player.y += 3000;
  H.step(60 * 6);
  check('gives up when the trail goes cold', woke && !bored.aggroed);
}

section('ranged behaviour');
{
  const m = World.get('crypt2');
  G.map = m; G.mapId = 'crypt2';
  let wall = null;
  for (let y = 2; y < m.h - 2 && !wall; y++)
    for (let x = 2; x < m.w - 2; x++)
      if (m.isSolid(x, y) && !m.isSolid(x - 2, y) && !m.isSolid(x + 2, y)) { wall = { x, y }; break; }
  const ax = (wall.x - 2 + 0.5) * TILE, ay = (wall.y + 0.5) * TILE;
  const e = new Enemy('skeletonArcher', ax, ay);
  G.player.x = (wall.x + 2 + 0.5) * TILE; G.player.y = ay;
  check('will not shoot through a wall', !e.clearShot(G));
  G.player.x = ax + 40; G.player.y = ay;
  check('will shoot down an open lane', e.clearShot(G) || m.isSolid(wall.x - 1, wall.y));
}

section('screen shake');
{
  G.opts.shake = 2;                              // Full
  G.shakeMag = G.shakeT = G.shakeDur = 0;
  G.shake(5, 0.5);
  check('a knock arms the shake', G.shakeMag > 0);
  G.shake(1, 3);
  check('a weak knock cannot extend a strong one', G.shakeDur === 0.5);
  H.step(45);
  check('shake decays to nothing', G.shakeT <= 0 && G.shakeMag === 0);
  G.opts.shake = 0;
  G.shake(9, 1);
  check('the Off setting silences it', G.shakeMag === 0);
  G.opts.shake = 1;
}

section('boss');
{
  const m = World.get('crypt2');
  G.mapId = 'crypt2'; G.map = m;
  G.enemies.length = 0; G.bossBar = null;
  const bd = m.enemies.find(d => d.type === 'warden');
  const boss = new Enemy('warden', bd.x, bd.y, bd);
  G.enemies.push(boss);

  // stand on open floor a long way west of the hall, clear of the stairs
  // portal (standing in it would just send us up a floor)
  let far = null;
  for (let y = 2; y < m.h - 2 && !far; y++)
    for (let x = 2; x < m.bossRoom.x / TILE - 12; x++) {
      const px = (x + 0.5) * TILE, py = (y + 0.9) * TILE;
      if (m.boxBlocked(px, py, 7)) continue;
      if (m.portals.some(p => px > p.x - 40 && px < p.x + p.w + 40 &&
                              py > p.y - 40 && py < p.y + p.h + 40)) continue;
      far = { x: px, y: py };
      break;
    }
  G.player.x = far.x; G.player.y = far.y;
  G.player.dead = false; G.player.hp = 999;
  H.step(120);
  check('still on the boss floor', G.mapId === 'crypt2', G.mapId);
  check('sleeps while you are elsewhere on the floor', !boss.aggroed);
  check('and nothing is shaking the screen', G.shakeT <= 0);

  G.player.x = m.bossRoom.x + m.bossRoom.w / 2;
  G.player.y = m.bossRoom.y + m.bossRoom.h - 24;
  H.step(30);
  check('wakes when you enter the hall', boss.aggroed);

  let shaking = 0, peak = 0;
  const frames = 60 * 25;
  for (let i = 0; i < frames; i++) {
    H.step(1);
    if (G.shakeT > 0) shaking++;
    peak = Math.max(peak, G.shakeMag);
    if (G.player.hp < 50) G.player.hp = 999;
    if (boss.hp < boss.maxHp * 0.4) boss.hp = boss.maxHp * 0.9;
  }
  const pct = Math.round(shaking / frames * 100);
  check('the fight is not one long vibration', pct < 45, pct + '% of frames shaking');
  check('shake magnitude stays modest', peak <= 3.5, 'peak ' + peak.toFixed(2));

  let stuck = 0;
  for (const e of G.enemies) if (!e.dead && G.map.boxBlocked(e.x, e.y, e.r)) stuck++;
  check('summons are not stuck in the walls', stuck === 0, G.enemies.length + ' entities');
}

section('a walk through the world');
{
  H.newGame();
  H.hold('KeyA', 28);            // round the well in the square
  H.hold('KeyW', 95);
  H.hold('KeyD', 25);
  H.hold('KeyW', 260);           // out of the north gate
  H.step(90);
  check('the north gate leads to the Wildwood', G.mapId === 'wild', G.mapId);

  const alive = G.enemies.filter(e => !e.dead).length;
  check('arriving does not wake the whole map',
        G.enemies.filter(e => e.aggroed && !e.dead).length < Math.max(3, alive * 0.35),
        alive + ' enemies on the map');

  for (const k of [['KeyW'], ['KeyA', 'KeyW'], ['KeyW'], ['KeyD'], ['KeyW'], ['KeyA']]) H.hold(k, 150);
  check('player never ends up inside geometry',
        !G.map.boxBlocked(G.player.x, G.player.y, G.player.r));

  let stuck = 0;
  for (const e of G.enemies) if (!e.dead && G.map.boxBlocked(e.x, e.y, e.r)) stuck++;
  check('no live enemy is embedded in geometry after 15s', stuck === 0, stuck + ' stuck');
}

section('menus and screens');
{
  G.state = 'play'; H.step(2);
  for (const s of ['play', 'menu', 'inventory', 'dialogue', 'shop', 'dead', 'chapterEnd', 'title', 'intro']) {
    try {
      if (s === 'dialogue') G.dialogue = { lines: ['test'], page: 0, speaker: 'Test', sprite: 'elder' };
      if (s === 'shop') G.openShop('general');
      G.state = s;
      H.step(4);
      check('renders: ' + s, true);
    } catch (e) { check('renders: ' + s, false, e.message); }
  }
  G.state = 'play'; G.dialogue = null; G.shop = null; H.step(2);
  const rows = G.menuItems.length;
  const rowH = Math.max(11, Math.min(17, Math.floor((Game.view.ih - 34) / rows)));
  check('the pause menu fits the buffer', rows * rowH + 30 <= Game.view.ih,
        rows + ' items in ' + Game.view.ih + ' interface px');
}

section('pointer hit-testing');
{
  /* The interface is laid out in interface pixels and Input reports pointers
     in the same space, so a mismatch between the two shows up as menu rows
     that cannot be clicked — invisible in a screenshot. Click every row of the
     pause menu, at real screen coordinates, and check the right one answers. */
  const v = Game.view;
  G.state = 'play';
  const items = G.menuItems;
  const rowH = Math.max(11, Math.min(17, Math.floor((v.ih - 34) / items.length)));
  const pw = Math.min(140, v.iw - 30), ph = items.length * rowH + 30;
  const px = (v.iw - pw) / 2, py = (v.ih - ph) / 2;
  let hit = 0;
  for (let i = 0; i < items.length; i++) {
    G.state = 'menu'; G.menuSel = -1;
    H.step(2);
    H.click((px + pw / 2) * v.uiPx, (py + 24 + i * rowH + (rowH - 2) / 2) * v.uiPx);
    if (G.menuSel === i) hit++;
    G.state = 'play';
  }
  check('every pause-menu row answers a click', hit === items.length,
        hit + ' of ' + items.length + ' at uiPx ' + v.uiPx);
}

section('save and load');
{
  G.state = 'play';
  G.player.gold = 777;
  check('save writes', Game.save());
  G.state = 'title';
  G.player.gold = 0;
  G.titleItems[0].act(G);
  H.step(5);
  check('load restores the purse', G.player.gold === 777, 'gold=' + G.player.gold);
  let stuck = 0;
  for (const e of G.enemies) if (!e.dead && G.map.boxBlocked(e.x, e.y, e.r)) stuck++;
  check('loaded enemies are not stuck', stuck === 0);
}

console.log('\n' + (fails ? fails + ' FAILURE(S)' : 'all checks passed'));
process.exit(fails ? 1 : 0);
