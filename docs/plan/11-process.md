# 11 · Implementation and review process

Status: **settled** (v1.0).

## 1. Roles

| Role | Who | Owns |
|---|---|---|
| Planner | the planning thread (Fable 5.2) | this plan, `src/contracts/`, balance targets, contract change requests, triage of feedback into new items |
| Coordinator | project chat | starts one thread per dev item, relays PG's decisions |
| Builder | one thread per item (Opus 5.6) | implements exactly one item inside its write-set, proves it with evidence |
| Reviewer | a separate thread per item or batch | checks the item against its brief and the rubric in §5. Never the thread that built it. |
| Integrator | one long-lived thread | merges in dependency order, keeps `main` green, runs milestone gates, publishes playable builds |

## 2. Where things live

* **Plan**: `/mnt/project-files/plan/` is canonical. The repo keeps a snapshot in `docs/plan/` refreshed by the integrator at each milestone.
* **Code**: the GitHub repo once PG adds it. Until then, the shared-folder fallback in §9.
* **Status board**: `/mnt/project-files/handoff/STATUS.md`, one line per item: `ID | state | branch | thread | note`. States: `ready, building, in-review, changes-requested, merged, blocked`. Read it again right before you edit it, change only your own line, and keep edits to one line (the folder is shared and last write wins).
* **Handoff notes**: `/mnt/project-files/handoff/<ID>/HANDOFF.md` (template in §7).

`/mnt/project-files` is a network mount: put a trailing slash on its path, never search the whole folder, and re-read a shared file about ten seconds after writing it.

## 3. Item lifecycle

1. **Start**. Read `plan/README.md`, your item brief in `plan/items/<ID>.md`, and the spec sections it lists. Set your STATUS line to `building`.
2. **Branch** `item/<ID>-<slug>` from the latest `main`.
3. **Build inside your write-set.** Each brief lists the paths you may create or edit. Anything else is read-only. If you need a change outside it:
   * shared types or constants → write a **Contract Change Request** (§6) and keep working behind a local adapter;
   * another item's code → note it in HANDOFF under "Requests to other items". Do not edit it.
4. **Test first where the brief gives acceptance tests.** Write them as Vitest tests before the implementation.
5. **Verify**: `npm run verify` must pass. Visual items also run `npm run shots -- --filter <yours>` and look at every PNG.
6. **Self-review** with the rubric in §5, then write HANDOFF.md and open a pull request titled `[<ID>] <title>`. The PR body contains the evidence pack (§4). Set STATUS to `in-review`.
7. **Review** (§5). At most two change rounds; a third disagreement goes to the planner.
8. **Merge** by the integrator: squash merge, in dependency order, only with green CI and reviewer approval. STATUS becomes `merged`.

Rebase onto `main` whenever the status board shows a dependency merged. Small, early PRs beat large late ones: if an item has a usable core after an hour, open the PR for that core and continue in a follow-up PR.

## 4. Evidence pack (required in every PR body)

* What was built, in three to six bullets, and what was left out.
* Output tail of `npm run verify` (pass counts).
* For sim, gen, bots: the acceptance tests from the brief with pass/fail, plus performance numbers where the brief sets a budget.
* For render and UI: the shot PNGs (committed under `docs/evidence/<ID>/`, downscaled to at most 1280 px wide), each with one line saying what to look at, and the builder's own honest critique against the art bible.
* For balance-affecting changes: `out/balance/report.md` summary table.
* For audio: spectrogram PNGs and loudness numbers from the offline render.
* Known issues and follow-ups.

## 5. Review rubric

The reviewer checks out the branch, runs `npm run verify` (and shots for visual items), reads the diff, and answers each line with pass, or a finding marked **blocker**, **major** or **minor**.

1. **Scope**: only the write-set changed; brief fully covered; nothing speculative added.
2. **Contracts**: shared types used as written; no private copies of shared types; no contract edits outside a CCR.
3. **Correctness**: acceptance tests exist, are meaningful, and pass. Formulas match the spec (spot-check at least three numerically).
4. **Determinism** (sim, gen, bots): no `Math.random`, `Date`, `performance`, native transcendental math, or order-dependent iteration; hash test present.
5. **Boundaries**: import rules respected; no DOM or three.js in pure folders.
6. **Performance**: budgets from the brief measured and met; no per-frame allocations in hot loops; no new draw-call explosions.
7. **Visual quality** (render, UI): open every shot at full size. Judge against `08-art-bible.md` §"Review checklist". A shot that is technically correct but ugly is a **major** finding. Say specifically what is wrong (banding, flat lighting, muddy colour, aliasing, unreadable gameplay elements) and what would fix it.
8. **Game feel and clarity** (gameplay): can a player tell what is dangerous, what is collectable, and what an input will do? Is feedback immediate?
9. **Robustness**: handles context loss, resize, zero resources, extreme speeds (`w = 0.05` and `w = 3.5`), and empty states.
10. **Hygiene**: readable names, comments only where the reasoning is not obvious, no dead code, no secrets, no new runtime dependencies without approval.

Blockers and majors must be fixed before merge. Minors are fixed or listed as follow-ups. Reviewers post findings as a single PR review comment and mirror the verdict in STATUS.

### Extra review for high-risk items

Items marked **risk: high** in the index (relativity shader, transit sim core, solver bot, economy) get a second review by the planner thread focused on the maths.

## 6. Contract Change Request (CCR)

Create `/mnt/project-files/handoff/CCR/<ID>-<n>.md` with: the type or constant, the exact change, why, and who else is affected. Keep working with a local adapter. The planner answers in the same file and, if accepted, the integrator lands the change in `src/contracts/` as its own PR and notes it in `plan/CHANGELOG.md`. Additive changes (new optional fields, new union members) are normally accepted within one cycle.

## 7. HANDOFF.md template

```
# <ID> <title>
Branch: item/<ID>-<slug>     PR: <link>      Commit: <sha>
## Done
## Not done / deviations from the brief (with reasons)
## How to verify (commands, shot ids)
## Public API added (file → exports)
## Requests to other items
## Contract change requests
## Notes for the integrator (merge order, flags, risks)
```

## 8. Builder rules (this section becomes the repo's `CLAUDE.md`)

1. Everything runs in the cloud container. Never ask the user to run anything locally.
2. `npm run verify` is the gate. Run it before every push. After a failure, re-run only what failed while fixing, then run the full gate once at the end.
3. Stay inside your item's write-set. `src/contracts/` is read-only for builders.
4. Pure folders (`contracts, core, sim, gen, bots, content`) must run in Node: no DOM, no three.js, no `Math.random`, no `Date`, no native `Math.sin/cos/exp/...` (use `core/dmath`).
5. All tunable numbers live in `BalanceConfig` (contracts) or a module-local `const TUNING = {…}` block at the top of the file. No magic numbers inline.
6. Shaders are `.glsl` files with `#include <chunk>` for shared code. Every world material used in Cruise includes `relativity`.
7. There is no GPU. Check visuals by rendering **single frames** with `npm run shots -- --filter <id>` and opening the PNG. Never leave a render loop running in a test. Iterate on visual work at least three times: render, look, critique against the art bible, improve.
8. Performance on real GPUs cannot be measured here. Follow the budgets in `docs/plan/02-tech-architecture.md` §6 and keep heavy passes at half resolution.
9. Tests live next to the code as `*.test.ts`. Every bug fix comes with a test that fails without it.
10. Never skip, disable or weaken a test to get green. If a test is wrong, say so in the PR and fix the test with the reasoning.
11. Commit small and often with messages `[<ID>] what changed`. Do not rewrite history on shared branches.
12. Do not add runtime dependencies. Dev dependencies need one line of justification in the PR.
13. No copyrighted or downloaded art, audio or fonts beyond the `@fontsource*` npm packages. The inspiration images in the plan are references for mood only and must never be shipped or traced.
14. When something in the plan is ambiguous, choose the reading that best serves the player, write the choice in HANDOFF.md, and keep going.

## 9. Fallback while there is no GitHub repo

* The scaffold builder publishes the repository as a single file: `git bundle create /mnt/project-files/repo/solar-sling.bundle --all`, and refreshes it after each push to `main`.
* Other builders start with `git clone /mnt/project-files/repo/solar-sling.bundle solar-sling` and deliver with `git bundle create /mnt/project-files/handoff/<ID>/<ID>.bundle main..item/<ID>-<slug>` plus HANDOFF.md (with the evidence pack inside it instead of a PR body).
* The integrator fetches item bundles (`git fetch <bundle> item/<ID>-<slug>`), merges in dependency order, runs `verify:full`, and refreshes the main bundle.
* When the GitHub repo appears, the integrator pushes `main` and all open item branches, and the normal PR flow takes over.

## 10. Milestone gates

At each milestone the integrator:

1. merges all items of the milestone and runs `npm run verify:full`, `npm run balance` and `npm run certify`;
2. runs the milestone's demo script (listed in `10-milestones-and-items.md`) with the end-to-end bot and saves screenshots of each beat to `docs/evidence/M<n>/`;
3. publishes the build as a Claude Artifact and posts the link with a five-line "what to try" note for PG;
4. files every defect as a new item brief stub in `plan/items/` (prefix `FX-`) for the planner to triage.

PG's playtest feedback goes to the planner, who turns it into items. Balance numbers are changed only through `BalanceConfig` with a before/after balance report.
