# src/render/worlds: planets and moons that look massive

`World` draws one body as a true sphere, worked out for each pixel, at every distance. There is no billboard, no coarse
and fine mesh and so nothing to swap. Two draw calls, about 16,000 triangles.

    const planet = new World(ctx, { position, radius, look: WORLD_LOOKS.ocean, seed, reach });
    scene.add(planet.object);
    planet.update({ camera, time, sun, sunColor });   // after the camera has moved
    planet.dispose();

- **To change a look**, change its entry in `looks/index.ts` and its shader beside it. Nothing else knows about it.
- **`distance.ts`**: up to `reach.exact` over the ground everything is to scale. Above it the way to the body is
  stretched, so that it is a dot far away. It keeps its true direction and is drawn inside its true surface, so
  collisions, pulls and what hides what stay true. This is a liberty and owes a line in "Where we cheat".
- **Detail** comes in one layer of noise at a time, each fading in when a pixel is small enough to show it.
- **The stream's speed bends the sky, not solid things**: in a flight with a fast stream pass a context whose `uRelBeta`
  is 0, as `momentum/landmark.ts` does for its star.
- **Order**: ground -700 with depth, air -699. After sky, stars and nebulae, before mist, dust, trail and sparks.
- **`gravity-up.ts`** is the flight lead's rule for up near a world (prototype-A2-true-3d.md, 30.3).
- **`demo-view.ts`** and `src/app/worlds` are the demo page: `npm run worlds`, `npm run worlds:build`. The flight past the
  planet is a true hyperbola with its true speeds (`flyby.ts`).

Not known: the frame rate on a real graphics card. The ground costs up to about 65 look-ups in a small 3D texture for each
pixel, fewer the farther it is. If it is too slow, lower the layer counts in the look's shader first.
