# src/app

The racing game's page (`proto/`), and the spine of the earlier game: boot, main loop, input, mode machine, HUD data and the test API.

`front-door.ts` decides which opens. The race is the front door. The earlier game is kept and tested, opens only at an address ending in `?classic` (or `#classic`, because a page published on claude.ai passes on only a plain `#name`), and is linked from nowhere. `npm run boundaries` stops the race from importing it. The table below is about the earlier game.

**May import:** everything. Enforced by `npm run boundaries`.

| File          | Holds                                                                                                    |
| ------------- | -------------------------------------------------------------------------------------------------------- |
| `boot.ts`     | creates everything and runs the frame loop                                                               |
| `game.ts`     | the mode machine: which mode follows which, and what the interface may ask for                           |
| `modes/`      | one object per mode with `enter, tick, frame, exit`                                                      |
| `loop.ts`     | fixed 120 Hz steps, hit-stop, slow motion, game speed                                                    |
| `input/`      | `state.ts` maps devices to sim input, `devices.ts` listens to the browser, `tape.ts` records and replays |
| `content.ts`  | `ContentSource`: maps, systems and legs, for now built from the hand-made fixtures                       |
| `rules.ts`    | the balance of one run; a short run has its own, kept in `Session.balance`                               |
| `screen.ts`   | picks the real WebGL view for each mode that has one, else the 2D debug view                             |
| `hud.ts`      | turns sim and run state into `HudModel`                                                                  |
| `crew.ts`     | decides when the crew says something                                                                     |
| `autoplay.ts` | a simple look-ahead pilot for tests and demos                                                            |
| `debug/`      | plain Canvas 2D views and fallback menus                                                                 |

- `?classic&debug=1` always uses the plain views. `?classic&layers=4` makes the shortest map.
- A view that calls `registerTransitView` or `registerCruiseView` from `src/render/{transit,cruise}/index.ts` is picked up without a change here. So are bodies in `src/render/bodies/*/index.ts`.
- The fallback menus show only while the interface has fewer controls than there are choices.
- `window.__sling` is the test API, documented in `test-hooks.ts`. `npm run e2e` uses it to play a whole run and saves pictures to `out/e2e/`.
