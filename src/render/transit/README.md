# src/render/transit

Transit scene, overlays, camera.

**May import:** `contracts`, `core`, `three`, and `sim/index.ts` (pure helpers only)

Enforced by `npm run boundaries`.

## Add a layer (hazards, fields)

```ts
registerTransitLayer((spec, ctx) => ({
  object,
  update(prev, curr, frame, events) {},
  dispose() {},
}));
```

- `object` joins the stage scene: sim `(x, y)` is world `(x, y, 0)` and +z faces the camera. `LAYER_Z` names the depth slots.
- World glow stays on layer 0 (bloom, tonemapping). Crisp marks go through `toOverlay` from `../core/overlay`.
- `transit.transitSim.bodyState(spec, body, t, out)` from `@/sim` gives body positions.
- Interpolate with `frame.alpha`: `t = prev.t + (curr.t - prev.t) * alpha`.
- Every stage load creates the layers again and disposes the old ones.

## How the stage is drawn

- `view.ts` owns the scene. Importing `index.ts` registers it as the Transit view.
- `stage.ts` interpolates one frame. `camera.ts` follows the ship. During a swing it frames the anchor body and the ring to go for next (`StageFrame.next`).
- `marks.ts` rebuilds all gameplay marks every frame into three instanced batches in `overlay/`. `effects.ts` answers events.
- The saucer is drawn larger than its collision size when the view is zoomed out. `shipShade.ts` and the white brackets keep it easy to find.
- `power.ts` measures how hard the ship is being swung. The trail, streaks, beam and the wind-up, combo and medal readouts all read it.

## Two clocks

The app can run the sim several times faster than real time. `info.dt` is wall time, `simDt` in `view.ts` is the sim time that passed. Anything tied to motion (camera hand-overs, the ship's trail, the spin, effects) uses `simDt`. Effects are capped at twice real speed so they stay visible. Zoom and shake use wall time.
