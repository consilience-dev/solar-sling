# sim/modes

What a flight is for: the goal, the scoring and what ends it. One folder for each mode.

- `ring-race`: rings, the stream's speed, hull, chains and par, and the test pilots.
- `free-flight`: any map without a goal.
- `star-run`: systems and the crossings between them, from a list that is plain data, on the ship's clock and the
  galaxy's. It flies no system itself: the page hands it the flight and steps both.
- `lessons`: short tries on a small map each: passed or missed, the three marks and what they ask for, and the pilots who
  show a move and who try it for the first time. The flight itself is one of `ring-race`.

A mode reaches the ship only through the doors of `sim/flight`. A new one listens to the events of `flyMap` and
`crossTargets`; `free-flight` is the shortest example. Only `app` chooses a mode.

**May import:** `sim/map`, `sim/flight`, `sim/crossing` and `core`. Enforced by `npm run boundaries`.
