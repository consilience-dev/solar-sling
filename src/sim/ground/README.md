# sim/ground

The ground of a whole planet as one function: how high it is in a direction from the planet's middle. The rules and the
picture both ask it, so what is seen is what is hit.

- `noise.ts`: noise with its slope, craters, and the gullies that water or sliding rock cut down a slope.
- `grid.ts`: measured heights (a map of the whole planet, and finer ones of parts of it).
- `ground.ts`: puts them together for one planet. `cell` is how far apart the caller's points are, m: detail that they
  could not show is left out, which keeps far ground calm and cheap.

**May import:** `core`.
