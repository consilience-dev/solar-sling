# Solar Sling: builder rules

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

## Commands

| Command                                      | Does                                                                 |
| -------------------------------------------- | -------------------------------------------------------------------- |
| `npm run dev`                                | Vite dev server                                                      |
| `npm run build`                              | production build to `dist/`, then checks it is self-contained        |
| `npm run typecheck`                          | `tsc --noEmit`                                                       |
| `npm run lint` / `npm run format`            | Biome check / Biome fix                                              |
| `npm run boundaries`                         | import boundary and purity check                                     |
| `npm run test`                               | Vitest                                                               |
| `npm run shots -- --filter <id> --scale 0.5` | renders shots to `out/shots/*.png` with `report.json`                |
| `npm run strips`                             | renders the transitions and lays them out in `out/shots/sheet.png`   |
| `npm run e2e`                                | boots the built game in headless Chrome                              |
| `npm run balance` / `npm run certify`        | placeholders until the bots items land                               |
| `npm run route-report -- <track id>`         | the good ways through an open map, and how obvious the best is       |
| `npm run inventory`                          | the sheet of every asset, and what each can do (`src/pieces/assets`) |
| `npm run doctor`                             | versions, WebGL2 support, CPU, memory                                |
| `npm run verify`                             | typecheck, lint, boundaries, test, build (the gate)                  |
| `npm run verify:full`                        | verify, all shots, e2e                                               |

## Adding a shot

Create a `*.shot.ts` file anywhere under `src/render/`. Its default export is one `ShotDef` or an array of them (see `src/render/shots/types.ts`). Shots that need UI or simulation code go in `src/app/shots/`. They register themselves, so there is no list to edit. Each `id` must be unique across all shots, but it does not have to match the file name, and `--filter` matches on it. `setup` draws exactly one deterministic frame.

## Adding or changing something that a player sees or hears

It has an entry in `src/pieces/assets` (see its README). `npm run test` names every file, body, map or mode without one. When what a thing can do changes, change its answer there.

## Folder map

Each `src/*` folder has a `README.md` with its purpose and import rules. The full layout is in `docs/plan/02-tech-architecture.md` §3.

| Folder          | Holds                                               |
| --------------- | --------------------------------------------------- |
| `src/contracts` | shared types and constants, planner-owned           |
| `src/core`      | deterministic maths, PRNG, vectors, Lorentz helpers |
| `src/sim`       | transit, cruise and run simulation                  |
| `src/gen`       | galaxy, system and leg generators                   |
| `src/bots`      | solvers, skill bots, certification                  |
| `src/content`   | codex, crew lines, strings                          |
| `src/pieces`    | lists of the race's maps, each fetched when picked  |
| `src/render`    | everything drawn in WebGL, including shots          |
| `src/audio`     | synthesized sound and music                         |
| `src/ui`        | Preact screens and HUD                              |
| `src/app`       | boot, main loop, input, persistence, worker         |
| `tools`         | command-line scripts and their tests                |
| `docs/plan`     | snapshot of the plan                                |
