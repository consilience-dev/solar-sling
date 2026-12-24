# sim/map

What is where, as plain data (`WorldMap`), and what it does to any ship, whatever the flight is for.

- `flyMap(s, input, tell)` is one step of a ship on its map, and `crossTargets` takes the targets it flew through. A
  mode calls both and decides what the events mean.
- `Visitor` is a ship and what it has done to its map. The map never changes, so several ships can fly one.
- `world.ts` (gas and heavy things) holds functions of the data, a place and a velocity.
- Rocks and pulls can move: `orbits` are true Kepler ellipses and a `track` is a list of places. `lamps` are the lights of
  a map with more than one star. Without them a map works as before.
- `predictPath(s, seconds)` flies a copy ahead with hands off.

**May import:** `sim/flight` and `core`. Others import only its `index.ts`. Enforced by `npm run boundaries`.
