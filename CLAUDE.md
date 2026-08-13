# Hollowbrook — working notes

Notes for whoever (or whatever) picks this up next. The README is for players;
this is for changing the code.

## Running and checking

- **Play it:** open `index.html`. No build, no server, no dependencies. Works
  from `file://`.
- **Verify a change:** `node tools/smoke.js` — boots the real game headlessly
  and checks spawns, terrain blending, line of sight, perception, the shake
  budget during a boss fight, every menu screen, and save/load. Takes ~3s and
  exits non-zero on failure. Run it before calling anything done.
- **Look at a frame:** `tools/headless.js` can rasterise to PNG without a
  browser (`tools/swcanvas.js` is a small software Canvas2D).

  A `render: true` frame now costs a full-resolution blit, which the browser
  does on the GPU but this rasteriser does in JS — use `render: false` (as the
  smoke test does) for long scripted walks and only turn it on to shoot.

  ```js
  const H = require('./tools/headless.js').boot({ render: true });
  H.newGame();
  H.hold('KeyW', 120);        // hold a key for two seconds
  H.shot('/tmp/frame.png', 3); // screenshot, 3x nearest-neighbour
  ```

`tools/` is development only. `index.html` never loads it and it ships nothing.

## Layout

```
index.html        loads every script in order — there are no modules
css/style.css
js/util.js        TILE/RES/TPX, math, RNG, value noise, pixel primitives, Store
js/art.js         ALL generated art: tiles, terrain blends, sprites, props, FX, icons
js/assets.js      optional hand-drawn overrides that replace generated art
js/audio.js       WebAudio synthesis: every sound effect and the music
js/input.js       keyboard / mouse / multitouch, virtual stick and buttons
js/world.js       GameMap, the map builder, and the four area generators
js/entities.js    items, Player, Enemy + AI, NPC, Projectile, Pickup
js/quest.js       dialogue, objectives, chapter script
js/ui.js          bitmap font, HUD and menus (laid out in world units)
js/game.js        boot, main loop, rendering, state machine, save/load
```

Every file is an IIFE assigned to a `const` in the shared global scope, so
**load order in `index.html` matters**: `util` → `art` → `assets` → everything
else. Anything referenced at load time (not call time) must come earlier.

## Coordinate systems

Four of them, and mixing them up is the most common way to break rendering.

| space | unit | notes |
|---|---|---|
| tile | 1 tile = `TILE` = 16 world units | map arrays, generators |
| world unit | the game's coordinate space | positions, radii, ranges, touch targets |
| art px | `RES` = 2 per world unit, so `TPX` = 32 per tile | every canvas in `art.js` |
| interface px | `view.uiPx` screen px each | **all UI layout** |
| font px | `fontPx` screen px each, finer than the above | glyphs only |
| screen px | art px × `view.scale` | what the visible canvas is measured in |

**There are two canvases.** The world is rasterised into an offscreen buffer at
art-pixel density (`wg` in `game.js`) and then blitted onto the visible canvas,
scaled up by the whole number `view.scale`. The visible canvas runs at native
resolution and the interface is drawn straight onto it. That split is what lets
text use a finer pixel than the world does — see *The size of the interface*.

**The physics and the art no longer share a grid, and that is deliberate.**
World units are what the game thinks in — a wolf's `sight` of 150 means 150
world units and always has. `RES` decides only how many pixels that world is
*painted* with. Raising it buys detail without touching one gameplay number:
the renderer multiplies by `RES` on the way to the screen and `view.scale`
drops to compensate, so the world keeps the size it had and gains pixels.

The world buffer is `view.bw × view.bh` **art pixels**; `view.uw × view.uh` is
that same viewport in world units (`bw / RES`). Zooming means changing how many
world units fit, which these two constants set:

```js
const VIEW_MIN_W = 200, VIEW_MIN_H = 125;   // game.js, in WORLD UNITS
```

`resize()` picks the largest integer scale that still shows at least that much
world. A desktop window lands around **250×150 world units visible**, drawn
into a ~500×300 buffer. Lower those constants to zoom in; raise them to zoom
out. Because a world unit is now two art pixels, the usable zoom steps are
coarser — a window may land one step further out than it used to.

Consequences worth remembering:

- In `render()`, `camX`/`camY` are art pixels (`Math.round(cam.x * RES)`) and
  `camU`/`camV` the same camera in world units. An entity blits at
  `o.x * RES - camX`. Forget the `* RES` and everything drifts toward the
  origin at half speed.
- Anything from `art.js` — sprite `w/h/ax/ay`, prop canvases, icons — is in art
  pixels. Prop `solid` boxes are the exception and stay in world units, because
  they are collision, not picture.
- `drawLighting` scales light radii by `(bh / RES) / 250` and then by `RES`, so
  torchlight covers the same fraction of the screen at any zoom.
- **UI is authored in interface pixels** and drawn through `uiLayer()`, which
  scales the visible context by `view.uiPx`. `Input` reports pointers in the
  same units — the canvas fills the window, so that is just `clientX / uiPx` —
  and UI functions receive `view.iw`/`view.ih` as their `bw`/`bh`.

## Art, and replacing it by hand

All art is rasterised at load by `art.js` onto offscreen canvases, at `RES`
pixels per world unit. Humanoids come from one parametric routine
(`drawHuman`), drawn into a 32×40 body box on a padded 64×80 canvas, so a new
NPC is a palette plus a head style — see `buildActors`.

Not everything has been redrawn at the higher resolution. Tiles, humanoids, the
beasts, the boss, trees, pines, bushes, rocks and houses are authored natively
in art pixels. The smaller props, the FX and the UI icons still use their
original one-pixel-per-world-unit code and go through `mkCanvasUp()`, which
returns a canvas `RES` times larger with the context pre-scaled — so every
`fillRect` lands on an exact 2×2 block. They are the right size and no more
detailed than they were; that is the obvious place to keep going.

A sprite set (`Art.act[name]`), with every measurement in art pixels:

```js
{ w, h,          // frame box in world px
  ax, ay,        // anchor inside the frame — where the feet touch the ground
  scale,         // extra draw scale (the child NPC uses 0.72)
  shadow,        // half-width of the drop shadow, 0 for none
  anim,          // { 'walk_down': [canvas, ...], ... }
  get(state, dir, frame), len(state, dir), has(state, dir) }
```

Animation rows are `<state>_<facing>`: state in `idle|walk|attack|dead`, facing
in `down|up|side`. `side` is drawn facing **right** and mirrored for left.
Lookups fall back, so a set with only `*_down` works in every direction.

**The lookups go through `this.anim` deliberately.** Actors hold a direct
reference to their set, so an override can swap the frames in place at any
time and everything already on the map picks it up.

### Swapping in hand-drawn sprites

1. In the browser console: `Art.exportSheet('bandit')`. This downloads
   `bandit.png` — one row per animation, frames left to right — and prints the
   manifest describing it. `Art.exportAll()` does the lot plus a JSON manifest.
   `Assets.expected('bandit')` prints the layout without downloading.
2. Repaint the PNG. Keep the grid (same cell size, same row order, same frame
   counts) and it drops straight back in. Transparent background.
3. Save as `assets/sprites/bandit.png` and register it in
   `SPRITE_OVERRIDES` at the top of `js/assets.js`:

   ```js
   bandit: 'assets/sprites/bandit.png'
   ```

   To change the cell size — which you will want, hand-drawn art needs more
   room — give the full form with `fw/fh/ax/ay` and an explicit `rows` list.
   `PROP_OVERRIDES` does the same for `Art.props`.

If a file is missing or the sheet is the wrong size, the loader warns and keeps
the generated sprite. A half-finished art pass never breaks the game.

Two constraints worth knowing before drawing:

- Sprites live on the **art grid**, where a tile is `TPX` = 32×32. The
  generated hero is 64×80 actual pixels, upscaled by the view. Authoring larger
  still and setting `scale: 0.5` works but throws the extra detail away.
- Loading a local PNG taints the canvas, so `Art.exportSheet` will fail for any
  sprite you have already overridden. Export first, then override.

## The size of the interface

`view.uiScale` is how many art pixels one interface pixel spans, and it is the
single knob for how much screen the HUD, panels and text take up. It is **1**
on anything desktop-sized, i.e. half of `RES`, so the interface is drawn at
half the scale of the world; only a display where the world is barely upscaled
at all (`view.scale` 1) keeps the second art pixel. `view.uiPx = uiScale ×
scale` is the same thing in screen pixels, and is what `uiLayer()` scales by.

**Do not raise `uiScale` to give the font more room.** It scales every panel,
bar and menu row with it, and because `view.scale` lands on 2 for a very
ordinary window — a 1280×800 laptop with browser chrome is within 40px of the
boundary, which sits at a viewport height of 662 — doing so doubles the whole
interface for a large slice of users. The font gets its resolution from its own
pixel instead; see *Text*.

Two things must *not* shrink with it, and both are handled through
`view.uiPerWorld` (interface pixels per world unit):

- **Touch targets.** `Input.buttons` quote `rw`/`dx`/`dy` in world units and
  `layout()` converts; the joystick radius likewise. A thumb needs the same
  patch of glass whatever size the HUD is. `UI.drawTouch` multiplies its own
  constants by `worldPer` for the same reason.
- **Anything positioned in the world** — the interaction prompt, floating
  damage numbers — which is placed at `x * view.uiPerWorld` inside `uiLayer`.

Icons are the other special case: they are art-pixel canvases drawn at `RES`
pixels per authored pixel, so `icon()` divides by `RES` (not by `uiScale`) to
give a 12-pixel icon 12 interface pixels. At `uiScale` 1 that is an exact 2:1
nearest-neighbour halving, which for art built from 2×2 blocks recovers the
original drawing rather than blurring it.

## Text

`ui.js` carries its own bitmap font and does not touch `fillText`. The browser
font was the one thing on screen that wasn't pixel art: at these sizes it
antialiases every glyph into grey, and an integer upscale then magnifies that
grey into soft blocks. Hence `GLYPHS` — each character authored as `#` and `.`
in a 10-row cell: capitals and digits on rows 0–7, x-height on rows 3–7,
descenders on rows 8–9.

**The font has its own, finer pixel.** `fontPx` is the number of screen pixels
a glyph pixel spans. `setScale()` aims it at the height the old six-row face
had on screen — that face drew one row per interface pixel, so the target is
`CAP_UNITS × uiPx` screen pixels, and eight rows share it. At `uiPx` 3 that
gives `fontPx` 2: a capital is 16 screen pixels made of 8 rows rather than 18
made of 6. This is only possible because the interface is drawn onto the native
canvas rather than the upscaled world buffer. `text()` resets the transform and
rasterises in screen pixels; `textW()` converts back to interface pixels for
the callers. Eight rows of capital is what lets `a`, `e`, `o` and `s` each have
a real counter instead of looking alike.

`fontPx` has a floor of 2. At `uiPx` 2 the target is 12 screen pixels, which
eight rows cannot divide; the larger of the two candidates is the readable one,
so text is a third bigger there than the old face was. Every other size lands
within 11% of where it was.

**`lineH()` is not a constant.** A glyph cell is a whole number of font pixels,
so how much *interface* space a line of text occupies depends on how the two
grids divide — about 6.7 at `uiPx` 3 and a full 10 at `uiPx` 2. A panel that
packs rows against its bottom edge has to ask rather than assume; the inventory
derives its whole vertical rhythm from it. That is the one thing that breaks
quietly when `fontPx` changes.

- Blank columns are trimmed when a glyph is first used, which is what makes the
  font proportional: `i` costs one column, `m` costs five.
- `size` is still quoted in the old point sizes; `fontScale()` turns it into a
  whole-number glyph multiplier, so 7/8/9 all mean "body text" and only the
  headings (16, 22) come out bigger. Nothing is ever scaled fractionally.
- `tools/smoke.js` clicks every pause-menu row at real screen coordinates. A
  mismatch between where the interface draws and where `Input` thinks the
  pointer is does not show up in a screenshot — only in rows that refuse to
  answer.
- Add a glyph by adding a key to `GLYPHS`. Unknown characters draw as a space.
- `fit()` truncates with an ellipsis; use it wherever a name shares a row with
  a right-aligned value, or long items will collide.

**Full-screen menus must size themselves from `bh`.** A menu laid out at fixed
pitch runs its last row into the hint line at the bottom of a short viewport.
The pause menu, the title, the death screen, the shop list and the inventory
all compute their row height from the space actually available and slide up to
meet it; the dialogue box measures its wrapped text and shrinks to fit. Copy
that if you add another.

A side benefit: text now renders in headless screenshots, because it is
`fillRect` like everything else and `tools/swcanvas.js` never implemented
`fillText`.

**The title-screen wordmark is not this font.** Before this bitmap font
existed, every string in the game — this one included — was drawn with the
browser's own `fillText`, straight onto the small buffer that then got
integer-scaled to fill the window. A real font, antialiased at only a handful
of source pixels and then blown up blocky, bleeds a soft halo around every
stroke that no amount of deliberate pixel art quite reproduces on purpose.
`drawWordmark()` (via `buildWordmark()`, cached in `wordmarkCache`) recreates
exactly that, only for `HOLLOWBROOK`: real `fillText` in a bold monospace,
rendered small onto its own offscreen canvas, then `drawImage`-scaled up onto
the (already `imageSmoothingEnabled = false`) interface canvas. The shadow,
outline and fill are the exact three passes the very first version of `text()`
did. Everything else keeps the crisp per-screen-pixel font — this is the one
deliberate exception, not a style to spread further.

Because it goes through real `fillText`, this is one of the few things
`tools/swcanvas.js` cannot rasterise (its `fillText` is a documented no-op) —
a headless screenshot of the title screen will show no wordmark at all.
Changes here need checking in an actual browser.

## Terrain blending

A square grid reads as squares wherever two terrains meet. `art.js` bakes, for
each terrain and each of 8 directions, four ragged overlays of that terrain's
own texture spilling 4–16 art pixels into the neighbouring tile, plus detached
tufts.
`world.js buildEdges()` works out once per map which overlays each tile needs;
the render loop just blits them after the base tile.

The `TERRAIN` table in `art.js` drives it:

- `prio` — higher spills onto lower. **Equal means no seam**, which is why
  `GRASS` and `GRASS2` stay interchangeable and the four stone floors don't
  fight each other.
- `src` — which texture to sample, so `FLOWERS` bleeds as plain grass rather
  than scattering petals across a road.
- Tiles **absent** from the table never bleed and never receive: walls, void,
  wood, bridge, carpet. Their hard edges are intentional. Add a tile to the
  table and it joins the system; nothing else needs changing.

## Collision and placement

`GameMap.boxBlocked(x, y, r)` is the one true test: a body is `r` wide and
`0.85r` tall measured **up from the feet**, so heads pass in front of walls.
Movement (`moveBody`) and every placement use it. It is in **world units** —
collision never sees an art pixel.

Rules that keep monsters out of the scenery:

1. **Any new spawn goes through `map.nearestFreeFor(x, y, r, maxR)`**, never a
   bare `isSolid` check on one tile. A tile can be free while a body standing
   on it is not. `Builder.done()` re-seats every generated enemy and NPC this
   way, `loadMap` does it again on load (positions come from saves too), and
   the boss's summons do it individually.
2. `Enemy.unstick()` runs every frame and shoves anything that has ended up
   inside geometry — from knockback, from `separate()` pushing packs apart, or
   from a body simply being wider than the gap — back onto open ground.

3. **Anything that moves a body must test the position it actually moves to.**
   Two separate bugs came from not doing that, and both showed up as monsters
   living inside trees:
   - `moveBody`'s corner-slip probed `(x, y ± 6)` and then landed the body on
     `(x, y ± 2.1)`. Passing the probe says nothing about the destination, so a
     chase could walk straight into scenery — and it did so every frame, right
     after `unstick()` had just pulled the body out.
   - `separate()` shoved overlapping bodies apart with no collision test at
     all, at the very end of the frame, so a pack pressed against a tree
     oscillated in and out of it forever. It now slides along whichever axis is
     still open.

   `tools/smoke.js` walks 150-odd bodies into walls from random angles to keep
   the first one fixed.

Without (1) two of the Wildwood's spawns started inside trees; without (2)
about three of forty-two ended up wedged after fifteen seconds of play; (3) was
worth roughly one persistently-embedded wolf per three playthroughs.

Also note: `setTile(x, y, null)` writes 0 = `T.VOID` = solid, because the tile
array is a `Uint8Array`. `Builder.path()` used to do exactly that and lined the
Wildwood stream with invisible walls. If a tile argument can be null, guard it.

## Enemy perception

Nothing charges or shoots through a wall. Per-enemy fields in `ENEMY_DEF`:

| field | meaning |
|---|---|
| `sight` | how far it sees, within its facing cone |
| `fov` | half-angle of that cone; `Math.PI` means "senses all round" |
| `hear` | radius it notices you at regardless of facing (scent, echolocation) |
| `leash` | how far it chases from where it woke before going home |

`Enemy.senses()` polls a few times a second rather than every frame. Both sight
and hearing are gated on `map.hasLOS()` — a bat should not echolocate through
granite. Slimes and bats sense all round but barely see; wolves and ghouls have
big `hear` because they smell you; archers see far in a narrow cone.

Related behaviour, all in `entities.js`:

- Waking plays a sound, shows a `!` marker (`alertT`) and alerts anything within
  90px that can see the waker.
- Being hit always wakes, from any direction.
- Losing sight for 3.5s, or straying past `leash`, sends it home (`returning`).
- The player's sword swings and spells call `G.makeNoise(x, y, r)`; enemies in
  range with line of sight investigate.
- Ranged AI keeps a cached `shotOk` and **re-checks line of sight at the moment
  of release**, so stepping behind a pillar mid-draw actually works. With no
  lane, archers close in instead of shooting masonry.
- `Enemy.chase()` commits to a sideways detour for half a second when a wall
  keeps refusing the move. It is not pathfinding; it stops pursuers grinding
  into corners.
- The boss wakes on entering `map.bossRoom`, or on sight — not on proximity
  through a wall.

If you add an attack, gate it on `hasLOS`/`hasClearShot`.

## Screen shake

`G.shake(mag, dur)` is a single decaying impulse: a new knock only replaces the
current one if it is stronger than what remains of it, and the amplitude eases
out as `(t/dur)²` with a smooth multi-sine wobble rather than per-frame random
offsets (which read as vibration, not impact). Magnitude is capped at 6.

The old version held full amplitude for its whole duration and re-armed on
*every landed hit*, so a boss fight was one continuous shake. Landing a blow no
longer shakes at all — deliberately. Current callers:

| event | mag / dur |
|---|---|
| player takes damage | 1.8 / 0.30 |
| boss cleave | 1.6 / 0.35 |
| boss slam | 4.5 / 0.55 |
| boss wakes / changes phase | 3.0–4.0 / 0.7 |

`Screen Shake: Off / Reduced / Full` lives in the pause menu and persists.
**Reduced (×0.5) is the default.**

## Save data

`localStorage`, and `Store` degrades quietly when storage is blocked.

- `hollowbrook_save_v1` — quest stage, area state (opened chests, live enemy
  positions/HP), map return points, player stats and inventory. Bump the `v`
  field if the shape changes; `loadGame` rejects anything else.
- `hollowbrook_opts_v1` — settings (currently just `shake`).
- `hb_sound` — mute flag.

## Odds and ends

- Maps are generated from fixed seeds, so the same seed always gives the same
  world. `World.reset()` clears the cache; a new game calls it.
- The well sits in the middle of the village square and blocks the road through
  it. That is intentional level furniture — walk around it. (Scripted walks in
  tests have to route around it too.)
- `separate()` pushes overlapping enemies apart; bosses are exempt.
- Effects, floats and the camera keep updating while the world is frozen for a
  menu — see the `frozen` flag in `updateWorld`.
