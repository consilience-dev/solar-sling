# R12 · Painterly and Pixel filters

**Milestone** M3 · **Size** M · **Risk** medium · **Depends on** R1 (post chain and its filter hook) · Parallel with R7–R11

Read first: `plan/08-art-bible.md` §1 (the four inspiration notes), §5 (post chain, steps 7 and 8), §6 (tiers), §7; `src/render/post/**` (R1's chain; find the filter hook and its README); `QualitySettings` in `src/contracts/view.ts`. Mood: `plan/reference/inspiration-1..4.png` (never commit them).

## Goal
Two optional looks applied to the finished world image: **Painterly**, which makes every frame look brushed like the inspiration paintings, and **Pixel**, a chunky retro mode. Both must keep gameplay perfectly readable.

## Write-set
`src/render/post/filters/**`.

## Requirements
1. **Painterly**: an anisotropic Kuwahara filter guided by the structure tensor. Passes: (a) structure tensor from luminance at half resolution, (b) Gaussian smoothing of the tensor, (c) the anisotropic Kuwahara with 8 sectors and a kernel radius of 3 to 5 px at 1080p (scaled with resolution), elongated along the local flow. Then a light canvas grain and a subtle edge darkening so strokes read. Strength 0 to 1 blends with the unfiltered image.
2. **Protect what must stay sharp**: the filter applies to the world only. Overlays (tether, trajectory, rings, pickups, the navigation layer) and the HUD are drawn after it. Small bright things in the world (point stars, the saucer) must survive: reduce the kernel where local contrast is very high, and exempt pixels flagged by the mask R1 provides if there is one (ask R1's builder for a 1-bit "keep sharp" channel if it is missing; do not edit R1's files).
3. **Temporal stability**: strokes must not shimmer when the camera moves slowly. Use the smoothed tensor and, if needed, a small temporal blend of the tensor (not of the colour). Show a 12-frame strip of a slow pan as evidence.
4. **Pixel mode**: render scale to about 320×180 (integer divisor of the canvas), nearest-neighbour upscale, quantise to 32 colours taken from the current region palette plus the reserved gameplay colours (palette passed in as a uniform array; get it from the art bible's stops in `palette.glsl`), 4×4 ordered dither. Overlays are drawn at the low resolution too, with 1-pixel-wide lines kept whole (snap, do not blur).
5. **Controls**: both follow `QualitySettings` (Painterly on by default at High and Ultra, off below; Pixel is a player option). Expose `setPainterly(strength)` and `setPixel(on)` through the hook R1 defines.
6. Budget: Painterly at most 2.5 ms equivalent at 1080p on the High tier target (do the tensor at half resolution; report relative costs per pass); Pixel mode makes the frame cheaper, not dearer.

## Shots
For each of four reference scenes (use existing shots' scenes: a star close-up, a planet line-up, a slingshot stage, a nebula backdrop): `filter-<scene>-off`, `-painterly-05`, `-painterly-10`, `-pixel`. Plus `filter-pan-strip` (12 frames) and `filter-overlays` (a stage with tether and trajectory: overlays stay crisp).

## Acceptance
Side-by-side review against art bible §7 and inspiration notes: Painterly should look like a deliberate brush, not a blur; tests: both filters compile and run at every tier; with strength 0 the output equals the input to within rounding; frame costs reported.

## Out of scope
Changing the rest of the post chain (R1), per-object stylisation.
