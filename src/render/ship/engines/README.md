# Engines

Everything that shines at the engines of a ship, and the trail it leaves. It works on any hull: `Engines` only needs the place
and the radius of each round mouth (`Mount`), and pairs of places that lightning leaps between (`Leap`).
A hull made with `study/hull.ts` has it in `userData.engines`. `momentum/dressed.ts` flies it.

- `styles.ts`: the looks, all numbers. A new look is a new entry, or also a new branch in `glsl/plume.frag.glsl`.
- `index.ts`: four draws for the ship. The mouths (solid, part of the sharp hull), the light behind them (24 steps through a
  round box), one mesh for all lightning, sparks and threads, and the glare with the ring of a boost. One point light.
- `wake.ts`: one draw. A strand for each engine, lying still in space.
- `update(time, push, dt)` with `push` 0 adrift, 1 under thrust. `boost()` for the surge. `setStyle(id)` at any time.
- `bench.ts`: a ship that flies itself, for the page (`npm run engines`) and `npm run engines:frames`.

In the flight with the study ships (`npm run ships:build`) the key B changes the look.
