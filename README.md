# Hollowbrook — Chapter I

A small top-down action RPG in the spirit of *Dink Smallwood* and *Diablo*, running
entirely in the browser on desktop and mobile.

**To play: open `index.html`.** That's it — no build step, no server, no install.
It works straight off the filesystem (`file://`) as well as from any static host.

## What's in it

Chapter I, *The Blight of Hollowbrook*, is a complete arc: talk to the Elder, cross
the Wildwood, take the Barrow Key off a bandit chief, descend two floors of a crypt,
and kill the thing at the bottom.

- **Four areas** — Hollowbrook village, the Wildwood, and two floors of the Barrow.
- **Six NPCs** with quest-aware dialogue, two shops, and a signposted village.
- **Fifteen enemy types** across five AI styles (contact, melee, ranged, flyer,
  lunge) plus a mini-boss and a three-move boss with a second phase. Each one has
  its own sight range, field of view and hearing, and none of them can see, chase
  or shoot through a wall.
- Levels, XP, gold, loot, potions, an inventory, and equippable weapons/armour/trinkets.
- Torch-lit dungeons, destructible barrels, chests, and a save file.

## Controls

| | Desktop | Mobile |
|---|---|---|
| Move | `WASD` / arrows | left-thumb virtual stick (touch anywhere on the left) |
| Attack | `Space` / `J` / left-click | sword button |
| Cast | `Q` / `K` / right-click | star button |
| Drink potion | `H` / `1` | potion button |
| Talk / open / enter | `E` / `F` / `Enter` | scroll button, or tap the prompt |
| Inventory | `I` / `Tab` | `BAG` chip |
| Pause menu | `Esc` / `P` | `‖` chip |
| Mute | `M` | pause menu |

Screen shake can be set to Off, Reduced or Full in the pause menu; it defaults to
Reduced and is remembered between sessions.

## How it's built

No images, no audio files, no dependencies — every asset is generated at load time:

- `js/art.js` rasterises all sprites, tiles, props and effects pixel-by-pixel onto
  offscreen canvases, at two pixels per world unit — a tile is 32×32 of texture and
  the hero is 64×80. Characters come from one parametric humanoid drawing routine,
  so a new NPC is a palette and a head style. Trees grow from a recursive branch
  structure rather than a ring of blobs, so no two are alike. Terrain seams are
  softened by baked overlays that spill each material a few pixels into its
  neighbour, so grass, sand and moss don't read as a grid of squares.
- `js/ui.js` carries a hand-drawn bitmap font — 94 glyphs, 8 pixels to a capital
  — drawn on a finer grid than the world so it gains detail without taking up
  more room. Nothing on screen is antialiased, at any window size.
- `js/audio.js` synthesises every sound and the ambient music with WebAudio.
- `js/world.js` generates the maps from seeded RNG — hand-placed landmarks for the
  village, noise-driven forest for the Wildwood, rooms-and-corridors for the Barrow.
  The same seed always produces the same world.

The world renders to a small pixel buffer that is whole-number scaled up to fill
the screen, so it stays crisp at any resolution and adapts to portrait or
landscape; the interface is drawn over it at native resolution. How much world is
on screen, how many pixels the art is drawn with, and how large the interface is
are three separate settings — see `CLAUDE.md`.

```
index.html
css/style.css
js/    util.js  art.js  assets.js  audio.js  input.js  world.js
       entities.js  quest.js  ui.js  game.js
tools/ headless.js  swcanvas.js  smoke.js      (development only — never shipped)
```

Progress is saved to `localStorage` (Save Game in the pause menu); if storage is
blocked the game still runs, it just won't remember you.

## Replacing the art

The generated sprites are meant to be drawn over. Every sprite set can be exported
as a single PNG sheet from the browser console — `Art.exportSheet('bandit')`, or
`Art.exportAll()` for the lot — repainted in any editor, and dropped back in by
registering the file in `js/assets.js`. Sheets come out at the art resolution
(the hero's cells are 64×80), and a redraw may use any cell size you like. If the file is missing or the wrong shape,
the game logs a warning and keeps the generated art, so a half-finished art pass
never breaks anything. See `CLAUDE.md` for the full workflow.

## Development

`node tools/smoke.js` boots the game headlessly — no browser, no dependencies —
and checks spawns, terrain blending, line of sight, enemy perception, screen
shake, every menu screen and save/load. It can also rasterise frames to PNG for
a look at a change; see `CLAUDE.md`.
