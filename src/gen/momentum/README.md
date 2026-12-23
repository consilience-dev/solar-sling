# src/gen/momentum

The course of the momentum flight prototype. `makeCourse(seed, density)` returns the leg type of `src/sim/momentum`. It is pure: the same seed and density give the same course.

From start to end: a line of fuel wisps ahead, speed gate 1 a little to one side, the first belt, gate 2 on the other side, the second belt with wisps along the way through, gate 3, a doorway of big rocks, and the destination gate on the axis.

- A **belt** is a layer of big rocks across the whole corridor, so that every line a ship can be on crosses it. One rock lies across the straight line to the destination. The way from gate to gate leads through a **tight gap** with a boost orb in it. Two **wide gaps** lie farther out.
- **Crossers** are small rocks that drift through the gaps, timed for when ships come by.
- **Strays** fill the space between the belts, thicker toward the middle, so that a ship that slides off its line still meets something. `TUNING.strays.count` is the main dial for how often a casual pilot is hit.
- The **speed gates** get tighter: 70, 55 and 45 cu. A tap of thrust seconds before a gate moves the ship tens of cu there, so the first one is a gift: a ship that only coasts still passes through it.
- Right behind each gate there is nothing for 300 cu, and the way from gate to gate stays clear a little before and behind it.
- `density` (0.5 to 2) scales the number of rocks. Gates, wisps and orbs do not move.

The targets, checked over 100 seeds in `course.test.ts` with the pilots of `src/sim/momentum`: at density 1 the casual pilot is hit on about half of the flights and the straight one on at least four of five. The careful pilot is never hit, at any density.
