# B1 · Solver, certification and simulated players

**Milestone** M2 · **Size** L · **Risk** high (planner reviews; the fairness guarantee rests on it) · **Depends on** T1 merged, contracts; C1's autopilot; G2 for real systems (fixtures until then) · **Blocks** B2, X3

Read first: `plan/07-economy-and-difficulty.md` §5–§7; `plan/03-transit-spec.md` §6; `src/contracts/bots.ts`; T1's README.

## Goal
`src/bots/`: a solver that finds strong and robust slingshot plans in any `SystemSpec`, a certifier that turns them into a `Certificate`, and noisy plan-following players for balance runs.

## Write-set
`src/bots/**` except `balance/**` (B2); `tools/certify.ts`.

## Requirements
1. **Search** (`solver.ts`): plans are sequences of `PlannedSling {body, engageTick, releaseTick}` from a given lane. Use beam search (or MCTS if you can show it is better) over *decision points*: simulate forward with zero input; whenever the ship is inside or about to enter an anchor ring, branch on engage options (pre-hold at ring edge, tap-in at 2–3 later ticks down to closest approach) × release options (16–32 release angles chosen around `bearingBest`, the bearings of the next reachable bodies, and the onward exit bearings). Score partial states by `w` plus a heuristic for remaining potential, minus damage. Use `clone`/`copyInto` pools, no allocation in the inner loop. Optional steering and boost use are a later refinement; the base solver uses anchor only, plus boost at the tightest point of the deepest swing if charges exist.
2. **Objectives**: `findAce(spec, entry, stats, balance, budgetTicks)` maximises exit rapidity with zero damage and an exit bearing within 0.3 rad of an onward bearing (any bearing if `exitBearings` is empty). `findSimple(…, jitterMs)` maximises gain subject to ≤ 2 slings and success under timing jitter: evaluate each candidate plan at all 2^(2n) corner combinations of ±jitter on its presses and releases and require zero damage and an acceptable exit in every one; report the worst-case gain. `passThroughLanes(spec, …)`.
3. **Certificate** (`certify.ts`): `certify(spec, wIn, stats, balance, budget): Certificate` per 07 §5 with human-readable `reasons` on failure. `certifyNode(node, ctx)` loops `generateSystem` attempts up to 20 and then uses the archetype's `fallback`, returning `{spec, certificate, attempts}`.
4. **Policies** (`policies.ts`): `planFollower(plan)` → `TransitPolicy`; `noisyPlayer(profile, rng)` → a `TransitPolicy` that asks the solver for a plan with a small budget, executes it with Gaussian timing error `timingSigmaMs` on each press and release, sometimes picks a lesser plan (`blunderRate`, `greed`), and **replans after every release** from the actual state. `PROFILES` for ace, expert, good, average, novice per 07 §7. A Cruise policy wrapping C1's autopilot with `cruiseSkill` (probability of making each ring; target selection by a simple value estimate).
5. **Performance**: `findAce` reaches within 5% of its long-budget result in ≤ 1.0 s on the container for a 10-body system; `certify` ≤ 1.5 s typical. Report the tick budget ↔ quality curve in the evidence pack.
6. **Quality tests**: on `fxSunlike` the ace plan beats the T1 golden tape; on `fxEmpty` the certificate reports zero gain and is `ok` only for `dwPar = 0`; on `fxBlackHole` the ace plan never ends `swallowed`; a brute-force check on a tiny two-body fixture shows the solver is within 3% of the true optimum over a fine grid; simple plans survive 200 random jitter trials at their stated tolerance.
7. `tools/certify.ts` (tsx): `npm run certify -- --archetype sunlike --count 200 --tier 0.5` prints pass rate, attempts histogram, gain statistics versus par and time per system, and writes failures as SVG (reuse G2's SVG tool when present).
8. `src/bots/README.md`: the algorithm, its parameters, known blind spots.

## Acceptance
All tests pass; evidence pack with the certify report on all available archetypes (≥ 95% certified within 3 attempts for the G2 batch) and the budget curve.

## Out of scope
Run-level Monte Carlo and tuning (B2), running in a worker (X3).
