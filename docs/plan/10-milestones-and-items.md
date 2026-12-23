# 10 · Milestones, items and how they fit together

v1.0. Live status of every item is on the board at `/mnt/project-files/handoff/STATUS.md`; this file is the map.

## Milestones

| | Name | What is true when it is reached | Items |
|---|---|---|---|
| **M0** | Foundation | The repository builds, tests and lints in the cloud; the shared contracts and the maths core exist. | F0, F1, contracts |
| **M1** | First Sling | A person can play: title, the home system in the real slingshot view, one leg of 3D flight, a second system, an end card. There is a public link. | R1, R2, R3, R4, R5, R6, A1 (engine and core sounds), U1, N1 (strings, crew), T1, C1, E1 (part 1), G2 (framework, Sun-like, home), X1, T2, D1 (first build) |
| **M2** | The Road | A whole run on generated content: map, route choice, generated systems and legs, upgrades, hunger, tows, the lifeline, win or starve. The solver certifies systems. | G1, G2 (rest), G3, E1 (part 2), T3, C2, B1, U2, U3 (upgrade cards), R10 (stars), B2 (harness), Q1 (first version) |
| **M3** | The Zoo | Every kind of system exists, looks like itself and plays differently; the sky, nebulae and filters are in; the 2D to 3D swoop works. | G4, G5, G6, R7, R8, R9 (rocks, kiosk), R10 (galaxy), R11, R12, X3, P1, A1 (full music), N1 (codex) |
| **M4** | The Diner | The run has its ending and its beginning: the Sgr A* finale and docking, the diner, the endings and receipt, the tutorial, saves and unlocks. | G7, R7 (Sgr A* polish), R9 (diner), U3 (codex, endings), X2, P2 |
| **M5** | Service! | Tuned, tested and polished: the win-rate targets are met, both guarantees are proven on thousands of seeds, the robot playtester is green, and PG's playtest notes are worked in. | B2 (tuning), Q1 (long profile), D1 (budgets), fix items (`FX-…`) |

## All 41 items

| Group | Items |
|---|---|
| Foundation | F0 scaffold, F1 core maths |
| Slingshot (2D) | T1 sim, T2 view, T3 hazards and fields |
| Flight (3D) | C1 sim, C2 view |
| Run and rules | E1 run logic, B1 solver and bots, B2 balance |
| Generators | G1 galaxy map, G2 system kit and first archetypes, G3 legs, G4 giants and discs, G5 compact objects, G6 binary black hole and cluster, G7 finale |
| Rendering | R1 core and post, R2 relativity, R3 stars, R4 planets, R5 backdrops, R6 saucer, R7 black holes, R8 neutron stars, R9 rocks and stations, R10 flight sky, R11 nebula volumes, R12 painterly and pixel filters |
| App | X1 spine, X2 saves and meta, X3 background generation, P1 transitions and cameras, P2 tutorial |
| Interface, sound, words | U1 shell and HUD, U2 map screen, U3 shop, codex and endings, A1 audio, N1 content |
| Delivery and QA | D1 build and publish, Q1 robot playtester |

## How the work runs in parallel
The contracts (`plan/contracts/`) are what make it possible: every item builds against the same types, with fixtures standing in for parts that do not exist yet, and each item owns its own files (its write-set), so branches rarely collide.

```
F0 ─┬─ F1 ─┬─ T1 ─┬─ B1 ── B2
    │      │      ├─ T2 ── T3
    │      │      └─ G2 ─┬─ G4, G5, G6, G7
    │      ├─ C1 ─┬─ C2
    │      │      └─ G3
    │      ├─ E1 ── G1
    │      └─ R2 ─┬─ R10, R11
    ├─ R1 ─┬─ R3, R4, R5, R6, R7, R8, R9, R12
    ├─ U1 ── U2, U3
    ├─ A1, N1
    └─ X1 (starts on fixtures; swaps real parts in as they merge) ── X2, X3, P1, P2, D1, Q1
```

Released in seven waves between 05:20 and 06:05 UTC on the first night; at the peak about 35 cloud sessions were building at once (the account's limit), plus three reviewers and an integrator.

**Critical path**: T1 → B1 → B2 (fairness and tuning cannot start before the slingshot sim and solver are solid), and X1 (integration). **Highest visual risk**: R7 (black holes), R10 and R11 (the flight sky), P1 (the swoop). These got the strongest builders and the visuals reviewer.

## Demo scripts (the integrator runs these at each gate; Q1 automates them)

* **M1**: open the link. Start a run. In the home system grab the outer planet, release when the arrow points up, do it again on the inner planet, skim the gas giant, leave by a gate. Fly the leg through at least three rings. Finish the second system. Expect: no errors, sound on first click, a gain shown on each release.
* **M2**: start a Snack run on seed 7. Read the map and pick the higher-boost route twice and the safe route once. Buy one upgrade. Deliberately leave one system on a bad bearing and see the tow. Reach the last layer or starve; the ending says why.
* **M3**: use the debug route option to visit a pulsar, a black hole, a binary black hole, a red giant and a cluster. In flight, hold 0.5c, 0.9c and 0.99c and look ahead, sideways and back; fly through a nebula; toggle Painterly and Pixel. Watch one departure and one arrival swoop.
* **M4**: fresh profile: play the tutorial without reading anything else. Then load a save near the core, arrive at Sgr A* at 0.99c, brake against the spin, dock, read the receipt. Reload mid-run and continue.
* **M5**: run `npm run balance` and `npm run qa`; read the two reports. Play a daily run on each difficulty.

## What PG is asked at each gate (five lines, no more)
1. Did the slingshot feel good in your hands within the first minute?
2. Was there a moment you felt cheated? (Send the seed shown on the pause screen.)
3. Was any screen ugly or hard to read?
4. Too easy, too hard, or right, and where?
5. One thing you wanted to do and could not.

Feedback goes to the planner, who turns it into changes to targets in `07-economy-and-difficulty.md` or into new items (`FX-…`), never straight into code.

## Risks and what is in place for each
| Risk | Mitigation |
|---|---|
| Builders drift apart | Contracts with one owner, write-sets, the integrator's gate (`npm run verify`), Contract Change Requests |
| Pretty in shots, slow in play | Tiers and budgets in every render brief, dynamic resolution in R1, frame health in Q1 |
| "Never impossible" is only a hope | Certificate per system (B1), lifeline, doggy bag and closed routes (E1, G1), ace and rescue tests on thousands of seeds (B2) |
| Too hard or too easy | Skill-profile targets and a tuning loop that changes only numbers (B2) |
| No GPU in the cloud | Everything is verified with a software renderer; frame costs are tracked as relative numbers; PG's own device is the real test at each gate |
| Spec mistakes | Builders and reviewers are told to challenge the spec; more than 20 corrections were accepted on the first night and are logged in `CHANGELOG.md` |
