# The attack on the home ship

A scene of about a minute for the story, drawn live. `npm run attack` opens it, `npm run attack:build` makes `dist-attack/`, and
`npm run attack:frames -- --times 24.5,33 --style film --view film` draws single frames to `out/attack/`.

Everything is worked out from the time alone, so the scene can be stopped, wound back and looked at from anywhere.

| To change                                                                    | Go to                                                                                 |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| When things happen, paths, cameras, the laser's cut                          | `script.ts`                                                                           |
| Flames, puffs, fireballs and sparks                                          | `bursts.ts`                                                                           |
| How the ship parts in the opening film, without air                          | `apart.ts`                                                                            |
| `shatter.ts`                                                                 | the pieces that the Titan breaks into in the newer film, and how each flies           |
| `field.ts`                                                                   | the force field in the hangar's mouth, which lights up round a ship that goes through |
| `chill.ts`                                                                   | the great wound when its fire is out: a few cold lamps, and the air that streams out  |
| People in helmets who float beside the torn ship, and where a film puts them | `floating.ts`                                                                         |
| How the home ship is cut, sheds plates and breaks                            | `wound.ts`                                                                            |
| Metal that melts and drips                                                   | `melt.ts`, `wound.ts`                                                                 |
| The thick, molten rim of the cut                                             | `lips.ts`                                                                             |
| The bridge with the captain and an officer                                   | `bridge.ts`, `bridge-crew.ts`                                                         |
| Cameras that hold still, with hard cuts                                      | `STILLS` in `script.ts`                                                               |
| Large pieces cut out of the ship for his window                              | `wreck.ts`                                                                            |
| Wreckage that flies off after the blast                                      | `debris.ts`                                                                           |
| Worn steel for the bridge and Mira's window frame                            | `worn.ts`, `worn.glsl`                                                                |
| Light, layers and the finished picture                                       | `stage.ts`, `lay.glsl`, `finish.glsl`                                                 |
| The ships themselves                                                         | `../study/` (welded here to a few draws)                                              |
| The opening film's shots from outside, and its lens                          | `../opening/outside/`                                                                 |

The enemy ship is used as its model comes, so a change to the model shows here by itself.

The recorded fire (`fire-heat.webp`, `fire-cover.webp`) is not in the repository. It stands beside the built page. Without
it the page hides the button for movie fireballs. The four on the bridge
come from `bridge-moves.bin`, which stands there too, with their bodies from the engine for inside. Without it two simple figures stand there.

## What waits for a word

`PROPOSED` in `script.ts` names changes that are not in the film yet. They are built only on request:
`VITE_PROPOSED=still npm run film:build -- <folder> <film>`.
`VITE_REEL=1` builds the attack page as a reel: only the takes, one after another, to judge the ships in motion (`src/app/attack/reel.ts`).
`hulls` (in `study/look.ts`) is the new look of both ships and the planet: smooth armour (`study/shell.ts`), the enemy as a ring of steel (`study/ring.ts`: arms `ring-arm.ts`, long body and stem `ring-body.ts`, housing of the ball `ring-eye.ts`, clad in the long sheets of `ring-sheet.ts` over the machinery and weapons of `ring-kit.ts`, in the metal of `alien.ts`, its ball `glass.frag.glsl`, its lamps `energy.frag.glsl`),
its paint (`study/skin.glsl`), engines and small fittings (`study/fittings.ts`), one hard sun with the planet's own light, and a
planet with clouds that have height (`world.glsl`), which is worked out once while the page loads.
