# src/render

Everything drawn in WebGL.

**May import:** `contracts`, `core`, `three`, and `sim/index.ts` (pure helpers only)

Enforced by `npm run boundaries`.

## Which file draws what in the 3D flight

Each thing has one file in `momentum/`, with one small face: make it, `update` it from the state, `dispose` of it.
To change how something looks, change its file and look at its shots. Nothing else reaches inside it.
What a ship collides with is never taken from a picture. It is in the course's data and in the flight's tuning, and the
picture has to fit it.

| Thing                                 | File                                  | Shots (`--filter`)   |
| ------------------------------------- | ------------------------------------- | -------------------- |
| Ship                                  | `ship.ts`, its new parts in `trim.ts` | `saucer-sheet`       |
| Named places on the ship              | `points.ts`                           |                      |
| Scoop that opens in gas               | `scoop.ts`                            | `saucer-scoop`       |
| Hoops that the ship turns against     | `spin-hoops.ts`                       | `momentum-turn-`     |
| White rims of what the drift takes    | `ahead.ts`, drawn by `hud.ts`         | `momentum-ahead-`    |
| Elastic field under the belly         | `field.ts`                            | `momentum-hull-`     |
| Keel and its wake                     | `keel.ts`                             | `momentum-keel-`     |
| Sling: knot and line                  | `sling.ts`                            | `momentum-sling`     |
| Shell of a dodge, rock that it broke  | `shell.ts`, `shards.ts`               | `momentum-break`     |
| Will the ship make the next ring      | `approach.ts`, on `solid-rings.ts`    | `momentum-approach-` |
| Trail                                 | `trail.ts`                            | `momentum-`          |
| Engine fire, dodge jets, sparks       | `fx.ts`                               | `momentum-`          |
| Bent light of a dodge and a stall     | `haze.ts`                             | `momentum-haze-`     |
| Other ships                           | `ghosts.ts`                           | `ghosts-`            |
| Rings and their buoys                 | `solid-rings.ts`                      | `momentum-ring-`     |
| Rocks                                 | `../cruise/solids.ts`                 | `momentum-rings-`    |
| Hulls to land on                      | `hulls.ts`                            | `momentum-hull-`     |
| Star with its hoops                   | `landmark.ts`, `../bodies/star/`      | `momentum-corner-`   |
| Moon, station and wreck as landmarks  | `landmark-body.ts`                    | `momentum-landmark-` |
| Planet, large black hole              | `landmark-world.ts`, `../worlds/`     | `momentum-landmark-` |
| Stars, dead stars, black holes, pairs | `../celestial/`                       | `celestial-`         |
| Gas at rest                           | `mist.ts`                             | `momentum-mist`      |
| Dust of a planet's ring               | `ring-dust.ts`                        | `momentum-flank-`    |
| Gas that flows                        | `flowing.ts`                          | `momentum-corner-`   |
| Dust                                  | `../cruise/motes.ts`                  | `momentum-speed-`    |
| Folds behind the ship, galaxy's band  | `banks.ts`                            | `momentum-horizon-`  |
| Sky, stars, clouds                    | `../cruise/sky/`, `../cruise/nebula/` | `momentum-horizon-`  |
| Markers and arrows, dodge arc         | `hud.ts`                              | `momentum-`          |
| Name signs                            | `labels.ts`                           | `momentum-`          |

The crossing between two stars has its own folder and list: `crossing/README.md`, shots `crossing-`.

A new ship keeps the names in `points.ts` and passes the test of the present one: in `saucer-sheet`, at 48 px and with a
blur of 3 px, roof, belly, nose and tail can be told apart.
