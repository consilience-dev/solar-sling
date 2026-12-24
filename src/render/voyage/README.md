# render/voyage

One flight in one space: from the ground of a planet, out through its star system, to light speed, and down to the
ground of another star's planet. Page: `npm run voyage`. Rules: `sim/voyage`. Ground: `sim/ground`.

**No loading, by construction.** The ship is the middle of the scene and everything lies round it at its true place, so
there is no second scene to change to. A planet is one object. Its ground is cut into pieces, each with four children of
half its size, and only pieces near the eye are cut again. A new piece first lies exactly on the ground that its parent
showed, and glides to its own shape. A piece that is late shows as its parent for a moment longer, never as a hole.

| File         | Does                                                                               |
| ------------ | ---------------------------------------------------------------------------------- |
| `index.ts`   | the view: ship, camera, sky, light, and what the eye does by day                   |
| `bodies.ts`  | a star, and a planet from a point of light to a ball                               |
| `terrain.ts` | chooses, places and forgets the pieces of a planet's ground                        |
| `relief.ts`  | measured slopes finer than a piece's points, lit pixel by pixel                    |
| `trees.ts`   | single trees round the eye, where the ground stops being painted as a wood         |
| `air.ts`     | the air over the sky. The ground has the same air in its own shader                |
| `depth.ts`   | one depth for a stone under the ship and a planet far away                         |
| `looks.ts`   | the numbers of every planet's air and colours                                      |
| `source.ts`  | where pieces come from. The page has helpers in the background, `app/voyage/tiles` |

A forest is one rule in `sim/ground/forest.ts`. Far away the ground is painted by it. Within `TREES.reach` every tree
stands at its own place by the same rule, and the paint gives way to them over the last part of that distance.
