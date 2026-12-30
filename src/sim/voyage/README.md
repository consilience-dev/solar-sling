# sim/voyage

One continuous flight, from resting on the ground of a planet, through its star system, at near light speed to another
star, and down onto the ground there. There are no maps to change between and nothing to load: it is one space, in metres.

- `laws.ts`: the one rule of speed. How fast the ship may go follows from how far it is from the nearest ground.
- `catalogue.ts`: two real star systems at true size. The stars come from `sim/bodies`, and the worlds that say so go
  through `sim/planets`.
- `made.ts`: `openSystem('1-1597')` adds a made star with its worlds, and finds a place to land on each.
- `flight.ts`: `createVoyage` and `stepVoyage`. The hands go through the same ship as every other flight (`sim/flight`).
- `glide.ts`: the computer's way down from orbit to low over the land, in one curve without a stop.
- `computer.ts`: the main drive's line to a target, round whatever stands in the way.

Axes are right-handed, in metres from the star of the system that the ship is in. The picture uses them as they are.

A giant has no ground. Its gas gets thicker and warmer all the way down, until it is as heavy as the ship and carries it.

**May import:** `sim/flight`, `sim/ground`, `sim/planets`, `sim/bodies`, `core`.
