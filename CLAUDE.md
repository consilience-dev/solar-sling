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

| Command                           | Does                                                |
| --------------------------------- | --------------------------------------------------- |
| `npm run dev`                     | Vite dev server                                     |
| `npm run build`                   | production build to `dist/`                         |
| `npm run typecheck`               | `tsc --noEmit`                                      |
| `npm run lint` / `npm run format` | Biome check / Biome fix                             |
| `npm run boundaries`              | import boundary and purity check                    |
| `npm run test`                    | Vitest                                              |
| `npm run verify`                  | typecheck, lint, boundaries, test, build (the gate) |

## Folder map

Each `src/*` folder has a `README.md` with its purpose and import rules. The full layout is in `docs/plan/02-tech-architecture.md` §3.
