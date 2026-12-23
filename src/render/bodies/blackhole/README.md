# Black holes

`createBlackHoleView` draws a hole, its disc or thick flow, the light bent around it, and jets. It registers itself for `blackHole` visuals.

- **Light paths** (`geodesic.ts`, `glsl/trace.glsl`): each ray is stepped as `u'' = 1.5 u² − u` in the angle around the hole. The TypeScript copy is the reference for tests. Change both together.
- **Scenery**: the view copies the frame drawn so far, once per render call, and bends it. Draw backgrounds before it (lower `renderOrder` or further away). `setLensSource(texture, 'screen' | 'cube')` replaces the copy, and `setLensDepth` sets how far behind the hole it lies.
- **Several holes**: each one bends the scenery on its own side only, so a neighbour's horizon is always drawn where it really is.
- **Disc or flow**: below 9,000 K the disc becomes a thick glowing flow, meant for Sagittarius A*. Its visible inner edge never goes below 2.3 horizon radii, so the shadow stays clear.
- **Small on screen**: under 48 px of shadow a closed form replaces the stepping, with a cross-fade up to 56 px.

`shots/checks.shot.ts` measures the shadow, the Einstein ring and the Doppler ratio in rendered pixels and fails if they disagree with the formulas.
