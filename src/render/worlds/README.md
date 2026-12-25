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
- **Order**: air -701, then ground -700 with depth, so that the soft edge of the ground lies over the air. After sky, stars and nebulae, before mist, dust, trail and sparks.
- **`gravity-up.ts`** is the flight lead's rule for up near a world (prototype-A2-true-3d.md, 30.3).
- **`demo-view.ts`** and `src/app/worlds` are the demo page: `npm run worlds`, `npm run worlds:build`. The flight past the
  planet is a true hyperbola with its true speeds (`flyby.ts`).

Not known: the frame rate on a real graphics card. The ground costs up to about 65 look-ups in a small 3D texture for each
pixel, fewer the farther it is. If it is too slow, lower the layer counts in the look's shader first.

## Large black holes

The flight has the newer hole of `../celestial/hole` instead. This one is left on the demo page.

`HeavyHole` (`hole.ts`) is a hole that is flown past closely. It uses the light paths of `../bodies/blackhole` in their
near version (`NEAR` in the shaders, the `near` argument of `createBlackHoleView`), which differs from the one on the map:

- **One version at every distance.** There is no simple far picture and so no cross-fade.
- **All round the ship.** It is drawn on a cap of rays that grows to the whole sky inside 14 horizon radii or so, because
  gas and bent light are then behind the ship too.
- **The sky it bends** is drawn once more by itself, in `prepare`, after the layers did theirs. Light from outside the
  frame comes from the sky's cube at rest, which has no stars. Only a course with a hole pays for this.
- **The bent sky is behind everything.** Only the gas and the dark disc hide what is farther away than they are.
- **Finer strands** of gas fade in by pixel size. Gas turns slowly: 26 s counted at one
  horizon radius, which is 135 s at its inner edge, and never faster than the true time for the hole's size.
- **For slow maps only.** The camera counts as at rest. Where the ship flies near light speed the ring has to crowd toward
  the nose and brighten there, and that is not built.

`shadowAngle` is how wide the dark disc looks. A hole of horizon radius 675 cu turns to "down" with 18 degrees left 3 s
before the lowest point of the demo's pass, and is finished 2 s before it. Smaller ones do not finish.

## In the real flight

`../momentum/landmark-world.ts` draws a landmark of kind `planet` or `hole`. The course gives `x, y, z, radius, rock` as
for every landmark, and may add `look` (a planet: `ocean`, `giant`, `moon`), `sun` (the way to
its sun, which should light the side the course runs along, or the ground is black), `axis` (what the gas of a hole turns about)
and `isDown` (the view may turn its feet to it, for a radius of 1,500 cu or more). The rock with that index is what a ship
hits, so it has to have the same place and radius. The rule for the view's up is in `../momentum/camera.ts` (`floor`) and
`gravity-up.ts`. `setWorldIsDown` on the flight view is for the tick box "A big world becomes down".
