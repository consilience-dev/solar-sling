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
| `made.ts`    | the air, colours and clouds of a world from its numbers                            |
| `clouds.ts`  | clouds with depth, from a ball in the distance to the inside of one                |
| `rings.ts`   | the rings of Saturn                                                                |
| `depth.ts`   | one depth for a stone under the ship and a planet far away                         |
| `looks.ts`   | the numbers of every planet's air and colours                                      |
| `source.ts`  | where pieces come from. The page has helpers in the background, `app/voyage/tiles` |

**Clouds.** The weather of a whole planet is one map, drawn once by the graphics card. A ray through the layers asks it how
much cloud stands where, and a block of noise gives the shapes. A small ball is worked out in the picture itself. A near
one is worked out at half the size, with how far away it is, and laid over the picture. The same map throws the shadows on
the ground. They hide no loading: the ground below them is there before the ship comes in.

A look that says `isTall` has clouds with relief (`cloud-tall`, `clouds-tall`). Of those only one in four points is looked at
in each picture, in turn, and `cloud-past` fills in the rest from the pictures before, moved with the eye. After a jump the
first pictures are softer. Each jump of a ray to the next cloud has another length: with a fixed share, rings showed.

A forest is one rule in `sim/ground/forest.ts`. Far away the ground is painted by it. Within `TREES.reach` every tree
stands at its own place by the same rule, and the paint gives way to them over the last part of that distance.
