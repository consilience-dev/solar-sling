# R5 · Painted nebula backdrops for Transit (baked per stage)

**Milestone** M1 · **Size** M · **Risk** medium · **Depends on** F0, `render-types.ts` · Parallel with R1–R4

Read first: `plan/08-art-bible.md` (all, especially §2, §3, §4 "Transit backdrop", §7); `BackdropSpec` in `src/contracts/system.ts`; all four images in `plan/reference/` (this item is where the painterly look of references 3 and 4 is won or lost).

## Goal
`createBackdrop(spec: BackdropSpec, ctx): Backdrop` that paints a unique, gorgeous nebula-and-stars backdrop for a system, bakes it once to a texture, and shows it with parallax behind the Transit scene.

## Write-set
`src/render/transit/backdrop/**`.

## Requirements
1. Painter shader per the art bible recipe: palette gradient base, two or three domain-warped ribboned cloud layers with bright knots and dark lanes, the five optional `features`, and layered stars with the value hierarchy and four-point glints. Everything is driven by `palette`, `accent`, `seed`, `nebulaDensity`, `starDensity`.
2. Bake to a texture sized by quality tier (art bible §6) in one or more passes at load; the bake must take < 150 ms on a laptop GPU (keep total fragment work bounded: at most 3 fbm layers × 6 octaves per pixel) and must work under SwiftShader within the 60 s shot timeout.
3. Runtime: far plane plus two parallax star layers (cheap instanced points or a second baked layer) that shift with camera position and zoom; seamless at any camera position inside a stage of radius up to 800 su (tile or oversize the bake so edges never show).
4. API: `interface Backdrop { object: THREE.Object3D; update(cameraPos: THREE.Vector3, viewHeight: number, time: number): void; dispose(): void }`. A very slow drift animation of the cloud layer is welcome if it costs nothing per pixel.
5. `backdropPresets.ts`: `backdropForRegion(region, rng): BackdropSpec`-style helper for shots only (the generator has its own).
6. Shots: `backdrop-<palette>` for all eight palettes (each with its region's accent), `backdrop-features` (dust lane + galaxy band + core glow), `backdrop-dense-core` (starDensity 1.0, abyss+amber), `backdrop-sparse` (nebulaDensity 0.15), `backdrop-parallax-a` and `-b` (same seed, camera moved 300 su, to check layering), and `backdrop-with-planets` (two placeholder discs on top, to check that gameplay objects read against it).

## Acceptance
Shots reviewed against art bible §7 with at least four documented iterations. The eight palettes must be clearly distinct from each other, none muddy or grey, no visible tiling, banding or grid artefacts, and the result should stand comparison with references 3 and 4 for richness. Unit test: bake is deterministic for a given spec (hash of a 64×64 downsample is stable).

## Out of scope
The Cruise sky and volumetric nebulae (R10, R11), painterly post filter (R12).
