# G5 · System archetypes: pulsar, black hole, X-ray binary, supernova remnant

**Milestone** M3 · **Size** L · **Risk** medium-high · **Depends on** G2's first PR (kit, registry, stubs), T1 (`validateSpec`, spin and decay semantics) · Parallel with G4, G6, G7

Read first: `plan/06-galaxy-and-systems.md` §3 and the four rows of §4; `plan/03-transit-spec.md` §6.3 (spin coupling and inward spiral), §8, §9 (beam, shell, jet); `src/gen/systems/kit.ts`; `src/contracts/system.ts`.

## Goal
Replace four stub files with full generators for the systems built around dead stars. These are the high-boost, high-risk stages; they must feel dangerous and still be fair.

## Write-set
`src/gen/systems/pulsar.ts, blackHole.ts, xrayBinary.ts, supernovaRemnant.ts` and their tests. Kit changes as in G4 (`kit-g5.ts` if G2 is closed).

## The four
1. **pulsar** (boost 1.6, risk 4; exotic). Neutron star: radius 2, anchor ring 44, minimum 6, `spin` zone to 20 su with `rate` sized so that half a turn at the minimum radius in the spin sense gives 0.5 × `dwPar`. One `beam` hazard: 2 beams, half-width 0.10 to 0.16 rad, inner radius 8, length 260 to 360 su, angular speed 0.5 to 1.1 rad/s rising with tier, damage 1, stun 0.8 s. 1 to 3 small fast planets. Exotic pickups just outside the spin zone, placed where a beam passes so timing is the price. In the `cmz` and `nuclearCluster` regions 40% are magnetars (`magnetar: true`, wider heat zone, slower wider beams).
2. **blackHole** (boost 1.6, risk 5; exotic). Horizon 4 to 10 su (`collide: 'horizon'`), anchor ring 9 × horizon, minimum 1.6 × horizon, `decay` inside 3 × horizon, `spin` zone to 4.5 × horizon, thin hot disc (visual disc from 3 × to 7–9 × horizon, heat zone to the disc's outer edge). A `gravity` field sized so a pass at 5 × horizon bends a par-speed path by 20 to 40 degrees. In half the systems a companion star on a wide orbit (so the hole moves a little); 0 to 2 planets. The design question each seed must answer well: how close do you dare swing before letting go.
3. **xrayBinary** (boost 1.8, risk 5; exotic, fuel). A compact object (70% black hole, 30% neutron star) and a donor star (giant or Sun-like) on a mutual orbit, separation 110 to 170 su, compact speed up to 0.4. The compact object moves **and** spins, so gains stack. Two `jet` hazards from the compact object in opposite directions, laid in the plane (artistic licence, see 06 §4): `dwPerSecond` sized so riding a full jet gives 0.6 × `dwPar` while heat reaches about 80%. A fuel scoop band on the donor star's far side of its heat zone. Keep the donor's heat zone and the compact object's anchor ring from overlapping.
4. **supernovaRemnant** (boost 1.3, risk 3; scrap, exotic). A compact core at rest (60% a weak pulsar). One `shell` whose front is at 25 to 40% of the stage radius at t = 0 (negative `t0`), speed 14 to 22 su/s, thickness 18, with heat and kick per spec §9; from tier 0.5 a second shell starts 12 to 20 s in. 2 to 4 fast ejecta knots (small `asteroid` bodies with anchors, on eccentric orbits) and 1 or 2 surviving planets carry the speed. Scrap and exotic pickups among sparse `belt` fragments. Riding the shell outward must be worth it: place an exit marker line so a shell ride ends near an onward bearing.

## Requirements for all four
1. `generate` and a hand-checked `fallback` each; par sizing through the kit; `boostFactor`, `tier` from the node.
2. G2's validity rules pass on 300 seeds per archetype, plus: the pass-through lane avoids beams for the whole crossing time at par speed (simulate the beam phase, do not assume); no entry lane starts inside a jet, a heat zone or a shell; a horizon is never inside another body's anchor ring; spin sense and orbit direction are chosen so that the natural approach from the centre lane is a gain on one side and a loss on the other (and say which in `codexKey` notes).
3. **Fairness test**: with T1 merged, a scripted zero-input run and a "one decent swing" run (tether the first body reached for a quarter turn, release) both survive on at least 98% of seeds at par entry speed.
4. Certification pass-rate test as in G4 requirement 4.
5. Six SVG samples per archetype with hazard timing drawn (beam sweep arcs, shell positions at t = 0, 5, 10 s).
6. `codexKey`s exist in `src/content`; list missing ones in HANDOFF.

## Acceptance
All tests pass; samples and the fairness numbers reviewed; no changes outside the write-set.

## Out of scope
Black-hole and neutron-star rendering (R7, R8), hazard rendering (T3), the binary black hole and the finale (G6, G7).
