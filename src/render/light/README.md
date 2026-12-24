# render/light

A yard (`sim/light`) as a ship near light speed sees it. Everything in it is at rest on the map, so the relativity
chunk gives the exact picture: from where each ray comes, its colour and its strength.

- `openYard(canvas, quality)` gives the game's renderer and a `YardView`. Call `load(yard)` once, then `update(moment,
  frame)` and `game.render(frame)` for each frame. `marks()` tells where the gate, the way, the nose and the bodies are
  in the picture, for signs over it.
- Brightness is not true to life. Light from ahead would drown the picture, so bodies and sky each take a share of it
  (`TUNING.beam`), and the sky dims as the level rises (`TUNING.canopy`).

The page is `src/app/light`: `npm run light`. Its stills are `npm run shots -- --filter yard-`.

**May import:** `contracts`, `core`, `sim`, `render/*`. Enforced by `npm run boundaries`.
