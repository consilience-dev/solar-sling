# G4 · System archetypes: red giant, blue giant, white dwarf, protoplanetary disc, triple

**Milestone** M3 · **Size** L · **Risk** medium · **Depends on** G2's first PR (kit, registry, stubs), T1 (`validateSpec`) · Parallel with G5, G6, G7

Read first: `plan/06-galaxy-and-systems.md` §3 and the five rows of §4; `plan/03-transit-spec.md` §5 (fields), §8 (heat), §9 (hazards), §10 (scoop); `src/gen/systems/kit.ts` and `sunlike.ts` as the pattern; `src/contracts/system.ts`.

## Goal
Replace five stub files with full generators. Each must play differently from every other archetype within ten seconds of entering, and must be built only from contract fields the sim already understands.

## Write-set
`src/gen/systems/redGiant.ts, blueGiant.ts, whiteDwarf.ts, protoDisk.ts, triple.ts` and their tests. Kit changes go through G2's builder (ask in that thread) unless G2 is merged and closed, in which case add helpers in a new `kit-g4.ts`.

## The five
1. **redGiant** (boost 0.7, risk 2; fuel, snacks). One star of radius 70 to 180 su at rest (`lumClass` giant or supergiant, 3,200 to 4,500 K), anchor ring 1.5 × radius, minimum 1.12 × radius, heat zone to 1.6 × radius. A `wind` field out to 3 × radius sized so that crossing it radially costs 0.03 to 0.06 of rapidity at par speed. A fuel **scoop band** on the star from 1.15 to 1.55 × radius (rate about 6 per second): skimming is rich and warm. 2 or 3 slow outer planets beyond 2.2 × radius carry the speed. In 40% of systems (always at tier above 0.6) the star **pulsates**: amplitude 0.08 to 0.12, period 6 to 9 s. Stage radius 600 to 700. The star at rest gives only free turns, so size the planets to the par target.
2. **blueGiant** (boost 1.0, risk 4; exotic, boost). A star of radius 40 to 70 su (`giant` or `wolfRayet`, 20,000 to 40,000 K) with a heat zone to 3 × radius and a strong wind. A **boost scoop band** from 1.6 to 2.6 × radius (about 0.12 charges per second), inside the heat. Exotic pickups drift in the wind zone. 1 to 3 far planets and a sparse `belt` outside the heat zone. In 30% of systems it is a pair of blue stars (separation 180 to 240 su) and the stars then carry speed.
3. **whiteDwarf** (boost 1.2, risk 3; scrap). Radius 3, anchor ring 34, minimum 6, with a rubble `belt` between 9 and 22 su whose rocks carry scrap pickups between them. 1 or 2 surviving planets on fast close orbits. In 35% of systems the dwarf orbits a companion star (separation 60 to 110 su, dwarf speed up to 0.45), and then the dwarf itself is the prize. Tiny centre, very tight swings: make sure the minimum tether radius is reachable between rocks at least once per rock period.
4. **protoDisk** (boost 0.8, risk 3; fuel). A young active star (4,000 to 5,000 K). Two or three `drag` annuli with clear gaps between them; `k` sized so crossing an annulus radially at par speed costs 0.04 to 0.08 of rapidity and half an orbit inside costs about 0.3. The widest annulus carries the star's fuel scoop band; the others carry fuel pickups. 2 or 3 newborn planets ride the gaps: the gaps are the racing lines and the planets in them are the anchors. A few planetesimal rocks (`belt`, sparse) inside the annuli.
5. **triple** (boost 1.5, risk 4; scrap). A close pair (use the kit's binary builder, separation 70 to 110 su) placed off-centre, and a third star 380 to 480 su from the barycentre on a slow orbit, with 1 or 2 planets of its own; 1 or 2 planets around the pair. Outer separation at least 3.5 × the inner one. Stage radius 700. Entry lanes must give a line into each arena and a transfer between them that a par player can find.

## Requirements for all five
1. `generate` and a hand-checked `fallback` per archetype; `boostFactor` and `tier` from the node; par sizing through the kit's `sizeToPar`.
2. All of G2's validity rules (`checks.ts`) pass on 300 seeds per archetype, plus archetype tests: the pulsating giant never swallows a planet's anchor ring at maximum radius; scoop bands lie inside heat zones only where the row says so; the white dwarf's belt leaves a tether window; the disc's gaps are at least 30 su wide; the triple's arenas do not overlap.
3. Tier raises difficulty as in G2 requirement 4.
4. If B1's `certify` is merged, a test certifies 40 seeds per archetype and reports the pass rate after at most 3 attempts (target 95%); tune tables until it is met. If B1 is not merged, state so and leave the test skipped with a reason.
5. Six SVG samples per archetype in the evidence pack (G2's `tools/system-svg.ts`).
6. Content: `codexKey` values that exist in `src/content` (N1); if a key is missing, list it in HANDOFF for the content owner instead of editing `src/content`.

## Acceptance
All tests pass; samples reviewed for the question "does this play like its row in the table?"; no changes outside the write-set.

## Out of scope
Rendering of winds, discs and belts (T3), new sim features (file a CCR if a row cannot be expressed with existing fields).
