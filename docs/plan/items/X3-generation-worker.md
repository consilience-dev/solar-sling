# X3 · Background generation and certification

**Milestone** M3 · **Size** M · **Risk** medium-high · **Depends on** X1, G1, G2, G3, B1 (`certifyNode`), E1 (`aceMargin`, `closedNodes`) · Parallel with X2, P1, P2

Read first: `plan/02-tech-architecture.md` §4, §5 (determinism), §9 (the single-folder build must work with no external requests); `plan/07-economy-and-difficulty.md` §5, §6; B1's `certify.ts`; X1's content-source switch (`'fixtures' | 'generated'`).

## Goal
While the player is flying, a Web Worker quietly builds and certifies the systems and courses ahead, so that every stage the player can reach has been proven fair before they arrive, and the game never stalls to think.

## Write-set
`src/app/worker/**`. Wiring lines inside X1's files go in a small separate PR agreed with X1's builder.

## Requirements
1. **Worker** (module worker created with `new Worker(new URL('./gen.worker.ts', import.meta.url), { type: 'module' })`): message protocol with typed requests `prepareLayer { map, fromNode, run summary }`, `cancel`, and replies `system { nodeId, spec, certificate, attempts }`, `leg { fromNode, leg }`, `progress`, `error`. The same handler runs in Node for tests and for B2 (export it without the Worker wrapper).
2. **What to prepare and when**: at run start, the home system and the first leg at once; on entering a system, every candidate of the next layer and the leg after the current system; on entering a leg, the candidates one layer further. Priority: the player's chosen destination first, then by map order. Cancel work for nodes that are no longer reachable.
3. **Determinism**: results depend only on seeds and the tick budgets in `BalanceConfig`, never on wall-clock time or on which device is faster. The solver budget is in simulated ticks. Certify for the entry rapidity bucket the player can arrive with (bucket width 0.25; recertify if the player arrives in a different bucket, and use the lower bucket's ace gain meanwhile).
4. **Never block the player**: if a stage is not ready when needed, show the "plotting course" state for at most 2.5 s, then use the archetype's hand-checked `fallback` layout (certified offline) and record that it happened. Report how often this occurs on the 4-core container with the software renderer running; target under 1% of stages.
5. **Feed the rules**: provide `aceGainOf(nodeId)` to the run logic from finished certificates (formula value until one exists), and refresh `UiData.closedNodes` and lifelines when new certificates arrive, but never change a choice the player has already confirmed.
6. **Cache**: keep specs, legs and certificates for the current run in memory; drop them two layers behind. Memory under 30 MB.
7. **Build**: works in the dev server, in the Pages build, and in the single-folder build where worker files must load by relative URL with no external requests (agree the packaging with D1; if a bundled worker is impossible there, fall back to running the same handler on the main thread in time slices of 4 ms).
8. Tests: protocol round trip in Node; same seeds give byte-identical specs on the main thread and in the worker; cancellation; the time-slice fallback; a soak that prepares a whole 12-layer run and checks every certificate is `ok` or a fallback.

## Acceptance
All tests pass; a full generated run plays through X1 with the worker on; the report of fallback frequency and preparation times per archetype is in the evidence pack.

## Out of scope
The generators and solver themselves, balance tooling (B2 imports your handler), saving (X2).
