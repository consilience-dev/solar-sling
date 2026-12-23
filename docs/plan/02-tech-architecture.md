# 02 · Technical architecture

Status: **settled** (v1.0). Owner: planner thread. Changes go through `CHANGELOG.md` in this folder.

## 1. What the cloud containers offer (measured 2026-12-23)

| Capability | Result |
|---|---|
| CPU / RAM / disk | 4 vCPU, 15 GB RAM, about 60 GB free. **No GPU.** |
| OS / runtimes | Ubuntu 24.04, Node 22.24, npm 10.9, Python 3.13 |
| Browser | `/usr/bin/google-chrome` (Chrome for Testing 159). Headless **WebGL2 works** through SwiftShader (software). `EXT_color_buffer_float` present, max texture 8192. **WebGPU has no adapter** in headless mode. |
| Verified toolchain | `vite@8`, `typescript@7` (`tsc --noEmit` 0.3 s), `vitest@5`, `three@0.188`, `playwright-core@1.66` driving the system Chrome. A 48-step raymarched nebula at 1280×720 rendered and was screenshotted in about 6 s end to end. |
| Offline art tools | Blender 5.3 as a Python module (`pip install bpy`), Cycles CPU renders work. `ffmpeg`, ImageMagick (`convert`), Pillow, numpy. |
| Network | Allowed: npm, PyPI, GitHub (incl. raw and releases), Google Fonts, `*.googleapis.com`, `*.amazonaws.com`. Blocked: asset sites, CDNs (jsDelivr, Polyhaven, NASA SVS, Blender downloads, Playwright's browser CDN). No image or audio generation API. |
| Lint note | `typescript-eslint` does not support TypeScript 7 (peer range `<6.1`). Use Biome. |

Consequences:

1. **The only renderer builders can verify is WebGL2 in headless Chrome.** WebGPU is ruled out for v1.
2. **All art is authored as code**: GLSL shaders, procedural geometry, SVG, generated textures, synthesized audio. Nothing can be downloaded from asset sites, and that also keeps licensing clean.
3. Software rendering is slow (seconds per heavy frame) but exact. Visual work is verified with **single deterministic frames**, never a running loop.
4. Real frame rates can only be measured on a player's GPU. The game ships quality tiers, dynamic resolution and a diagnostics overlay so PG's playtest gives us numbers.

## 2. Decisions

| # | Decision | Why |
|---|---|---|
| D1 | **Browser game**, TypeScript, built with Vite into static files. | Zero install for PG, playable from a link, fully buildable and testable in the cloud. |
| D2 | **three.js r188 `WebGLRenderer` (WebGL2) with custom GLSL ES 3.00 shaders.** No WebGPU/TSL. | Verifiable headless; GLSL is what builder models write most reliably; full control for relativity and painterly shaders. |
| D3 | **One 3D world, two cameras.** The slingshot mode ("Transit") is 2D gameplay on the system's orbital plane seen top-down through an orthographic camera. The interstellar mode ("Cruise") is 3D flight with a chase camera. The same star, planet and ship objects are used in both. | PG asked that 2D images be reimagined in 3D for the 3D parts. Sharing assets makes that literal and halves the art work. |
| D4 | **Deterministic, renderer-free simulation core** in pure TypeScript at a fixed 120 Hz step, with seeded PRNG and deterministic math. Runs in Node, in a Web Worker and in the page. | Headless tests, solver bots, balance tuning, shareable seeds, and the "never impossible" guarantee all depend on it. |
| D5 | **HUD and menus in the DOM** with Preact + signals, drawn over the canvas. In-world overlays (rings, tether, trajectory) are drawn in WebGL. | Crisp text, fast to build, easy to test. |
| D6 | **Audio is synthesized** with the Web Audio API (no samples in v1). | No asset downloads; adaptive music and pitch-tracking SFX come free. |
| D7 | **Single npm package**, strict folder ownership, import boundaries checked by a script. No monorepo. | Least tooling friction for parallel agent builders. |
| D8 | TypeScript 7 for type checking, **Biome 2** for lint and format, Vitest 5 for tests, Playwright-core + system Chrome for screenshots and end-to-end runs. | All verified in the container except Biome (the scaffold item verifies it; fallback is `oxlint` + Prettier). |
| D9 | **Delivery**: static build published as a Claude Artifact (multi-file) by the integrator at every milestone, and to GitHub Pages when the repo allows it. | PG plays from a link. Artifact limits: 256 files, 32 MiB per file, 64 MiB total, no external fetches, own files by relative path only. |
| D10 | Blender (bpy) is **optional tooling**, allowed only for baking textures or impostors at build time via scripts in `tools/bake/`. Not required by any v1 item. | Keeps the pipeline simple; available if a lookdev item needs it. |

Runtime dependencies are limited to `three`, `preact`, `@preact/signals`, and self-hosted fonts from `@fontsource*` packages. Adding any other runtime dependency needs a line in `docs/plan/CHANGELOG.md` approved by the planner.

## 3. Repository layout

```
solar-sling/
  CLAUDE.md                 builder rules (generated from plan/11-process.md §8)
  index.html                game entry (also hosts the shot harness via ?shot=)
  package.json  tsconfig.json  vite.config.ts  vitest.config.ts  biome.json
  docs/plan/                snapshot of this plan
  src/
    contracts/              shared types and constants. PLANNER-OWNED. imports nothing.
    core/                   dmath, prng, vec2/vec3, lorentz, units. Pure.
    sim/
      transit/              2D slingshot simulation
      cruise/               3D flight simulation
      run/                  run state machine, economy, upgrades, scoring
    gen/
      galaxy/               galaxy map generator
      systems/              one file per system archetype + registry + validator
      legs/                 cruise leg generator
    bots/                   solvers, skill bots, certification, Monte Carlo
    render/
      core/                 renderer, HDR targets, quality tiers, frame graph
      post/                 bloom, tonemap, grade, grain, painterly, pixel
      shaders/              shared GLSL chunks (noise, relativity, blackbody, palette)
      luts/                 generated lookup textures
      bodies/               star, planet, ring, black hole, pulsar, asteroid views
      transit/              transit scene, overlays, camera
      cruise/               starfield, galaxy backdrop, nebulae, hazards, camera
      ship/                 saucer model and FX
      fx/                   particles, trails
      shots/                named deterministic shots for review
    audio/                  synth engine, SFX, music
    ui/                     Preact screens, HUD, map, components, styles
    content/                codex entries, crew lines, strings (data only)
    app/                    main loop, input, mode machine, persistence, worker entry
  tools/                    shots runner, balance CLI, certify CLI, doctor, publish helpers
  tests/                    cross-module and end-to-end tests
  .github/workflows/        ci.yml (+ pages.yml when available)
```

### Import boundaries (enforced by `tools/check-boundaries.mjs`, part of `npm run verify`)

| Folder | May import |
|---|---|
| `contracts` | nothing |
| `core` | `contracts` |
| `sim` | `contracts`, `core` |
| `gen` | `contracts`, `core`, `sim`, `content` |
| `bots` | `contracts`, `core`, `sim`, `gen`, `content` |
| `content` | `contracts` |
| `render` | `contracts`, `core`, `three`, and `sim/index.ts` (pure helpers only, e.g. body positions) |
| `audio` | `contracts`, `core` |
| `ui` | `contracts`, `core`, `content`, `preact` |
| `app` | everything |

`contracts`, `core`, `sim`, `gen`, `bots`, `content` must not touch `window`, `document`, `three`, `Math.random`, `Date`, or `performance`. They must run unchanged in Node.

## 4. Runtime architecture

```
 input ──► app/loop (fixed 120 Hz accumulator)
              │  InputFrame per tick
              ▼
        sim (run ▸ transit | cruise)  ── GameEvent[] ──► audio, ui, render/fx
              │  state (prev, curr)
              ▼
        render (interpolates prev→curr by alpha)      ui (signals from view-models)
```

* **Mode machine** (`app`): `boot → title → map → cruise → transit → upgrade → map … → finale → ending`. Each mode owns one sim and one view.
* **Fixed step**: sim advances in whole ticks of `DT = 1/120 s`. Rendering interpolates between the last two states. No sim logic reads wall-clock time.
* **Events**: each sim step appends `GameEvent`s to `state.events` (cleared at the start of the step). The app forwards them to audio, UI and render FX. Events are the only way those layers learn about discrete happenings.
* **Worker**: system generation and certification (solver bots) run in a Web Worker during the map and cruise, so results are ready before arrival. The worker bundles `core + sim + gen + bots` only.
* **State cloning**: sim states are plain data with typed arrays where hot. `clone` and `copyInto` are required so bots can search.
* **Persistence**: `localStorage` behind try/catch (it can throw in the artifact sandbox). Settings, best scores, codex unlocks, last seed.
* **Test hooks**: the page exposes `window.__sling` in dev and test builds: `{ step(n), setInput(frame), getState(), loadShot(id), ready }`.

## 5. Determinism rules

1. All randomness comes from `core/prng` streams derived from the run seed with named sub-streams (`derive(seed, 'galaxy')`, `derive(seed, 'system', nodeId)`). Never share a stream between features.
2. Sim and gen use `core/dmath` for `sin, cos, tan, atan2, exp, log, sinh, cosh, tanh, asinh, atanh, pow, hypot`. Only `+ − × ÷` and `Math.sqrt`, `Math.abs`, `Math.floor`, `Math.min/max` may be used natively. This makes seeds reproduce across browsers.
3. No iteration over object keys or `Set`/`Map` insertion order that depends on input timing. Arrays with stable order only.
4. A state hash (`sim/hash.ts`, FNV-1a over the numeric state) is part of the test suite: same seed and inputs must give the same hash on every run.

## 6. Rendering architecture

* **Frame graph** (render/core): scene → HDR `RGBA16F` target (MSAA ×4 on High/Ultra) → bloom mip chain → composite → tonemap + grade → optional painterly or pixel filter → FXAA → canvas. Dither/grain is always on to prevent banding in dark gradients.
* **Shared GLSL chunks** resolved by a tiny `#include <name>` preprocessor at import time. `.glsl` files are imported with Vite's `?raw`.
* **Relativity is a shared chunk** (`shaders/relativity.glsl`, spec in `05-relativity-spec.md`). Every world material in Cruise includes it. Transit renders with β = 0 (it is the system's rest-frame map).
* **Views are data-driven**: each body view is created from a `BodyVisual` descriptor in the `SystemSpec` (contracts). Render code never reads generator internals.
* **Bake once**: transit backdrops (nebula + far stars) are rendered once per stage into a texture and then parallax-scrolled.
* **Quality tiers** `low | medium | high | ultra` set resolution scale, raymarch steps, bloom mips, star and particle counts, and optional filters. A boot benchmark picks a tier; dynamic resolution keeps frame time under budget.
* **Budgets on a mid-range laptop GPU at 1080p, High tier**: Transit ≤ 6 ms GPU, Cruise ≤ 10 ms GPU, ≤ 300 draw calls, ≤ 1.5 M triangles, textures ≤ 256 MB. Raymarched volumes render at half resolution or lower.
* **Frustum culling is disabled** for Cruise world objects (aberration moves vertices in the vertex shader).

### Shot harness (how visuals are verified in the cloud)

* `index.html?shot=<id>&scale=<0.25..1>` renders one deterministic frame for a named shot from `src/render/shots/registry.ts` and then sets `window.__shot = { ready: true, id, meta }`.
* `npm run shots -- --filter <substr>` builds, serves, drives system Chrome with flags `--no-sandbox --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`, saves `out/shots/<id>.png` and `out/shots/report.json`.
* The runner computes sanity metrics for every shot (mean luma, share of non-black pixels, luma standard deviation, share of clipped pixels, presence of the error colour `#ff00ff`) and fails on violations declared by the shot (`expect: { minLuma, maxLuma, minCoverage, ... }`).
* Builders and reviewers open the PNGs and judge them against `08-art-bible.md`. This is the main quality gate for beauty.

## 7. Simulation performance targets

* Transit step: ≥ 300,000 ticks/s single-threaded in Node on the container.
* Cruise step: ≥ 300,000 ticks/s.
* System generation + certification: ≤ 1.5 s per system in a worker on the container (target ≤ 400 ms on a laptop).

## 8. Scripts (package.json)

| Script | Does |
|---|---|
| `dev` | Vite dev server |
| `build` | production build to `dist/` with `base: './'` |
| `typecheck` | `tsc --noEmit` |
| `lint` / `format` | Biome |
| `boundaries` | import boundary check |
| `test` | Vitest (node environment) |
| `shots` | shot harness (see above) |
| `e2e` | Playwright smoke: boots the built game, steps the sim through `window.__sling`, asserts no console errors |
| `balance` | Monte Carlo balance report to `out/balance/` |
| `certify` | generate N systems per archetype and certify them |
| `verify` | `typecheck && lint && boundaries && test && build` (the gate every PR must pass) |
| `verify:full` | `verify && shots && e2e` |

## 9. Delivery

* `npm run build` output must work from any relative path, make no external requests, and stay under the artifact limits in D9.
* `index.html` carries a `<title>` followed by a `<meta name="claude:search" content="…">` line (required by the artifact host).
* Audio, fullscreen and pointer lock only start from a click handler. No `alert/confirm/prompt`, no downloads, no service workers.
* CI (`.github/workflows/ci.yml`): `npm ci`, `npm run verify`, then `shots --filter smoke` and `e2e` with Chrome flags above, uploading `out/` as a build artifact.
