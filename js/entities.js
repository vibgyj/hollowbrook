/* entities.js — actors, combat, loot and the item database. */
'use strict';

// ------------------------------------------------------------------- items

const ITEMS = {
  potion_hp: { name: 'Health Draught', icon: 'potionR', slot: 'use', price: 30,
               heal: 50, desc: 'Restores 50 health.' },
  potion_mp: { name: 'Aether Vial', icon: 'potionB', slot: 'use', price: 35,
               mana: 40, desc: 'Restores 40 aether.' },

  weapon_0: { name: 'Chipped Shortsword', icon: 'sword', slot: 'weapon', tier: 0, price: 0,
              min: 6, max: 10, reach: 26, arc: 1.5, speed: 1,
              desc: 'Your father\'s blade. It has seen better harvests.' },
  weapon_1: { name: 'Ironhand Blade', icon: 'sword', slot: 'weapon', tier: 1, price: 220,
              min: 12, max: 18, reach: 30, arc: 1.6, speed: 1.05,
              desc: 'Forged by Bram. Balanced, mean, reliable.' },
  weapon_2: { name: "Warden's Cleaver", icon: 'sword', slot: 'weapon', tier: 2, price: 0,
              min: 21, max: 30, reach: 36, arc: 1.9, speed: 0.9,
              desc: 'Heavy with grave-cold. It remembers the blight.' },

  armor_0: { name: "Traveller's Tunic", icon: 'armor', slot: 'armor', tier: 0, price: 0,
             def: 0, desc: 'Wool. Comfortable. Useless.' },
  armor_1: { name: 'Studded Leather', icon: 'armor', slot: 'armor', tier: 1, price: 180,
             def: 3, desc: 'Turns a claw, if the claw is polite.' },
  armor_2: { name: 'Barrow Chain', icon: 'armor', slot: 'armor', tier: 2, price: 0,
             def: 7, desc: 'Cold rings pulled from a dead knight.' },

  ring_vigor: { name: 'Ring of Vigour', icon: 'ring', slot: 'trinket', price: 160,
                bonusHp: 25, desc: '+25 maximum health.' },
  ring_focus: { name: 'Ring of Focus', icon: 'ring', slot: 'trinket', price: 160,
                bonusMp: 25, spellCost: -3, desc: '+25 aether, spells cost 3 less.' },
  amulet_ember: { name: 'Ember Amulet', icon: 'star', slot: 'trinket', price: 0,
                  spellDmg: 10, desc: '+10 spell damage. Warm to the touch.' },

  key_barrow: { name: 'Barrow Key', icon: 'key', slot: 'quest', price: 0,
                desc: 'Black iron, bitten by rust. Opens the grate in the Wildwood.' },
  warden_seal: { name: "Warden's Seal", icon: 'skull', slot: 'quest', price: 0,
                 desc: 'Proof the blight has a source — and that it can die.' }
};

const SHOPS = {
  general: { title: "Tilda's Sundries", stock: ['potion_hp', 'potion_mp', 'ring_vigor'] },
  smith:   { title: "Bram's Forge",     stock: ['weapon_1', 'armor_1', 'ring_focus'] }
};

// ---------------------------------------------------------------- helpers

function boxBlocked(map, x, y, r) { return map.boxBlocked(x, y, r); }

/** Axis-separated movement with a small corner-slip assist. */
function moveBody(e, dx, dy, map) {
  const r = e.r;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / (TILE * 0.4)));
  const sx = dx / steps, sy = dy / steps;
  let hit = false;
  for (let i = 0; i < steps; i++) {
    /* The slip only travels a fraction of the offset it probes with, so the
       destination has to be the thing that gets tested — probing (x, y±6) and
       then landing on (x, y±2.1) is how a body used to end up inside a tree
       that unstick() would pull it out of on the very next frame. */
    if (sx) {
      if (!boxBlocked(map, e.x + sx, e.y, r)) e.x += sx;
      else {
        // slip around corners so the player doesn't snag on tile edges
        let slipped = false;
        for (const oy of [-3, 3, -6, 6]) {
          const ny = e.y + oy * 0.35;
          if (!boxBlocked(map, e.x + sx, ny, r) && !boxBlocked(map, e.x, ny, r)) {
            e.x += sx; e.y = ny; slipped = true; break;
          }
        }
        if (!slipped) hit = true;
      }
    }
    if (sy) {
      if (!boxBlocked(map, e.x, e.y + sy, r)) e.y += sy;
      else {
        let slipped = false;
        for (const ox of [-3, 3, -6, 6]) {
          const nx = e.x + ox * 0.35;
          if (!boxBlocked(map, nx, e.y + sy, r) && !boxBlocked(map, nx, e.y, r)) {
            e.y += sy; e.x = nx; slipped = true; break;
          }
        }
        if (!slipped) hit = true;
      }
    }
  }
  e.x = clamp(e.x, r, map.pw - r);
  e.y = clamp(e.y, r, map.ph - r);
  return hit;
}

function dirFromVector(dx, dy, fallback) {
  if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return fallback || 'down';
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
}

function dirAngle(dir) {
  return dir === 'right' ? 0 : dir === 'down' ? Math.PI / 2 : dir === 'left' ? Math.PI : -Math.PI / 2;
}

// ------------------------------------------------------------------ Actor

function Actor(x, y) {
  this.x = x; this.y = y;
  this.vx = 0; this.vy = 0;
  this.kx = 0; this.ky = 0;         // knockback velocity
  this.dir = 'down';
  this.state = 'idle';
  this.animT = 0; this.frame = 0;
  this.hitFlash = 0;
  this.invuln = 0;
  this.dead = false;
  this.remove = false;
  this.deathT = 0;
  this.r = 6;
  this.z = 0;                        // hop / fly height, drawn as an offset
}

Actor.prototype.animate = function (dt, fps) {
  this.animT += dt * (fps || 8);
  this.frame = Math.floor(this.animT);
};

Actor.prototype.applyKnock = function (fromX, fromY, force) {
  const d = Math.hypot(this.x - fromX, this.y - fromY) || 1;
  this.kx += (this.x - fromX) / d * force;
  this.ky += (this.y - fromY) / d * force;
};

Actor.prototype.integrateKnock = function (dt, map) {
  if (Math.abs(this.kx) > 1 || Math.abs(this.ky) > 1) {
    moveBody(this, this.kx * dt, this.ky * dt, map);
    const damp = Math.pow(0.0008, dt);
    this.kx *= damp; this.ky *= damp;
  } else { this.kx = 0; this.ky = 0; }
};

// ----------------------------------------------------------------- Player

function Player(x, y) {
  Actor.call(this, x, y);
  this.r = 6;
  this.level = 1;
  this.xp = 0;
  this.xpNext = 24;
  this.baseHp = 100; this.baseMp = 50;
  this.hp = 100; this.mp = 50;
  this.gold = 25;
  this.inv = { potion_hp: 3, potion_mp: 1 };
  this.equip = { weapon: 'weapon_0', armor: 'armor_0', trinket: null };
  this.attackT = 0;
  this.attackCd = 0;
  this.didHit = false;
  this.spellCd = 0;
  this.potionCd = 0;
  this.regenT = 0;
  this.stepT = 0;
  this.speed = 78;
  this.facingX = 0; this.facingY = 1;
  this.kills = 0;
}
Player.prototype = Object.create(Actor.prototype);
Player.prototype.constructor = Player;

Object.defineProperties(Player.prototype, {
  weapon: { get() { return ITEMS[this.equip.weapon]; } },
  armor:  { get() { return ITEMS[this.equip.armor]; } },
  trinket: { get() { return this.equip.trinket ? ITEMS[this.equip.trinket] : null; } }
});

Player.prototype.stat = function (key) {
  let v = 0;
  const t = this.trinket;
  if (t && t[key]) v += t[key];
  return v;
};
Player.prototype.get_maxHp = function () { return this.baseHp + (this.level - 1) * 12 + this.stat('bonusHp'); };
Player.prototype.get_maxMp = function () { return this.baseMp + (this.level - 1) * 6 + this.stat('bonusMp'); };
Player.prototype.get_def = function () { return this.armor.def + Math.floor(this.level * 0.5); };
Player.prototype.spellCost = function () { return Math.max(4, 12 + this.stat('spellCost')); };
Player.prototype.spellDamage = function () { return 16 + this.level * 3 + this.stat('spellDmg'); };

Player.prototype.rollDamage = function () {
  const w = this.weapon;
  const base = w.min + Math.random() * (w.max - w.min) + this.level * 1.6;
  const crit = Math.random() < 0.12;
  return { amount: Math.round(base * (crit ? 1.85 : 1)), crit };
};

Player.prototype.addXp = function (n, G) {
  this.xp += n;
  let leveled = false;
  while (this.xp >= this.xpNext) {
    this.xp -= this.xpNext;
    this.level++;
    this.xpNext = Math.round(24 * Math.pow(this.level, 1.42));
    this.hp = this.get_maxHp();
    this.mp = this.get_maxMp();
    leveled = true;
  }
  if (leveled) {
    Sound.play('level');
    G.effect('ring', this.x, this.y - 8, { scale: 1, fps: 10, follow: this });
    G.float('LEVEL ' + this.level + '!', this.x, this.y - 26, '#ffe08a', 1.6);
    G.toast('Level ' + this.level + ' — you feel steadier.');
  }
};

Player.prototype.heal = function (n, G) {
  const before = this.hp;
  this.hp = Math.min(this.get_maxHp(), this.hp + n);
  if (this.hp > before) G.float('+' + Math.round(this.hp - before), this.x, this.y - 22, '#7ee08a', 1.1);
};

Player.prototype.restore = function (n, G) {
  const before = this.mp;
  this.mp = Math.min(this.get_maxMp(), this.mp + n);
  if (this.mp > before) G.float('+' + Math.round(this.mp - before), this.x, this.y - 22, '#7dc0ee', 1.1);
};

Player.prototype.hurt = function (amount, srcX, srcY, G) {
  if (this.invuln > 0 || this.dead) return false;
  const dmg = Math.max(1, Math.round(amount - this.get_def()));
  this.hp -= dmg;
  this.invuln = 0.65;
  this.hitFlash = 0.22;
  this.applyKnock(srcX, srcY, 170);
  G.float('-' + dmg, this.x, this.y - 24, '#ff8a80', 1.0);
  G.effect('blood', this.x, this.y - 10, { fps: 18 });
  G.shake(1.8, 0.3);
  Sound.play('hurt');
  if (this.hp <= 0) {
    this.hp = 0; this.dead = true; this.state = 'dead'; this.deathT = 0;
    Sound.play('die');
    G.onPlayerDeath();
  }
  return true;
};

Player.prototype.useItem = function (id, G) {
  if (!this.inv[id]) return false;
  const it = ITEMS[id];
  if (it.heal) {
    if (this.hp >= this.get_maxHp()) { G.toast('Already at full health.'); Sound.play('denied'); return false; }
    this.heal(it.heal, G);
  } else if (it.mana) {
    if (this.mp >= this.get_maxMp()) { G.toast('Aether already full.'); Sound.play('denied'); return false; }
    this.restore(it.mana, G);
  } else return false;
  this.inv[id]--;
  if (this.inv[id] <= 0) delete this.inv[id];
  Sound.play('potion');
  G.effect('magic', this.x, this.y - 12, { fps: 16 });
  return true;
};

Player.prototype.give = function (id, n) {
  this.inv[id] = (this.inv[id] || 0) + (n || 1);
};

Player.prototype.startAttack = function (G) {
  if (this.attackCd > 0 || this.dead) return;
  const w = this.weapon;
  this.state = 'attack';
  this.attackT = 0;
  this.didHit = false;
  this.attackCd = 0.42 / w.speed;
  this.animT = 0;
  Sound.play('swing');
  G.makeNoise(this.x, this.y, 140);
  const ang = dirAngle(this.dir);
  G.effect(w.tier >= 2 ? 'slashBig' : 'slash',
           this.x + Math.cos(ang) * 12, this.y - 9 + Math.sin(ang) * 10,
           { rot: ang, fps: 20 });
};

Player.prototype.resolveAttack = function (G) {
  const w = this.weapon;
  const ang = dirAngle(this.dir);
  const reach = w.reach;
  let any = false;
  for (const e of G.enemies) {
    if (e.dead) continue;
    const dx = e.x - this.x, dy = (e.y - 6) - (this.y - 6);
    const d = Math.hypot(dx, dy);
    if (d > reach + e.r) continue;
    if (Math.abs(angDiff(ang, Math.atan2(dy, dx))) > w.arc / 2 && d > 14) continue;
    const roll = this.rollDamage();
    e.hurt(roll.amount, this.x, this.y, G, roll.crit);
    any = true;
  }
  // props like barrels and crates can be smashed for loot
  for (const p of G.map.props) {
    if (!p.def || p.broken) continue;
    if (!(p.name === 'barrel' || p.name === 'crate' || p.name === 'sack')) continue;
    const d = dist(this.x, this.y - 6, p.x, p.y - 8);
    if (d > reach + 6) continue;
    if (Math.abs(angDiff(ang, Math.atan2(p.y - 8 - (this.y - 6), p.x - this.x))) > w.arc / 2) continue;
    G.smashProp(p);
    any = true;
  }
  // deliberately no screen shake here: a shake on every landed blow turns a
  // long fight into a permanent vibration
  if (any) Sound.play('hit');
  else Sound.play('block');
};

Player.prototype.castSpell = function (G) {
  const cost = this.spellCost();
  if (this.spellCd > 0 || this.dead) return;
  if (this.mp < cost) { Sound.play('denied'); G.toast('Not enough aether.'); this.spellCd = 0.3; return; }
  this.mp -= cost;
  this.spellCd = 0.55;
  this.state = 'attack'; this.attackT = 0; this.didHit = true; this.attackCd = 0.3; this.animT = 0;
  // facingX/facingY hold the last movement vector, which is diagonal when two
  // keys (or an off-axis stick) are held; dir itself is cardinal-only, so it
  // can't aim between the four facings the way enemy shots can.
  const ang = (this.facingX || this.facingY) ? Math.atan2(this.facingY, this.facingX) : dirAngle(this.dir);
  Sound.play('cast');
  G.makeNoise(this.x, this.y, 170);
  G.spawnProjectile({
    x: this.x + Math.cos(ang) * 10, y: this.y - 9 + Math.sin(ang) * 8,
    vx: Math.cos(ang) * 200, vy: Math.sin(ang) * 200,
    dmg: this.spellDamage(), team: 'player', sprite: 'fireball', r: 6,
    life: 1.5, pierce: 1, impact: 'flame', trail: 'flame'
  });
};

Player.prototype.update = function (dt, G) {
  if (this.dead) { this.deathT += dt; return; }

  this.invuln = Math.max(0, this.invuln - dt);
  this.hitFlash = Math.max(0, this.hitFlash - dt);
  this.attackCd = Math.max(0, this.attackCd - dt);
  this.spellCd = Math.max(0, this.spellCd - dt);
  this.potionCd = Math.max(0, this.potionCd - dt);

  // slow aether regeneration keeps the spell usable without trivialising it
  this.regenT += dt;
  if (this.regenT >= 1) {
    this.regenT -= 1;
    this.mp = Math.min(this.get_maxMp(), this.mp + 1 + Math.floor(this.level / 3));
  }

  const attacking = this.state === 'attack';
  if (attacking) {
    this.attackT += dt;
    const w = this.weapon;
    const dur = 0.36 / w.speed;
    const frame = clamp(Math.floor(this.attackT / dur * 3), 0, 2);
    this.frame = frame;
    if (!this.didHit && this.attackT >= dur * 0.34) { this.didHit = true; this.resolveAttack(G); }
    if (this.attackT >= dur) this.state = 'idle';
  }

  let mx = Input.move.x, my = Input.move.y;
  const canMove = !attacking || this.attackT > 0.18;
  const speedMul = attacking ? 0.35 : 1;

  if ((mx || my) && canMove) {
    this.dir = dirFromVector(mx, my, this.dir);
    this.facingX = mx; this.facingY = my;
    if (!attacking) this.state = 'walk';
    const sp = this.speed * speedMul * (G.map.isWater(this.x, this.y) ? 0.55 : 1);
    moveBody(this, mx * sp * dt, my * sp * dt, G.map);
    this.animate(dt, 9);
    this.stepT += dt * sp;
    if (this.stepT > 30) { this.stepT = 0; Sound.play('step'); G.effect('dust', this.x, this.y, { fps: 22, scale: 0.6 }); }
  } else if (!attacking) {
    this.state = 'idle';
    this.animate(dt, 2.5);
  }

  this.integrateKnock(dt, G.map);
};

Player.prototype.spriteSet = function () {
  const a = this.armor.tier, w = this.weapon.tier;
  return Art.act['player_' + a + '_' + w];
};

// ----------------------------------------------------------- enemy tuning

/* Perception, per enemy:
 *   sight  how far it can see, in world pixels, within its facing cone
 *   fov    half-angle of that cone; Math.PI means "senses all round"
 *   hear   radius it notices you at regardless of facing (scent, echolocation,
 *          the clatter of armour) — still needs line of sight
 *   leash  how far it will chase from where it woke before heading home
 * Every check is gated on line of sight, so nothing charges or shoots through
 * a wall. For scale: the visible area is roughly 240x135 world pixels.
 */
const ENEMY_DEF = {
  slimeGreen: { sprite: 'slimeGreen', name: 'Bog Slime', hp: 26, dmg: 7, speed: 26, r: 7,
                xp: 7, gold: [1, 6], ai: 'contact', atkCd: 0.9, hopFps: 7, gore: 'goo',
                sight: 90, fov: Math.PI, hear: 45, leash: 220 },
  slimeBlue:  { sprite: 'slimeBlue', name: 'Chill Slime', hp: 34, dmg: 9, speed: 32, r: 7,
                xp: 10, gold: [2, 8], ai: 'contact', atkCd: 0.9, hopFps: 8, gore: 'goo',
                sight: 100, fov: Math.PI, hear: 50, leash: 240 },
  slimeRot:   { sprite: 'slimeRot', name: 'Blighted Slime', hp: 48, dmg: 12, speed: 28, r: 8,
                xp: 16, gold: [4, 12], ai: 'contact', atkCd: 0.9, hopFps: 7, gore: 'goo',
                sight: 105, fov: Math.PI, hear: 55, leash: 240 },

  wolf:       { sprite: 'wolf', name: 'Grey Wolf', hp: 38, dmg: 10, speed: 62, r: 8,
                xp: 14, gold: [2, 9], ai: 'lunge', atkCd: 1.5, gore: 'blood',
                sight: 150, fov: 1.05, hear: 95, leash: 400 },
  direwolf:   { sprite: 'direwolf', name: 'Direwolf', hp: 70, dmg: 16, speed: 74, r: 9,
                xp: 30, gold: [8, 20], ai: 'lunge', atkCd: 1.3, gore: 'blood',
                sight: 170, fov: 1.1, hear: 115, leash: 460 },

  bat:        { sprite: 'bat', name: 'Cave Bat', hp: 20, dmg: 6, speed: 68, r: 6,
                xp: 8, gold: [1, 5], ai: 'flyer', atkCd: 1.1, fly: 10, gore: 'blood',
                sight: 60, fov: Math.PI, hear: 120, leash: 340 },
  bloodbat:   { sprite: 'bloodbat', name: 'Blood Bat', hp: 34, dmg: 11, speed: 82, r: 6,
                xp: 16, gold: [3, 10], ai: 'flyer', atkCd: 0.9, fly: 12, gore: 'blood',
                sight: 70, fov: Math.PI, hear: 140, leash: 380 },

  bandit:     { sprite: 'bandit', name: 'Wildwood Bandit', hp: 56, dmg: 12, speed: 52, r: 7,
                xp: 22, gold: [8, 22], ai: 'melee', atkCd: 1.4, reach: 24, gore: 'blood',
                sight: 155, fov: 0.95, hear: 70, leash: 360 },
  banditArcher: { sprite: 'banditArcher', name: 'Bandit Archer', hp: 42, dmg: 11, speed: 46, r: 7,
                xp: 24, gold: [10, 26], ai: 'ranged', atkCd: 1.9, keep: 110,
                shot: { sprite: 'arrow', speed: 175, r: 4 }, gore: 'blood',
                sight: 190, fov: 0.9, hear: 70, leash: 320 },
  banditChief: { sprite: 'banditChief', name: 'Rask the Cutter', hp: 260, dmg: 18, speed: 58, r: 9,
                xp: 140, gold: [60, 90], ai: 'melee', atkCd: 1.1, reach: 30,
                elite: true, gore: 'blood', scale: 1.15,
                sight: 200, fov: 1.1, hear: 110, leash: 500 },

  skeleton:   { sprite: 'skeleton', name: 'Barrow Skeleton', hp: 52, dmg: 12, speed: 46, r: 7,
                xp: 20, gold: [4, 14], ai: 'melee', atkCd: 1.4, reach: 24, gore: 'dust',
                sight: 130, fov: 1.0, hear: 60, leash: 320 },
  skeletonArcher: { sprite: 'skeletonArcher', name: 'Bone Archer', hp: 40, dmg: 13, speed: 40, r: 7,
                xp: 24, gold: [6, 16], ai: 'ranged', atkCd: 2.1, keep: 105,
                shot: { sprite: 'bone', speed: 160, r: 5 }, gore: 'dust',
                sight: 175, fov: 0.9, hear: 60, leash: 300 },
  skeletonKnight: { sprite: 'skeletonKnight', name: 'Vault Knight', hp: 130, dmg: 19, speed: 44, r: 8,
                xp: 70, gold: [25, 45], ai: 'melee', atkCd: 1.5, reach: 30,
                elite: true, gore: 'dust', scale: 1.08,
                sight: 150, fov: 1.0, hear: 80, leash: 400 },
  ghoul:      { sprite: 'ghoul', name: 'Barrow Ghoul', hp: 66, dmg: 14, speed: 54, r: 7,
                xp: 26, gold: [5, 15], ai: 'melee', atkCd: 1.15, reach: 22, gore: 'blood',
                sight: 120, fov: 1.2, hear: 105, leash: 380 },
  cultist:    { sprite: 'cultist', name: 'Blight Acolyte', hp: 90, dmg: 15, speed: 44, r: 7,
                xp: 60, gold: [30, 50], ai: 'ranged', atkCd: 1.7, keep: 120,
                shot: { sprite: 'glob', speed: 130, r: 6, impact: 'goo' }, elite: true, gore: 'blood',
                sight: 180, fov: 1.0, hear: 80, leash: 340 },

  warden:     { sprite: 'warden', name: 'The Rotting Warden', hp: 900, dmg: 24, speed: 40, r: 13,
                xp: 600, gold: [200, 260], ai: 'boss', atkCd: 1.6, reach: 40,
                boss: true, gore: 'goo',
                sight: 260, fov: Math.PI, hear: 220, leash: 9999 }
};

// ------------------------------------------------------------------ Enemy

function Enemy(type, x, y, opts) {
  Actor.call(this, x, y);
  const d = ENEMY_DEF[type];
  this.type = type;
  this.def = d;
  this.name = d.name;
  this.r = d.r;
  this.maxHp = d.hp;
  this.hp = d.hp;
  this.speed = d.speed;
  this.set = Art.act[d.sprite];
  this.scale = d.scale || 1;
  this.homeX = x; this.homeY = y;
  this.think = Math.random() * 0.6;
  this.wanderX = 0; this.wanderY = 0;
  this.atkCd = Math.random() * 0.8;
  this.windup = 0;
  this.aggroed = false;
  this.returning = false;
  this.senseT = Math.random() * 0.15;   // perception is polled, not run per frame
  this.senseAcc = 0;
  this.lostT = 0;                       // how long the player has been out of sight
  this.alertT = 0;                      // "!" marker timer
  this.shotOk = false;                  // cached clear-shot test for ranged AI
  this.stuckT = 0;
  this.detour = 0; this.detourSide = 1;
  this.lunge = 0;
  this.flyPhase = Math.random() * TAU;
  this.phase = 1;
  this.actionCd = 1.2;
  this.action = null;
  this.actionT = 0;
  this.summoned = 0;
  this.isBoss = !!d.boss;
  this.elite = !!(opts && opts.elite) || !!d.elite;
  if (opts && opts.boss) this.bossTag = opts.boss;
  if (this.elite && !d.elite) { this.maxHp = Math.round(this.maxHp * 1.6); this.hp = this.maxHp; }
}
Enemy.prototype = Object.create(Actor.prototype);
Enemy.prototype.constructor = Enemy;

Enemy.prototype.hurt = function (amount, srcX, srcY, G, crit) {
  if (this.dead) return;
  this.hp -= amount;
  this.hitFlash = 0.14;
  // being hit always wakes you, wherever the arrow came from
  if (!this.aggroed) this.alert(G);
  else { this.lostT = 0; this.returning = false; }
  if (!this.isBoss) this.applyKnock(srcX, srcY, this.elite ? 90 : 165);
  else this.applyKnock(srcX, srcY, 25);
  G.float(String(amount), this.x + (Math.random() * 8 - 4), this.y - this.set.h * this.scale * 0.7,
          crit ? '#ffe08a' : '#ffffff', crit ? 1.35 : 1);
  G.effect(crit ? 'hit' : this.def.gore, this.x, this.y - 8, { fps: 20 });
  if (crit) Sound.play('crit');
  if (this.hp <= 0) this.die(G);
};

Enemy.prototype.die = function (G) {
  this.dead = true;
  this.state = 'dead';
  this.deathT = 0;
  this.hp = 0;
  Sound.play('die');
  G.effect(this.def.gore, this.x, this.y - 8, { fps: 14, scale: 1.4 });
  G.onEnemyKilled(this);
};

Enemy.prototype.faceTarget = function (tx, ty) {
  this.dir = dirFromVector(tx - this.x, ty - this.y, this.dir);
};

Enemy.prototype.stepToward = function (tx, ty, dt, G, mul) {
  const dx = tx - this.x, dy = ty - this.y;
  const d = Math.hypot(dx, dy) || 1;
  const sp = this.speed * (mul == null ? 1 : mul);
  moveBody(this, dx / d * sp * dt, dy / d * sp * dt, G.map);
  this.faceTarget(tx, ty);
};

/**
 * Walk toward a point, and if a wall keeps refusing the move, commit to a
 * sideways detour for half a second. That is not pathfinding — it just stops
 * a pursuer grinding face-first into the corner of a tomb forever.
 */
Enemy.prototype.chase = function (tx, ty, dt, G, mul) {
  let gx = tx, gy = ty;
  if (this.detour > 0) {
    this.detour -= dt;
    const a = Math.atan2(ty - this.y, tx - this.x) + this.detourSide * 1.15;
    gx = this.x + Math.cos(a) * 48;
    gy = this.y + Math.sin(a) * 48;
  }
  const dx = gx - this.x, dy = gy - this.y;
  const d = Math.hypot(dx, dy) || 1;
  const sp = this.speed * (mul == null ? 1 : mul);
  const blocked = moveBody(this, dx / d * sp * dt, dy / d * sp * dt, G.map);
  if (blocked) {
    this.stuckT += dt;
    if (this.stuckT > 0.2 && this.detour <= 0) {
      this.detour = 0.5 + Math.random() * 0.35;
      this.detourSide = Math.random() < 0.5 ? -1 : 1;
      this.stuckT = 0;
    }
  } else if (this.stuckT > 0) {
    this.stuckT = Math.max(0, this.stuckT - dt * 2);
  }
  this.faceTarget(tx, ty);
};

/**
 * Knockback, a summon landing badly or a body simply being wider than the gap
 * it was placed in can leave an enemy inside geometry. Shove it back out.
 */
Enemy.prototype.unstick = function (G) {
  if (!G.map.boxBlocked(this.x, this.y, this.r)) return;
  const f = G.map.nearestFreeFor(this.x, this.y, this.r, 8);
  this.x = f.x; this.y = f.y;
  this.kx = this.ky = 0;
};

/** Wake up, show a marker, and pass the word to anyone who can see me. */
Enemy.prototype.alert = function (G, quiet) {
  if (this.aggroed) return;
  this.aggroed = true;
  this.returning = false;
  this.lostT = 0;
  this.alertT = quiet ? 0.6 : 0.85;
  if (quiet) return;
  Sound.play('alert');
  for (const o of G.enemies) {
    if (o === this || o.dead || o.aggroed || o.isBoss) continue;
    if (dist(o.x, o.y, this.x, this.y) > 90) continue;
    if (!G.map.hasLOS(o.x, o.y - 8, this.x, this.y - 8)) continue;
    o.alert(G, true);
  }
};

Enemy.prototype.canSeePlayer = function (G) {
  const p = G.player;
  return G.map.hasLOS(this.x, this.y - 8, p.x, p.y - 8);
};

Enemy.prototype.clearShot = function (G) {
  const p = G.player;
  return G.map.hasClearShot(this.x, this.y - 10, p.x, p.y - 8, 5);
};

/**
 * Perception, polled a few times a second rather than every frame: notice the
 * player, or lose the trail and go home. Only ever true through line of sight.
 */
Enemy.prototype.senses = function (dt, G) {
  this.senseAcc += dt;
  this.senseT -= dt;
  if (this.senseT > 0) return;
  const elapsed = this.senseAcc;      // real time since the last poll
  this.senseAcc = 0;
  this.senseT = 0.13 + Math.random() * 0.06;

  const p = G.player, d = dist(this.x, this.y, p.x, p.y), def = this.def;

  if (!this.aggroed) {
    if (p.dead || this.isBoss) return;
    const range = Math.max(def.sight, def.hear);
    if (d > range) return;
    if (!this.canSeePlayer(G)) return;
    let noticed = d <= def.hear;
    if (!noticed && d <= def.sight) {
      const a = Math.atan2(p.y - this.y, p.x - this.x);
      noticed = Math.abs(angDiff(dirAngle(this.dir), a)) <= (def.fov == null ? 1.0 : def.fov);
    }
    // a swung sword or a spell carries further than a footstep does; the noise
    // is emitted at the player, so the sight line tested above covers it
    if (!noticed && G.noiseT > 0 &&
        dist(this.x, this.y, G.noiseX, G.noiseY) < G.noiseR) noticed = true;
    if (noticed) this.alert(G);
    return;
  }

  const los = this.canSeePlayer(G);
  if (this.def.shot) this.shotOk = los && this.clearShot(G);
  if (los && d < def.sight * 1.6) this.lostT = 0;
  else this.lostT += elapsed;

  const strayed = dist(this.x, this.y, this.homeX, this.homeY) > (def.leash || 340);
  if (!this.isBoss && (p.dead || this.lostT > 3.5 || strayed)) {
    this.aggroed = false;
    this.returning = true;
    this.lostT = 0;
  }
};

Enemy.prototype.meleeSwing = function (G, reach, dmgMul) {
  const p = G.player;
  const ang = dirAngle(this.dir);
  const ex = this.x + Math.cos(ang) * 8, ey = this.y - 8 + Math.sin(ang) * 8;
  G.effect(this.isBoss ? 'slashDark' : 'slash', ex, ey, { rot: ang, fps: 22, scale: this.isBoss ? 1.4 : 0.85 });
  Sound.play('swing');
  const d = dist(this.x, this.y, p.x, p.y);
  if (d < reach + p.r + 4) {
    const a = Math.atan2(p.y - this.y, p.x - this.x);
    if (Math.abs(angDiff(ang, a)) < 1.1 || d < 16) {
      p.hurt(this.def.dmg * (dmgMul || 1), this.x, this.y, G);
    }
  }
};

Enemy.prototype.shoot = function (G, spread) {
  const p = G.player;
  const s = this.def.shot;
  const base = Math.atan2(p.y - 8 - (this.y - 10), p.x - this.x);
  const ang = base + (spread || 0);
  G.spawnProjectile({
    x: this.x + Math.cos(ang) * 8, y: this.y - 10 + Math.sin(ang) * 8,
    vx: Math.cos(ang) * s.speed, vy: Math.sin(ang) * s.speed,
    dmg: this.def.dmg, team: 'enemy', sprite: s.sprite, r: s.r,
    life: 2.4, spin: s.sprite === 'bone' ? 9 : 0, impact: s.impact || 'hit'
  });
  Sound.play(s.sprite === 'glob' ? 'cast' : 'arrow');
};

Enemy.prototype.update = function (dt, G) {
  if (this.dead) {
    this.deathT += dt;
    if (this.deathT > 6) this.remove = true;
    return;
  }

  this.hitFlash = Math.max(0, this.hitFlash - dt);
  this.atkCd = Math.max(0, this.atkCd - dt);
  this.alertT = Math.max(0, this.alertT - dt);
  this.integrateKnock(dt, G.map);
  this.unstick(G);

  const p = G.player;
  if (p.dead) { this.state = 'idle'; this.animate(dt, 3); return; }

  const dp = dist(this.x, this.y, p.x, p.y);
  this.senses(dt, G);

  switch (this.def.ai) {
    case 'contact':   this.aiContact(dt, G, p, dp); break;
    case 'melee':     this.aiMelee(dt, G, p, dp); break;
    case 'ranged':    this.aiRanged(dt, G, p, dp); break;
    case 'flyer':     this.aiFlyer(dt, G, p, dp); break;
    case 'lunge':     this.aiLunge(dt, G, p, dp); break;
    case 'boss':      this.aiBoss(dt, G, p, dp); break;
  }
};

Enemy.prototype.wander = function (dt, G) {
  // lost the player: walk back to the patch of ground you were guarding
  if (this.returning) {
    if (dist(this.x, this.y, this.homeX, this.homeY) > 14) {
      this.state = 'walk';
      this.chase(this.homeX, this.homeY, dt, G, 0.65);
      this.animate(dt, 6);
      return;
    }
    this.returning = false;
    this.think = 0.4;
  }
  this.think -= dt;
  if (this.think <= 0) {
    this.think = 1.2 + Math.random() * 2.2;
    if (Math.random() < 0.45) { this.wanderX = 0; this.wanderY = 0; }
    else {
      const a = Math.random() * TAU;
      this.wanderX = Math.cos(a); this.wanderY = Math.sin(a);
    }
  }
  if (this.wanderX || this.wanderY) {
    // stay near where they spawned
    if (dist(this.x, this.y, this.homeX, this.homeY) > 70) {
      const a = Math.atan2(this.homeY - this.y, this.homeX - this.x);
      this.wanderX = Math.cos(a); this.wanderY = Math.sin(a);
    }
    this.state = 'walk';
    moveBody(this, this.wanderX * this.speed * 0.4 * dt, this.wanderY * this.speed * 0.4 * dt, G.map);
    this.dir = dirFromVector(this.wanderX, this.wanderY, this.dir);
    this.animate(dt, 6);
  } else {
    this.state = 'idle';
    this.animate(dt, 2.5);
  }
};

Enemy.prototype.aiContact = function (dt, G, p, dp) {
  if (!this.aggroed) { this.wander(dt, G); return; }
  this.state = 'walk';
  this.animate(dt, this.def.hopFps || 7);
  // slimes hop: they only travel on the "up" part of the cycle
  const hop = Math.sin(this.animT * 1.6);
  this.z = Math.max(0, hop) * 4;
  if (hop > 0) this.chase(p.x, p.y, dt, G, 1);
  if (dp < this.r + p.r + 4 && this.atkCd <= 0) {
    this.atkCd = this.def.atkCd;
    if (p.hurt(this.def.dmg, this.x, this.y, G)) G.effect('goo', p.x, p.y - 10, { fps: 18 });
  }
};

Enemy.prototype.aiMelee = function (dt, G, p, dp) {
  const reach = this.def.reach || 22;
  if (this.state === 'attack') {
    this.actionT += dt;
    const dur = 0.42;
    this.frame = clamp(Math.floor(this.actionT / dur * 3), 0, 2);
    if (!this.didSwing && this.actionT > dur * 0.45) { this.didSwing = true; this.meleeSwing(G, reach); }
    if (this.actionT > dur + 0.15) { this.state = 'idle'; this.atkCd = this.def.atkCd; }
    return;
  }
  if (this.windup > 0) {
    this.windup -= dt;
    this.state = 'idle';
    this.animate(dt, 3);
    this.faceTarget(p.x, p.y);
    if (this.windup <= 0) { this.state = 'attack'; this.actionT = 0; this.didSwing = false; }
    return;
  }
  if (!this.aggroed) { this.wander(dt, G); return; }

  if (dp <= reach + p.r && this.atkCd <= 0) {
    this.windup = 0.26;
    this.faceTarget(p.x, p.y);
    return;
  }
  if (dp > reach * 0.8) {
    this.state = 'walk';
    this.chase(p.x, p.y, dt, G, dp > 120 ? 1.1 : 1);
    this.animate(dt, 8);
  } else {
    this.state = 'idle';
    this.animate(dt, 3);
    this.faceTarget(p.x, p.y);
  }
};

Enemy.prototype.aiRanged = function (dt, G, p, dp) {
  if (!this.aggroed) { this.wander(dt, G); return; }
  const keep = this.def.keep || 110;
  this.faceTarget(p.x, p.y);

  if (this.windup > 0) {
    this.windup -= dt;
    this.state = 'attack';
    this.frame = clamp(Math.floor((0.4 - this.windup) / 0.4 * 3), 0, 2);
    if (this.windup <= 0) {
      // the player may have stepped behind a pillar mid-draw — re-check, live,
      // rather than firing into the masonry
      if (this.clearShot(G)) {
        if (this.type === 'cultist') { this.shoot(G, -0.22); this.shoot(G, 0); this.shoot(G, 0.22); }
        else this.shoot(G, 0);
        this.atkCd = this.def.atkCd;
      } else {
        this.atkCd = 0.35;
        this.shotOk = false;
      }
      this.state = 'idle';
    }
    return;
  }

  // no lane to the player: break cover and close in instead of shooting walls
  if (!this.shotOk) {
    this.state = 'walk';
    this.chase(p.x, p.y, dt, G, 1);
    this.animate(dt, 8);
    return;
  }

  if (dp < keep * 0.62) {
    this.state = 'walk';
    this.stepToward(p.x, p.y, dt, G, -0.85);   // back away
    this.faceTarget(p.x, p.y);
    this.animate(dt, 8);
  } else if (dp > keep * 1.25) {
    this.state = 'walk';
    this.chase(p.x, p.y, dt, G, 0.9);
    this.animate(dt, 8);
  } else {
    this.state = 'idle';
    this.animate(dt, 3);
    // strafe a little so they aren't static targets
    const a = Math.atan2(p.y - this.y, p.x - this.x) + Math.PI / 2;
    moveBody(this, Math.cos(a) * this.speed * 0.4 * dt, Math.sin(a) * this.speed * 0.4 * dt, G.map);
  }
  if (this.atkCd <= 0 && dp < keep * 1.6) this.windup = 0.4;
};

Enemy.prototype.aiFlyer = function (dt, G, p, dp) {
  this.flyPhase += dt * 4;
  this.z = (this.def.fly || 10) + Math.sin(this.flyPhase) * 3;
  if (!this.aggroed) {
    this.wander(dt, G);
    this.animate(dt, 12);
    return;
  }
  this.state = 'walk';
  this.animate(dt, 14);
  // weave toward the player instead of beelining
  const a = Math.atan2(p.y - this.y, p.x - this.x) + Math.sin(this.flyPhase * 0.7) * 0.8;
  moveBody(this, Math.cos(a) * this.speed * dt, Math.sin(a) * this.speed * dt, G.map);
  this.dir = dirFromVector(Math.cos(a), Math.sin(a), this.dir);
  if (dp < this.r + p.r + 5 && this.atkCd <= 0) {
    this.atkCd = this.def.atkCd;
    p.hurt(this.def.dmg, this.x, this.y, G);
  }
};

Enemy.prototype.aiLunge = function (dt, G, p, dp) {
  if (this.lunge > 0) {
    this.lunge -= dt;
    this.state = 'attack';
    this.animate(dt, 14);
    moveBody(this, this.lungeX * dt, this.lungeY * dt, G.map);
    if (dp < this.r + p.r + 6 && this.atkCd <= 0) {
      this.atkCd = this.def.atkCd;
      p.hurt(this.def.dmg, this.x, this.y, G);
      this.lunge = 0;
    }
    return;
  }
  if (this.windup > 0) {
    this.windup -= dt;
    this.state = 'idle';
    this.animate(dt, 5);
    this.faceTarget(p.x, p.y);
    if (this.windup <= 0) {
      const a = Math.atan2(p.y - this.y, p.x - this.x);
      this.lungeX = Math.cos(a) * this.speed * 2.6;
      this.lungeY = Math.sin(a) * this.speed * 2.6;
      this.lunge = 0.32;
      Sound.play('swing');
    }
    return;
  }
  if (!this.aggroed) { this.wander(dt, G); return; }

  // only leap when there is nothing to leap into
  if (dp < 90 && this.atkCd <= 0 && this.canSeePlayer(G)) { this.windup = 0.32; return; }
  this.state = 'walk';
  this.animate(dt, 11);
  if (dp > 40) this.chase(p.x, p.y, dt, G, 1);
  else {
    // circle the player while waiting for the cooldown
    const a = Math.atan2(p.y - this.y, p.x - this.x) + Math.PI / 2;
    moveBody(this, Math.cos(a) * this.speed * 0.7 * dt, Math.sin(a) * this.speed * 0.7 * dt, G.map);
    this.faceTarget(p.x, p.y);
  }
};

// --- boss: three-move rotation that gets nastier below half health -------

Enemy.prototype.aiBoss = function (dt, G, p, dp) {
  if (!this.aggroed) {
    // wake when the player is actually in the hall, not merely near it
    const room = G.map.bossRoom;
    const inRoom = room && p.x > room.x && p.x < room.x + room.w &&
                          p.y > room.y && p.y < room.y + room.h;
    if (inRoom || (dp < this.def.sight && this.canSeePlayer(G))) {
      this.alert(G, true);
      Sound.play('boss');
      G.onBossWake(this);
    }
    this.state = 'idle';
    this.animate(dt, 2);
    return;
  }
  if (this.phase === 1 && this.hp < this.maxHp * 0.5) {
    this.phase = 2;
    Sound.play('boss');
    G.shake(4, 0.7);
    G.toast('The Warden splits open — the blight pours out.');
    G.effect('goo', this.x, this.y - 20, { fps: 12, scale: 3 });
  }

  if (this.action) {
    this.actionT += dt;
    this[this.action](dt, G, p, dp);
    return;
  }

  this.actionCd -= dt;
  this.faceTarget(p.x, p.y);
  if (this.actionCd <= 0) {
    const roll = Math.random();
    if (dp < 60) this.action = 'actCleave';
    else if (this.phase === 2 && roll < 0.32) this.action = 'actSummon';
    else if (roll < 0.55) this.action = 'actSlam';
    else this.action = 'actSpit';
    this.actionT = 0;
    this.didSwing = false;
    this.frame = 0;
    return;
  }

  // reposition between attacks
  if (dp > 46) { this.state = 'walk'; this.chase(p.x, p.y, dt, G, 1); this.animate(dt, 7); }
  else { this.state = 'idle'; this.animate(dt, 2.5); }
};

Enemy.prototype.endAction = function (cd) {
  this.action = null;
  this.actionCd = cd;
  this.state = 'idle';
  this.actionT = 0;
};

Enemy.prototype.actCleave = function (dt, G, p, dp) {
  const dur = 0.75;
  this.state = 'attack';
  this.frame = clamp(Math.floor(this.actionT / dur * 3), 0, 2);
  if (this.actionT < dur * 0.5) this.faceTarget(p.x, p.y);
  if (!this.didSwing && this.actionT >= dur * 0.55) {
    this.didSwing = true;
    this.meleeSwing(G, this.def.reach, 1);
    G.shake(1.6, 0.35);
  }
  if (this.actionT >= dur) this.endAction(this.phase === 2 ? 0.7 : 1.1);
};

Enemy.prototype.actSlam = function (dt, G, p, dp) {
  const dur = 1.15;
  this.state = 'attack';
  this.frame = clamp(Math.floor(this.actionT / dur * 3), 0, 2);
  if (this.actionT < 0.45) {
    this.faceTarget(p.x, p.y);
    this.z = this.actionT * 34;                 // rear up
  } else if (this.actionT < 0.72) {
    // leap toward the player
    const a = Math.atan2(p.y - this.y, p.x - this.x);
    moveBody(this, Math.cos(a) * 200 * dt, Math.sin(a) * 200 * dt, G.map);
    this.z = Math.max(0, 15 - (this.actionT - 0.45) * 55);
  } else if (!this.didSwing) {
    this.didSwing = true;
    this.z = 0;
    Sound.play('slam');
    G.shake(4.5, 0.55);
    G.effect('dust', this.x, this.y, { fps: 12, scale: 3.4 });
    G.effect('slashDark', this.x, this.y - 6, { fps: 14, scale: 2.6 });
    if (dist(this.x, this.y, p.x, p.y) < 58) p.hurt(this.def.dmg * 1.2, this.x, this.y, G);
    // shockwave ring of globs
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      G.spawnProjectile({
        x: this.x + Math.cos(a) * 14, y: this.y - 8 + Math.sin(a) * 10,
        vx: Math.cos(a) * 105, vy: Math.sin(a) * 105,
        dmg: this.def.dmg * 0.55, team: 'enemy', sprite: 'glob', r: 5, life: 1.1, impact: 'goo'
      });
    }
  }
  if (this.actionT >= dur) { this.z = 0; this.endAction(this.phase === 2 ? 1.0 : 1.6); }
};

Enemy.prototype.actSpit = function (dt, G, p, dp) {
  const dur = 1.0;
  this.state = 'attack';
  this.frame = clamp(Math.floor(this.actionT / dur * 3), 0, 2);
  this.faceTarget(p.x, p.y);
  const shots = this.phase === 2 ? 5 : 3;
  for (let i = 0; i < shots; i++) {
    const at = 0.42 + i * 0.12;
    if (!this['spat' + i] && this.actionT >= at) {
      this['spat' + i] = true;
      const spread = (i - (shots - 1) / 2) * 0.26;
      const base = Math.atan2(p.y - 8 - (this.y - 18), p.x - this.x) + spread;
      G.spawnProjectile({
        x: this.x + Math.cos(base) * 12, y: this.y - 18 + Math.sin(base) * 8,
        vx: Math.cos(base) * 145, vy: Math.sin(base) * 145,
        dmg: this.def.dmg * 0.7, team: 'enemy', sprite: 'glob', r: 6, life: 2, impact: 'goo'
      });
      Sound.play('cast');
    }
  }
  if (this.actionT >= dur) {
    for (let i = 0; i < 5; i++) this['spat' + i] = false;
    this.endAction(this.phase === 2 ? 0.9 : 1.4);
  }
};

Enemy.prototype.actSummon = function (dt, G, p, dp) {
  const dur = 1.3;
  this.state = 'idle';
  this.animate(dt, 4);
  if (!this.didSwing && this.actionT >= 0.6) {
    this.didSwing = true;
    Sound.play('boss');
    const n = 3;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + Math.random();
      const sx = this.x + Math.cos(a) * 46, sy = this.y + Math.sin(a) * 40;
      const type = Math.random() < 0.5 ? 'skeleton' : 'ghoul';
      // place on ground the summon's body actually fits on
      const spot = G.map.nearestFreeFor(sx, sy, ENEMY_DEF[type].r + 1, 8);
      const e = new Enemy(type, spot.x, spot.y);
      e.aggroed = true;
      e.fromBoss = true;
      G.enemies.push(e);
      G.effect('goo', spot.x, spot.y - 8, { fps: 14, scale: 1.4 });
    }
    G.toast('The Warden calls its dead.');
  }
  if (this.actionT >= dur) this.endAction(1.8);
};

// ------------------------------------------------------------------- NPCs

function NPC(def) {
  Actor.call(this, def.x, def.y);
  Object.assign(this, def);
  this.set = Art.act[def.sprite];
  this.r = 7;
  this.baseX = def.x; this.baseY = def.y;
  this.think = Math.random() * 2;
  this.wx = 0; this.wy = 0;
  this.talk = 0;
}
NPC.prototype = Object.create(Actor.prototype);
NPC.prototype.constructor = NPC;

NPC.prototype.update = function (dt, G) {
  this.talk = Math.max(0, this.talk - dt);
  if (this.wander && this.talk <= 0) {
    this.think -= dt;
    if (this.think <= 0) {
      this.think = 1.5 + Math.random() * 3;
      if (Math.random() < 0.5) { this.wx = 0; this.wy = 0; }
      else { const a = Math.random() * TAU; this.wx = Math.cos(a); this.wy = Math.sin(a); }
    }
    if (this.wx || this.wy) {
      if (dist(this.x, this.y, this.baseX, this.baseY) > this.wander) {
        const a = Math.atan2(this.baseY - this.y, this.baseX - this.x);
        this.wx = Math.cos(a); this.wy = Math.sin(a);
      }
      this.state = 'walk';
      moveBody(this, this.wx * 26 * dt, this.wy * 26 * dt, G.map);
      this.dir = dirFromVector(this.wx, this.wy, this.dir);
      this.animate(dt, 6);
    } else { this.state = 'idle'; this.animate(dt, 2.2); }
  } else {
    this.state = 'idle';
    this.animate(dt, 2.2);
    if (this.talk > 0) {
      const p = G.player;
      this.dir = dirFromVector(p.x - this.x, p.y - this.y, this.dir);
    }
  }
};

// ------------------------------------------------------------ projectiles

function Projectile(o) {
  Object.assign(this, o);
  this.life = o.life || 2;
  this.angle = Math.atan2(o.vy, o.vx);
  this.spin = o.spin || 0;
  this.rot = 0;
  this.frame = 0;
  this.animT = 0;
  this.remove = false;
  this.hits = 0;
  this.pierce = o.pierce || 1;
}

Projectile.prototype.update = function (dt, G) {
  this.life -= dt;
  this.animT += dt * 14;
  this.frame = Math.floor(this.animT);
  this.rot += this.spin * dt;
  const nx = this.x + this.vx * dt, ny = this.y + this.vy * dt;
  if (G.map.isSolidPx(nx, ny)) { this.burst(G); return; }
  this.x = nx; this.y = ny;
  if (this.life <= 0) { this.remove = true; return; }

  if (this.team === 'player') {
    for (const e of G.enemies) {
      if (e.dead || (this.hitSet && this.hitSet.has(e))) continue;
      if (dist(this.x, this.y, e.x, e.y - 8) < this.r + e.r) {
        e.hurt(Math.round(this.dmg), this.x, this.y, G, false);
        Sound.play('hit');
        (this.hitSet = this.hitSet || new Set()).add(e);
        if (++this.hits >= this.pierce) { this.burst(G); return; }
      }
    }
  } else {
    const p = G.player;
    if (!p.dead && dist(this.x, this.y, p.x, p.y - 8) < this.r + p.r) {
      if (p.hurt(this.dmg, this.x, this.y, G)) { this.burst(G); return; }
    }
  }
};

Projectile.prototype.burst = function (G) {
  this.remove = true;
  G.effect(this.impact || 'hit', this.x, this.y, { fps: 20 });
};

// ---------------------------------------------------------------- pickups

function Pickup(kind, x, y, data) {
  this.kind = kind;         // 'gold' | 'item'
  this.x = x; this.y = y;
  this.data = data;
  this.z = 10;
  this.vz = 55 + Math.random() * 35;
  const a = Math.random() * TAU, s = 20 + Math.random() * 30;
  this.vx = Math.cos(a) * s; this.vy = Math.sin(a) * s;
  this.life = 60;
  this.animT = Math.random() * 4;
  this.remove = false;
  this.magnet = false;
  this.settled = false;
}

Pickup.prototype.update = function (dt, G) {
  this.life -= dt;
  this.animT += dt * 8;
  if (this.life <= 0) { this.remove = true; return; }

  const p = G.player;
  const d = dist(this.x, this.y, p.x, p.y);

  if (!this.settled) {
    this.vz -= 260 * dt;
    this.z += this.vz * dt;
    if (this.z <= 0) {
      this.z = 0;
      if (this.vz < -30) { this.vz *= -0.4; } else { this.settled = true; this.vz = 0; }
    }
    this.x += this.vx * dt; this.y += this.vy * dt;
    this.vx *= Math.pow(0.02, dt); this.vy *= Math.pow(0.02, dt);
    if (G.map.isSolidPx(this.x, this.y)) {
      const f = G.map.nearestFree(this.x, this.y, 4);
      this.x = f.x; this.y = f.y; this.vx = this.vy = 0;
    }
  } else if (d < 46) {
    // drift toward the player once they're close
    const s = lerp(220, 40, clamp(d / 46, 0, 1));
    const a = Math.atan2(p.y - this.y, p.x - this.x);
    this.x += Math.cos(a) * s * dt;
    this.y += Math.sin(a) * s * dt;
    this.z = lerp(this.z, 6, dt * 6);
  }

  if (d < 12 && !p.dead) {
    this.remove = true;
    G.collect(this);
  }
};
