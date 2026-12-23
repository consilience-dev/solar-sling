# R3 · Star shaders (all luminosity classes)

**Milestone** M1 · **Size** M · **Risk** medium · **Depends on** F0, `render-types.ts` · Parallel with R1, R2, R4

Read first: `plan/08-art-bible.md` §1, §2, §4 "Stars", §7; `plan/reference/render-types.ts`; `StarVisual` in `src/contracts/system.ts`; look at `plan/reference/inspiration-3*.png` and `-4*.png` for mood.

## Goal
`BodyViewFactory<StarVisual>` that makes every star in the game look alive and painterly, in both the top-down Transit view and the Cruise chase view.

## Write-set
`src/render/bodies/star/**` (register with the body registry in your `index.ts`; if R1's registry is not merged yet, export the factory and add the one-line registration on rebase).

## Requirements
1. One factory covering `lumClass`: `dwarf, giant, supergiant, whiteDwarf, brownDwarf, wolfRayet`, driven by `tempK` (2,400–45,000 K), `activity`, `coronaScale`, `seed`.
2. Surface: animated granulation (cell size and speed by class), spots, limb darkening, HDR core > 4.0; colour from temperature (use R2's `blackbodyLinearRGB` if merged, otherwise a local Planck × colour-matching fit in `star/tempColor.ts`, marked for replacement).
3. Corona and halo billboards, prominences at the limb, class-specific extras exactly as the art bible recipe (giant convection cells, white-dwarf glint, brown-dwarf bands, Wolf–Rayet wind shell).
4. `update(frame, radius)` supports a pulsing radius (Cepheids) without popping; animation is driven by `frame.time` only.
5. Works with `uRel*` uniforms present (include the relativity chunk when available; at β = 0 nothing changes).
6. Budget: ≤ 3 draw calls per star, fragment cost dominated by ≤ 5 fbm octaves; a LOD switch when the star covers fewer than 24 px.
7. Shots (each 1280×720 on a dark indigo backdrop with a few faint stars, through the full post chain when R1 is merged, otherwise a local minimal tonemap): `star-sunlike` (5,800 K dwarf), `star-red-dwarf` (3,200 K, high activity), `star-blue-giant` (25,000 K), `star-red-giant` (3,800 K giant filling 60% of the frame height), `star-white-dwarf`, `star-brown-dwarf`, `star-wolf-rayet`, `star-lineup` (all seven side by side at relative gameplay sizes), `star-small` (five stars at 20–40 px to check LOD).

## Acceptance
Shots reviewed against art bible §7 with at least three documented iterations (include the before and after PNGs). No visible noise tiling, no hard billboard edges, no banding in halos. Unit test: factory returns a view for every class and disposes without leaks (geometry, material, texture counts return to baseline).

## Out of scope
Flares and other hazards (T2 overlays), compact objects (R7, R8).
