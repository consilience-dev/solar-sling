# T2 · Transit view: the 2D slingshot stage, rendered

**Milestone** M1 · **Size** L · **Risk** medium · **Depends on** R1 (first PR), contracts; uses R3, R4, R5, R6 and T1 as they land (placeholders until then) · Parallel with T3, C2

Read first: `plan/03-transit-spec.md` §1, §6, §15; `plan/08-art-bible.md` §3 (gameplay colours), §4 "Overlays", §7; `src/render/core/README.md` (R1); `src/contracts/view.ts` (`TransitView`), `transit.ts`, `system.ts`.

## Goal
`TransitView` for the real renderer: builds the stage from a `SystemSpec`, shows bodies, backdrop and ship, and draws the gameplay language that makes the slingshot readable and satisfying.

## Write-set
`src/render/transit/**` except `backdrop/**` (R5) and `hazards/**` (T3).

## Speed requirement
First PR within 30 minutes: scene assembly from a spec with registry bodies (placeholders are fine), camera, anchor rings and tether line, and `layers.ts` exporting `registerTransitLayer(factory: (spec: SystemSpec, ctx: RenderContext) => TransitLayer)` with `interface TransitLayer { object: THREE.Object3D; update(prev: TransitState, curr: TransitState, frame: FrameInfo, events: readonly GameEvent[]): void; dispose(): void }`. T3 plugs its hazard visuals into that.

## Requirements
1. `load(spec)`: create body views through R1's registry (positions from `sim.transit.bodyState` at the interpolated time), lights from emitting bodies (`LightInfo`), the baked backdrop (R5 when present, else a palette gradient), the ship (R6 when present, else a small saucer placeholder), registered layers.
2. **Camera** exactly as 03 §15: orthographic top-down, look-ahead, speed-based view height, widening to keep the tethered ring in view, smooth and never jittery. Screen shake comes from quality settings.
3. **Overlays** (all on R1's overlay layer, in the reserved gameplay colours):
   * orbit paths as faint lines with direction chevrons; a subtle green tick on bodies whose motion is within 60° of coreward;
   * anchor rings: thin double ring with dash crawl, brighter in range, the eligible one pulsing; the no-engage core shown as a faint inner disc;
   * tether beam with pulses travelling to the body, thickness and colour by `preview.dw`;
   * release arrow along the tangent, green to red by `preview.dw`, with the number; a marker on the circle at `preview.bearingBest`; tether heat arc for `tSweep / maxTetherAngle`;
   * predicted path as fading dots from the `path` array;
   * pickups as instanced icon sprites using the art bible shapes and colours, with a gentle bob and a collect pop;
   * scoop bands as soft tinted rings; dock zone as a dashed circle with a progress arc;
   * exit gates on the rim at `spec.exitBearings`, and a soft rim line for the stage edge;
   * entry lane markers during the first second.
4. **Event FX**: sling burst coloured by quality with a short speed-line streak, pickup pops, damage flash and shield, boost ring, collision sparks. Kept modest when `reducedFlashing`.
5. Everything interpolates between `prev` and `curr` with `frame.alpha` (positions, tether angle unwrapped correctly).
6. Lines use screen-space width (2–3 px at 1080p) and stay crisp at every zoom; no aliasing shimmer on rings.
7. Budget: Transit frame within the R1 budgets on a 12-body system with 60 pickups.
8. Shots (use T1 fixtures; if T1 is not merged, build states by hand): `scene-transit-sunlike-wide`, `scene-transit-tethered` (mid-swing with green arrow and path), `scene-transit-bad-release` (red arrow), `scene-transit-prehold` (ship approaching a pulsing ring), `scene-transit-scoop` (gas giant band), `scene-transit-exit` (near the rim gates), `scene-transit-fast` (β = 0.99 zoomed out), `scene-transit-binary`. Each must pass the squint test of art bible §2 rule 8.

## Acceptance
Shots reviewed against art bible §7 with three documented iterations; unit tests for camera maths and angle interpolation; registered as the Transit view so X1 picks it up automatically; no leaks across 20 load/dispose cycles.

## Out of scope
Hazard and field visuals (T3), mode transition camera (P1), minimap (later item).
