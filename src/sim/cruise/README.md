# src/sim/cruise

3D interstellar flight simulation. Pure: runs in Node, so no DOM, three.js, `Math.random`, `Date` or `performance`, and transcendental maths goes through `core/dmath`.

**May import:** `contracts`, `core`

Enforced by `npm run boundaries`.

The rules are in `docs/plan/04-cruise-spec.md`, the types in `src/contracts/cruise.ts`.

## Driving it

```ts
import { cruise } from '@/sim';

const s = cruise.create(leg, { bearing, w, targetNode }, stats, res, balance);
const input = { yaw: 0, pitch: 0, boost: false };
while (s.outcome === null) {
  // write input: yaw +1 turns toward +x, pitch +1 toward +y, dodge dashes in the stick direction
  cruise.step(s, input); // one tick of 1/120 s
  // read s.events before the next step
}
const outcome = cruise.result(s); // throws while the leg is still running
```

- `create` copies `res`. `leg`, `stats` and `balance` are shared and must not change during a leg.
- Once `outcome` is set `step` does nothing at all, so the last tick's events stay in `s.events`. Forward them once.
- For search, use `copyInto(scratch, saved)`. It reuses the scratch state's arrays when both fly the same leg.
- `cruiseSim` is the same six functions as one object of type `CruiseSimApi`.
- `createAutopilot()` returns a reference pilot (`CruisePolicy`). Use one per ship. It dodges to save a ring, but ignores hazards.
- `fixtures.ts` has ready-made legs: `fxStraight`, `fxFork`, `fxHazards`, `fxCore`.
- `validateLeg(leg, balance, tier)` returns a list of problems, empty when the leg is fair.

## Handling

The stick sets a goal for `yawRate` and `pitchRate` (rad/s), and the rates ease toward it with the time constant `steerResponse`. Views can bank the ship by `yawRate`. Until contracts v7 lands, both rates are on `CruiseSimState` (`state.ts`) and `handling.ts` supplies the new numbers for a balance without `steerResponse`.

## State values

- `_heavySteer` is private: seconds of unbroken heavy steering. `create` adds it, so always start from a state made by `create` or `clone`.

* `hazardFlag`: 0 fresh, 1 flyby granted or debris consumed, 2 rogue body touched, so no flyby any more. Views can treat any non-zero value as used up.
* `ringPass.destination` and `ringMiss.destination` are indices into `leg.destinations`. `arrive.nodeId` is a node id.
* `pickup.amount` is what fitted in the tank, which can be 0. The pickup is gone either way, as in Transit.

- `flowEnd.seconds` and `bestFlow` count from the moment flow starts, so the build-up is not included. Steering in the holding range pauses the count. A leg that ends in flow sends no `flowEnd`; read `bestFlow`.
- The dash direction loses any part that points back down the leg, without rescaling, so `dodgeX/Y/Z` can be shorter than 1.
- `dodgeReset` is sent on every ring pass, flyby and demolition, even if the dodge was ready already.

## Where the spec left room

1. **The last tick ends on the far plane.** Otherwise the overshoot would put the clocks up to 2e-4 off the closed form, and the spec asks for 1e-6. It also makes the arrival miss exact.
2. **Sliding along a rogue body is one crash.** Taken literally, the speed loss would apply on every tick of contact. It applies once per contact, however long the slide takes. The invulnerability time starts when the ship leaves the surface.
3. **A dead-centre hit slides off.** Pushing straight back along the normal would pin the ship to the body for good, so the push is tilted at least 0.2 (sine) away from the heading.
4. **Flybys are tested after all contacts of the tick**, and touching the body voids its flyby.
5. **A tow leaves at least 0.05 rations.** The spec says a miss never ends the run.
6. **Starving ends the tick at once**, so a starved ship cannot also arrive. A fatal hit on the arrival tick still counts as an arrival, as the step order implies.
7. **Hull stops at 0**, while `damageTaken` counts the full damage.
8. **Dust emits `heatWarning`** at 0.5 and 0.8, the same levels as Transit.
9. **A destination without rings gives entry quality 0.**
10. **`validateLeg` takes the tier as an argument**, because `LegSpec` does not carry it. Dust counts as damaging when its heat would cost hull on the straight line.
11. **`validateLeg` checks two courses per destination**: the true line, and the level line of a ship that never steers. With a level destination they are the same, and no dodge is allowed at any tier.
12. **During a dash the stick belongs to the dash.** It starts no turn, and flow is safe. A turn already under way glides out instead of stopping dead, so a dodge never jerks the nose. Steering resumes when the dash ends, with a fresh `flowBreakGrace`.
13. **Damage breaks flow on the same tick**, not the next one. That needs no hidden state, and the feedback is immediate. A hit taken by a bumper or while invulnerable is not damage.
14. **A clean ring starts flow on the same tick** and restarts the grace time. Otherwise flow won in a hard turn would end at once.
15. **Smashed debris gives no invulnerability**, and its scrap counts in `collected`.
16. **Turn rates snap to their goal** once they are within 1e-5 rad/s of it, so a ship left alone soon flies exactly straight.
17. **Running out of fuel only stops steering if the balance charges for it.** With `steerFuelPerSecond` at 0 an empty tank changes nothing.
