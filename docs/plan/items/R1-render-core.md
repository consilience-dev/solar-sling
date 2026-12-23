# R1 · Render core, HDR post chain, quality tiers, body registry

**Milestone** M1 · **Size** L · **Risk** medium · **Depends on** F0 · **Blocks** T2, C2 (R2–R6 can run in parallel with it)

Read first: `plan/02-tech-architecture.md` §4, §6; `plan/08-art-bible.md` §2, §5, §6, §7; `plan/reference/render-types.ts`; `src/contracts/view.ts`.

## Goal
The rendering backbone: a `GameRenderer` with an HDR frame graph and the full post chain, shared uniforms and GLSL chunks, quality tiers with dynamic resolution, and a body-view registry with placeholders so scenes render before the real body shaders exist.

## Speed requirement
Push the type file and the shot-discovery change first, as a tiny PR within 15 minutes: `src/render/core/types.ts` (exactly `plan/reference/render-types.ts`) and shot discovery via `import.meta.glob('/src/render/**/*.shot.ts', { eager: true })` (each module default-exports a `ShotDef` or an array). Other render items are waiting on those two things.

## Write-set
`src/render/core/**`, `src/render/post/**` (except `post/filters/**`, owned by R12), `src/render/shots/**`, `src/render/shaders/noise.glsl`, `palette.glsl`, `common.glsl`, `src/render/bodies/registry.ts`, `src/render/bodies/placeholder.ts`.

## Requirements
1. `createRenderer(): GameRenderer` (contract in `view.ts`). `transit` and `cruise` are pluggable: `registerTransitView(factory)`, `registerCruiseView(factory)`; until registered, built-in debug views draw simple shapes (circles for bodies, a dot for the ship) so the app item can integrate early.
2. Frame graph exactly as art bible §5 steps 1–6 and 9 (steps 7–8 are R12; leave named hooks `postFilters: PostFilter[]` between grade and FXAA). HDR `HalfFloatType` targets, MSAA by tier, resize-safe, no per-frame allocations.
3. Bloom: 13-tap downsample / tent upsample mip chain with soft-knee threshold. Tonemap: AgX-style curve plus the "punchy" saturation; exposure parameter; Cruise auto-exposure (luminance from the smallest bloom mip, eye-adaptation time 0.8 s, clamp 0.4–2.5).
4. Separate **overlay layer**: objects on `Layers` channel 1 are drawn after tonemapping (no bloom threshold abuse, never painterly-filtered) but with an additive glow option. Document how views put gameplay marks there.
5. `RenderContext` with `shared` uniforms updated every frame, chunk registry + `glsl()` (uses F0's `resolveIncludes`), blue-noise texture generated at startup (void-and-cluster or R2 sequence, 64² tiled, deterministic).
6. GLSL chunks: `noise` (hash11/21/31/33, value noise, simplex 2D/3D, fbm with octaves param, ridged fbm, domain warp, voronoi with cell id), `palette` (five-stop palette sampling from a `vec3[5]` uniform, cosine palette), `common` (sRGB/linear, luminance, remap, rotate, dither). Export the eight palettes of art bible §3 as `PALETTES: Record<PaletteId, THREE.Color[]>` (linear) and the gameplay colours as `GAME_COLORS`.
7. Quality tiers per art bible §6 as data; `setQuality`; **dynamic resolution**: EMA of frame time, step the scale by 0.05 within the tier's range to hold 16.6 ms (disabled when `document.hidden` or in shot mode). Boot benchmark `pickTier()`: render a fixed heavy test for 20 frames and choose a tier (always returns `high` under SwiftShader/shot mode, detect by `WEBGL_debug_renderer_info`).
8. Context loss: handle `webglcontextlost/restored` by rebuilding targets and notifying views.
9. `stats()` including GPU time via `EXT_disjoint_timer_query_webgl2` when available.
10. Body registry: `registerBodyView(type, factory)`, `createBodyView(body, ctx)`; placeholders for all six `BodyVisual` types (emissive sphere tinted by type, black disc for black holes) so nothing ever fails to draw.
11. Shot support: implement `ShotContext.present` and the glob discovery. Shots to ship: `post-ramp` (HDR ramp 0–16 with colour patches: checks tonemap, no banding), `post-bloom` (bright points and bars on dark indigo), `post-palettes` (all eight palettes as soft gradients with fbm), `post-overlay` (overlay lines over a bright background stay crisp), `core-placeholders` (one placeholder of each body type, lit).

## Acceptance
* `npm run verify` and `npm run shots -- --filter post` pass; every shot reviewed against art bible §7 (no banding in `post-ramp`: a test computes the count of distinct luma steps along the ramp and requires dithering to break 8-bit plateaus).
* Unit tests: tier table, DRS controller (step response), include resolver integration, palette conversion.
* A 60-line usage note in `src/render/core/README.md` for the other render items (how to make a material that uses `shared`, how to add a shot, how to use the overlay layer).

## Out of scope
Real body shaders (R3, R4, R7–R9), backdrops (R5), relativity chunk and LUTs (R2), painterly and pixel filters (R12), the Transit and Cruise scenes (T2, C2).
