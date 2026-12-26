# The story: people and ships (a study)

3D models and stills for the story scene: the crew's ship is attacked, and the boats flee into the asteroids. Nothing here is in the game yet. Every model is built by code, so these files are the models.

| File                                               | Holds                                                                                                             |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `home-ship.ts`                                     | the first round ship with a ring, 400 m, with damage that can be placed. `detail` draws it lighter for a distance |
| `enemy-ship.ts`                                    | the claw, about 6 km                                                                                              |
| `boat.ts`                                          | the escape ship, 14 m, with two seats                                                                             |
| `person.ts`                                        | PG's character: poses, body, uniform                                                                              |
| `head.ts`                                          | his head. `Mood` holds the expression: `CALM`, `DREAD`, `FURY`                                                    |
| `corridor.ts`                                      | the passage inside the ship                                                                                       |
| `hull.ts`, `plated.glsl`, `scatter.ts`, `flesh.ts` | what the models are made of                                                                                       |
| `develop.ts`, `kit.glsl`                           | how a still is lit, and fire, shield, beam, planet                                                                |
| `crew-view.ts`, `guests.ts`                        | the passage's camera and lamps, and people drawn elsewhere                                                        |
| `story.shot.ts`, `crew.shot.ts`, `person.shot.ts`  | the scenes, and plain views to judge the person by                                                                |

Draw one again: `npm run shots -- --only story-escape --timeout 900`. Ids: `story-home-ship`, `story-enemy-ship`, `story-escape`, `story-crew`, `story-crew-face`; the home ship at rest: `story-ship-front`, `story-ship-back`. Drafts: add `--scale 0.5`.

## The fleet

Each ship is code, so all of them together are about 0.1 MB. Pick one with `warship(form)`:

| Form      | What it is                                                           | Shot                 |
| --------- | -------------------------------------------------------------------- | -------------------- |
| `home`    | the crew's ship: three unlike hulls, a hangar, no two sides the same | `story-form-home`    |
| `trident` | its first version, with two equal sides                              | `story-form-trident` |
| `gunship` | heavy blocks round one engine                                        | `story-form-gunship` |
| `slab`    | the battleship: one long hull with a tower, over open decks          | `story-form-slab`    |

Add `-back` to a shot's id for the view from behind. `home-ship.ts` holds the round polished ship with the ring. Three angular ships with a ring are in `warship.ts` at commit `9debcbb`. `passage.ts` is the inside (`story-passage`, `story-passage-alarm`), and `corridor.ts` its first version. `run.shot.ts` and `run-view.ts` are the crew running through it (`story-run`, `story-run-face`). `armour.ts` holds the plates, decks, windows and small houses that hulls are covered with.

The enemy and escape shots draw the new ship too, but their pictures were made before it.

The passage with people from another project instead of ours: see `tools/people`.

## For the game

- A still is the mean of up to 81 frames, each with one lamp moved a little. Live, the light of rooms and hulls has to be baked, and what moves needs one shadow map.
- Fire and haze march through noise at every pixel. Live they need baked noise and half resolution (see the look study's method sheets).
- The head has several hundred thousand triangles, mostly hair, and no bones. A mood is a new mesh. To move, the moods become blend shapes on one mesh, and the curls become cards or a few solid locks.
