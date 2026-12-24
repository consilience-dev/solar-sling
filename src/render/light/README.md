# render/light

A yard (`sim/light`) as a ship near light speed sees it. Everything in it is at rest on the map, so the relativity
chunk gives the exact picture: from where each ray comes, its colour and its strength.

- `openYard(canvas, quality)` gives the game's renderer and a `YardView`. Call `load(yard)` once, then `update(moment,
  frame)` and `game.render(frame)` for each frame. `marks()` tells where the gate, the way, the nose and the bodies are
  in the picture, for signs over it.
- Brightness is not true to life. Light from ahead would drown the picture, so bodies and sky each take a share of it
  (`TUNING.beam`), and the sky dims as the level rises (`TUNING.canopy`).

The page is `src/app/light`: `npm run light`. Its stills are `npm run shots -- --filter yard-`.

`hole/` is a black hole seen from a ship near light speed. Light comes in two stages: the hole bends it on its way to
where the ship is (`light-paths.ts` works out the angles for each frame, `lens.ts` puts them into the sky's own shaders
at the seams of the relativity chunk), and then the ship's speed crowds it together ahead. Every star is drawn twice,
once for each side of the hole. `body.ts` adds the dark disc and the gas. The page is `src/app/pass`: `npm run pass`. Its
stills are `npm run shots -- --filter pass-`.

If the relativity chunk changes, `light-paths.test.ts` says which seam is gone.

**May import:** `contracts`, `core`, `sim`, `render/*`. Enforced by `npm run boundaries`.
