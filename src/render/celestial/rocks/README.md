# render/celestial/rocks

Stone asteroids to fly through: picture 8 of the look, in motion. `study/places/rocks.place.ts` shows them (`npm run looks`),
and `render/momentum/course-rocks.ts` draws the rocks of a course with them.

```ts
const rocks = await createRocks(ctx, { field, light, colors, rest });
scene.add(rocks.object);
rocks.update(camera, time, height); // each frame, when the camera stands
rocks.prepare(); // draws the shadows, before the frame
```

## How it works

- **Shapes** (`shape.ts`, `glsl/rock-shape.glsl`): planes that break a ball, craters, ridges. Seven shapes, three of them for large rocks, and one for ground.
- **Hit as balls** (kind `round` in `shape.ts`): the rocks of a course are fitted to the ball that a ship hits. A test holds that.
- **Shared** (`stock.ts`): fields with the same sets of shapes use the same pictures, which are painted once for a renderer.
- **Baked once** (`bake.ts`): for each shape the graphics card draws how far out the surface is, how it leans, what its colour
  depends on, and how high the rock itself stands up in eight ways round each place. With the last a rock shades itself at any
  distance, craters and all, for two reads. Only stone finer than that is added live, from a small piece that repeats.
- **Nets** (`nets.ts`): each rock takes a net as fine as its size in the picture asks for. The way from one net to the next is
  gone smoothly, and light and colour do not depend on the net, so nothing jumps as a rock comes near.
- **Ground** (`ground.ts`): one rock of a field may be so large that the ship skims it (`hasGround`, first in `placed`, shape
  `GROUND`). Its net is cut into squares, finer near the eye, that fit without gaps. `heightAt` in `shape.ts` is the same sum as in
  the shader, for the ship's way, for boulders that lie on it (`strewn`) and, later, for landing.
- **Field** (`field.ts`): boxes round the eye that wrap round. A rock comes in as small as nothing at the edge of its box. A caller
  with places of its own gives `Rows` instead.
- **Shadows** (`shadows.ts`, `glsl/rock-shadow.glsl`): up to three boxes along the sunlight, for rocks on each other. The far ones are
  drawn every second and every fourth frame. The ship's shadow is worked out, not drawn. Other materials can have all of
  these: `#include <rock-shadow>` and `shadeUniforms`.

Keep the reaches of large kinds whole multiples of each other, or rocks can end up inside each other.
