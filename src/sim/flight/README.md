# sim/flight

The ship and what a pilot does with it, and nothing else, so that it can be carried to another game. It knows no
map, goal or score.

- `createShip(tuning)` and `stepShip(s, input, tell)`: a ship alone in empty space. `tell` takes each event at once.
- A world calls the two halves of a step, `steerShip` and `moveShip`, and pushes the ship between them.
- `doors.ts`: all that a world or a mode may do to a ship: push, shove, throw, say how the gas
  round it moves, add fuel or charges, give the dodge back.
- `field.ts`: the force field under the belly. A world calls `pressField` with the ground that is near, if any.
- `SHIP_TUNING`: starting values. The step that they are made for is `STEP_SECONDS`.

**May import:** `core/dmath` and `core/lorentz`. Others import only its `index.ts`. Enforced by `npm run boundaries`.
