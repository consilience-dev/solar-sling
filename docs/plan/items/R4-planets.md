# R4 · Planet, moon and ring shaders

**Milestone** M1 · **Size** M · **Risk** medium · **Depends on** F0, `render-types.ts` · Parallel with R1, R2, R3

Read first: `plan/08-art-bible.md` §1, §2, §4 "Planets", §7; `plan/reference/render-types.ts`; `PlanetVisual` in `src/contracts/system.ts`; `plan/reference/inspiration-2*.png` (chunky banded planets) and `-4*.png`.

## Goal
`BodyViewFactory<PlanetVisual>` for all eight planet classes plus rings, lit by the system's stars, readable from directly above and beautiful up close.

## Write-set
`src/render/bodies/planet/**`.

## Requirements
1. Classes `rocky, lava, desert, ocean, terran, ice, gasGiant, iceGiant` from one shader family, coloured only by the visual's three-colour `palette` (plus emissive for lava and city lights).
2. Lighting from `frame.lights` (up to 2 used): wrapped diffuse, terminator width 0.15, star-coloured light, night side lifted with a dark palette tint, fresnel **rim atmosphere** by `atmosphere`.
3. Rings with stripe noise, planet-on-ring and ring-on-planet shadows, correct sorting from above and from the side.
4. `axisTilt` honoured so gas-giant bands are visible in the top-down view; slow rotation from `frame.time`.
5. Moons use the same factory (kind `moon` has a `PlanetVisual`).
6. Budget: ≤ 2 draw calls per planet (+1 for rings); LOD below 20 px (flat shaded disc with rim).
7. Provide `randomPlanetVisual(rng, classHint?)` in `planet/presets.ts` returning art-directed palettes (at least 5 hand-tuned palettes per class) for use by shots. Generators have their own presets in `src/gen`; do not import from there.
8. Shots: `planet-classes` (all eight in a 4×2 grid, lit from upper left by a 5,800 K star), `planet-gas-rings` (hero shot, ringed gas giant with a moon), `planet-terminator` (ocean and terran at half phase), `planet-two-suns` (red and blue lights), `planet-topdown` (six planets seen from exactly above as in Transit, radius 2–8 su at gameplay zoom), `planet-small` (LOD check).

## Acceptance
Shots reviewed against art bible §7 with at least three documented iterations. Planets must read as lit spheres with a rim, never flat discs or plastic balls. Unit tests: every class constructs and disposes cleanly; palettes parse.

## Out of scope
Asteroids and stations (R9), scoop-band and anchor-ring overlays (T2).
