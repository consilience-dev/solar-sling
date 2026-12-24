import type { light } from '@/sim';

/** Radius of Saturn at 500 km to the cu. */
const SATURN = 121;

/**
 * The yard: a giant planet like Saturn, whole, with its rings and four large moons, on one map at the light size. The
 * way runs past all of them, long enough to build a level on. The planet and the rings are as large as Saturn's. The
 * moons are larger than any that we know: 3,000 to 7,000 km in radius, where Titan has 2,575.
 */
export const YARD: light.Yard = {
  id: 'yard',
  version: 1,
  name: 'The yard',
  kmPerCu: 500,
  start: { x: -324, y: -286, z: -14_500 },
  sun: [-0.62, 0.44, -0.65],
  bodies: [
    {
      ...{ id: 'giant', name: 'Giant', look: 'giant', x: 0, y: 0, z: 0, radius: SATURN },
      rings: { inner: 1.24, outer: 2.31, axis: [-0.36, 0.9, -0.245] },
    },
    { id: 'ice', name: 'Ice moon', look: 'ice', x: -181, y: -112, z: -10_500, radius: 8 },
    { id: 'sea', name: 'Sea moon', look: 'sea', x: 105, y: 137, z: -7000, radius: 14 },
    { id: 'haze', name: 'Haze moon', look: 'haze', x: 90, y: 209, z: -3500, radius: 11 },
    { id: 'fire', name: 'Fire moon', look: 'fire', x: 232, y: 89, z: 3500, radius: 9 },
  ],
  // The way bends round the planet, evenly, 160,000 cu in radius: under a third of what the engine can do at level 3. A
  // ship that only coasts on from one gate misses the next, so each one has to be steered for.
  gates: [
    { x: -90, y: -79, z: -10_500, radius: 75 },
    { x: 54, y: 48, z: -7000, radius: 75 },
    { x: 140, y: 123, z: -3500, radius: 75 },
    { x: 169, y: 149, z: 0, radius: 75 },
    { x: 140, y: 123, z: 3500, radius: 75 },
    { x: 54, y: 48, z: 7000, radius: 75 },
    { x: -90, y: -79, z: 10_500, radius: 100 },
  ],
};
