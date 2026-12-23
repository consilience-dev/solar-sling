# G7 · The finale: Sagittarius A* and the A★ Diner

**Milestone** M4 · **Size** M–L · **Risk** high (planner reviews) · **Depends on** G2's first PR, T1 (docking, spin coupling, drag, gravity), E1 (finale retry rule) · Parallel with G4, G5, G6

Read first: `plan/06-galaxy-and-systems.md` §4 row `sgrA`; `plan/03-transit-spec.md` §5, §6.3, §8, §11 (docking), §12; `plan/07-economy-and-difficulty.md` §3 ("finale overshoot"), §7 point 3; `src/contracts/system.ts` (`DockGoal`, `SpinCoupling`, `FieldSpec`).

## Goal
`src/gen/systems/sgrA.ts`: the last stage. The player arrives at up to 0.995c and must **shed** speed to dock at the diner. Everything learned on the way in is used backwards. It must be tense for a fast player, forgiving for a slow one, and always possible.

## Write-set
`src/gen/systems/sgrA.ts`, `src/gen/systems/sgrA.test.ts`, `src/gen/systems/sgrA-brake.ts` (the reference braking policy used by the tests).

## Layout
* Stage radius 700 su, `exitBearings: []`, `dock` set.
* **The hole** at the origin: horizon 60 su (`collide: 'horizon'`), anchor ring 300, minimum 96, `decay` inside 180, `spin` zone to 270 with a fixed sense (counter-clockwise), `rate` sized so half a turn at radius 150 **against** the spin sheds about 0.7 of rapidity. A `gravity` field so that a ship below about 0.4c is captured into looping paths instead of leaving at once.
* **The hot flow**: a `drag` annulus from 100 to 260 su with a heat zone over the same range: aerobraking that costs heat. Size `k` so one full pass through sheds about 0.5 of rapidity and brings heat to about 60%.
* **S-stars**: 4 to 6 blue-white stars on eccentric orbits (eccentricity 0.6 to 0.9, periapsis 200 to 300 su), both directions, fast near periapsis (up to 0.5c). Leaving a swing **against** a star's motion is a brake; with it, a correction.
* **The A★ Diner**: a `station` (`style: 'diner'`) on a circular orbit at 420 su in the spin sense at about 0.12c, anchor ring 30. `DockGoal { body: diner, radius: 30, maxRelBeta: 0.25, holdSeconds: 1.5 }`.
* Three entry lanes; snack pods on the braking lines (the kitchen throws out samples); a few boost pickups, which a clever pilot fires **backwards** (boost along the heading opposes motion only if the ship has turned, so place them after turn-around swings).
* Backdrop: `abyss` with `coreGlow`.

## Requirements
1. Deterministic from the node seed; cosmetics and S-star orbits vary, the hole and the diner's orbit do not.
2. **Braking budget**: for arrival rapidities 1.2, 2.0, 2.6, 3.0 and 3.3 on each lane, the total braking available (counter-spin swings, flow passes, S-star slings) within 75 s of stage time is at least 1.3 × what is needed to dock. Compute it in a test from the spec's fields.
3. **Reference brake policy** (`sgrA-brake.ts`, a `TransitPolicy`): approach on the side where the tether runs against the spin, hold until the speed relative to the diner's orbit is in reach, release toward the diner's lead position, tether the diner, hold to dock. With T1's sim it docks from all five arrival speeds on all three lanes on 200 seeds, with no damage, in under 75 s (report the time and rations per speed). This is the finale's certificate; B1's solver is not required.
4. **Slow arrivals**: a ship arriving at rapidity 0.6 can dock with a single swing and no braking, in under 40 s.
5. **Overshoot**: crossing the rim without docking yields outcome `exited`; the run logic charges a tow and restarts the stage (07 §3). Test with E1 if merged, otherwise document the expectation.
6. The horizon is never on a straight entry lane: all three lanes miss the anchor minimum radius by at least 40 su with zero input, and zero input leaves the stage alive (then the tow rule applies).
7. Six SVG samples with the reference policy's path drawn for arrival speeds 1.2 and 3.0.

## Acceptance
All tests pass; the brake policy's table is in the evidence pack; the planner or the code reviewer recomputes the braking budget for one seed by hand.

## Out of scope
Rendering of the hole and the diner (R7, R9), the ending sequence (U3, P1), sim changes (file a CCR if docking or drag cannot express this).
