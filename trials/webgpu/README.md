# The WebGPU test

A page of its own, apart from the game, that answers one question: can a browser hold 60 frames a second with a far
richer picture, if it is drawn with WebGPU instead of WebGL2? Nothing in `src/` imports from here.

A ship flies a round trip of 210 s by itself: through a sea of dust on the floor of a Mars canyon, over a herd, up the
wall, to 600 km and back. The page counts frames for ten minutes, since a laptop is warm by then, and gives a result to copy.

| Command                                           | Does                                                                                  |
| ------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `npm run webgpu`                                  | dev server                                                                            |
| `npm run webgpu:build`                            | the page, into `dist-webgpu/`                                                         |
| `npm run webgpu:stills -- name:t=20`              | single pictures at a second of the round, into `out/webgpu/`, without a graphics card |
| `sh trials/webgpu/sheet.sh 960 540 a:t=16 b:t=30` | several at once, side by side                                                         |
| `node trials/webgpu/live.mjs`                     | opens the real page and presses keys                                                  |

A still also takes `run` (seconds that go by before it, for dust and animals) and `stand` (m east, m south, m over the
ground, degrees round, degrees up). Speed cannot be measured here: the stand-in for a graphics card needs seconds a frame.

## How it is drawn

- **Ground** (`pieces.ts`, `ground.ts`): the pieces of `src/sim/ground`, as in the flight page. All lie in one buffer, and
  one draw shows them. Near the ship the picture comes from four materials that `stuff.ts` makes from numbers.
- **Stones** (`rocks.ts`): each finds its place in the shader, on a triangle of the ground's buffer.
- **Animals** (`herd.ts`): the graphics card moves them, sorts out who is seen, and fills in its own draw counts.
- **Dust** (`dust.ts`): the air round the ship is worked out in 311,040 cells, so dust flows round the hull.
- **No repeats** (`groundTile` in `wgsl/ground.wgsl`): a material's square is cut into triangles, and every corner shows
  another piece of it.
- **Mars from orbit** (`relief.ts`): the measured heights as a picture of slopes, so the light is worked out for every
  dot. What lies between the measured dots is made up.
- **No jumps**: pieces of ground lie down on their parents, and animals pass from one shape to the next dot by dot.
- **Apple's cards**: samples are thrown away once they are made into dots (`final.ts`), and few numbers go from points to
  dots (`ground.ts`). Both would otherwise go through the shared memory in every frame.
- **Shadows** (`world.ts`): one `shadow()` node for all materials. Each node of its own draws the whole picture again.
- **Sharpness** (`costs.ts`, `meter.ts`): the first half minute times each part, and from that comes one sharpness that
  the dearest place can hold. "Auto" only goes below it, when frames stay late.
- **What holds it back** (`limits.ts`): late frames are counted as the processor's, the graphics card's, or neither. A page
  cannot see what other programs do, nor how much memory they hold.

`?quick` times one frame of each part and ends the flight after some seconds. `live.mjs` uses it.

Heights: NASA MOLA and USGS models from NASA's Context Camera, the files of the flight page. No other pictures of the
planet are used, except its colours at 5 km to the dot, which the flight page has too.
