# sim/map

What is where, as plain data (`WorldMap`), and what it does to any ship, whatever the flight is for.

- `flyMap(s, input, tell)` is one step of a ship on its map, and `crossTargets` takes the targets it flew through. A
  mode calls both and decides what the events mean.
- `Visitor` is a ship and what it has done to its map. The map never changes, so several ships can fly one.
- `world.ts` (gas and heavy things) and `plates.ts` (live hulls) are functions of the data, a place and a velocity.
- `predictPath(s, seconds)` flies a copy ahead with hands off.

**May import:** `sim/flight` and `core`. Others import only its `index.ts`. Enforced by `npm run boundaries`.
