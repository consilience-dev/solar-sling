# The new look, in motion

Studies of the look that PG picked from numbered pictures (`handoff/LOOK/round-*` in the project files, goals in `GOALS.md`).
`*.shot.ts` are the stills. `places/` are the same things in motion, on a page that also times them (`npm run looks`).

## Adding or changing a place

Make or edit `places/<name>.place.ts`. Its default export is a list of `PlaceDef` (see `places/types.ts`). It registers itself.

- `make(kit)` builds it once. `kit` has the renderer, the game's shader context, a clock in seconds, and `volume`: noise with its
  slope in a 3D texture. `volume.glsl` reads it (`gradT`, `n1T`, `fbmT`, `ridgeT`, `farSkyT`) for a small part of the cost of the sums in `noise.glsl`.
- `move` puts the camera in place for a time and the drag of the hand. `update` and `prepare` come just before the frame.
- `sheet(...)` in `places/sheet.ts` is a full-screen shader behind everything, for things that are far away.
- The page adds the ship (with the surroundings mirrored in it), the painted sky if `hasSky`, bloom and tone.
- An element that is to go into the flight later should have the interface of `celestial/looks` and be wrapped here.
- `parts` is what "without" leaves out in the timing, and `setLevel('light')` is the simplified version.

## Looking at it

`npm run looks:frames -- --places star,star-light --times 1,9 --size 960x540` saves pictures to `out/looks`.
There is no graphics card here: true speed comes only from the button on the page, on a real machine.
Goal: under 12 ms for a whole picture at about 1.5 pixels for each CSS pixel, with `light` well under that.
