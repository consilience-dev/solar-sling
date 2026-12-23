# T1 · Transit simulation core (the 2D slingshot)

**Milestone** M1 · **Size** L · **Risk** high (planner reviews) · **Depends on** F0, contracts v1.1, F1 (merged) · **Blocks** B1, T2, G2 validation, X1

Read first: `plan/03-transit-spec.md` (all, it is the specification), `plan/05-relativity-spec.md` §2–§3, `src/contracts/transit.ts`, `system.ts`, `events.ts`, `balance.ts`, `plan/02-tech-architecture.md` §5, §7.

## Goal
`src/sim/transit/index.ts` exporting an object that satisfies `TransitSimApi`, implementing the spec tick for tick, deterministic, allocation-free in `step`, fast enough for solver bots.

## Write-set
`src/sim/transit/**`; one line in `src/sim/index.ts` (`export * as transit from './transit/index';` — create the file if missing; C1 and E1 add their own lines).

## Requirements
1. Implement every section of the spec: bodies on rails (§3), the tick order (§4) exactly, fields and steering (§5), tether engage/advance/release with spin and decay (§6), boost with Oberth (§7), collisions and heat (§8), all five hazards (§9), pickups and scoop (§10), docking (§11), clocks and hunger (§12), `predict` and `releasePreview` (§6.5, §13), `result`, `hash`, `clone`, `copyInto`.
2. All transcendental maths through `@/core/dmath`; relativistic composition through `@/core/lorentz`. No `Math.random`, no `Date`. The purity checker also rejects local variables named like browser globals (`self`, `window`, `process`, …), so avoid those names.
3. `step` must not allocate: preallocate scratch vectors in module scope or on the state (private `_` fields), reuse event objects is **not** required (events may allocate), but body-state caches are reused. Cache body states once per tick.
4. `src/sim/transit/fixtures.ts`: hand-authored `SystemSpec`s used by tests, bots and the app before generators exist. At least: `fxSunlike` (star at rest, five planets on counter-clockwise circular orbits with Kepler speeds, one with a moon, one gas giant with a scoop band, 20 pickups, radius 520), `fxBinary` (two stars orbiting the barycentre plus two circumbinary planets), `fxBlackHole` (horizon, ISCO decay, spin zone, heat disk), `fxBelt`, `fxPulsar` (two beams), `fxFlare`, `fxShell`, `fxJet`, `fxDock` (station with a dock goal), `fxEccentric` (a planet with e = 0.6), `fxEmpty` (one star, nothing else). Each must pass a `validateSpec` you also write here for now (`src/sim/transit/validate.ts`: ids equal indices, parents precede children, anchor `minRadius > radius`, rings inside the stage disc, three entry lanes, finite numbers, body speeds < 0.6). G2 will reuse `validateSpec`.
5. Every invariant test in spec §14 (twelve), plus unit tests for Kepler positions and velocities against a finite-difference check, eccentric-orbit periapsis and apoapsis distances, and each event type being emitted exactly when specified.
6. A scripted "golden path" test on `fxSunlike`: a fixed input tape that performs three swings and exits coreward with `dw > 0.2`, asserting the final `w`, `exitBearing`, pickups and hash. (You will need to search for a good tape with a small script; commit the tape.)
7. `src/sim/transit/README.md`: how to drive the sim, the list of private state fields, and anything in the spec you had to interpret.

## Acceptance
All tests pass in `npm run verify`; the performance test prints ≥ 300,000 ticks/s on the container for the 12-body fixture; the evidence pack shows the golden-path numbers and an ASCII or SVG plot of the path (write `out/transit/golden.svg` from a test helper) so a reviewer can see the three swings.

## Out of scope
Rendering (T2), bots (B1), generators (G2), run-level logic (E1).
