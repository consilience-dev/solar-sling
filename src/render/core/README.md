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

## Bake a texture over several frames

Never bake at once when a leg loads. Everything takes turns in one queue, `ctx.bakes`, with about 4 ms of GPU a frame.

```ts
const bake = ctx.bakes.add({
  name: 'star-cube', // things with one name share what was measured for a slice
  order: BAKE_ORDER.goal, // preview, goal, sky, near, later
  ms: 2, // your guess for one slice on a laptop, until it is measured
  meshes: [quad], // what the slices draw, so that its shaders compile in the background first
  slice() {
    renderer.setRenderTarget(cube, face); // the queue puts target and autoClear back
    renderer.render(quad, camera);
    return ++face < 6; // true while there is more to do
  },
});
bake.want(); // each frame it is on screen: it goes before others of its order
bake.isDone; // show the plain version until then
bake.finish(); // now, for a shot
bake.again(); // from the start: reset your own counter first. Call it in contextRestored
bake.cancel(); // in dispose
```

- Keep a slice below 4 ms: a side, or a strip of one with a scissor. A slice that costs more waits until it was saved up.
- Let a 64 px version with `BAKE_ORDER.preview` stand in until the real one is done, and fade between the two.
- `isLazy: true` bakes only in frames that call `want`. Use it for what belongs to a system that may never be reached.
- In shots every frame bakes by your `ms` alone, so that the same frames bake the same slices on every machine.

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

## What is drawn sharp

The world is drawn with fewer pixels than the screen has, and scaled up. The ship and the point stars are not: they are laid over it at the screen's own resolution (`sharp.ts`, `../post/sharp-pass.ts`), and stay sharp when the world's resolution drops. Bloom, exposure, colour and the bending of a `bend` filter treat both alike.

- `TumblingShip`, `DressedHull` and `SkyStars` do this by themselves. For another ship: `toSharp(hull, { middle, reach })`.
- **The hull covers the world's picture.** Something transparent that can be between the camera and the ship needs `toFront(object)`: it stays in the world and is drawn once more over the hull, tested against the hull's depth.
- Solid things in front of the ship hide it by the world's depth. Bodies cast by rays have to write `gl_FragDepth`.
- **Stars are hidden by the alpha of the world's picture.** Solid things write alpha 1. What dims the sky writes how much it hides, with `One, OneMinusSrcAlpha` or normal blending. Added light may write any alpha. A sky that has stars over it writes 0.
- Drawing a scene outside the post chain: `seeingAll(camera, () => renderer.render(scene, camera))`, or ship and stars are missing.
- With a filter of the stage `final`, all of it is drawn in the world as before.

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

## Tune for one kind of computer

`platformOf(renderer)` in `platform.ts` says what is true of the graphics chip, such as `hasTiles`. Ask it for that, never for the chip's name, so that the next platform only needs a row in `KINDS`. A platform changes how the picture is asked for, never how it looks.

Only Apple chips are tuned so far. For later:

- **Phones and tablets** (Adreno, Mali, Apple's own) draw in tiles too. Time `hasTiles` on them first, then a lower `maxCanvasDpr`.
- **Intel graphics in laptops**: short on memory speed. Time fewer samples and fewer bloom levels.
- **NVIDIA and AMD cards on Windows**: they have power to spare. Time a higher world resolution.

Time every change on the machine itself, with the old and the new one after the other in one run. The cloud has no graphics card.

`registerPostFilter((ctx) => filter)` from `../post/chain.ts`. It runs between the grade and FXAA; see `PostFilter` in `../post/params.ts`. With `stage: 'final'` it writes the canvas itself and may choose the world size. With `stage: 'bend'` it moves the picture about, ship and stars too.
