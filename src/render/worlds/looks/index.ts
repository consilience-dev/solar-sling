import giant from './giant.glsl?raw';
import moon from './moon.glsl?raw';
import ocean from './ocean.glsl?raw';

/**
 * What a world looks like. To change one, change its entry and its shader file here. Size, air at the edge, light and
 * the way it grows are the same code for all of them.
 */
export interface WorldLook {
  /** `lookGround`, and `lookCloud` if it has clouds. The constants and functions they may use are in `../glsl`. */
  shader: string;
  /** Its name in the shader library, its own. */
  chunk: string;
  hasClouds: boolean;
  /** sRGB. What each one is for is up to the shader. */
  tints: readonly [string, string, string, string, string];
  /** Of the light it sends back, linear, blue at 1 for a blue sky. */
  air: readonly [number, number, number];
  /** How much air straight up, and how high it reaches, in radii. Thin air makes a large world. */
  airAmount: number;
  airHeight: number;
  /** Seconds for one turn. Large things turn slowly. */
  day: number;
}

export const WORLD_LOOKS = {
  ocean: {
    shader: ocean,
    chunk: 'world_look_ocean',
    hasClouds: true,
    tints: ['#062a5c', '#1fb6c4', '#2f7a56', '#d08a4a', '#f3ecff'],
    air: [0.2, 0.5, 1],
    airAmount: 0.2,
    airHeight: 0.0065,
    day: 2400,
  },
  giant: {
    shader: giant,
    chunk: 'world_look_giant',
    hasClouds: false,
    tints: ['#5b2a86', '#c65a8e', '#f3b27a', '#fbe3bd', '#d4562f'],
    air: [0.75, 0.55, 1],
    airAmount: 0.12,
    airHeight: 0.008,
    day: 1500,
  },
  moon: {
    shader: moon,
    chunk: 'world_look_moon',
    hasClouds: false,
    tints: ['#4b4468', '#6b5f86', '#a89ab4', '#d9cdd6', '#ffffff'],
    air: [0.5, 0.6, 1],
    airAmount: 0,
    airHeight: 0.004,
    day: 6000,
  },
} as const satisfies Record<string, WorldLook>;

export type WorldLookId = keyof typeof WORLD_LOOKS;
