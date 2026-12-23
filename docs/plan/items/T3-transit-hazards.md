# T3 · Transit hazard and field visuals

**Milestone** M2 · **Size** M · **Risk** medium · **Depends on** T2's first PR (`layers.ts`), R1; contracts · Parallel with T2

Read first: `plan/03-transit-spec.md` §5, §8, §9; `plan/08-art-bible.md` §3, §4 "Overlays", §7; `HazardSpec`, `FieldSpec` in `src/contracts/system.ts`.

## Goal
A `TransitLayer` (registered through T2's `registerTransitLayer`) that makes every hazard and force field visible, beautiful and fair: the player can always see what will hurt and when.

## Write-set
`src/render/transit/hazards/**`.

## Requirements
One visual per kind, positioned from the same formulas as the sim (import `sim.transit.bodyState`; replicate the hazard geometry formulas of spec §9 in a small shared helper `geometry.ts` with unit tests proving they match the spec numbers):
* **beam**: soft volumetric cone with a hard bright core exactly as wide as the hit wedge, travelling knots, a faint arc showing where it will be 0.5 s ahead.
* **flare**: during `warn` a growing hatched wedge in hazard orange on the star's limb; then a bright arc front of the true thickness racing outward, fading at range.
* **belt**: instanced low-poly rocks at their true sizes and positions (hidden when `rockGone`), plus dust haze.
* **shell**: a glowing expanding ring with filament noise at the true front radius and thickness.
* **jet**: a bright in-plane wedge with streaming knots and a boost-green core hint (it helps as well as heats).
* **heat zones**: shimmering orange edge and inner glow; ship-proximity intensifies it.
* **wind**: outward streaking particles; **drag** discs: dense dusty band with slow swirl; **gravity** wells: faint concentric distortion lines; **gwave**: spiral ripple pattern moving outward at the field's `omega` and `wavelength`.
* **spin zones** and **ISCO decay** on black holes and pulsars: co-rotating streamlines (direction = spin sense) and a red inward-spiral warning band inside the ISCO.
Rules: damaging regions are drawn at their true extents (never smaller than the hitbox); warnings use the hatched hazard language; everything respects `reducedFlashing`.
Shots: one per kind on T1's matching fixture (`hazard-beam`, `hazard-flare-warn`, `hazard-flare-front`, `hazard-belt`, `hazard-shell`, `hazard-jet`, `hazard-heat`, `hazard-wind-drag`, `hazard-gwave`, `hazard-blackhole-zones`) plus `hazard-busy` with four kinds at once to check readability.

## Acceptance
Geometry tests pass; shots reviewed (art bible §7, and specifically: can you tell exactly where it is safe?); within budget with 3 hazards and 120 rocks.
