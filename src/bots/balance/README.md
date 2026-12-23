# src/bots/balance

Plays whole runs with the real simulations and simulated players, and reports how hard they are.

    npm run balance -- --runs 40 --profile good,novice --difficulty appetizer --length snack
    npm run balance -- --set run.start.snacks=6 --out out/balance/try

`--set` tries a balance value without editing the contracts. Results go to `report.md` and `report.json`. The same options always give the same report. Expect 25 to 35 runs a minute on four cores.

## How the players work

- **Slingshot** (`transit-player.ts`): compares press and release times one swing ahead, and short turns while no body is in reach. A line that will meet another moving body scores higher. The profile adds timing error to every press, release and turn, picks a lesser swing or skips a turn at its blunder rate, and shortens how far ahead the player sees.
- **3D flight** (`cruise-player.ts`): the reference autopilot, which misses approach rings at `1 - cruiseSkill` and never looks at hazards.
- **Map, lane, upgrade** (`run-player.ts`): simple value rules.

## Blind spots

- The players are not calibrated against people. Compare settings with them; do not read a win rate as a prediction for a person.
- Even the ace looks only one swing ahead, so it understates what perfect play can do. B1's solver replaces it.
- Systems and legs are the hand-made ones of the playable build, whose legs are capped at the length of the first.
