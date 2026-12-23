# G1 · Galaxy map generator and lifeline rule

**Milestone** M2 · **Size** M · **Risk** medium · **Depends on** F0, contracts, F1; E1's first PR for `legTable`, `parW`, `aceMargin` (start now; until E1 lands, implement against the formulas in `07` §2 behind a local adapter and switch on rebase) · **Blocks** X1 full loop, B2, U2

Read first: `plan/06-galaxy-and-systems.md` §1, §2, §4 (boost, risk, loot columns), `plan/07-economy-and-difficulty.md` §2, §6, `src/contracts/galaxy.ts`, `balance.ts`.

## Goal
`src/gen/galaxy/`: deterministic generation of the layered route map for a run, and the lifeline rule that keeps every run winnable.

## Write-set
`src/gen/galaxy/**`.

## API
```ts
generateMap(config: RunConfig, balance: BalanceConfig, opts?: { nameOf?: (rng: Rng, archetype: ArchetypeId) => string }): GalaxyMap
regionOfRadius(radiusLy: number): RegionId
ARCHETYPE_TABLE: Record<ArchetypeId, { boostFactor: number; risk: number; loot: ResourceKind[] }>      // 06 §4
REGION_WEIGHTS: Record<RegionId, Partial<Record<ArchetypeId, number>>>                                  // 06 §2
outEdges(map: GalaxyMap, nodeId: number): MapEdge[]
applyLifeline(map: GalaxyMap, run: RunState, balance: BalanceConfig, aceGainOf: (nodeId: number) => number | null): { changed: boolean; nodeId: number | null; kind: 'boost' | 'rations' | null }
```

## Requirements
1. Layers and distances from `legTable` (07 §2): layer 0 = scripted home system (`sunlike`, name from `opts.nameOf` or a built-in default), disk layers by region of their radius, then one `cmz` layer, one `nuclearCluster` layer, and the single `sgrA` node. Snack runs use `diskLayersSnack` and start nearer the centre (take the last layers of the full table).
2. Candidates per layer: `candidatesPerLayer` nodes with distinct archetypes drawn from `REGION_WEIGHTS` and all the map rules of 06 §2 (risk floor early, outposts as a fourth candidate on two layers, no repeated trios, lateral positions spread over −0.8…0.8 with jitter).
3. Edges per 06 §2: two or three out-edges to the nearest nodes of the next layer, every node reachable and with a way onward, bearings from the lateral difference clamped to ±0.25 rad, `legLy` from the leg table. All candidates of the last disk layer connect to all CMZ nodes, and so on to the single finale node.
4. Node fields: `tier = layer / (layers − 1)` with ±0.05 jitter, `seed = derive(runSeed, 'system', id)`, `boostFactor`, `preview` (boost stars from boostFactor: ≤0.6→1, ≤0.9→2, ≤1.3→3, ≤1.7→4, else 5), `lifeline = false`.
5. Built-in names when `nameOf` is absent: catalogue style from a small syllable table (deterministic).
6. `applyLifeline` implements 07 §6: compute `aceMargin` from the run's current state over the out-edges of its current node; if below `balance.par.lifelineMargin`, convert the lowest-boost non-outpost candidate among the reachable next nodes into a lifeline. Choose the boost kind when raising that node's archetype to the region's best booster (`binary` in the local arm, `pulsar` in the arms, `binaryBlackHole` from Norma inward) with `boostFactor` up to 3.0 restores the margin; otherwise make it an `outpost` flagged as a rations lifeline (the run logic grants the rations on docking; record the amount needed in `node.boostFactor` as a negative number is **not** allowed: add the amount to the returned object and let the caller store it). Mark `lifeline = true`. Never touches nodes the player has already passed. Idempotent.
7. Deterministic: same config and balance give a deeply equal map; property-tested over 500 seeds for every rule above (distinct archetypes per layer, connectivity, bearings in range, radii strictly decreasing, weights respected within sampling error).

## Acceptance
Tests for every rule; a text renderer `mapToAscii(map)` used in the evidence pack to show three sample maps; lifeline tests with hand-built starving states (boost case and rations case); 1,000 maps generate in under 1 s.

## Out of scope
System contents (G2+), the map screen (U2).
