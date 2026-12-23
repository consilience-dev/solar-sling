# R9 · Asteroids, rock fields and the stations (diner, kiosk, beacon)

**Milestone** M3 (rocks, kiosk) → M4 (diner) · **Size** M · **Risk** medium · **Depends on** R1 (registry) · Parallel with R7, R8, R10–R12

Read first: `plan/08-art-bible.md` §4 "Asteroids" and "Stations", §2 (reserved gameplay colours), §7; `AsteroidVisual`, `StationVisual` in `src/contracts/system.ts`; `src/render/core/types.ts`; R6's saucer (`src/render/ship/**`) as the pattern for procedural geometry with character.

## Goal
Two families of small solid things: rocks, which appear by the hundred, and stations, which are the only buildings in the game and carry its humour. The A★ Diner is the goal of the whole journey and stars in the ending.

## Write-set
`src/render/bodies/asteroid/**`, `src/render/bodies/station/**` (register both in their `index.ts`).

## Requirements
1. **Asteroid body view** (`BodyViewFactory<AsteroidVisual>`): displaced low-poly icosahedra in 3 detail variants, flat-ish shading with a rim light from the nearest star (`frame.lights`), tinted by `tint`, slow tumble from `seed`.
2. **Rock field** for belts, rubble and flight debris, exported for T3 and C2:
   ```ts
   export function createRockField(ctx: RenderContext, opts: { count: number; seed: number; tint: string }): {
     object: THREE.InstancedMesh; setRock(i: number, x: number, y: number, z: number, radius: number, spin: number): void;
     hide(i: number): void; commit(): void; dispose(): void }
   ```
   One draw call for up to 600 rocks, three shape variants picked per instance, per-instance tint jitter. Also `createFragmentBurst(ctx)` : a pooled burst of 12 to 20 small fragments with fading trails for demolitions and collisions (`trigger(position, velocity, tint)`).
3. **Kiosk** (`style: 'kiosk'`): a small drive-through snack stand in orbit: a rounded hub, a striped awning, a serving hatch with warm light, a blinking arrow sign, a short docking arm. Readable from above at 30 px as "shop".
4. **Diner** (`style: 'diner'`): the A★ Diner. A chrome ring-and-hub station in mid-century diner style: a long curved window band glowing warm, a rooftop sign made of neon tubes showing the A★ mark (a letter A with a star, as tube geometry; no other text), a rotating beacon, checker trim, parked saucers of other customers around the ring, a docking arm with a glowing welcome mat. Original design only: no real restaurant's shapes, logos or colour schemes.
5. **Beacon** (`style: 'beacon'`): a small navigation buoy with a rotating lamp (used at exit gates and in the tutorial).
6. Neon and windows are HDR emissive (bloom does the glow) and flicker subtly; metal uses a matcap-like procedural environment (no texture files) lit by `frame.lights`. Stations rotate slowly; the diner's sign always faces the slingshot camera (local +z) and reads from behind the ship in 3D.
7. Stations must read in the top-down view at 28 to 60 px and hold up at 600 px in the ending shot. Relativity chunk included.
8. Budget: kiosk up to 6k triangles, diner up to 25k, merged into at most 4 draw calls each.

## Shots
`rock-single`, `rock-field` (300 rocks in a belt arc), `rock-burst` (fragment burst mid-flight), `station-kiosk-topdown`, `station-kiosk-close`, `station-diner-topdown`, `station-diner-close` (1920×1080 beauty shot with a star behind), `station-diner-arrival` (seen from the saucer's chase camera with the Sgr A* placeholder glow behind), `station-beacon`, `station-lineup-small` (all three at gameplay size).

## Acceptance
Shots reviewed against art bible §7 with at least three documented iterations for the diner; factories build and dispose without leaks; rock field of 600 costs one draw call (asserted).

## Out of scope
Belt motion and hazard markings (T3), docking effects (T2), the ending sequence (U3, P1).
