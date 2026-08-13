# assets/

Hand-drawn art that replaces the generated sprites. Empty by default — the game
runs entirely on the procedural art in `js/art.js` until you put something here.

```
assets/sprites/   actor sheets (player, NPCs, monsters)
assets/props/     single-image props (trees, buildings, furniture)
```

Nothing in this folder is picked up automatically. A file is only used once it
is registered in `SPRITE_OVERRIDES` or `PROP_OVERRIDES` at the top of
`js/assets.js`, which also documents the sheet format.

The short version:

1. `Art.exportSheet('bandit')` in the browser console downloads `bandit.png`
   laid out one animation per row, frames left to right, and prints the manifest
   that describes it. `Assets.expected('bandit')` prints the layout without
   downloading anything.
2. Repaint it. Keep the grid — same cell size, same row order, same frame counts
   — and it drops straight back in. Transparent background.
3. Save it here and add `bandit: 'assets/sprites/bandit.png'` to
   `SPRITE_OVERRIDES`.

Different cell size? Use the long form with `fw`, `fh` and the anchor `ax`/`ay`
(where the feet meet the ground). If a file is missing or the sheet is the wrong
size the game logs a warning and keeps the generated sprite, so a half-finished
art pass never breaks anything.

Sprites live on the game's art grid, where one tile is 32×32 pixels. The
generated hero is 64×80 actual pixels — the screen upscales the whole frame by a
whole number, so there is no benefit to authoring finer than the cell size you
declare. Draw bigger cells instead: that is what `fw`/`fh` are for.

One thing that is *not* in art pixels: a prop override's `solid` box. Collision
is measured in world units, two art pixels to the unit.

See `CLAUDE.md` for the full workflow.
