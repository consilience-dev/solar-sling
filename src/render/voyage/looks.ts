import { WORLD_LOOKS, type WorldLook } from '../worlds/looks';

/** How the air of a body treats light. Scattered or taken out on each kilometre at the ground, red, green and blue. */
export interface AirLook {
  /** km over which it thins to a third, and where the picture of it ends. */
  height: number;
  top: number;
  gas: readonly [number, number, number];
  dust: readonly [number, number, number];
  /** The share that dust scatters instead of swallowing, and how much it throws forward. */
  kept: readonly [number, number, number];
  throws: readonly [number, number, number];
}

export interface GroundLook {
  air: AirLook | null;
  /** Roughness of the finest ground, and how much its colour differs from stone to stone. */
  grain: readonly [number, number];
  /** Slopes where bare rock begins and is all there is, m to the m, and how clearly its beds stand out. */
  wall: readonly [number, number, number];
  /** The floor of its woods, linear. */
  litter?: readonly [number, number, number];
  /** A picture of the whole planet from orbit for the wide colours, and its mean colour, linear. */
  map?: { url: string; mean: readonly [number, number, number] };
  /** Drawn with more care, for a world that a story goes down to: see FINE in the shaders. */
  isFine?: boolean;
  /** Its clouds have relief: low decks, towers over them, and shadows tens of km long. Only with `isFine`. */
  isTall?: boolean;
  /** How bright it looks from so far that it is a point: the share of light that it gives back. */
  albedo: number;
}

const NONE: readonly [number, number, number] = [0, 0, 0];

export const GROUND_LOOKS: Readonly<Record<string, GroundLook>> = {
  // Dust with an optical depth of 0.1 and grains of 1.5 micrometres: half of what the rovers measure on a clear day.
  mars: {
    air: {
      ...{ height: 11.1, top: 95, gas: [0.00006, 0.00014, 0.0003] },
      ...{ dust: [0.0088, 0.009, 0.0092], kept: [0.97, 0.85, 0.66], throws: [0.63, 0.66, 0.74] },
    },
    grain: [0.5, 0.85],
    wall: [0.3, 0.75, 1.5],
    map: { url: 'ground/mars-color.jpg', mean: [0.36, 0.2, 0.115] },
    albedo: 0.17,
  },
  // Half as much air as on the Earth, with a little salt and dust in it. Nobody has seen it.
  'proxima-b': {
    air: {
      ...{ height: 7.2, top: 70, gas: [0.0034, 0.0078, 0.018] },
      ...{ dust: [0.006, 0.0062, 0.0066], kept: [0.95, 0.93, 0.9], throws: [0.7, 0.7, 0.7] },
    },
    grain: [0.55, 0.9],
    wall: [0.35, 0.8, 1],
    litter: [0.034, 0.031, 0.018],
    albedo: 0.2,
  },
  moon: { air: null, grain: [0.5, 0.5], wall: [0.5, 1, 0.3], albedo: 0.12 },
  mercury: { air: null, grain: [0.5, 0.5], wall: [0.5, 1, 0.3], albedo: 0.14 },
  'proxima-d': { air: null, grain: [0.5, 0.6], wall: [0.5, 1, 0.3], albedo: 0.14 },
  europa: { air: null, grain: [0.3, 0.35], wall: [0.5, 1, 0.3], albedo: 0.67 },
  phobos: { air: null, grain: [0.5, 0.5], wall: [0.5, 1, 0.3], albedo: 0.07 },
};
export const NO_AIR: AirLook = {
  ...{ height: 8, top: 1, gas: NONE, dust: NONE, kept: NONE, throws: NONE },
};

/** The bodies that have no ground in this flight. They are worked out for each pixel, and are round at any distance. */
export const BALL_LOOKS: Readonly<Record<string, { look: WorldLook; albedo: number }>> = {
  earth: {
    albedo: 0.3,
    look: {
      ...WORLD_LOOKS.ocean,
      tints: ['#04142e', '#0d4a66', '#2f4a26', '#9a7a4c', '#eef2f6'],
      air: [0.22, 0.5, 1],
    },
  },
  venus: {
    albedo: 0.7,
    look: {
      ...WORLD_LOOKS.giant,
      tints: ['#cdb98c', '#dccb9f', '#e9dcb6', '#f3ead0', '#e6d5a6'],
      air: [0.9, 0.8, 0.55],
    },
  },
  jupiter: {
    albedo: 0.5,
    look: {
      ...WORLD_LOOKS.giant,
      tints: ['#8a7c74', '#b98a62', '#e2cba6', '#efe6d4', '#b4532f'],
      air: [0.8, 0.75, 0.7],
    },
  },
  saturn: {
    albedo: 0.47,
    look: {
      ...WORLD_LOOKS.giant,
      tints: ['#a89468', '#cbb283', '#e0cb9c', '#ecdcb4', '#d9bd86'],
      air: [0.9, 0.82, 0.6],
    },
  },
};

/** The pictures that the looks need, by the name of the body. */
export const GROUND_MAPS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(GROUND_LOOKS).flatMap(([id, { map }]) => (map ? [[id, map.url]] : [])),
);
