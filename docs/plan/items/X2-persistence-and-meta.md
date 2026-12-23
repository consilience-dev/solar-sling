# X2 · Saves, settings, unlocks and the daily run

**Milestone** M4 · **Size** M · **Risk** medium · **Depends on** X1 (merged or PR 30 branch), E1, U1; works with U3 (codex signal) · Parallel with X3, P1, P2

Read first: `plan/02-tech-architecture.md` §4, §9 (delivery limits: the game also runs inside a sandboxed frame where storage may be missing); `plan/07-economy-and-difficulty.md` §9; `src/contracts/run.ts` (`RunConfig`, `RunState`, `ReasonId`), `view.ts` (`QualitySettings`); X1's `src/app/` (find its storage and settings seams); N1's content for reasons and unlock texts.

## Goal
Everything that should survive closing the tab, and the light meta-game around runs: resume, settings, the codex filling up, bests, new reasons to make the trip, and one shared seed per day.

## Write-set
`src/app/persist/**`, `src/app/meta/**`. Wiring lines inside X1's files go in a small separate PR agreed with X1's builder.

## Requirements
1. **Storage layer**: one module wrapping `localStorage` under the key prefix `solar-sling:v1:`, with an in-memory fallback when storage is missing or throws (private mode, sandboxed frame), schema versioning with migrations, size guard (under 200 kB), and corruption recovery (bad JSON resets that key only, never crashes). No cookies, no network.
2. **Settings**: quality tier and overrides, painterly and pixel looks, volumes, key bindings, tether mode (hold or toggle), camera shake, reduced motion, colour-safe gameplay palette, relativity beaming strength (`uRelBeam` exact or comfortable). Applied at boot before the first frame.
3. **Resume**: the active run is saved at every phase boundary (map, before a leg, before a system, upgrade). On reload the title offers "Continue" and resumes at the start of the current stage with the same seed and state. A stage in progress is not saved mid-flight (no save-scumming a bad sling: reloading mid-stage restarts that stage and costs one tow). Runs are deterministic, so store the `RunState` only, never specs.
4. **Unlocks**: codex entries on first visit to an archetype or phenomenon (feeds U3's `codexUnlocked` signal and its toast); saucer paint jobs for milestones (first win, a win on each difficulty, a perfect system, reaching 0.99c).
5. **Reasons for the trip** (`ReasonId`): `hungry` is the default story. Winning unlocks the others, each a light variant with one rule twist: `delivery` (carry a hot order: finishing under a ship-time limit pays a bonus, the limit is generous), `reservation` (arrive within a galaxy-time window, so going too fast early is not free), `dateNight` (hull damage upsets the mood: flawless stages pay double). Twists are score and text only in v1 unless E1 already supports them; list what would need a rule change as a CCR instead of adding rules here. PG may add reasons later: keep them data-driven.
6. **Daily run**: seed from the UTC date, fixed difficulty Main Course and Full Course, one scored attempt per day stored locally with the best of the day, a share text. Practice attempts are allowed and marked.
7. **Stats**: runs, wins, best score per difficulty and length, top rapidity, longest flow, total light-years, ship years against galaxy years in total.
8. **Export and import**: a "save code" (compressed base64 text) to move progress between browsers, since the sandboxed frame may not keep storage.
9. Tests with a fake storage: migration from an older schema, fallback when storage throws on every call, resume equality (the resumed `RunState` hashes the same as the saved one), the daily seed for three dates, export then import round trip.

## Acceptance
All tests pass; a manual script in HANDOFF shows resume, a settings change surviving reload, and a codex unlock; nothing in the app breaks with storage disabled.

## Out of scope
Online leaderboards and accounts (not in v1), the settings UI itself (U1 has the screen; you supply the model), new run rules (E1).
