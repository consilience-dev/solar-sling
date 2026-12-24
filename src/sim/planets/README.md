# sim/planets

What a planet is, worked out from a few physical numbers and its star, and whole star systems by their address. Nothing
is stored: the same address gives the same worlds in every engine.

- `types.ts`: `PlanetBody` is the `Body` of `sim/bodies` with what a moon or a measured planet adds. `World` is the answer.
- `laws.ts`: size from mass, warmth, who keeps air, and the gas of a giant with its cloud decks.
- `world.ts`: `worldOf(body, sun)` puts the laws together: kind, pull, air, sea, ice, life, ground or deep gas.
- `ground.ts`: the numbers for `sim/ground`, so that every world can be landed on.
- `clouds.ts`: which clouds a world has, how high and how thick, and how the land lifts them.
- `census.ts`: `systemAt('1-k3f')` is a star with its planets and moons, by the shares that surveys found. `1-k3f-2` is
  its third planet. The first number is the version: raise `CENSUS.version` with any change that moves ground, air or an
  orbit. `asNode` gives the nested pairs of `sim/bodies`.

The numbers of real worlds are the test: the Earth's must give an Earth, and Jupiter's must meet what the Galileo probe
met. Guesses: how often life comes about, what plants look like, and every landscape.

**May import:** `core`, and the entries of `sim/bodies` and `sim/ground`.
