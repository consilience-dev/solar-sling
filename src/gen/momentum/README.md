# src/gen/momentum

The course of the momentum flight prototype. `makeCourse(seed, density)` returns the leg type of `src/sim/momentum`. It is pure: the same seed and density give the same course.

From start to end: a line of fuel wisps ahead, speed gate 1 to one side, a rock field whose gap lies on the other side with a boost orb at its edge, gate 2 on that side, a denser field with drifting rocks, wisps along the way through and two boost orbs off it, gate 3, a doorway of big rocks, and the destination gate on the axis.

- **Threats** are the rocks placed right on the lines that ships fly: straight ahead, and from gate to gate. Drifting ones are timed to be there when the ship is. All other rocks keep off the straight line, so that a careless pilot is hit about three times and not wrecked by chance.
- Behind each threat on the straight line stands a **second rock**, where a ship ends up that dodges the first and lets itself slide. `TUNING.threats.second.after` is the main dial for how often a casual pilot is hit.
- `density` (0.5 to 2) scales the number of rocks. Gates, wisps and orbs do not move.

The targets, checked over 100 seeds in `course.test.ts` with the pilots of `src/sim/momentum`: at density 1 the casual pilot is hit on about half of the flights and the straight one on at least four of five. The careful pilot is never hit, at any density.
