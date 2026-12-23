# R7 · Black holes: shadow, photon ring, lensing and the hot disc

**Milestone** M3 (first version) → M4 (Sgr A* polish) · **Size** L · **Risk** high (visual centrepiece) · **Depends on** R1 (registry, chunks), R2 (relativity chunk, blackbody LUT) · Parallel with R8–R12

Read first: `plan/08-art-bible.md` §4 "Black holes", §5 (post chain), §7 (checklist); `plan/05-relativity-spec.md` §4 (`relDoppler`, `relBlackbody`, `uRelBeam`); `BlackHoleVisual` in `src/contracts/system.ts`; `src/render/core/types.ts`; R3's star factory as the pattern for a body view. Mood: `plan/reference/inspiration-*.png` (never commit them).

## Goal
`BodyViewFactory<BlackHoleVisual>`: the most striking object in the game, correct enough that a physicist smiles. It must read instantly from above in the slingshot view (a hole, a ring of fire, a clear edge of no return) and look like the real thing when seen at an angle in 3D flight and in the finale.

## Write-set
`src/render/bodies/blackhole/**` (register in your `index.ts`).

## Method (required; improve on it if you can show better shots)
1. **Geodesic pass**: one camera-facing quad covering 14 × the horizon radius. In the fragment shader, work in units of the Schwarzschild radius `r_s = horizonRadius` and march each view ray with the standard cheap photon integrator `d²x/dλ² = −1.5 · h² · x / r⁵` (`h = |x × v|`, constant per ray): 32 steps at Ultra, 24 High, 16 Medium, 10 Low, with step length growing with `r`. A ray that reaches `r < 1` is black. Rays that cross the disc plane (the body's local z = 0) inside `[disk.inner, disk.outer]` pick up emission, front to back, up to two crossings, which draws the far side of the disc lensed over the top and under the bottom of the shadow.
2. **Background**: the escaped ray direction samples a lens source. Export `interface BlackHoleView extends BodyView { setLensSource(tex: THREE.Texture | null, kind: 'screen' | 'cube'): void }`. With `'screen'` the source is a copy of the frame behind the hole (offset the lookup by the deflection projected to screen space); with `'cube'` a sky cube map. With no source, lens a small built-in procedural star field so the hole never looks pasted on. The Einstein ring must appear.
3. **Disc emission**: temperature profile `T(r) = disk.tempK · (r / disk.inner)^−0.75`, colour through the blackbody LUT; orbital speed `β(r) = √(r_s / (2 r))` in the spin sense; Doppler factor from `relDoppler` for the emitting gas relative to the ray, times the gravitational factor `√(1 − r_s / r)`; brightness scaled by `D^(3 · uRelBeam)`, colour by shifting the temperature by `D`. Streaks from stretched noise advected differentially (inner gas laps outer gas), with slow hot spots. `spin` tightens the inner edge and adds asymmetry.
4. **Photon ring**: a thin bright ring at 2.6 × the horizon, from the integrator where it resolves and an analytic boost where it does not.
5. **Level of detail**: under 48 px on screen, switch to an analytic version (shadow disc, ring, flat disc sprite with the bright side, deflection `2 r_s / b` for the backdrop). No pop when switching: cross-fade over 8 px of size.
6. **Extras**: faint co-rotating streamlines out to 4.5 × horizon as a hint of the spin zone (subtle; the gameplay marking belongs to T3). Axial jets when `jets` is true: two soft additive cones along the local ±z, visible in the 3D view only (fade out as `modeBlend → 0`, where T3 draws the in-plane gameplay jets).
7. **Sgr A\*** (`horizonRadius` about 60, cooler puffier flow): same shader, with a `thickness` derived from `disk.tempK` below 9,000 K that turns the thin disc into a soft glowing torus, like the Event Horizon Telescope picture made vivid. It is the last thing the player sees: spend your iterations here.
8. Works with the ship's own motion: include the relativity chunk so the whole object aberrates and shifts with `uRel*` in 3D flight. HDR output (inner disc above 4.0) so bloom does the glow.
9. Budget: 1 draw call for the main pass plus at most 2 for extras; no loops with dynamic bounds; step counts by tier as above.

## Shots (1280×720 unless noted)
`bh-topdown` (as in a slingshot stage, with planets' placeholder dots for scale), `bh-inclined-10`, `bh-inclined-30`, `bh-inclined-80`, `bh-lens-grid` (a checkerboard lens source: the Einstein ring radius must match `√(4 · r_s · D_ls · D_l / D_s)`-style expectation for the chosen distances within 5%, measured by a test that finds the ring in the pixels), `bh-small` (five holes at 20 to 60 px), `bh-spin` (spin 0, 0.5, 0.95 side by side), `bh-jets`, `bh-sgra-topdown`, `bh-sgra-approach` (1920×1080, the finale beauty shot), `bh-moving` (β = 0.6 toward it, aberrated and blue-shifted).

## Acceptance
Shots reviewed against art bible §7 with at least four documented iterations. Tests: the factory builds and disposes without leaks; the shadow radius in `bh-inclined-80` is 2.6 × horizon within 4%; the approaching side of the disc is brighter than the receding side by the factor the formula gives within 15%; the shader compiles at every tier. Frame time for a hole filling a quarter of a 1280×720 frame is reported for each tier (software rendering numbers are fine as a relative measure).

## Out of scope
Gameplay markings for anchor rings, spin zones, decay zones and in-plane jets (T2, T3); gravitational-wave ripples (T3); the diner (R9).
