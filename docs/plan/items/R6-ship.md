# R6 · The saucer: ship model, lights, engine trail, shield

**Milestone** M1 · **Size** M · **Risk** low · **Depends on** F0, `render-types.ts` · Parallel with R1–R5

Read first: `plan/08-art-bible.md` §4 "Ship", §3 gameplay colours, §7; `plan/reference/inspiration-3*.png` (the small ship with a blue trail).

## Goal
The player's flying saucer as procedural three.js geometry with shaders and FX, readable at 24 px from above and charming at 400 px from behind.

## Write-set
`src/render/ship/**`.

## Requirements
1. `createShip(ctx): ShipView` with `interface ShipView { object: THREE.Object3D; update(s: ShipVisualState, frame: BodyViewFrame): void; dispose(): void }` and
   `ShipVisualState { beta: number; w: number; heading: THREE.Vector3; steer: number; boosting: boolean; tethered: boolean; tetherDir: THREE.Vector3 | null; heat: number; invuln: boolean; hullFraction: number; mode: 'transit' | 'cruise' }`.
2. Model: lathe saucer about 2 world units across, brushed-metal two-band toon shading with a strong rim light, glass dome with three simple aliens inside (rounded bodies, big eyes, one visibly hungry), chase lights around the rim whose speed follows `w`, underside engine glow.
3. FX: engine trail (ribbon or instanced quads) whose length and brightness follow `beta`, turning blue-white at high speed; side thruster puffs when `steer ≠ 0`; boost burst; shield bubble flash when `invuln`; heat glow on the hull from `heat`; damage sparks below half hull. The saucer banks into turns.
4. Not Doppler-shifted (it is in the ship's frame). Overlay-safe: the ship must stay readable over bright stars (thin dark outline or rim boost when over bright backgrounds).
5. Budget: ≤ 6 draw calls, ≤ 8k triangles, trail ≤ 200 quads.
6. Shots: `ship-hero` (three-quarter view, 400 px), `ship-topdown-small` (24 px and 48 px over a bright and a dark backdrop), `ship-cruise-chase` (from behind and slightly above, trail visible), `ship-states` (grid: idle, steering left, boosting, tethered, hot, shielded, damaged), `ship-aliens` (close-up of the dome).

## Acceptance
Shots reviewed against art bible §7 with three documented iterations. The silhouette must say "flying saucer" instantly at 24 px. Unit test: create/update/dispose without leaks.

## Out of scope
Tether beam and trajectory overlays (T2), camera work (T2, C2).
