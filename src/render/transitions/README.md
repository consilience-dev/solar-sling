# Transitions and cinematic cameras

The swoop from the 2D slingshot map to the 3D chase view, the way back, and the cameras for endings and the title.

```ts
import { transitions } from '@/render/transitions'; // also puts itself between the renderer and both views

await transitions.play('depart'); // map to flight, 2.2 s
await transitions.play('arrive', { quick: true }); // flight to map, 0.5 s instead of 2 s
transitions.skip(); // glides to the end in 0.25 s; skip(true) ends at once, even when no frame is drawn
transitions.active; // hold both simulations while true
transitions.paused = true;
transitions.reducedMotion = true; // every swoop becomes a 0.4 s dissolve
transitions.onCue = (cue, kind) => {}; // 'transitionStart' and 'transitionEnd', for the sound
transitions.cinematic('dock'); // or swallowed, destroyed, starved, title. Runs until stop()
transitions.reset(); // when a new run starts
```

Rules for the caller: switch the game mode first, keep calling the incoming view's `update` and `render`, and do not
tick. Both views stay loaded. `play` may come before the incoming view has loaded: the last picture stays up until then.

| File                        | Holds                                                                      |
| --------------------------- | -------------------------------------------------------------------------- |
| `path.ts`                   | the camera and ship path, pure maths                                       |
| `swoop.ts`                  | one departure or arrival                                                   |
| `cinematics.ts`, `wreck.ts` | ending and title cameras, the pieces of a lost ship                        |
| `stagecraft.ts`             | wraps the two views, draws one into the other, blends exposure and colour  |
| `floor.ts`                  | the painted sky laid out as a plane, so that it tilts away with the camera |

How the swoop works: the map camera is an orthographic one, which equals an extremely long lens. The lens shortens while
the view tilts, so there is no cut. The stage keeps its real bodies. The flight is filmed into a texture with the matching
camera and laid behind them, and from progress 1 on the flight's own scene and camera are used unchanged.

`npm run strips` renders both film strips and puts them in `out/shots/sheet.png`.
