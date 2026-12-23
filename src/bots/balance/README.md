# src/bots/balance

Plays whole runs with the real simulations and B1's simulated players, and reports how hard they are.

    npm run balance -- --runs 40 --profile good,novice --difficulty appetizer --length snack
    npm run balance -- --set run.start.snacks=6 --lead 0.6 --out out/balance/try

`--set` tries a balance value without editing the contracts. `--lead` tries a speed limit per stage: par rapidity for the next layer plus this much. Results go to `report.md` and `report.json`. The same options always give the same report.

`run-player.ts` adds the choices between stages: which system to visit (stars against risk and turning), which lane to enter (the one that meets the fastest bodies), and what to buy (rations and repairs when low, then a fixed order of upgrades).

## Blind spots

- The players are not calibrated against people. Use the reports to compare settings, not to predict how a person will do.
- Systems and legs are the hand-made ones of the playable build. Its legs are capped at the length of the first, so later legs cost far fewer rations than the plan intends.
- Lifelines, closed routes and the kiosk's doggy bag are not played yet.
