# G2 · System generator framework and the first archetypes

**Milestone** M1 (framework, sunlike, home) → M2 (the rest of this batch) · **Size** L · **Risk** medium · **Depends on** F0, contracts, F1; T1's `validateSpec` and `bodyState` (start now; until T1 lands use your own validator copy and switch on rebase) · **Blocks** G4, G5, G6, G7, B1 certification, X1 full loop

Read first: `plan/06-galaxy-and-systems.md` §3, §4, §5; `plan/03-transit-spec.md` (what every field means to the sim, especially §6.5 on what makes gains); `src/contracts/system.ts`; `plan/07-economy-and-difficulty.md` §5.

## Goal
`src/gen/systems/`: the kit every archetype generator uses, a registry with a working generator for **every** `ArchetypeId` from day one (stubs first), and full generators for the home system, `sunlike`, `redDwarf`, `hotJupiter`, `brownDwarf`, `binary` and `outpost`.

## Speed requirement
First PR within 30 minutes: `kit.ts`, `types.ts`, the registry, `sunlike` (full), the home system, and **stub files for all other archetypes** (each stub calls `sunlike` with its own palette and name, so the game can run every node type immediately). Items G4–G6 then replace one stub file each and never touch shared files.

## Write-set
`src/gen/systems/**`. After your first PR the files `redGiant.ts, blueGiant.ts, whiteDwarf.ts, protoDisk.ts, triple.ts` belong to G4; `pulsar.ts, blackHole.ts, xrayBinary.ts, supernovaRemnant.ts` to G5; `binaryBlackHole.ts, cluster.ts` to G6; `sgrA.ts` to G7.

## API
```ts
export interface GenParams { node: MapNode; dwPar: number; exitBearings: number[]; balance: BalanceConfig; attempt: number }
export interface ArchetypeDef { id: ArchetypeId; generate(rng: Rng, p: GenParams): SystemSpec; fallback(p: GenParams): SystemSpec }
export const ARCHETYPES: Record<ArchetypeId, ArchetypeDef>
export function generateSystem(node: MapNode, ctx: { dwPar: number; exitBearings: number[]; balance: BalanceConfig; attempt?: number }): SystemSpec   // rng = makeRng(derive(node.seed, 'attempt', attempt))
export function homeSystem(node: MapNode, ctx: …): SystemSpec        // 06 §5
```

## Requirements
1. **Kit** (`kit.ts`), pure helpers used by every archetype, implementing 06 §3 as code and tables: `makeStar(opts)`, `makePlanet(opts)`, `makeMoon`, `makeCompact`, anchor and heat defaults by body kind, `keplerBeta(beta1, a1, a)`, `periodFor(a, beta)`, `placeOrbits(rng, {inner, outer, count, minGap})` guaranteeing non-overlapping anchor rings, `sizeToPar(bodies, target)` (scales `β₁` so the four fastest anchorable bodies' rapidities sum to `1.8 × dwPar × boostFactor`, capped at body speed 0.6), `scoopFor(planetClass)`, `pickupArc(...)`, `sprinklePickups(rng, spec, budget)` hitting the par loot totals, `entryLanes(radius)`, `backdropFor(region, rng)` (palette mapping of the art bible §3), `planetVisual(rng, class)` with at least five hand-tuned three-colour palettes per class, `starVisual(rng, tempK, lumClass)`, name helpers. No magic numbers outside a `TABLES` object.
2. **Validity**: every generated spec passes `validateSpec` (T1) plus generator-level checks you add in `checks.ts`: all rings inside the stage, no two anchor rings of different orbits overlapping at any time (check over one full period of the slower body at 64 samples), no body inside another's collision radius at any sampled time, pickups not inside collision radii, a zero-input pass-through lane exists (simulate with T1 when available; before that, a geometric corridor check), loot totals within ±25% of the par budget.
3. **Archetypes in this item**, each per its row in 06 §4, with a `fallback` layout that is fixed and hand-checked:
   * `sunlike`: 4–7 planets, rocky inside and giants outside, one with 1–2 moons, optional thin belt (tier > 0.4), counter- or clockwise chosen per system.
   * home system (06 §5).
   * `redDwarf`: 5–7 packed fast small planets, flare events every 6–10 s aimed at random sectors with 1.5 s warning, more often at higher tier.
   * `hotJupiter`: the giant at 1.6–1.9 stellar radii inside the heat zone with a rich scoop band, 2–3 slow distant planets.
   * `brownDwarf`: 2–4 icy moons-as-planets, no hazards, snack-rich.
   * `binary`: two stars on a mutual orbit (mass ratio 0.5–1, separation 90–160 su, speeds sized to par), 2–4 circumbinary planets beyond 2.5× the separation.
   * `outpost`: small star, the kiosk `station` body on a slow orbit with a `DockGoal` (`maxRelBeta: 1`, `holdSeconds: 1.2`, radius = its anchor ring), a few scenery planets, no hazards.
4. **Tier** raises difficulty within an archetype: tighter spacing, faster inner bodies, more hazards, fewer free pickups near safe lines.
5. Determinism and variety: 300 seeds per archetype all valid; a variety test asserts that body counts, stage radius and backdrop palettes actually vary across seeds.
6. `tools/system-svg.ts` (run with tsx): writes `out/systems/<archetype>-<seed>.svg` showing bodies, orbits with direction arrows, rings, hazards, pickups and lanes at t = 0. Attach six samples per archetype to the evidence pack; reviewers judge layouts from them.

## Acceptance
All tests pass; SVG samples reviewed for fun and readability (are there obvious good lines, is there a reason to take a risk, is anything unfairly cramped); 100 systems generate in under 200 ms without certification.

## Out of scope
Certification by solver (B1 calls `generateSystem` with increasing `attempt`), later archetypes (G4–G7), rendering.
