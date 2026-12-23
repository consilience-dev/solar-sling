# Solar Sling: the plan

Everything needed to build the game, written so that many builders can work at once without talking to each other. The plan lives here (`/mnt/project-files/plan/`); the code lives at https://github.com/consilience-dev/solar-sling ; live status is on `/mnt/project-files/handoff/STATUS.md`.

## Read in this order
| File | What it is |
|---|---|
| `01-game-design.md` | The game in two pages: pitch, pillars, loop, crew, glossary |
| `02-tech-architecture.md` | The stack and why, measured on the cloud machines; repository layout; determinism; rendering; delivery |
| `03-transit-spec.md` | The 2D slingshot, tick by tick |
| `04-cruise-spec.md` | The 3D flight between systems, tick by tick |
| `05-relativity-spec.md` | The physics of looking at the sky near light speed, and the shared shader code |
| `06-galaxy-and-systems.md` | The route through the Milky Way and the 18 kinds of systems, with their real examples |
| `07-economy-and-difficulty.md` | Resources, the hunger equation, upgrades, and the proof that runs are always winnable |
| `08-art-bible.md` | The look: palettes, recipes for every object, the post chain, quality tiers |
| `09-ui-audio-narrative.md` | Interface, sound and story direction |
| `10-milestones-and-items.md` | Milestones, all 41 items, the dependency map, demo scripts, risks |
| `11-process.md` | Roles, the life of an item, evidence packs, the review rubric, change requests |
| `CHANGELOG.md` | Every change to a spec or contract, with who found the problem |

## Folders
* `contracts/`: the shared TypeScript types every item builds against (version 7). Copied to `src/contracts/` by the integrator. One owner: the planner.
* `items/`: one brief per build item. A brief is standalone: goal, files it may touch, requirements, acceptance, what is out of scope.
* `reference/`: PG's inspiration images (mood only, never shipped or committed), the canonical render types, and the first economy check.

## Rules of the road
* If a spec looks wrong, say so. File a Contract Change Request in `/mnt/project-files/handoff/CCR/` or message the planner's thread; do not quietly work around it.
* Only numbers in `BalanceConfig` are tuned, and only with a before and after balance report.
* The game is built and tested entirely in the cloud. Nothing here needs PG's own computer.


**After PG's first playtest (23 Dec):** read `items/FB1-playtest-1-rework.md` first. It changes pace, the slingshot, pickups, flight, food and how a run is scored, and the specs carry matching amendment blocks.
