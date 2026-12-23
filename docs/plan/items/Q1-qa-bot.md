# Q1 · QA: the robot playtester

**Milestone** M2 (first version) → M5 · **Size** M · **Risk** medium · **Depends on** X1 (test API `window.__sling`), D1 (built output to test) · Parallel with everything

Read first: `plan/11-process.md` §4, §5, §10 (evidence, rubric, milestone gates); `plan/10-milestones-and-items.md` (demo scripts per milestone); X1's test API section in `src/app/README`; `tests/e2e/` (X1's short end-to-end test, which you extend but do not replace).

## Goal
A tireless player that finds what humans would find tomorrow: crashes, stuck states, impossible moments, slow frames, ugly frames. It plays whole runs in a real headless browser on every build and writes a report with pictures.

## Write-set
`tests/qa/**`, `tools/qa-run.mjs`, `tools/contact-sheet.mjs`.

## Requirements
1. **Full-run driver** (`npm run qa -- --runs 10 --seed0 1`): Playwright with system Chrome and the SwiftShader flags from `plan/02-tech-architecture.md` §1, against the built output with `?debug`. Starts runs through the test API with autoplay (the plan-following bot in slingshot stages, the autopilot in flight), fast-forwarding with `step(n)` between rendered check frames so a whole run takes under 2 minutes.
2. **Checks during play**: zero console errors and warnings (allow-list by pattern, each entry justified); no `NaN` or infinite number anywhere in `state()`; resources within bounds; the mode sequence is legal; no phase lasts longer than its limit (a stuck detector); the run ends in a valid `RunStatus`.
3. **Coverage**: across the batch every archetype, every hazard kind, every death cause, a lifeline, a closed route, a kiosk with a doggy bag, the finale and both a win and a loss must be seen at least once; use chosen seeds and a route-forcing option to hit the rare ones. Print a coverage table and fail when something was never seen.
4. **Monkey test**: 5 minutes of random keys, pointer moves, clicks, gamepad state, touch, resizes, tab hides and pauses on a live run. Nothing may throw; the game must still respond to a clean pause and resume afterwards.
5. **Soak**: 30 minutes of back-to-back runs; JavaScript heap after each run must level off (fail above 25% growth between run 3 and the last run); count WebGL objects through the renderer's stats to catch leaks.
6. **Frame health**: render 300 frames in each mode at each quality tier and report median and 99th-percentile frame work as relative numbers (software rendering), draw calls and triangles; fail when a tier's draw calls exceed the art bible's budget.
7. **Contact sheet**: screenshots at fixed moments of a fixed seed (title, map, first tether, a perfect release, each archetype's stage two seconds in, flight at 0.5c and 0.95c, a kiosk, the finale, each ending) assembled into `out/qa/contact-sheet.png` with captions. This is what the visuals reviewer and PG look at after each milestone; never include PG's reference images.
8. **Report**: `out/qa/report.md` with pass or fail per check, the coverage table, the slowest frames, and for each failure the seed, the tape and a screenshot. File each distinct bug as a line in `/mnt/project-files/handoff/BUGS.md` (id, title, seed, steps, owner item) and tell the owning thread.
9. CI: a short profile (3 runs, no soak) on every push to `main`; the long profile on demand.

## Acceptance
The short profile is green on `main`; the first long report is attached with at least the bugs it found filed; the contact sheet reviewed.

## Out of scope
Fixing the bugs (owners do), balance statistics (B2), unit tests (each item's own).
