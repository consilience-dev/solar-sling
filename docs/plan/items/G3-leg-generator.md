# G3 · Leg generator (the 3D flight courses)

**Milestone** M2 · **Size** M · **Risk** medium · **Depends on** F0, contracts v3, F1 (PRNG), C1 (`validateLeg`, `autopilot`, fixtures; merged or in PR 15 and its v1.1 follow-up) · **Blocks** X1 full loop, C2 polish, B2

Read first: `plan/04-cruise-spec.md` v1.1 (all of it, especially §2 and §5), `src/contracts/cruise.ts`, `src/contracts/balance.ts` (`cruise` block), `plan/06-galaxy-and-systems.md` §1, §2, §6, `plan/08-art-bible.md` §3 (region palettes).

## Goal
`src/gen/leg/`: turn a map node and its onward edges into a `LegSpec`, the course flown in 3D between two systems. Every leg is fair to a pilot who does nothing, rewarding to one who routes for fuel, and a playground for one who chains dodges.

## Write-set
`src/gen/leg/**`, `tools/leg-svg.ts`.

## API
```ts
export function generateLeg(map: GalaxyMap, fromNode: number, ctx: { balance: BalanceConfig; attempt?: number }): LegSpec
// rng = makeRng(derive(map.seed, 'leg', fromNode, attempt ?? 0)); pure and deterministic
export function legChecks(leg: LegSpec, balance: BalanceConfig): string[]   // generator-level problems, empty when fine
```

## Requirements
1. **Destinations** (spec §2): one per out-edge of `fromNode`. `x = length · tan(edge.bearing)` clamped to `±lateralSpreadCu`; `y` uniform in `±(destYBase + destYTier · tier)` with the sign alternating between neighbouring destinations so their lines separate in height, and a floor of 30 cu (90 cu above tier 0.5) so the level line stays free of fuel and clear of the dodge gate; `captureRadius` from balance. Rings at `z/length = 0.72, 0.79, 0.86, 0.92, 0.97` (first `ringCount` of them), centred on the **true line** and displaced by a smooth S-curve of amplitude up to `0.8 · ringRadius · tier`.
2. **Clean lines** (spec §5): the true line and the level line of every destination are clear of damaging hazards as specified. Build the course by first reserving these corridors, then placing everything else around them.
3. **Mid-field** (z/length 0.15 to 0.70): 6 to 14 hazards (every rock counts, including clusters and dodge gates; core legs up to 24) scaled by tier and region (dust in the arms, dark clouds in the Scutum and Norma legs, debris and remnants near the bulge, everything in the CMZ and nuclear cluster). 0 to 2 rogue bodies of radius 30 to `rogueMaxRadius`, each with a flyby ring placed 80 to 200 cu off a clean line; `flybyDw` is absolute rapidity: 0.03 to 0.08 (planets and brown dwarfs), up to 0.10 for neutron stars, and at most 0.12 in total per leg (about half a par step, so flying skill matters without rivalling the slingshot).
4. **Pads** (spec §5 "Pads"): wisp chains, blooms, snack pods, scrap and debris clusters exactly as specified, using `padWispFuel` and `padBloomFuel`. Hit the fuel budget: 60 to 80 on offer, about 10 along one true line. At least one debris cluster of 3 to 5 pieces spaced one `dodgeDistance` apart per leg from tier 0.3 up, and one bloom guarded by a hazard.
5. **Dodge lines**: on legs with tier above 0.5, place one "dodge gate" per destination: the single allowed obstacle on the true line, passable with one dodge of at most 60 cu, with a pickup on the far side as the reward.
6. **Backdrop**: `CruiseBackdrop` from the two regions (palettes per art bible §3, `starDensity` from 0.25 in the local arm to 1.0 at the nuclear cluster, `radiusLy` and `lateral` from the map nodes) and 3 to 7 scenery nebulae placed off-axis by at least 1.2 times their radius, kinds by region.
7. **Core legs** (into `cmz`, `nuclearCluster`, `sgrA`): denser, shorter in light-years (the map already says so), more debris, at most one rogue body. The last leg into Sgr A* has a single destination and no rogue bodies.
8. **Validity and retries**: every leg passes C1's `validateLeg` and your `legChecks` (budgets, spacing, nothing inside a ring's disc except pickups, no hazard overlapping a destination's capture sphere). On failure retry with `attempt + 1`, at most 8 times, then return a fixed fallback course for that number of destinations.
9. **Proof by flying**: tests run C1's `autopilot` on 300 generated legs across all tiers and regions: zero input on the matching bearing arrives unharmed; the autopilot reaches every destination from bearing 0 with entry quality at least 0.8; a greedy pad-routing policy you write for the test collects 30 to 40 fuel. Report the distributions in the evidence pack.
10. `tools/leg-svg.ts`: top view (x, z) and side view (y, z) of a leg with lines, rings, hazards, pads and flybys. Attach six samples across tiers.

## Acceptance
All tests pass; 100 legs generate in under 150 ms; SVG samples reviewed for readable, tempting routes (is there a reason to leave the line, is the bloom worth the detour, do dodge chains exist).

## Out of scope
The sim (C1), the view (C2), sky and nebula rendering (R10, R11), balance tuning of amounts (B2).
