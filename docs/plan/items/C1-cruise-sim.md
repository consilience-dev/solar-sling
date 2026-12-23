# C1 · Cruise simulation core (the 3D flight)

**Milestone** M1 · **Size** M · **Risk** medium · **Depends on** F0, contracts v1.1, F1 · **Blocks** C2, G3, X1

Read first: `plan/04-cruise-spec.md` (all, it is the specification), `src/contracts/cruise.ts`, `events.ts`, `balance.ts`, `plan/02-tech-architecture.md` §5, §7.

## Goal
`src/sim/cruise/index.ts` exporting an object that satisfies `CruiseSimApi`, implementing the spec tick for tick, deterministic and allocation-free in `step`.

## Write-set
`src/sim/cruise/**`; one line in `src/sim/index.ts` (`export * as cruise from './cruise/index';`).

## Requirements
1. Spec §2 (start), §3 (the ten-step tick, exactly in order), with all maths through `@/core/dmath`. The purity checker rejects local variables named like browser globals (`self`, `window`, `process`, …).
2. Plane-crossing tests (rings, flybys, arrival) use the position linearly interpolated at the plane between the previous and current tick positions.
3. `src/sim/cruise/fixtures.ts`: hand-authored `LegSpec`s for tests, bots and the app before the leg generator exists: `fxStraight` (one destination dead ahead, nothing else), `fxFork` (three destinations at bearings −0.2, 0, +0.2 with rings, 10 hazards, 12 pickups, one rogue with a flyby ring), `fxHazards` (one of each hazard kind on the axis), `fxCore` (dense debris, short physical length). Plus `validateLeg` in `src/sim/cruise/validate.ts` (finite numbers, rings ordered by z, destinations on the far plane, hazards inside the leg volume, the clean-line guarantee of spec §5 checked numerically).
4. A simple reference autopilot `src/sim/cruise/autopilot.ts` implementing `CruisePolicy`: steer toward the next pending ring of the target destination, or the destination itself, with proportional control and a fuel-saving dead band. Used by tests and later by bots.
5. Every invariant test in spec §6 (nine), plus: the autopilot on `fxFork` reaches each of the three destinations from bearing 0 with entry quality ≥ 0.8 and reports the fuel used at `w = 0.5, 1.5, 3.0` (the numbers go in the evidence pack; the planner uses them to tune steering costs).
6. `src/sim/cruise/README.md`: how to drive the sim and anything you had to interpret.

## Acceptance
All tests pass in `npm run verify`; performance ≥ 300,000 ticks/s on `fxFork`; evidence pack includes the autopilot fuel table.

## Out of scope
Rendering (C2), the leg generator (G3), run-level logic (E1).

## Addendum v1.1 (follow-up PR; contracts v2 are in `/mnt/project-files/plan/contracts/`)
Implement cruise spec §3a and the changed lines of §3 steps 5–8: dodge, ram window and demolition, the reset rule, flow, clean rings and ring fuel, `pickupCount`, and the new result fields. New invariants 10 and 11 in spec §6. Update the fixtures with pad chains, two blooms and a debris cluster spaced one dodge apart (spec §5 "Pads"), and teach the autopilot to dodge through a ring it would otherwise miss by less than `dodgeDistance`. Your three interpretations in PR 15 are confirmed: one crash per contact episode, a dead-centre hit deflects sideways, and a tow never takes the last 0.05 rations.
