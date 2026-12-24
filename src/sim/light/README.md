# sim/light

Flight near light speed over a map that is flat and small enough to cross by hand: 1 cu is 500 km, and light flies
600 cu each second outside.

- `stepLightShip` moves a ship by one step of **its own** clock. The engine adds to its proper velocity, so it never
  reaches light speed, and both clocks are kept. The hands turn it as `sim/flight` turns every other ship.
- `levelOf`: doublings of the light from dead ahead. `speedOf`: cu for each second outside. `paceOf`: cu for each
  second aboard, which has no limit.
- `createYardFlight` and `stepYard` fly a course: gates in order along z, taken or missed. A ship that touches a body
  is put back to its last gate with its level, and both clocks go on. Rings are harmless.
- `gatePilot` is a plain pilot for tests and for the page's demonstration.

- `createHolePass` and `stepHolePass` fly past a black hole without spin at the middle of the map, exactly, on the ship's
  clock. It is asked for by how many degrees the hole should turn a ship with hands off. `localSpeed` gives the speed
  past someone who hangs still there, which is what the picture and the level need.

The nose is kept in the ship's own frame, which is also the frame of the picture. The bodies of a yard do not pull.

**May import:** `core` and `sim/flight`. The data of the yard is in `gen/light`. Enforced by `npm run boundaries`.
