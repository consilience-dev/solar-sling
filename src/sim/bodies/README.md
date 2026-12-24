# sim/bodies

What a star, a dead star, a black hole or a planet is, in true units, and what a system of them does to a ship.

- `types.ts`: a `Body` is plain data (mass in Suns, radius in km, heat, spin, gas). A `BodySystem` is a tree of pairs that
  go round each other, with one `scale` for all of it: km per cu, and how much faster than the true one its clock runs.
- `laws.ts`: horizons, orbits, light and the share of a pair that is a star's own, all from those numbers.
- `catalogue.ts`: one of each kind, after a real one. `bodyOf('white-dwarf', 'id', { mass: 0.6 })` makes another.
- `systems.ts`: ready pairs, `layOut` (who goes where) and `scaleFor` (brings any body to the size of a ship's flight).
- `shape.ts`: the drop that a star in a close pair is drawn out to. The picture and what a ship hits both go by it.
- `effects.ts`: `effectsOf(system)` gives the rocks, pulls and lamps of a `WorldMap`. `fallPath` lets a rock fall freely.
  A drawn-out star is several balls: first one rock for each body, in their order, then the others, whose `of` is the index
  of the rock they are part of. `hasDrops: false` leaves it one ball.

Every body and system has a lasting id and a `version`. Raise the version when a number changes what a flight does, and
not for a new look. Where a body is follows from the clock of the map alone, so everybody in a room sees the same sky.

```ts
const system = { ...bodies.whiteDwarfPair(), id: 'my-pair' };
const { rocks, pulls, lamps } = bodies.effectsOf(system); // for the map
const view = await SystemView.load(ctx, system, middle); // for the picture, in render/celestial
```

**May import:** `core`, and the entries of `sim/map` and `sim/flight`. Enforced by `npm run boundaries`.
