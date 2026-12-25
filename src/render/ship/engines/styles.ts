import type { ColorRepresentation } from 'three';

/** The ways the engines can look. All numbers are here, so a new one is one more entry. */
export interface EngineStyle {
  name: string;
  /** What its light behind the engine is made of: a branch of `plume.frag.glsl`. */
  plume: 0 | 1 | 2 | 3 | 4;
  /** The white of its heart, and its hue at the engine and far behind. All cold, against the warm nose. */
  hot: ColorRepresentation;
  near: ColorRepresentation;
  far: ColorRepresentation;
  /** How bright the two hues are.
   */
  power: readonly [near: number, far: number];
  /** The room for its light in radii of the engine: half its width, and its length adrift, under thrust, and more by a boost. */
  wide: number;
  long: readonly [adrift: number, thrust: number, boost: number];
  /**
   * How often there is lightning between the engines, round their rims and down their light, how many sparks, and how bright
   * the threads that wind through it are.
   */
  crackle: readonly [leap: number, rim: number, lick: number, spark: number, thread: number];
  /** The trail: how wide it gets, cu, how long it stays, s, and `uWeave` of `wake.frag.glsl`. */
  wake: { wide: number; life: number; weave: readonly [number, number, number, number] };
}

export const STYLES = {
  silk: {
    ...{
      name: 'Silk',
      plume: 0,
      hot: '#e9f2ff',
      near: '#2f7dff',
      far: '#8a2bff',
      power: [1.5, 1.5],
    },
    ...{ wide: 1.5, long: [7, 24, 18], crackle: [1, 1, 0.8, 0.8, 1.3] },
    wake: { wide: 1.9, life: 3, weave: [0.95, 0.032, 0, 1.6] },
  },
  saber: {
    ...{
      name: 'Saber',
      plume: 1,
      hot: '#f2f8ff',
      near: '#1f6bff',
      far: '#3a50ff',
      power: [1.7, 1.5],
    },
    ...{ wide: 1.9, long: [3.4, 17, 16], crackle: [1.5, 1.4, 0.5, 1.6, 0] },
    wake: { wide: 0.8, life: 2.2, weave: [0.22, 0.07, 0, 0] },
  },
  ripples: {
    ...{
      name: 'Ripples',
      plume: 2,
      hot: '#f3fbff',
      near: '#25b4ff',
      far: '#7a5cff',
      power: [1.3, 1.4],
    },
    ...{ wide: 4.2, long: [9, 25, 14], crackle: [0.8, 0.9, 0.4, 0.4, 0.35] },
    wake: { wide: 1.6, life: 2.8, weave: [0.6, 0.035, 0.9, 0.8] },
  },
  storm: {
    ...{
      name: 'Storm',
      plume: 3,
      hot: '#f0ecff',
      near: '#6a5bff',
      far: '#b02cff',
      power: [1.5, 1.3],
    },
    ...{ wide: 2.3, long: [6, 21, 18], crackle: [1.9, 1.7, 2.4, 1.5, 0.4] },
    wake: { wide: 1.8, life: 2.4, weave: [1.05, 0.03, 0, 2.6] },
  },
  aurora: {
    ...{
      name: 'Aurora',
      plume: 4,
      hot: '#effffa',
      near: '#19e0c0',
      far: '#c43cff',
      power: [1.1, 1.3],
    },
    ...{ wide: 3, long: [8, 26, 16], crackle: [0.8, 0.8, 0.5, 0.7, 0.3] },
    wake: { wide: 2.2, life: 3.4, weave: [0.95, 0.07, 0, 1.2] },
  },
} as const satisfies Record<string, EngineStyle>;

export type StyleId = keyof typeof STYLES;
export const STYLE_IDS = Object.keys(STYLES) as StyleId[];
export const FIRST_STYLE: StyleId = 'silk';
