# sim/modes

What a flight is for: the goal, the scoring and what ends it. One folder for each mode.

- `ring-race`: rings, the stream's speed, hull, chains, the clock, the tow and par, and the test pilots.
- `free-flight`: any map without a goal.

A mode reaches the ship only through the doors of `sim/flight`. A new one listens to the events of `flyMap` and
`crossTargets`; `free-flight` is the shortest example. Only `app` chooses a mode.

**May import:** `sim/map`, `sim/flight` and `core`. Enforced by `npm run boundaries`.
