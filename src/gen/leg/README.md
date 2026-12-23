# src/gen/leg

Generates the 3D flight course between two systems. Pure: runs in Node, so no DOM, three.js, `Math.random`, `Date` or `performance`, and transcendental maths goes through `core/dmath`.

**May import:** `contracts`, `core`, `sim`, `content`

Enforced by `npm run boundaries`.

```ts
import { generateLeg, legTier } from '@/gen/leg';

const leg = generateLeg(map, fromNode, { balance }); // same map and node, same course
validateLeg(leg, balance, legTier(map, fromNode)); // [] for every generated leg
```

## How a course is built

1. `destinations.ts` places one destination per onward route, with its approach rings. This fixes the **lines**: per destination the straight **true line**, and the **level line** of a pilot who never steers.
2. `course.ts` holds what has been placed so far and refuses anything that would crowd a line, another hazard or a pickup.
3. `build.ts` fills the middle of the leg in order of importance:
   - the dodge gate and the wisp chain on each true line;
   - the good route: wisps that lead off one true line to a bloom half-way to another, from where that line's wisps are a gentle turn away;
   - rogue bodies, often with a bloom inside their flyby ring, and a bloom behind a rock or in a dust cloud;
   - one more chain that leads to a bloom or on from one, debris to smash, and goodies one dodge off a chain;
   - last, the ordinary hazards of the region.
4. `scenery.ts` hangs nebulae around it.
5. `generate.ts` checks the result with `validateLeg` and `legChecks`, retries up to 8 times, and then falls back to the hand-laid course of `fallback.ts`.

`npx tsx tools/leg-svg.ts` draws top and side views. `testing.ts` and `pilots.ts` are for tests only.
