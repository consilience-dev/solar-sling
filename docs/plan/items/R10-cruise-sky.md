# R10 · The sky in 3D flight: the Milky Way from inside, and the star field

**Milestone** M2 (stars) → M3 (galaxy model) · **Size** L · **Risk** medium-high · **Depends on** R1, R2 (relativity chunk, LUTs) · Works with C2 (which mounts it) · Parallel with R7–R9, R11, R12

Read first: `plan/06-galaxy-and-systems.md` §1 (regions) and §6 (the galaxy model); `plan/05-relativity-spec.md` §4, §5 (what the sky must look like at each speed); `plan/08-art-bible.md` §3, §4 "Cruise sky", §7; `CruiseBackdrop` in `src/contracts/cruise.ts`; C2's `src/render/cruise/` for where it mounts.

## Goal
The view out of the windscreen: our galaxy as seen from wherever the ship is, getting brighter and more crowded leg by leg until the core fills the sky, with a deep field of real points of light that pile up ahead and change colour exactly as relativity says.

## Write-set
`src/render/cruise/sky/**`.

## API (C2 calls this)
```ts
export function createCruiseSky(backdrop: CruiseBackdrop, ctx: RenderContext): CruiseSky
export interface CruiseSky {
  object: THREE.Object3D;                       // add to the Cruise scene; draws behind everything
  update(frame: BodyViewFrame, progress: number): void;   // progress 0..1 along the leg
  readonly cubeMap: THREE.CubeTexture | null;   // rest-frame sky, for black-hole lensing and reflections
  dispose(): void;
}
```

## Requirements
1. **Galaxy model bake** (06 §6): a shader that integrates the analytic disc, bulge, four spiral arms, dust layer and companion galaxies along each line of sight (24 steps Medium, 40 High and Ultra) from the ship's galactic position, into a cube map (256² per face Low, 512² Medium and High, 1024² Ultra). Store **physical** quantities, not final colour: two layers (luminance and temperature of old yellow light; luminance and temperature of young blue light) plus Hα line strength and dust optical depth, in two RGBA16F cube maps. Bake at `progress` 0 and 1 (positions from `radiusLyFrom/To`, `lateralFrom/To`) and cross-fade; spread a bake over several frames (one face per frame) so it never hitches.
2. **Sky draw**: a full-screen pass. For each pixel take the view direction, map it back to the rest frame with `relUnaberrate`, sample the cube maps, compute the Doppler factor `D` for that direction, and build the colour from the stored physics: blackbody layers shifted by `D` through the LUT with brightness `D^(3 · uRelBeam)` (surface brightness law per the relativity spec), the Hα and other lines through `relLine` with the extended line set. At rest this is a calm painted band; at 0.9c it is a blazing ring and a dark wake, and nothing was hand-animated.
3. **Region tint**: blend toward `paletteFrom`/`paletteTo` in the nebular component only (never tint starlight; its colour is temperature).
4. **Point stars**: 20k (Low) to 120k (Ultra) instanced points placed in hashed cells around the ship that recycle as it moves, so there is real parallax and stars stream past. Brightness from a power-law luminosity function, temperature from a realistic mix (mostly cool dwarfs, a few hot blue stars that dominate the eye). Position through `relWorldPosition` (exact aberration), colour and brightness through `relBlackbodyPoint`. Density follows `starDensity` and rises with `progress` toward the next region's value. Points are soft discs with a size floor of 1.2 px and HDR brightness; the brightest 1% get a small glint.
5. **Distant set pieces**: at most 6 billboarded globular clusters or bright nebula patches per leg from `backdrop.seed`, in the rest-frame sky (bake them into the cube map).
6. **The core grows**: on the last three legs the bulge and then the nuclear glow must visibly fill more of the forward sky at rest; check with shots at four galactic radii.
7. Budget: sky pass at most 0.35 ms equivalent of work per megapixel (one cube lookup pair and LUT lookups; no loops); stars one draw call. Report frame times per tier.

## Shots (each also as a 3-frame strip at β = 0, 0.6, 0.95 where noted)
`sky-local-arm` (strip), `sky-scutum` (strip), `sky-bulge` (strip), `sky-nuclear` (strip), `sky-stars-only` (strip), `sky-rear-view` (looking back at β = 0.9: the dark wake), `sky-bake-faces` (the six faces of the luminance map as a cross), `sky-core-approach` (four radii side by side at rest).

## Acceptance
Shots reviewed against art bible §7 and against the expectation table in relativity spec §5 (ring angle, colours ahead and behind at each β); tests: star positions match `lorentz.aberrate` from `src/core` for 1,000 random directions to 1e-4; the sky pass at β = 0 equals the unshifted bake within rounding; no visible cube seams; bake spread over frames never exceeds 6 ms of GPU work in one frame on the High tier (measure relative cost and state the method).

## Out of scope
Volumetric nebulae and hazard clouds (R11), the navigation layer and the ship (C2), the slingshot backdrop (R5).
