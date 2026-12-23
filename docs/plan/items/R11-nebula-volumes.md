# R11 · Volumetric nebulae and clouds for 3D flight

**Milestone** M3 · **Size** L · **Risk** medium-high (cost) · **Depends on** R1, R2 · Works with C2 (which mounts it) · Parallel with R7–R10, R12

Read first: `plan/08-art-bible.md` §1 to §4 (palettes and "a living space painting"), §6 (quality tiers), §7; `plan/05-relativity-spec.md` §4 (`relLine`, the extended line set, `relSurface`); `NebulaSpec`, `CruiseHazard` (`dust`, `darkCloud`) in `src/contracts/cruise.ts`; `plan/04-cruise-spec.md` §7. Mood: `plan/reference/inspiration-*.png` (never commit them).

## Goal
The clouds you fly past and through: glowing emission nebulae, blue reflection nebulae, inky dark clouds, wispy supernova remnants and small planetary nebulae. They are both scenery and hazards, and they are where PG's inspiration paintings come alive in 3D.

## Write-set
`src/render/cruise/nebula/**`.

## API (C2 calls this)
```ts
export function createNebulaField(ctx: RenderContext, items: Array<NebulaSpec | { hazard: Extract<CruiseHazard, { kind: 'dust' | 'darkCloud' }> }>): NebulaField
export interface NebulaField { object: THREE.Object3D; update(frame: BodyViewFrame): void; dispose(): void }
```

## Requirements
1. **Raymarched volumes**: each item is a sphere of influence drawn as a camera-facing proxy; the shader marches the segment of the view ray inside it, front to back, with density from domain-warped fbm shaped per kind. Steps: 12 Low, 24 Medium, 40 High, 64 Ultra, with blue-noise jitter (use `uBlueNoise`) and early exit at 98% opacity. All volumes render into **one half-resolution buffer** (quarter on Low) that is depth-aware upsampled over the scene; sort items back to front per frame.
2. **Kinds**:
   * `emission`: pillars and billows glowing by their own light. Colour comes from spectral lines through `relLine` with the extended line set (so the cloud changes colour correctly as the ship speeds up), weighted by the palette; bright rims where the density gradient faces the nearest star.
   * `reflection`: blue scattered starlight; use `relSurface` with the lighting star's temperature.
   * `dark`: absorbs what is behind it (the sky, the stars, other nebulae), with warm edges where light leaks through.
   * `remnant`: thin filaments on a shell (noise on a spherical shell, not a filled ball), two line colours.
   * `planetary`: a small bright double shell with a white dwarf point at the centre.
3. **Hazard clouds** (`dust`, `darkCloud`): same renderer with a denser core so the dangerous part is visibly thicker; their navigation outline is drawn by C2, not here.
4. **Flying through**: when the camera is inside a volume the march starts at the camera; add a soft full-screen fog tint and streaking motes so the inside of a cloud feels like weather. No popping at the boundary.
5. **Light**: up to two stars from `frame.lights` light each cloud with a cheap single-scatter term (one extra density sample toward the light). Stars behind a cloud are dimmed by it (write the cloud's transmittance where C2's star pass can read it, or render stars first and absorb them: agree the order with C2's builder and document it).
6. **Relativity**: proxies are placed with `relWorldPosition` (aberrated); the march happens in the rest frame (un-aberrate the ray with `relUnaberrate`), so shapes distort exactly as they should.
7. **Budget and scaling**: the whole field at most 30% of the frame at each tier's target; a dynamic step scale that C2 can lower under load (`setQualityScale(0.5..1)`). No texture files: all noise is procedural or from a 64³ noise volume you generate at start-up (document the memory).

## Shots
`neb-emission`, `neb-reflection`, `neb-dark` (in front of a bright sky), `neb-remnant`, `neb-planetary`, `neb-inside` (camera inside an emission cloud), `neb-field` (five mixed clouds along a leg as the player would see them), `neb-speed-strip` (the same emission cloud at β = 0, 0.5, 0.9), `neb-hazard` (a dust hazard beside a scenery cloud: the difference must be obvious), and one shot per palette for emission (`neb-palette-<id>`, 8 shots at 640×360).

## Acceptance
Shots reviewed against art bible §7 with at least four documented iterations (these are judged as paintings: composition, depth, colour); no banding, no visible slicing, no noise tiling; tests: builds and disposes without leaks; step counts honour the tier; frame cost per tier reported for `neb-field`.

## Out of scope
The slingshot backdrop (R5), the sky and point stars (R10), gameplay outlines (C2).
