# G6 · System archetypes: binary black hole and star cluster

**Milestone** M3 · **Size** M · **Risk** medium-high · **Depends on** G2's first PR, T1 · Parallel with G4, G5, G7

Read first: `plan/06-galaxy-and-systems.md` §3 and the two rows of §4; `plan/03-transit-spec.md` §5.1 (`gwave`), §6 (engage rules when rings overlap), §6.3; `src/gen/systems/kit.ts` (binary builder); `src/contracts/system.ts`.

## Goal
Replace two stub files: the most extreme stage in the game, and the busiest.

## Write-set
`src/gen/systems/binaryBlackHole.ts, cluster.ts` and their tests (`kit-g6.ts` for helpers if G2 is closed).

## The two
1. **binaryBlackHole** (boost 2.5, risk 5; exotic). Two holes, horizons 5 to 9 su, mass ratio 0.6 to 1, on a mutual circular orbit of separation 60 to 110 su at up to 0.45c (sized to par × 2.5). Anchor rings 5 × horizon here (not the usual 9 ×) so the two rings touch but each hole keeps its own territory; minimum 1.6 × horizon; `decay` inside 3 × horizon; `spin` zones to 4.5 × horizon, both in the orbital sense. One `gwave` field centred on the barycentre: `omega` = 1 × the orbital angular speed (the `gwave` formula in 03 §5.1 already doubles the angle, so the two-armed pattern turns with the holes), wavelength 90 to 140 su, amplitude sized so a full crossing deflects a par-speed path by 2 to 4 degrees, radius = the stage. No planets; 0 to 2 clumps of rubble on wide orbits with exotic pickups; exotic pickups along the figure-eight line between the holes. Stage radius 520 to 620. Higher tier means tighter and faster. The expert line is a figure-eight; the safe line is one swing on the outside of the hole that is moving coreward. Both must exist on every seed.
2. **cluster** (boost 1.3, risk 3; scrap, snacks, boost). 6 to 12 stars of mixed classes and temperatures, no planets. Bodies run on rails, so make the "slow random drift" from wide, slow orbits about the origin with varied size, eccentricity (up to 0.5), phase and **both** directions (the one exception to the same-direction rule), plus 1 to 3 tight pairs built with the binary builder. Heat zones everywhere; boost scoop bands on the two hottest stars. Check that no two stars come within the sum of their heat-zone radii × 0.6 over 120 s (sample every 0.25 s) and that anchor rings of different stars overlap for at most 20% of that time. Pinball feel: many small boosts and free turns, pickups in the lanes between stars.

## Requirements
1. `generate` and a hand-checked `fallback` each; par sizing through the kit; `boostFactor`, `tier` from the node.
2. G2's validity rules on 300 seeds each (with the two documented exceptions above), plus: in the binary black hole the pass-through lane stays outside both anchor rings for the whole crossing at par speed, and no entry lane points at a horizon's swept path within the first 4 s.
3. Fairness test as in G5 requirement 3 (98% survival for zero input and for one decent swing).
4. Certification pass-rate test as in G4 requirement 4. For the binary black hole also report the certified ace gain over par: it should average at least 2.2 × `dwPar`.
5. Six SVG samples each, with the holes' positions drawn at four phases.

## Acceptance
All tests pass; samples reviewed; no changes outside the write-set.

## Out of scope
Rendering (R7 for holes, T3 for ripples), the finale (G7).
