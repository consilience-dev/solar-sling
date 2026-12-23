# B2 · Balance: whole-run simulation, the two guarantees, and tuning

**Milestone** M2 (harness) → M5 (final tuning) · **Size** L · **Risk** high (planner reviews) · **Depends on** T1, C1, E1, G1, G2, G3, B1 (start as soon as B1's `noisyPlayer` and `certifyNode` exist, even from its branch) · **Blocks** release

Read first: `plan/07-economy-and-difficulty.md` (all; §6, §7, §8 are your specification), `plan/reference/economy_first_check.py` (the first rough model and its numbers), `src/contracts/bots.ts` and `balance.ts`, B1's `src/bots/README` and policies, X1's note that hand-made systems are hard to survive on longer runs.

## Goal
Make PG's sentence true and prove it with numbers: *always a challenge, highly dependent on your mechanics and skills, but never impossible if you play it right.* You own the tool that plays thousands of whole runs with the real sims, the two guarantee tests, and the tuning of the numbers until the targets are met.

## Write-set
`src/bots/balance/**`, `tools/balance.ts`, the **values** (never the shape) of `DEFAULT_BALANCE` in `src/contracts/balance.ts`, and generator tables only through their owners (ask in their threads or send a patch as a CCR).

When you change a balance value: re-read `/mnt/project-files/plan/contracts/balance.ts`, make the same change there, and add a line to `plan/CHANGELOG.md`, so the plan copy and the repo never drift.

## Requirements
1. **Run player** (`runPlayer.ts`): plays one whole run headless from a seed, a `RunConfig` and a `SkillProfile`: map choice (expected gain against risk and hunger, weighted by `greed`; never a closed node), lane choice, Transit by B1's `noisyPlayer`, Cruise by C1's autopilot degraded by `cruiseSkill` (miss rings, skip pads, late dodges), upgrade choice by a simple value rule. Systems come from `certifyNode`, legs from `generateLeg`, run rules from E1 (lifeline, doggy bag, closed routes, tows). Deterministic per seed and profile. Returns a full trace: per stage rapidity against par, resources, damage, time, cause of loss.
2. **Speed**: run on all cores with `worker_threads`; at least 60 whole runs per minute on the 4-core container. Cache certificates per `(node seed, attempt, wIn bucket)` on disk under `out/balance/cache/`.
3. **`npm run balance`** (`tools/balance.ts`): options `--runs`, `--profile`, `--difficulty`, `--length`, `--seed0`. Writes `out/balance/report.md` and `report.json` exactly as 07 §8 lists: win rate per profile with a 95% interval, cause and layer of loss, rations left, rapidity against par per layer, fuel and hull curves, tows, time per stage, lifelines and closed routes seen, plus the three charts as SVG.
4. **Ace test** (07 §6): the solver-driven ace wins 100% of 1,000 seeds on each difficulty with no upgrades. Any loss is a bug: write the seed, the stage and a replay tape to `out/balance/failures/`, and report it to the owner of the failing part.
5. **Rescue test** (07 §6): from 500 failed runs of the "average" profile, hand every system entry to the ace; it must win from at least 99% of them, and from 100% of entries that are not Extra Spicy snack runs. Report the misses.
6. **Targets** (07 §7): tune until Main Course, Full Course, no meta-progression gives ace 100%, expert 90 to 98%, good 50 to 70%, average 10 to 25%, novice under 3%, with Appetizer about one row easier and Extra Spicy one row harder. Use the levers in the order 07 §8 gives. The first rough model put "average" at 4%, below its band: start there (start snacks 5 to 5.5, snack pickup amounts).
7. **Skill must matter everywhere**: report the correlation between timing error and final rapidity, and show that each of these changes the win rate of the "good" profile by at least 5 points: perfect versus sloppy releases, Cruise skill 0.9 versus 0.5, greedy versus cautious routes. If one of them does not matter, say so and propose a change.
8. **Fun checks** from the traces: no single upgrade or perk is picked by the value rule in more than 40% of offers; no archetype is avoided by every profile; the median run lasts 12 to 20 minutes of play; fuel ends between 15% and 70% for the "good" profile (fuel must be neither irrelevant nor a wall).
9. **Banking speed** (raised by the solver's builder): nothing but risk stops a strong pilot from chaining many swings in one system, and rapidity adds without diminishing returns, so an expert could reach top speed after three systems and never be hungry again. Measure it: for the ace (unlimited chain length) and the expert profile, report rapidity minus par at every layer and the layer at which `maxW` is reached. If the expert wins more than 98% or reaches `maxW` before layer 6, propose a **posted speed limit**: a per-stage cap `min(run.maxW, parW(layer + 1) + leadCap)` with `leadCap` near 0.6, applied by passing each stage a balance copy with that `run.maxW` (no sim change). The fiction is a roadside speed-limit sign per region. Send the numbers and the proposal to the planner before changing anything; the solver's certified ace line is already limited to `par.aceMaxSwings` and `par.aceMaxSeconds`.
10. Every tuning PR attaches the before and after report and names the target that moved (07 §8). Keep a running `out/balance/HISTORY.md` in the evidence pack.

## Speed requirement
First PR within 45 minutes: the run player and `npm run balance` on whatever archetypes and legs exist (fixtures where generators are missing), with a first report. The guarantee tests and tuning follow as separate PRs.

## Acceptance
Reports reproduce from the command line; the ace and rescue tests pass or every miss is filed with a replay; targets met or the remaining gap explained with the next lever to try.

## Out of scope
Changing rules or contracts (file a CCR with the evidence), the solver itself (B1), UI.
