# src/bots

Solvers, certification and simulated players. Pure: runs in Node, so no DOM, three.js, `Math.random`, `Date` or `performance`, and transcendental maths goes through `core/dmath`.

**May import:** `contracts`, `core`, `sim`, `gen`, `content`. Enforced by `npm run boundaries`.

| File          | Holds                                                                                    |
| ------------- | ---------------------------------------------------------------------------------------- |
| `model.ts`    | `FlightModel`, a fast twin of the Transit sim for a ship that is not damaged             |
| `search.ts`   | `PlanSearch`, the search for expert plans                                                |
| `strategy.ts` | `SimpleStrategy`, what a careful beginner can count on                                   |
| `solver.ts`   | `SystemSolver`, `findAce`, `findSimple`, `passThroughLanes`, `planFollower`, `flyPolicy` |
| `certify.ts`  | `certify`, `certifyNode` and their sliced versions                                       |
| `policies.ts` | `noisyPlayer`, `cruisePlayer`, `chooseTarget`, `PROFILES`                                |
| `balance/`    | run-level Monte Carlo (item B2)                                                          |

## How it works

**The model** flies the same formulas as `sim/transit`, but keeps the positions of all bodies per tick in one table and jumps over ticks in which nothing can be near the ship. Damage ends a flight. `model.test.ts` compares it with the sim on every fixture, and every plan is replayed in the real sim before it is returned, so a mistake in the model can cost a plan but cannot produce a false one.

**The expert (ace) plan** is a chain of swings. A node is a free ship just after a release. Its children are pairs of (moment to grab, moment to let go) along its coasting path.

1. Beam search, repeated with wider beams and shifted grids until the budget is used up. A node scores its rapidity plus a share (`hope`) of what the next swing could add.
2. In between, large-neighbourhood search: take a good plan, cut it at a random swing, move that swing by a few ticks and search the rest again. Only the best plan per sequence of bodies is kept, so this works on different ideas.

The ship may also steer once on entry. Limits: `par.aceMaxSwings` swings, and max(`par.aceMaxSeconds`, 1.6 × the time to coast across).

**The simple plan** answers another question: how much is safe to expect from somebody who takes at most three swings, looks where each one led before aiming the next, and is off by up to `par.simpleJitterMs` on every press and release? Each swing is tested at the nine combinations of early, exact and late. The next swing is chosen from the worst state that this can lead to. `simpleWorstDw` is the gain along that worst branch, and `simple` is the line flown with exact timing. It may leave at any bearing up to `run.maxExitBearing`.

**A certificate** is `ok` when a lane can be coasted through unharmed, the ace gains at least `aceFactor × par × boostFactor`, and the simple plan gains at least `simpleFactor × par × boostFactor`. Both plans start in the first safe lane, or in the centre lane for the home system. Near `run.maxW` both demands shrink in the same ratio, because no layout can offer more than the speed limit leaves room for. Certify with the global `run.maxW`, not with the posted limit of a stage. A docking stage only has to be dockable. `certifyNode` tries up to 20 layouts, then takes the archetype's fixed one and sets `usedFallback`. That one's certificate can still say `ok: false`.

**Simulated players** look at the state, plan a few swings, act with a normally distributed timing error, and think again after every grab, release and accident. `blunderRate` picks another plan than the best one, `greed` weighs gain against the share of mistimed swings that crash. The flawless `ace` profile plans once and follows the plan.

## Parameters

All tunables sit in the `TUNING` block at the top of each file. Effort is counted in positions evaluated, not in time, so results do not depend on the machine.

Budget against quality: gain as a share of the best known gain, mean of 10 fixtures × 2 seeds, entry at w = 0.3. Times are from a shared 4-core container with four searches running at once.

| Positions         | Share of best known | Lowest fixture | Median time |
| ----------------- | ------------------- | -------------- | ----------- |
| 2 M               | 84%                 | 68%            | 0.30 s      |
| 4 M               | 91%                 | 81%            | 0.38 s      |
| **8 M (default)** | 93%                 | 84%            | 0.72 s      |
| 16 M              | 95%                 | 86%            | 1.42 s      |

## Blind spots

- The search is not exhaustive. At the default budget it finds about 93% of the best known gain, and in the worst fixture 84%. It misses in the safe direction: a good layout may be turned down, but no bad one is accepted.
- Grabbing the body just released, before leaving its ring, is never tried. The sim's tether limit makes that an exploit at the moment. The rule that closes it is on its way.
- No steering between swings in ace plans, and no boost charges in certificates.
- The simple rule tests the corners and the middle of the timing error, not everything in between. 200 random flights through `fxSunlike` survive, see `solver.test.ts`.
- Certificates hold for the stated entry speed and lane, a ship without upgrades and full supplies.
- Loot is reported but does not influence the search.

## Tools

`npm run certify -- --archetype sunlike --count 20` prints pass rates, gains, times and the reasons for rejected layouts. Systems that needed their fallback are drawn to `out/certify/`.
