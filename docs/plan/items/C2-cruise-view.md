# C2 · Cruise view: the 3D flight, rendered with relativity

**Milestone** M1 · **Size** L · **Risk** high (the relativistic look is a headline feature) · **Depends on** R1 (first PR), R2; uses R6, R10, R11 and C1 as they land · Parallel with T2

Read first: `plan/04-cruise-spec.md` §1, §7; `plan/05-relativity-spec.md` §4, §5; `src/render/relativity/README.md` (R2); `plan/08-art-bible.md` §4 "Cruise sky", §7; `src/contracts/view.ts` (`CruiseView`), `cruise.ts`.

## Goal
`CruiseView` for the real renderer: the saucer flying through a deep 3D star field toward the galactic centre, with physically correct aberration and Doppler colour at the ship's actual speed, and a clear gameplay layer on top.

## Write-set
`src/render/cruise/**` except `sky/**` (R10) and `nebula/**` (R11).

## Speed requirement
First PR within 30 minutes: scene with the chase camera, the ship, a simple instanced point-star field using `relBlackbodyPoint`, destination reticles and rings, driven by a `CruiseState`; plus `layers.ts` with `registerCruiseLayer(factory)` (same shape as T2's) so R10 and R11 plug in their sky and nebulae.

## Requirements
1. Coordinates per `render-types.ts`: sim `(x, y, z)` → world `(x, y, −z)`. Every frame call R2's `setRelativity` with the ship's β vector and the camera position; `uRelBeam` from quality (`exactBeaming`).
2. **Camera** per spec §7 (chase offset, smoothing, FOV widening with β, banking).
3. **World objects, all passing through `relWorldPosition` and coloured with `relSurface` or the emission functions**: a local point-star field (until R10 lands; then defer to it), dust clouds (soft particle volumes tinted by region palette with a hazard-orange edge shimmer when close), dark clouds (occluding dusty volumes), rogue bodies through the body registry with their flyby ring, debris, pickups (fuel wisps as luminous cyan filaments, snack pods as tiny boxy capsules with a blinking light, scrap).
   * Meshes need fine tessellation: edges ≤ 3° of view when ahead, and objects that can end up **behind** the ship are magnified by up to 1/D, so give anything that passes the ship at least 4× finer edges or fade it out within 15° of the rear axis.
4. **Navigation aids in the ship's frame (not shifted)**: destination reticles (chosen one bright with a guide line and distance), approach rings in anchor cyan that flash on pass and dim on miss, a small top-down rest-frame nav inset (render-to-texture or overlay lines) showing ship, destinations, rings and hazards without aberration.
5. **Starbow**: stars alone go blue-white → red; the rainbow ring needs gas. Ensure faint emission-line gas is present around the sky so the D ≈ 1 ring shows colour (coordinate with R10/R11 layers; before they land, add a thin procedural gas shell in your star field so the effect is visible).
6. **Speed feel that stays honest**: near-field dust motes streaking past (exposure-time streaks are physical), a subtle bow glow on the shield proportional to γ, chromatic aberration from the post chain. No fake warp tunnels.
7. Event FX: ring pass chime flash, flyby swoosh with a brief green trail, pickup pops, damage flash, boost.
8. Interpolate with `frame.alpha`. Frustum culling off for shifted objects. Budget per R1.
9. Shots on `fxFork` (hand-built states if C1 is not merged): `scene-cruise-start-b030` (β 0.3), `scene-cruise-b090`, `scene-cruise-b099`, `scene-cruise-b0995`, `scene-cruise-rings` (approach, three rings ahead), `scene-cruise-flyby` (rogue planet with ring), `scene-cruise-dust` (inside a dust hazard), `scene-cruise-turning` (banked, off-axis target), `scene-cruise-exact` (exact beaming). The four speed shots must match the table in relativity spec §5.

## Acceptance
Shots reviewed against art bible §7 and relativity spec §5 with three documented iterations; a test that with β = 0 the scene is pixel-identical with and without the relativity calls; registered so X1 picks it up; no leaks across 20 load/dispose cycles.

## Out of scope
Galaxy sky and full star field (R10), volumetric nebulae (R11), mode transition (P1).

## Addendum v1.1 (read `plan/CHANGELOG.md` entries from "Contracts v2" on)
* **Navigation layer at true positions** (your proposal, accepted; now in relativity spec §4 and cruise spec §7): reticles, rings, flyby rings, pickups, debris and hazard outlines are drawn unaberrated and unshifted in the reserved gameplay colours. Small gameplay objects exist only on that layer; rogue bodies, clouds, nebulae and the sky are physical (aberrated, shifted) with an outline at the true position.
* **Mastery moves** (cruise spec §1, §3a, §7): show the **dodge** as a quick barrel flip of the saucer in the dash direction with a short FOV punch and a light ring, a cooldown arc under the ship that snaps full on `dodgeReset`; **flow** as a white-gold trail, a soft radial wind-rush and widened magnet ring while `flowActive`; **clean ring** passes with a brighter flash; **demolition** as a satisfying burst of fragments and scrap icons; fuel as **pads**: small wisps in chains and big glowing blooms that are visible from far away. **Target cam** toggle per spec §7 (view-only state; expose `setTargetCam(on)` on the view for the app).
* Nebula emission uses the extended line set of relativity spec §4 so the sky ahead stays colourful between 0.5c and 0.9c.
* Extra shots: `scene-cruise-dodge`, `scene-cruise-flow`, `scene-cruise-pads` (a wisp chain and a bloom), `scene-cruise-targetcam`.
