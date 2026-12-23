# src/app/worker

Prepares star systems, their fairness certificates and flight courses ahead of the player, off the main thread where possible.

| File          | Holds                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------- |
| `service.ts`  | `StageService`, the only thing the game talks to: hands out stages, courses and ace gains |
| `plan.ts`     | what is worth preparing at each point of a run, most urgent first                         |
| `engine.ts`   | `GenEngine`: works through the list in small steps. Also runs in Node                     |
| `host.ts`     | where the engine runs: a Web Worker, or 4 ms slices on the main thread if none can start  |
| `protocol.ts` | the messages between the two sides                                                        |
| `testing.ts`  | a small map and a make-believe solver for tests                                           |

- Call `begin` when a run starts and `update` after every change of phase, destination or map.
- Poll `stage(nodeId, run.w)` every frame until it is not null, showing "plotting course" meanwhile. After 2.5 s it answers with the archetype's hand-checked layout.
- Poll `isNextLayerReady` before applying the lifeline rule. Otherwise the map would depend on how fast the device is.
- A stage depends only on the map node, the balance and the entry speed bucket (0.25 wide). Clocks decide when work pauses, never what it gives.
- `prepare` always sends the complete list. Anything missing from it is cancelled.
