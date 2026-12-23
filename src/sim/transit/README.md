# src/sim/transit

The 2D slingshot simulation. Rules: `03-transit-spec.md` in the plan. Types: `src/contracts/transit.ts`.

Pure: runs in Node, so no DOM, three.js, `Math.random`, `Date` or `performance`, and transcendental maths goes through `core/dmath`.

**May import:** `contracts`, `core`. Enforced by `npm run boundaries`.

## Driving it

```ts
import { fxSunlike, transitSim } from '@/sim/transit';

const s = transitSim.create(fxSunlike, { lane: 1, w: 0.3 }, stats, res, balance);
while (s.outcome === null) {
  transitSim.step(s, { anchor, steer, boost }); // one tick, 1/120 s
  for (const e of s.events) play(e); // only the events of this tick
}
const stage = transitSim.result(s); // throws while the stage is still running
```

- Pass the raw button state every tick. The sim finds the press and release edges itself.
- The `res` you pass in is copied, never changed. The copy is clamped to the ship's capacity, except for snacks: extra ones from a kiosk stay until they are eaten.
- `spec`, `stats` and `balance` are shared, not copied. Do not change them during a stage.
- For search, allocate one scratch state with `clone` and reset it with `copyInto`, which does not allocate.
- `predict` point k is the ship's position after `(k + 1) * strideTicks` ticks. It matches `step` exactly until an input, hazard or pickup interferes.
- The sweep limit counts per visit to a body. After a release `tSweep` and `sweepBody` keep the count until the ship leaves that body's ring, so a quick second grab continues it. A body with less than 0.05 rad left refuses the grab.
- While tethered, the line reels in by itself and `reel` (-1 to 1) speeds that up or lets line out. Each new smallest radius of a visit adds `windK * ln(shrink)` of rapidity, so a long hold spins faster and faster. `windUp` is the amount from this tether.
- A tether that overheats also stuns the ship for 0.3 s.
- `dwEarned` adds up the gains of all slings, including what the `maxW` limit cut off.
- A bot that wants to press or release on tick n sets the input for the step that makes `s.tick` equal n.

## Files

| File          | Holds                                                                                                    |
| ------------- | -------------------------------------------------------------------------------------------------------- |
| `step.ts`     | the tick, in the order of spec section 4                                                                 |
| `bodies.ts`   | Kepler orbits and the per-tick body cache                                                                |
| `motion.ts`   | speed bookkeeping, force fields, tether, boost                                                           |
| `damage.ts`   | collisions, heat, the five hazards                                                                       |
| `collect.ts`  | pickups, scoop bands, docking                                                                            |
| `mods.ts`     | what perks change: Whipcrack, Ricochet Plating, Afterburner, Solar Sail, Gravity Surfer, Chain Lightning |
| `predict.ts`  | free-flight prediction                                                                                   |
| `state.ts`    | create, clone, copyInto, result, hash                                                                    |
| `fixtures.ts` | hand-made systems, listed in `TRANSIT_FIXTURES` with the lanes that are safe to coast through            |
| `validate.ts` | `validateSpec(spec)` returns a list of problems, empty when the spec is fine                             |
| `test-kit.ts` | test helpers, not exported                                                                               |

## Private state

| Field                               | Meaning                                                               |
| ----------------------------------- | --------------------------------------------------------------------- |
| `_bodies`                           | body cache for time `t`: x, y, vx, vy, radius, pulse per body         |
| `_flareHit`                         | 1 once a flare event has hit; events of all flare hazards in a row    |
| `_scoopTicks`, `_scoopGain`         | per body: length of the open scoop window and the amount gained in it |
| `_bestCombo`                        | longest pickup chain so far                                           |
| `_windCut`                          | part of `windUp` that the `maxW` limit cut off                        |
| `_kick`                             | rapidity added by boosts during this hold                             |
| `_medalGain`                        | what letting go now would add to `dwEarned`; not hashed               |
| `_ricochets`                        | free bounces left (Ricochet Plating)                                  |
| `_pullTimer`                        | seconds the line is still being pulled in (Afterburner)               |
| `_links`, `_linkUntil`, `_linkBody` | catches in a row, and what the next one must beat (Chain Lightning)   |
| `_surfBody`, `_surfDepth`           | ring being crossed without a grab, and how deep (Gravity Surfer)      |
| `_pMin`, `_pMax`                    | sinh of the rapidity floor and cap                                    |

`copyInto` and `hash` list the fields by hand. A test fails if `copyInto` misses one.

## Where the spec left room

1. **Button pressed during the cooldown or a stun:** remembered, and the tether engages when it can. Swallowing the press would feel like a dropped input.
2. **Rammed from behind:** a planet faster than the ship would hit it again on every tick, because each hit also costs speed. When the loss would leave the ship still in the planet's way, it keeps the reflected speed.
3. **Shell while tethered:** the anchor holds, so there is no kick (`shellHit.kick` is 0). The heat still applies.
4. **Belt rock while tethered:** the speed loss is taken from the swing speed `tWRel`.
5. **Tiny negative `dw`:** below 1e-9 it is rounding, so a free turn around a body at rest is never graded bad. It is graded ok, because there is nothing to aim for.
6. **Rapidity floor:** it also applies to a release that would leave the ship slower than `minW`.
7. **Boost charges from scoop bands** build up as fractions. A boost needs a whole one, so show `floor(res.boost)`.
8. **A burn's heat** is only added when the hit counts, that is, outside the grace period.
9. **Leaving a scoop band** reports the unfinished quarter second straight away, so the events add up to `collected`.
10. **Reeling at a black hole:** a ship that decay has dragged below the anchor's `minRadius` stays on its way in. A line that starts in the heat zone pays out by itself around other bodies, but not around one with decay. Elsewhere the line never gets shorter than `minRadius`, so a swelling star pushes the ship outward.
11. **State while tethered:** `px`, `py`, `w` and `bearing` show what a release gives right now, including the share of the wind-up that its quality keeps. They jump a little when the quality changes.
12. **Forced releases:** only an overheated line loses its whole wind-up. Being knocked off by a beam or a collision pays by quality like any other release.
13. **Pickup chains** count pickups that did not fit as well. The bonus applies to the amount before the capacity. The amount is rounded to whole units, at least one, before the capacity too.
14. **Starving in `'hull'` mode** reports the damage as `debris`, because the contracts have no cause for hunger. When it takes the last pip, the ship is destroyed, as in the flight stage.
15. **Boost on a tether:** the kick comes first, valued at the depth where the button was pressed. Then the line shortens and winds the ship up. The kick counts as wind-up: the release grade keeps all or part of it, and an overheated line loses it. Off the line a boost pays at once.
16. **Boost and spent bodies:** a body pays its best swing once per stage. A boost on the tether pays there too, as far as the release keeps it.
17. **Speed:** the true anomaly's sine and cosine come straight from the eccentric anomaly. It is the same angle as the spec's `atan2` form without the extra calls.
