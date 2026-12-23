# src/render/ship

Saucer model and effects.

**May import:** `contracts`, `core`, `three`, and `sim/index.ts` (pure helpers only)

Enforced by `npm run boundaries`.

## Use

```ts
const ship = createShip(ctx);
scene.add(ship.object);
// every frame:
ship.object.position.set(x, y, z); // position only: the ship turns and banks itself
ship.update(state, frame); // after setting the position
```

- `state.heading` and `state.tetherDir` are unit vectors in world axes. `state.steer` has the sim's sign: +1 = right.
- `frame.modeBlend` sets the attitude. In Transit (0) the saucer leans toward the bottom of the screen so its dome shows from straight above. In Cruise (1) it flies level with the nose slightly up.
- `state.scale` (default 1) enlarges the ship and its effects around the position. Use it instead of scaling a parent. The trail keeps its length.
- The trail follows the real movement of `object.position`. If the ship is held still, it streams straight back.
- Colours are in the ship's own frame, so nothing here includes the `relativity` chunk.
- Six draw calls: outline, hull (with crew and lights), trail, dome, sprites, shield. The shield is hidden when idle.
