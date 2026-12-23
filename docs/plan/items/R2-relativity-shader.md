# R2 · Relativity shader chunk, colour LUTs, verification scene

**Milestone** M1 · **Size** M · **Risk** high (planner reviews the maths) · **Depends on** F0, `render-types.ts` (create it from `plan/reference/` if R1 has not merged) · **Blocks** C2, R10, R11

Read first: `plan/05-relativity-spec.md` (all), `plan/reference/render-types.ts`, `plan/08-art-bible.md` §7.

## Goal
The single source of truth for relativistic rendering: `relativity.glsl`, the blackbody and spectrum lookup textures, the uniform updater, and proof that the GPU output matches the CPU formulas.

## Write-set
`src/render/shaders/relativity.glsl`, `src/render/luts/**`, `src/render/relativity/**`.

## Requirements
1. `relativity.glsl` with every function listed in spec §4, GLSL ES 3.00, no branches on `uRelBeta` other than an early-out when it is 0 (materials must be identical at rest).
2. `src/render/luts/blackbody.ts`: Planck spectrum × CIE 1931 colour-matching functions (Wyman–Sloan–Shirley multi-lobe Gaussian fit) → XYZ → linear sRGB. Exports `blackbodyLinearRGB(tempK)` (max channel normalised to 1), `visibleRadiance(tempK)` (relative, with 5,800 K = 1), `makeBlackbodyLUT()` (256×1 `RGBA16F`, log-spaced 500 K to 500,000 K, alpha = log10 radiance). `src/render/luts/spectrum.ts`: `wavelengthLinearRGB(nm)` and `makeSpectrumLUT()` (256×1, 300–800 nm) with gamut handling as in the spec. All deterministic, unit-tested against known points: 1,000 K is deep orange-red, 5,800 K near white with a slight warm tint, 10,000 K blue-white, 656 nm red, 501 nm green-cyan, 486 nm blue-cyan; radiance is monotonic in T.
3. `src/render/relativity/uniforms.ts`: `setRelativity(shared, betaVecWorld, camPosWorld, exactBeaming)` filling the shared uniforms (`uRelBeam` = 1 when exact, 0.6 otherwise).
4. `src/render/relativity/shiftMatrix.ts`: the 3×3 normalisation matrix for `relShiftRGB` computed at startup from the spectrum LUT so that D = 1 is the identity to within 1/255.
5. **Verification scene** `src/render/relativity/testfield.ts`: 20,000 point stars on a uniform sphere with random temperatures (3,000–30,000 K, weighted to cool), a latitude/longitude grid of thin emissive lines (shows the distortion clearly), three coloured calibration spheres, and an Hα-red and [O III]-teal nebula patch ahead and behind.
6. **GPU = CPU test**: a shot variant renders 64 marker points with known rest directions; the test reads back the frame (`gl.readPixels` exposed through `window.__shot.meta`) and checks each marker's screen position against `core/lorentz.aberrate` projected with the same camera, tolerance 1.5 px at 1280×720, for β = 0.5, 0.9, 0.99.
7. Shots (1280×720, camera looking along the velocity, 75° vertical FOV): `rel-beta-000`, `rel-beta-050`, `rel-beta-090`, `rel-beta-099`, `rel-beta-0995`, each also `-rear` (looking backward), and `rel-exact-099` with exact beaming. They must match the table in spec §5; describe each against that table in the PR.
8. A short `README.md` in `src/render/relativity/` showing a vertex shader and a sky fragment shader that use the chunk correctly.

## Acceptance
* All tests and shots above pass and are reviewed.
* With `uRelBeta = 0` the test field renders identically (pixel diff ≤ 1/255) to a build with the chunk's calls removed.
* Numeric checks from spec §5 in a Vitest test using a JS port of the GLSL maths kept in `src/render/relativity/reference.ts`.

## Out of scope
The real Cruise scene (C2), sky (R10), nebulae (R11). CPU Lorentz helpers are F1's (`src/core/lorentz.ts`); if F1 is not merged, use a local reference implementation in the test and switch on rebase.
