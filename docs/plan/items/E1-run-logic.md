# E1 · Run logic and economy (the game outside the two sims)

**Milestone** M2 (a minimal version unblocks X1 in M1) · **Size** M–L · **Risk** high (planner reviews) · **Depends on** F0, contracts v1.1, F1 · **Blocks** X1, G1 (lifeline), B2

Read first: `plan/07-economy-and-difficulty.md` (all), `src/contracts/run.ts`, `galaxy.ts`, `balance.ts`, `transit.ts` (results), `cruise.ts` (results), `plan/04-cruise-spec.md` §4.

## Goal
Pure functions in `src/sim/run/` that own the run: creating it, deriving ship stats, moving between map, Cruise, Transit and upgrade phases, applying results, offers and purchases, clocks, score, the par curve, leg costs and the ace-margin estimate.

## Speed requirement
First PR within 30 minutes with `createRun`, `shipStats`, `parW`, `legLyTable`, `beginCruise`, `applyCruiseResult`, `beginTransit`, `applyTransitResult` and their tests. The app spine (X1) starts from it. Offers, perks, lifeline maths and score follow in a second PR.

## Write-set
`src/sim/run/**`; one line in `src/sim/index.ts` (`export * as run from './run/index';`).

## API (export exactly these from `src/sim/run/index.ts`)
```ts
createRun(config: RunConfig, balance: BalanceConfig): RunState
shipStats(upgrades: Record<UpgradeId, number>, perks: readonly PerkId[], difficulty: Difficulty, balance: BalanceConfig): ShipStats
layerCount(length: RunLength, balance): number                    // diskLayers(+Snack) + 3
parW(layer: number, layers: number, balance): number              // 07 §2
legTable(layers: number, balance): { legLy: number[]; tauStarYears: number; radiusLy: number[] }   // 07 §2, radiusLy per layer
legRations(legLy: number, w: number, tauStarYears: number, hungerMul: number): number
canTravel(run: RunState, map: GalaxyMap, toNode: number): boolean
chooseDestination(run: RunState, map: GalaxyMap, toNode: number): void
beginCruise(run: RunState, map: GalaxyMap): { start: CruiseStart; towed: boolean }      // clamps the exit bearing, charges the tow
applyCruiseResult(run: RunState, map: GalaxyMap, result: CruiseResult): void
laneChoiceAllowed(run: RunState): boolean                          // entryQuality >= 0.6 or the scanner perk
beginTransit(run: RunState, spec: SystemSpec, lane: number): TransitEntry               // applies tailwind
applyTransitResult(run: RunState, map: GalaxyMap, spec: SystemSpec, result: TransitResult, dwAce: number): StageResult
makeOffer(run: RunState, spec: SystemSpec, rng: Rng, balance: BalanceConfig): UpgradeOffer
acceptCard(run: RunState, cardIndex: number | null, balance: BalanceConfig): boolean
aceMargin(run: Pick<RunState, 'w' | 'res' | 'layer' | 'stats'>, map: GalaxyMap, fromNode: number, aceGainOf: (nodeId: number) => number | null, balance: BalanceConfig): { margin: number; bestRoute: number[] }
lifelineNeeded(margin: number, balance: BalanceConfig): boolean
PERKS: Record<string, PerkDef>          // data for the 12 perks in 07 §4
```
Rules:
* Everything mutates the `RunState` passed in and nothing else; no hidden module state; deterministic; no DOM.
* `stats.hungerMul` = base × hydroponics × difficulty `hungerMul`. `createRun` applies difficulty bonuses to start snacks and hull.
* `applyTransitResult`: copies resources, sets `w`, `exitBearing`, `maxW`, adds `properSeconds`-derived ship time (use the same ration ↔ years conversion: `shipYears += rationsUsed · tauStarYears / hungerMul`), builds the `StageResult`, scores it (07 §9), applies `gourmet` and `tipJar`, resolves `leftovers`, sets `status` on death outcomes (`destroyed`, `swallowed`, `starved`), and `won` when the finale's outcome is `docked`. An outpost `docked` opens the shop offer instead.
* `applyCruiseResult`: copies resources and clocks, sets `nodeId`, `layer`, `entryQuality`, `distanceLy` (from `legTable().radiusLy`), status on death.
* Phase transitions are validated: calling a function in the wrong `phase` throws a descriptive error (the app must never do it).
* `aceMargin` implements 07 §6 exactly, searching routes over the layered map by dynamic programming on (node) with the greedy rapidity recurrence; cap the work at the map size (≤ 60 nodes).

## Acceptance (tests)
1. `legTable` reproduces the numbers in 07 §2 for the defaults (τ* within 1 year of 1,090; first leg 624 ± 2 ly; ninth 6,650 ± 10 ly; radii list).
2. A scripted par run (each stage gains exactly `dwPar`, par snack income, straight legs) ends `won`-ready with 3.1 ± 0.2 rations left on Main Course and matches `plan/reference/economy_first_check.py` for the 0.9× and 0.8× cases (survives with about 1.6; starves on leg 7).
3. `shipStats` for every upgrade at every level and every perk; monotonic and never producing a non-positive multiplier.
4. Offers: always three cards; card 1 affordable when anything is; costs honour `haggler`; purchases deduct and apply on-purchase grants; a card cannot be bought twice.
5. Tow on a bad exit bearing charges rations once and clamps the heading; `leftovers` triggers once.
6. `aceMargin` on a hand-built three-layer map equals a hand calculation; `lifelineNeeded` flips at the configured margin.
7. Property test: 2,000 random result sequences never produce NaN, negative resources, resources above capacity or an illegal phase.

## Out of scope
Generators and lifeline injection into the map (G1 calls your `aceMargin`), UI, bots.
