# sim/ground

The ground of a whole planet as one function: how high it is in a direction from the planet's middle. The rules and the
picture both ask it, so what is seen is what is hit.

- `noise.ts`: noise with its slope, craters, and the gullies that water or sliding rock cut down a slope.
- `grid.ts`: measured heights (a map of the whole planet, and finer ones of parts of it). Finer maps have smaller copies,
  so that a mountain has one shape from orbit and from its foot.
- `ground.ts`: puts them together for one planet. `cell` is how far apart the caller's points are, m: detail that they
  could not show is left out, which keeps far ground calm and cheap.
- `country.ts`: hills, and nets of river valleys with level floors, for a ground whose spec has `country`.
- `worlds.ts`: which ground each planet has: its measured maps, its made-up detail, and its colours. `groundFor(body)` also
  knows the worlds of `sim/planets`.
- `forest.ts`: how much of a place is under trees, and every single tree of a square of land. The colour of the ground and
  the trees ask the same rule, so a dark land from orbit is that forest on landing. Trees are not solid.
- `paint.ts`: the colour of the ground from its slope, height, layers and ice.
- `tile.ts`: one square piece of ground ready to draw, with its shape, colours and baked shadow. It runs in a worker.
- `unpack.ts`: reads the packed height maps.

**May import:** `core`.
