# src/render/core

Renderer, frame graph, quality tiers, shared uniforms and the overlay layer.

**May import:** `contracts`, `core`, `three`, and `sim/index.ts` (pure helpers only). Enforced by `npm run boundaries`.

## Make a material

Write linear HDR colour. Star cores go above 4, bloom starts at 1. Do not tonemap, gamma-correct or dither.

```ts
import fragment from './thing.glsl?raw'; // starts with: #include <common> / <noise> / <palette>

const material = new ShaderMaterial({
  glslVersion: GLSL3,
  uniforms: { ...ctx.shared, uStops: { value: PALETTES.indigo } }, // spread shares the live uniforms
  vertexShader,
  fragmentShader: ctx.glsl(fragment),
});
```

- `ctx.shared` updates itself every frame: `uTime`, `uResolution` (world pixels), relativity, lookup textures, blue noise.
- Every `src/render/shaders/<name>.glsl` works as `#include <name>`. Use `ctx.registerChunk` for chunks kept elsewhere.
- `samplePalette(uStops, t)` takes a `uniform vec3 uStops[5]`: 0 deep, 0.25 shadow, 0.5 mid, 0.75 bright, 1 accent.
- Read tier numbers (particles, raymarch steps, bake size) from `TIERS[ctx.quality.tier]`.
- `ctx.quality` is what gets drawn, and can be lower than the player's choice: `autoQuality.ts` lowers the resolution and then the tier when frames stay slow. A tier change does not reload the scene, so numbers read at load time apply from the next load.
- Keep output finite and below 60,000. The chain contains a NaN or infinite pixel, but may draw it dark.
- MSAA smooths geometry edges only up to moderate brightness. Fade very bright shapes out in the shader.

## Draw a body

```ts
registerBodyView('star', createStarView); // in bodies/star/index.ts, which bodies/all.ts finds and loads
```

`createBodyView(body, ctx)` uses it, or a tinted placeholder when nothing is registered.

## Put gameplay marks on the overlay

```ts
scene.add(toOverlay(ring)); // call it after adding children
material.color.copy(GAME_COLORS.anchor).multiplyScalar(2); // above 1 = glow, the hue stays
```

- Overlay objects draw after tonemapping at full canvas resolution. Their colours are exact, and bloom, exposure and the painterly filter never touch them.
- They always cover the world: there is no depth test against it. Hide marks behind a planet yourself.
- The world is darkened slightly around marks so they read on bright clouds. Glow is weaker over white.
- Draw aim and path lines at least 2 px wide. One-pixel lines vanish on bright clouds.
- Use normal blending. Additive marks also cover what is behind them.

## Add a view

```ts
registerTransitView((host) => ({
  scene,
  camera,
  load,
  update,
  dispose,
  resize,
  prepare,
  contextRestored,
}));
```

- Change the look through `host.post`: `exposure`, `autoExposure`, `lift` (region palette `deep`), `aberration` (beta), `bloom`.
- Do offscreen work in `prepare`. Redraw baked textures in `contextRestored`.
- Without a registered view, a debug view draws placeholders, rings and a dot for the ship.

## Add a shot

Default-export a `ShotDef` or an array from any `*.shot.ts`, then run `npm run shots -- --filter <id>`.

```ts
setup({ ctx, present, width, height, seed }) {
  present(scene, camera, { exposure: 1, bloom: 1 }); // the real post chain, once
}
```

`backgroundPlate(ctx, fragment)` in `../shots/plate.ts` gives a full-screen backdrop.

## Add a post filter

`registerPostFilter((ctx) => filter)` from `../post/chain.ts`. It runs between the grade and FXAA; see `PostFilter` in `../post/params.ts`. With `stage: 'final'` it writes the canvas itself and may choose the world size.
