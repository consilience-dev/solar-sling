# src/gen/leg

Generates the 3D flight course between two systems. Pure: runs in Node, so no DOM, three.js, `Math.random`, `Date` or `performance`, and transcendental maths goes through `core/dmath`.

**May import:** `contracts`, `core`, `sim`, `content`

Enforced by `npm run boundaries`.

```ts
import { generateLeg, legTier } from '@/gen/leg';

const leg = generateLeg(map, fromNode, { balance }); // same map and node, same course
```

## How a course is built

1. `destinations.ts` places one destination per onward route, with its three approach rings.
2. `build.ts` lays out 3 to 5 **landmarks** (nebula, asteroid field, rogue planet, wreck, pulsar), spread over the width and height of the leg. One lies on each direct route, the others are detours.
   - Each landmark has a **gap**: a lane at least 2.5 dodge distances wide, marked with wisps, that no hazard ever closes. The gap lies beside the direct route, and rocks lie on it, so flying straight at the target hurts.
   - Blooms, snack pods, boost charges and scrap sit outside the gap among the rocks, each with a guard.
   - From tier 0.3 up about a third of the hazards **drift** (`drift.ts`). A drifting rock is placed where a ship at par speed meets it, and its start is worked out backwards. Gaps stay clear for faster and slower ships too.
3. `course.ts` holds what has been placed so far and refuses anything that would close a gap, hit another rock or cover a pickup.
4. `scenery.ts` hangs nebulae around it, one of them around every nebula landmark.
5. `generate.ts` checks the result (`problemsOf`), retries up to 8 times, and then falls back to the hand-laid course of `fallback.ts`.

`npx tsx tools/leg-svg.ts` draws top and side views. `testing.ts` and `pilots.ts` are for tests and tools only.

`contract.ts`, the balance override in `testing.ts` and the `cleanLine` filter in `generate.ts` stand in for contracts v7 and go away with it.
