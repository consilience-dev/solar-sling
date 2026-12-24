# sim/crossing

A flight between two stars at near light speed, as sums on the ship's own clock. No steps and no state of its own:
any moment can be asked for, in any order. The rules are in FB4 3c (C1 to C3, S1) and `RACE-build-items.md` 5.2.

- `planCrossing(lightYears, charge, drive?)` gives a `Crossing`: the top level, the seconds of each burn and of the
  coast, the seconds aboard, the years outside. It throws for a drive too empty to get there.
- `crossingAt(plan, seconds, out?)` gives the part, the level, the distance done and left, the years outside so far,
  the seconds left and how far the ship has turned. Pass `out` to use one object for every frame.
- `secondsAboard`, `savedByNextLevel` and `savedPerCharge` are for the gauge. They never throw: an empty drive never
  arrives, so its answer is `Infinity`.
- `levelsShort` and `chargeFor` go between charge and levels. Charge 1 is the gate's mark.
- `showingOf(plan)` is how it is shown: burn and brake second for second, the coast in two seconds. `aboardAfter` and
  `shownAfter` go between the player's time and the ship's.
- `newApproach(shell)`, `pickSide` and `lockedMark` are the choice of where to arrive, from the flip until 0.5 s before
  the arrival. `arrivalAt(shell, mark)` is the ship's place and speed there, in the map's axes, and `nearestSolid` tells
  whether a shell keeps its distance. The shell is data of the map.

Use the level or the seconds, never a share of light speed: above level 12 it cannot be told from 1.

**May import:** `core`. Enforced by `npm run boundaries`.
