# src/render/cruise/sky

The view out of the windscreen: the Milky Way from wherever the ship is, and the stars that stream past.

**May import:** the same as `src/render/cruise`.

## Use

`../index.ts` mounts it with `registerCruiseLayer(cruiseSkyLayer)`, which replaces the built-in `sky` and `stars`. Import from `./sky/layer`, because `./sky` is the built-in `sky.ts`.

Elsewhere, call `createCruiseSky(backdrop, ctx)`. Then `update(frame, progress)` every frame, before the main pass and after `setRelativity`. `cubeMap` is the finished picture at rest, for lensing and reflections. It is `null` until the bake is done, and it has no point stars.

## How it works

1. `bake.ts` marches through the galaxy model (`glsl/galaxy.glsl`) and stores **physics, not colour**, in two cube maps: old and young starlight with their temperatures, then hydrogen, oxygen, dust depth and scattered light.
2. A 64-pixel preview is ready at once. The start of the leg, then its end, follow in strips, one strip per frame. `progress` blends the two.
3. `glsl/shade.glsl` turns the physics into light for each pixel at its Doppler factor. At speed nothing is hand-animated.
4. `stars.ts` is one draw call. Far stars follow the shape of the galaxy. Near stars live in a grid of cells that moves with the ship, and a recycled cell gets new places for its stars.
5. `half.ts` works out the colours of the painted sky at half size just before the frame. The painted sky has no detail that needs more, and it is the costly part.

## Kinds of place

A leg starts and ends at a system, and each system has a kind of place (`SkyPlace`). `place.ts` turns kind and seed into the mood of the sky and its subject. Side, height, size, tilt and age of the subject come from the 2D painting of the same system (`skySubject`), pushed off the nose where it would hide the target. `glsl/hero.glsl` paints the subject, and `stars.ts` adds its point stars. The start is given to `createCruiseSky`, the end to `headFor` once the target is known. Without a place the sky is the plain one of the region.

## Tuning

| To change                                | Edit                                                |
| ---------------------------------------- | --------------------------------------------------- |
| Shape of the galaxy                      | `MODEL` in `bake.ts`                                |
| Brightness at a distance from the centre | `TUNING.gain` in `galaxy.ts`                        |
| Gas, haze, region tint                   | `DEFINES` in `sky.ts`, `TUNING.clouds` in `bake.ts` |
| Warm band, indigo darks                  | `BAND_*` and `TUNING.indigo` in `sky.ts`            |
| Mood and scale per kind of place         | `MOODS` in `place.ts`                               |
| Dust lanes along the band                | `LANE*` in `MODEL` in `bake.ts`                     |
| How bright the glow may get              | `TUNING.glowCap` in `sky.ts`                        |
| Star counts, colours, brightness         | `STAR_COUNTS` and `TUNING` in `stars.ts`            |

## Checks

`npm run shots -- --filter sky-` draws the pictures. `sky-checks` fails if a star is more than 1e-4 from `core/lorentz.aberrate` or if the sky at rest differs from its bake. `sky-bake-faces` fails on visible cube seams. The four `sky-brightness-*` shots measure the finished frame at five speeds and fail if any patch of the glow is brighter than 0.70 of white, or 0.80 with the stars on.
