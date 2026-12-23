# src/app/worker

Prepares star systems, their fairness certificates and flight courses ahead of the player, off the main thread where possible.

| File          | Holds                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------- |
| `service.ts`  | `StageService`, the only thing the game talks to: hands out stages, courses and ace gains |
| `plan.ts`     | what is worth preparing at each point of a run, most urgent first                         |
| `engine.ts`   | `GenEngine`: works through the list in small steps. Also runs in Node                     |
| `host.ts`     | where the engine runs: a Web Worker, or 4 ms slices on the main thread if none can start  |
| `pool.ts`     | shares the list between up to three workers, the most urgent systems at the same time     |
| `protocol.ts` | the messages between the two sides                                                        |
| `kit.ts`      | the real generators and solver, as the engine needs them                                  |
| `index.ts`    | `createStageService`: all of the above put together                                       |
| `soak.ts`     | certifies every system of whole maps: `npx tsx src/app/worker/soak.ts 1 2 3`              |
| `testing.ts`  | a small map and a make-believe solver for tests                                           |

- Call `begin` when a run starts and `update` after every change of phase, destination or map. The speed to pass is the entry speed, `entryRapidity(run)`, not `run.w`: a perk adds to it.
- Poll `stage(nodeId, w)` every frame until it is not null, showing "plotting course" meanwhile. After a second it answers with a layout proven for a neighbouring speed, or with the archetype's hand-checked one. The home system never waits, because it has only one layout.
- Give `aceGainOf` to `closedNodes`, and work that out again on `onChange`. Give the lifeline rule `() => null`, so that the map does not depend on how fast the device is.
- Certificates are a property of the layout.
- A stage depends only on the map node, the balance and the entry speed bucket (0.25 wide). Clocks decide when work pauses, never what it gives.
- The worker is inlined and built as a classic script (`worker.format` in `vite.config.ts`). Chrome refuses module workers and worker files in a sandboxed page, which is how a published artifact runs. `npm run e2e` checks this.
- `prepare` always sends the complete list. Anything missing from it is cancelled.
