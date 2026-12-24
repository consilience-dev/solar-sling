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
| `routes/`     | the ways through an open map of the race, below                                          |

## How it works

**The model** flies the same formulas as `sim/transit`, but keeps the positions of all bodies per tick in one table and jumps over ticks in which nothing can be near the ship. Damage ends a flight. `model.test.ts` compares it with the sim on every fixture, and every plan is replayed in the real sim before it is returned, so a mistake in the model can cost a plan but cannot produce a false one.

**The expert (ace) plan** is a chain of swings. A node is a free ship just after a release. Its children are pairs of (moment to grab, moment to let go) along its coasting path.

1. Beam search, repeated with wider beams and shifted grids until the budget is used up. A node scores its rapidity plus a share (`hope`) of what the next swing could add.
2. In between, large-neighbourhood search: take a good plan, cut it at a random swing, move that swing by a few ticks and search the rest again. Only the best plan per sequence of bodies is kept, so this works on different ideas.

The ship may also steer once on entry. Limits: `par.aceMaxSwings` swings, and max(`par.aceMaxSeconds`, 1.6 × the time to coast across).

**The simple plan** answers another question: how much is safe to expect from somebody who takes a few swings (at most `par.simpleMaxSwings`), looks where each one led before aiming the next, and is off by up to `par.simpleJitterMs` on every press and release? The search looks for a first move that keeps the required gain within reach whatever happens. Each swing is flown with 15 combinations of timing errors (press early, exact or late, release at five offsets). It only counts when every one of the 15 results either coasts out with the required gain or has a next move that passes the same test. So a beginner who follows it at those timings always has a next move. `simpleWorstDw` is the lowest gain among all those results. It is a promise, not the most that is possible: the search stops at the first line that is good enough. Plans of one swing are looked for first, then of two and so on, because a deep search can run out of effort where a short plan exists. `simple` is the line flown with exact timing. It may leave at any bearing up to `run.maxExitBearing`.

**A certificate** proves that the medals are within reach. It is `ok` when a lane can be coasted through unharmed, the ace earns at least `medals.gold × par × boostFactor`, and the simple plan is sure of bronze together with the boosts: its swings must bring `medals.bronze × par × boostFactor` less the share of `maxBoost × boostDw` that an ok release keeps, and never less than a tenth of par. It may take three swings. A layout that fails only this last test has `failsBeginnersOnly`; `certifyNode` prefers such a layout to the fixed one, and stops looking for a better one after four layouts. What counts is `dwEarned` of the sim: the best swing on each body, added up, before the speed limit cuts anything off. Certify with the global `run.maxW`, not with the posted limit of a stage. Both plans start in the first safe lane, or in the centre lane for the home system. A docking stage only has to be dockable. Layouts that fail are turned down cheaply: a small ace search runs before the full one, and the first four layouts are only tried with simple plans of two swings. `certifyNode` tries up to 20 layouts, then takes the archetype's fixed one and sets `usedFallback`. That one's certificate can still say `ok: false`.

**The reel.** A swing holds one reel input from grab to release: -1, 0 or 1. Ace plans and the better player profiles choose it, simple plans and weak players leave the line to itself. The model copies the wind-up, its loss on a poor release, the sweep limit per visit, the stop short of a heat zone, the pull of a boost on the line, and that each body pays only what beats its best swing so far. It does not know the upgrade perks. `sling.reel` in a plan is an addition to the contract's `PlannedSling`.

**Simulated players** look at the state, plan a few swings, act with a normally distributed timing error, and think again after every grab, release and accident. `blunderRate` picks another plan than the best one, `greed` weighs gain against the share of mistimed swings that crash. The flawless `ace` profile plans once and follows the plan. `lookahead` is how many swings a player plans, and `foresight` the chance to see one swing further. These two decide most of the difference between players. Where the stage is won by docking everybody plans at least two swings, and a player without a plan grabs the next ring and aims again from there. The finale is about braking, which the search cannot plan: there every player flies G7's reference pilot (`sgrA-brake.ts`) with a hand on the button that is late by the player's timing error. That hardly costs even a novice the dock, so do not read a finale win rate for people out of it. `certify` finds no plans there either; the finale's proof is the reference flights in `sgrA.test.ts`.

## Parameters

All tunables sit in the `TUNING` block at the top of each file. Effort is counted in positions evaluated, not in time, so results do not depend on the machine.

Budget against quality: gain as a share of the best known gain, mean of 10 fixtures × 2 seeds, entry at w = 0.3, measured before the reel was added. Times are from a shared 4-core container with four searches running at once.

| Positions         | Share of best known | Lowest fixture | Median time |
| ----------------- | ------------------- | -------------- | ----------- |
| 2 M               | 84%                 | 68%            | 0.30 s      |
| 4 M               | 91%                 | 81%            | 0.38 s      |
| **8 M (default)** | 93%                 | 84%            | 0.72 s      |
| 16 M              | 95%                 | 86%            | 1.42 s      |

## Blind spots

- The search is not exhaustive. At the default budget it finds about 93% of the best known gain, and in the worst fixture 84%. It misses in the safe direction: a good layout may be turned down, but no bad one is accepted by the ace rule.
- Grabbing the body just released, before leaving its ring, is never planned, although the sim allows it until the sweep is used up.
- A plan never lets a tether overheat, and never changes the reel in the middle of a swing.
- No steering between swings in ace plans, and no boost charges in certificates.
- Between the 15 timings the simple promise is nearly, not strictly, exact. On 40 generated systems flown 12 times each, 0 of 240 flights fell short at -80, 0 or +80 ms, and 0 of 240 at random timings in between. Larger samples of earlier versions had up to 2% in between. `npm run certify -- --fly 12` repeats this.
- An ace plan may steer up to 0.7 rad on entry and is replayed with a full tank. A ship that arrives without fuel cannot fly it.
- Certificates hold for the stated entry speed and lane, a ship without upgrades and full supplies.
- Loot is reported but does not influence the search.

## Tools

`npm run certify -- --archetype sunlike --count 20` prints pass rates, gains, times and the reasons for rejected layouts. Systems that needed their fallback are drawn to `out/certify/`.

## Ways through an open map (`routes/`)

`npm run route-report -- lighthouse` answers whether the best way through a map is a surprise. It writes a report and a picture to `out/routes`. An open map has a start, a star with light and a gate that opens with the charge. A new one is added to `tools/route-tracks.ts`. The ship arrives without boosts, unless `--boosts` gives it three. `--quick` looks less closely, for tuning a map: its best times are up to some 5% behind. `--seeds 3` searches three times with other dice and writes a ruling, in which a check passes when it passes in most of them, and N2a to N2c, C4a, C4b and Z13 are judged on the runs of all three together. One search is sure to about 2%.

| File            | Holds                                                                                  |
| --------------- | -------------------------------------------------------------------------------------- |
| `track.ts`      | the map with its star in the middle, and the ship that flies it                        |
| `pilot.ts`      | `routePilot`: flies a `Plan` with the sticks and buttons, as well as its `Skill`       |
| `fly.ts`        | one flight in the race's own model, and what it measured                               |
| `quiet.ts`      | the longest time with nothing to do (Z4), and with the nose off the way (Z16)          |
| `search.ts`     | the coarse grid, the obvious way, the climbs, and when two flights are one route       |
| `runs.ts`       | what a plan came to, for the checks that look at every run of all searches             |
| `surprise.ts`   | whether the best way is a surprise: N2a, N2b and N2c, on every run found               |
| `two-clocks.ts` | whether a pilot has to choose between the clocks: C4a, C4b and Z13, on every run found |
| `report.ts`     | the checks N2d, Z4, Z16, K3 and C4c, and the bars they are held to                     |
| `draw.ts`       | the report as Markdown and the picture                                                 |
| `one-way.ts`    | a map with one way past its star, to check the search with                             |

A plan says where to meet the star and where to leave it, the speeds in, round and out, how much charge to wait for, how to brake, where the sling is used and when the boosts are fired. The search flies a coarse grid of plans, keeps the best of each route and makes them better by small changes, once for each clock. The steady pilot is late by a quarter of a second and three degrees off, and a plan of theirs counts as the mean of the flights from beside the start.

- A pilot only returns what a pad can give, and every flight is flown by the model of the race. So the search can miss a quicker way, but it cannot invent one.
- Effort is counted in flights and every climb has its own seed, so the report does not depend on the machine or on the number of workers.
- The bars come from the plan. Change them in `report.ts` only when the plan changes.
