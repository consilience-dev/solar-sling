# F0 · Repository scaffold, verify gate, shot harness, CI

**Milestone** M0 · **Size** M · **Risk** medium · **Depends on** nothing · **Blocks** everything

Read first: `plan/02-tech-architecture.md` (all), `plan/11-process.md` (§8, §9), `plan/contracts/` (all files, once present).

## Goal

A repository in which every other item can start immediately: it builds, tests, lints, renders a headless screenshot, and has the shared contracts and folder skeleton in place.

## Speed requirement

Other builders are waiting on you. Work in two pushes:

* **Push A (aim: within 20 minutes).** Skeleton that passes `npm run verify`: package files, configs, folder tree with a `README.md` in each `src/*` folder stating its purpose and import rules, the contracts copied in, the stub `core` modules below, a canvas that clears to a colour. Commit straight to `main`, then publish it (GitHub if the repo exists, and always the bundle from `11-process.md` §9). Update `/mnt/project-files/handoff/STATUS.md` with `F0 | push-A-done`.
* **Push B.** Everything else in this brief, through a normal PR (or bundle).

## Write-set

Everything at the repo root, `tools/`, `.github/`, `src/app/` (minimal boot only), `src/render/shots/` (harness + one smoke shot), `src/core/` (stubs only, see below), `docs/`. You create the folder skeleton for all other `src/*` folders but put only a README in them.

## Requirements

1. **Toolchain** exactly as in `02-tech-architecture.md` D8 and §8: Node 22, npm with a committed lockfile, `vite@8`, `typescript@7`, `vitest@5`, `three@0.188` + `@types/three`, `preact@11`, `@preact/signals`, `playwright-core` (system Chrome at `/usr/bin/google-chrome`, overridable with `CHROME_BIN`), `@biomejs/biome@2`, `tsx`, `pngjs`. `typescript-eslint` is not compatible with TypeScript 7, so do not use ESLint. If Biome cannot be made to work in 15 minutes, use `oxlint` + `prettier` and say so in HANDOFF.
2. **tsconfig**: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes: false`, `moduleResolution: bundler`, `target: ES2022`, path alias `@/*` → `src/*` (mirrored in Vite and Vitest).
3. **Contracts**: copy every file from `/mnt/project-files/plan/contracts/` to `src/contracts/` unchanged, plus an `index.ts` barrel if one is not provided. They must type-check. If the folder is still empty when you reach this step, create `src/contracts/README.md` only and note it; the integrator will land the contracts.
4. **Core stubs** so dependants compile from minute one. Signatures are fixed by `src/contracts/core-api.ts`; item F1 replaces the bodies. For now:
   * `src/core/dmath.ts` wraps native `Math` functions (marked `// TODO(F1)`),
   * `src/core/prng.ts` implements `sfc32` seeding via `splitmix32`, `derive`, `float`, `range`, `int`, `pick`, `normal`,
   * `src/core/vec.ts` basic Vec2/Vec3 helpers,
   * `src/core/lorentz.ts` throws `not implemented (F1)` in each function.
5. **Scripts** exactly as named in `02-tech-architecture.md` §8. `verify` must finish in under 60 s on the container at this stage.
6. **Boundary checker** `tools/check-boundaries.mjs`: parses `import … from` in `src/**/*.ts(x)` and enforces the table in §3 of the architecture doc and the banned globals for pure folders (`window`, `document`, `Math.random`, `Date.now`, `new Date`, `performance.`, and native `Math.(sin|cos|tan|atan2|exp|log|sinh|cosh|tanh|asinh|atanh|pow|hypot)` outside `src/core/dmath.ts`). Include a self-test with fixture files.
7. **GLSL**: `.glsl` imported with `?raw`; `src/render/core/glsl.ts` exports `resolveIncludes(src, chunks)` handling `#include <name>` recursively with a cycle guard, with tests.
8. **Shot harness** as specified in `02-tech-architecture.md` §6: registry type `ShotDef { id; width?; height?; expect?: {minLuma?, maxLuma?, minCoverage?, maxClipped?}; setup(ctx): Promise<void> | void }`, URL handling (`?shot=`, `?scale=`), `window.__shot`, runner `tools/shots.mjs` with `--filter`, `--scale`, `--out`, metrics and `report.json`. Ship one shot `smoke-gradient` (a full-screen shader with noise and a few bright points) to prove the path. The runner must exit non-zero on page errors, timeouts (60 s per shot) or failed expectations.
9. **Test hooks**: `window.__sling` object with `ready` and no-op `step/setInput/getState` placeholders typed from contracts; `npm run e2e` boots the built game headless and asserts `ready` and zero console errors.
10. **`tools/doctor.sh`** prints Node, npm, Chrome version, whether WebGL2 initialises headless, CPU count and free memory. `npm run doctor`.
11. **index.html**: `<title>Solar Sling</title>` immediately followed by `<meta name="claude:search" content="Solar Sling is a space arcade game. You pilot a flying saucer that slingshots around stars and planets and flies between star systems toward the centre of the Milky Way. Colourful painterly nebulae, physics-based relativistic visuals. Genre: one-button orbital slingshot roguelike.">`; viewport meta; a full-window canvas `#game`; a `#ui` overlay root.
12. **Build output** works from a relative path (`base: './'`), fonts bundled locally, no external URLs. Add a test that greps `dist/` for `http://` or `https://` references outside comments and licence headers.
13. **CI** `.github/workflows/ci.yml` per §9 of the architecture doc (ubuntu-latest, Node 22, installs Chrome via `browser-actions/setup-chrome` or uses the runner's Chrome; uploads `out/`).
14. **CLAUDE.md** at the root = `plan/11-process.md` §8 verbatim, followed by a "Commands" table and the folder map. **README.md** with a quick start.
15. Copy the plan snapshot to `docs/plan/`.

## Acceptance

* Fresh clone: `npm ci && npm run verify:full` passes on the container.
* `npm run shots -- --filter smoke` writes `out/shots/smoke-gradient.png` (non-black) and `report.json`.
* Boundary checker fails on each fixture violation and passes on the real tree.
* A deliberately broken shot expectation makes the runner exit non-zero.
* Evidence pack per `11-process.md` §4, including the smoke shot.

## Out of scope

Any gameplay, real shaders, UI screens, deployment to Pages (item D1).
