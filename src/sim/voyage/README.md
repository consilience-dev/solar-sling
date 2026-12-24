# sim/voyage

One continuous flight, from resting on the ground of a planet, through its star system, at near light speed to another
star, and down onto the ground there. There are no maps to change between and nothing to load: it is one space, in metres.

- `laws.ts`: the one rule of speed. How fast the ship may go follows from how far it is from the nearest ground.
- `catalogue.ts`: two real star systems at true size.
- `flight.ts`: `createVoyage` and `stepVoyage`. The hands go through the same ship as every other flight (`sim/flight`).
- `computer.ts`: the main drive's line to a target, round whatever stands in the way.

Axes are right-handed, in metres from the star of the system that the ship is in. The picture uses them as they are.

**May import:** `sim/flight`, `sim/ground`, `core`.
