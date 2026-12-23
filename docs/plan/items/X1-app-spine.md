# X1 · App spine: loop, input, mode machine, debug views, test API

**Milestone** M1 · **Size** L · **Risk** high (integration) · **Depends on** F0, contracts; uses T1, C1, E1, U1, R1, A1 as they land (each has an early first PR) · **Blocks** every milestone gate

Read first: `plan/02-tech-architecture.md` §4, §5, §9; `plan/03-transit-spec.md` §15; `plan/04-cruise-spec.md` §4, §7; `src/contracts/view.ts`; `src/ui/store.ts` (U1); E1's API in `plan/items/E1-run-logic.md`.

## Goal
The thing that makes it a game: boots, runs the fixed-step loop, turns keys, mouse, gamepad and touch into sim input, walks the run through its phases, feeds the renderer, the audio and the HUD, and exposes a test API. **Playable as early as possible**: a full loop with plain debug drawing first, real views swapped in as they merge.

## Speed requirement
First PR within 40 minutes: title → Transit on `fxSunlike` → Cruise on `fxFork` → Transit on `fxBinary` → end card, drawn by the built-in debug views, with keyboard input and the `window.__sling` API. Everything missing at that moment is stubbed behind an interface, never blocked on.

## Write-set
`src/app/**`, `tests/e2e/**`, `index.html` (only to mount things).

## Requirements
1. **Loop** (`loop.ts`): accumulator at `DT`, at most 8 sim ticks per frame (then drop time), time scale (assist game speed 0.7–1.0, hit-stop, the 0.3 s soft stretch on a perfect release), pause, `visibilitychange` handling. Keeps `prev` and `curr` sim states for interpolation (use `copyInto`, no per-frame allocation).
2. **Input** (`input/`): keyboard, mouse, gamepad (standard mapping) and touch mapped per the specs' control tables to `TransitInput` and `CruiseInput`; sampled once per tick; remappable through a plain object; invert-Y option; all listeners removed on dispose. A recorded input tape format (`{tick, input}` runs) for replays and tests.
3. **Mode machine** (`modes/`): `boot → title → map → cruise → transit → upgrade → map … → finale → ending`, each mode an object with `enter, tick, frame, exit`. It calls only E1's functions to change the run. Sequence per stage: map choice → `beginCruise` → Cruise sim until outcome → `applyCruiseResult` → lane choice (if allowed) → `beginTransit` → Transit sim → `applyTransitResult` → offer → next. Death and win route to `ending`.
4. **Content source switch**: `source = 'fixtures' | 'generated'`. With fixtures it cycles T1/C1 fixtures and a tiny hand-made three-layer map. With `generated` it uses G1/G2/G3 (and B1 certification through the worker when item X3 lands). Fall back to fixtures automatically when a generator module is absent.
5. **Debug views** (`debug/`): Canvas 2D drawing of Transit (bodies, rings, tether, path prediction, pickups, hazards as outlines, HUD text) and Cruise (top-down and side strips with ship, destinations, rings, hazards). They implement the same `TransitView` and `CruiseView` interfaces and are selected when no WebGL view is registered or with `?debug=1`.
6. **Presentation wiring**: creates the renderer (R1), audio (A1, `init` on first click), the UI store (U1) and updates `HudModel` every frame from the sims and the run (including `dwPreview` from `releasePreview`, `legCostPreview` from E1, ring counts, par). Forwards `GameEvent`s to audio, render and toasts (sling quality, pickups merged, warnings). Crew lines from `content.pickLine` on their triggers when N1 is present.
7. **Camera-independent helpers** for views: calls `predict` and `releasePreview` each frame and passes them to `TransitView.update`.
8. **Test API** `window.__sling`: `ready`, `mode()`, `state()` (a JSON-safe summary), `step(n)` (advance n ticks with the current scripted input, no rendering), `setInput(partial)`, `playTape(tape)`, `startRun(config)`, `choose(nodeId | lane | card)`, `autoplay(on)` (uses C1's autopilot and, when B1 exists, a plan-following bot). Stable enough for the e2e tests and the QA bot (Q1).
9. **Robustness**: no uncaught exceptions on resize, tab hide, context loss, missing `localStorage`, zero fuel, death in any phase, or double clicks on choices. An error overlay (dev only) shows uncaught errors.

## Acceptance
* `npm run e2e`: boots the build headless, starts a run through `__sling`, plays the scripted three-stage mini-run with autoplay or tapes to the end card, asserts phases visited in order, zero console errors, and the final `RunState` summary.
* Unit tests: accumulator (tick counts for odd frame times, clamp), input mapping tables, mode transitions including every death path, HUD model derivation.
* The evidence pack includes four debug-view screenshots (title, Transit mid-swing, Cruise approach, end card).

## Out of scope
Real views (T2, C2), persistence and meta (X2), the generator worker (X3), tutorial (P2), mode transition camera work (P1).
