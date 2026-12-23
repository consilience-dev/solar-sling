# src/gen/leg

Generates the 3D flight course between two systems. Pure: runs in Node, so no DOM, three.js, `Math.random`, `Date` or `performance`, and transcendental maths goes through `core/dmath`.

**May import:** `contracts`, `core`, `sim`, `content`

Enforced by `npm run boundaries`.

```ts
import { generateLeg, legTier } from '@/gen/leg';

const leg = generateLeg(map, fromNode, { balance }); // same map and node, same course
```

## How a course is built

1. `generate.ts` sets the length: 24 s on the player's clock at par speed, so legs near the core are about twice as long in cu.
2. `destinations.ts` places one destination per onward route, with its three approach rings.
3. `build.ts` lays out up to 7 **landmarks** (nebula, asteroid field, rogue planet, wreck, pulsar). Every direct route crosses two of them, and the rest are detours.
   - Each landmark has a **gap**: a lane 3 (tier 0) to 2.5 (tier 1) dodge distances wide, marked with wisps, that no hazard ever closes. At least two drifting rocks **cross** it while a par ship is inside, each small enough for one dodge, so the lane has to be flown too. The two gaps of a route are 2 to 4 dodge distances out of line. The gap lies beside the direct route, and rocks lie on it, so flying straight at the target hurts.
   - A ship that never steers hits a rock on nearly every leg, but no straight way meets more than three. On the first leg of a run it is two at most, burning clouds included, and no big body, so no Spicy run ends there.
   - Lone planets with a flyby ring stand beside the routes, at least two per leg.
   - One piece of exotic matter lies in a field, off its gap and among drifting rocks. Half of the legs have one snack pod, guarded the same way. A bloom, boost charges and scrap lie off the gaps too, often guarded.
   - `rhythm.ts` finds stretches of a route with nothing to do for more than 1.9 s, and crossing rocks or pads fill them.
   - Density, the share of **drifting** rocks and their speed rise with the tier (`drift.ts`). A drifting rock is placed where a ship at par speed meets it, and its start is worked out backwards. All but the crossing rocks stay out of the gaps, for faster and slower ships too.
4. `course.ts` holds what has been placed so far and refuses anything that would close a gap, hit another rock or cover a pickup.
5. `scenery.ts` hangs nebulae around it, one of them around every nebula landmark.
6. `generate.ts` checks the result (`problemsOf`) and retries up to 24 times. Should that ever fail, it settles for a sparser course that passes the fairness checks alone.

`npx tsx tools/leg-svg.ts` draws top and side views. `testing.ts` and `pilots.ts` are for tests and tools only.
