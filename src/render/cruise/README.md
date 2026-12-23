# src/render/cruise

The 3D flight between systems: chase camera, relativistic sky, hazards, pickups, navigation layer and effects.

**May import:** `contracts`, `core`, `three`, and `sim/index.ts` (pure helpers only). Enforced by `npm run boundaries`.

## Use

Import `@/render/cruise` before `GameRenderer.init`. It registers itself as the Cruise view.
Call `setTargetCam(on)` on the view (`CruiseGameView`) for the target camera.

## Two layers

| Layer                | Position                            | Holds                                                       |
| -------------------- | ----------------------------------- | ----------------------------------------------------------- |
| World                | where things **appear** (aberrated) | sky, stars, dust motes, clouds, rogue bodies                |
| Navigation and cargo | where things **are**                | rings, reticles, outlines, icons, inset, debris, pods, fuel |

The player steers by the second layer. Everything in the first must include `<relativity>`.

## Add scenery

```ts
registerCruiseLayer((leg, ctx, camera) => ({
  object,
  replaces: ['sky', 'stars'], // built-ins that are then not created: sky, stars, nebulae, clouds
  update(prev, curr, frame, events) {},
  dispose() {},
}));
```

Camera and relativity uniforms are already set when `update` runs. Optional: `prepare` (offscreen work), `contextRestored`.

## Files

| File                                   | Holds                                                                      |
| -------------------------------------- | -------------------------------------------------------------------------- |
| `view.ts`                              | assembles everything, order of the frame                                   |
| `camera.ts`, `pose.ts`, `rig.ts`       | chase and target camera, interpolation, saucer with dodge flip             |
| `sky.ts`, `gas.ts`, `stars.ts`         | sky cube map baked at rest, emission colour table, point stars             |
| `motes.ts`, `clouds.ts`, `rogues.ts`   | near dust streaks, dust and dark clouds, planets and dwarfs                |
| `solids.ts`, `sparks.ts`, `effects.ts` | debris and cargo, all small lights, event effects                          |
| `marks.ts`, `nav.ts`                   | drawing for the navigation layer, and what goes on it                      |
| `landmarks.ts`                         | far lights of rock fields, nebulae, wrecks and pulsars; reads v7 landmarks |
| `mastery.ts`                           | dodge and flow state for the drawing code                                  |

Effects and look-ahead distances use the speed on screen, which `view.ts` measures from the ship's movement per real second, because the app runs the sim faster as the ship speeds up.

The horizon tilts by at most 0.3 rad (17°) in a turn and the saucer leans about 35° further than the horizon. A camera that tilts the full 35° itself makes up/down steering feel skewed.

Sizes in `marks.ts` and `nav.ts` are pixels on a 1080-line screen.
