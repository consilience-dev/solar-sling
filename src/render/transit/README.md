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
- `bodyState(spec, body, t, out)` gives body positions. It is a stand-in with the sim's formulas until T1 is on `main`.
- Interpolate with `frame.alpha`: `t = prev.t + (curr.t - prev.t) * alpha`.
- Every stage load creates the layers again and disposes the old ones.

## How the stage is drawn

- `view.ts` owns the scene. Importing `index.ts` registers it as the Transit view.
- `stage.ts` interpolates one frame. `camera.ts` follows the ship, or the anchor body during a swing.
- `marks.ts` rebuilds all gameplay marks every frame into three instanced batches in `overlay/`. `effects.ts` answers events.
- `parts.ts` picks up `backdrop/index.ts` and the body shaders in `../bodies/*/index.ts` as soon as they exist.
