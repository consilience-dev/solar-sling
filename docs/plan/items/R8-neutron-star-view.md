# R8 · Neutron stars, pulsars and magnetars

**Milestone** M3 · **Size** S–M · **Risk** low-medium · **Depends on** R1 (registry), R2 (blackbody LUT) · Parallel with R7, R9–R12

Read first: `plan/08-art-bible.md` §4 "Neutron stars", §7; `NeutronStarVisual` in `src/contracts/system.ts`; `src/render/core/types.ts`; R3's star factory as the pattern.

## Goal
`BodyViewFactory<NeutronStarVisual>`: a tiny, fierce star that reads as dangerous at a glance. The body is only 2 su across, so the look comes from light around it, not from its surface.

## Write-set
`src/render/bodies/neutronstar/**` (register in your `index.ts`).

## Requirements
1. **Core**: an HDR blue-white point (above 8.0) with a four-point glint and a tight halo, plus a soft wide glow sized to the spin zone (about 10 × the collision radius) so it can be found on a busy screen. Minimum drawn size 6 px whatever the zoom.
2. **Magnetosphere**: 8 to 14 faint dipole field lines as animated additive ribbons, tilted against the spin axis, rotating with the star (rotation rate is a visual parameter derived from `seed`; export `setSpin(angle: number)` on the view so the hazard layer can lock the look to the real beam phase).
3. **Beams** (`beams: true`): two opposed soft cones with half-angle `beamHalfAngle`, travelling knots, additive, 3D. In the slingshot view the gameplay beams are drawn by T3, so fade this view's beams out as `frame.modeBlend → 0` and keep only a short bright stub (4 × radius) at the poles. In 3D flight (rogue neutron stars) they are fully visible and sweep.
4. **Magnetar** (`magnetar: true`): violet-white crackling arcs along the field lines, occasional bright bursts every 4 to 9 s (deterministic from `seed` and `frame.time`), a slightly larger hot glow.
5. Relativity chunk included so it aberrates and shifts in 3D flight; colour from the blackbody LUT at 600,000 K clipped to the bluest LUT entry.
6. Budget: at most 4 draw calls; ribbons as one instanced mesh.

## Shots
`ns-topdown` (pulsar in a slingshot-scale frame), `ns-beams-3d` (seen from the side in flight), `ns-magnetar`, `ns-magnetar-burst`, `ns-small` (as it appears at 6 to 20 px), `ns-lineup` (plain, pulsar, magnetar).

## Acceptance
Shots reviewed against art bible §7 with at least three documented iterations; factory builds and disposes without leaks; `setSpin` rotates the lines and beams exactly.

## Out of scope
Gameplay beam wedges, stun effects and spin-zone markings (T3, T2).
