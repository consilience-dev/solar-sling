import type { PlanetVisual } from '@/contracts';
import type { Rng } from '@/contracts/core-api';

type PlanetClass = PlanetVisual['class'];
type Palette = PlanetVisual['palette'];

interface ClassPreset {
  /** Dark, mid, light. For terran worlds: sea, land, ice. For lava: crust, glow, hottest rock. */
  palettes: readonly Palette[];
  atmosphere: readonly [number, number];
  axisTilt: readonly [number, number];
  ringChance: number;
  cityChance: number;
}

export const PLANET_PRESETS: Readonly<Record<PlanetClass, ClassPreset>> = {
  rocky: {
    palettes: [
      ['#33203f', '#a0657a', '#ffd9b8'],
      ['#1f2547', '#6673a8', '#dfe3ff'],
      ['#3a1c2c', '#b0564a', '#ffc58f'],
      ['#17313d', '#5d8f92', '#e6f3cf'],
      ['#2c1f52', '#8360b8', '#f3cdf2'],
    ],
    atmosphere: [0.05, 0.25],
    axisTilt: [0.2, 0.9],
    ringChance: 0.05,
    cityChance: 0,
  },
  lava: {
    palettes: [
      ['#2a0f2b', '#ff4a1c', '#ffc04a'],
      ['#1d1433', '#ff3355', '#ffa45c'],
      ['#2b1218', '#ff7a12', '#ffe07a'],
      ['#1a1a3a', '#f0359a', '#ffb0a0'],
      ['#241022', '#e8401e', '#ff9a3a'],
    ],
    atmosphere: [0.3, 0.6],
    axisTilt: [0.2, 0.9],
    ringChance: 0.05,
    cityChance: 0,
  },
  desert: {
    palettes: [
      ['#6b2336', '#e2743c', '#ffd98c'],
      ['#5c2a4a', '#d9685c', '#ffcfa0'],
      ['#5a3218', '#d99a3a', '#fff0b0'],
      ['#4a2352', '#c9628a', '#ffd0b0'],
      ['#7a2a1e', '#f0903c', '#ffe6a0'],
    ],
    atmosphere: [0.3, 0.6],
    axisTilt: [0.4, 1.0],
    ringChance: 0.08,
    cityChance: 0.15,
  },
  ocean: {
    palettes: [
      ['#0a1f6b', '#1f7fd6', '#b8f4ff'],
      ['#0b2a5e', '#14a3b8', '#c8ffe6'],
      ['#1d1a70', '#4a6cf0', '#d0e0ff'],
      ['#083a52', '#16b39a', '#e8ffd0'],
      ['#2a1260', '#7a4ae0', '#ffd0f0'],
    ],
    atmosphere: [0.7, 1.0],
    axisTilt: [0.3, 0.9],
    ringChance: 0.06,
    cityChance: 0.2,
  },
  terran: {
    palettes: [
      ['#0c2f86', '#5a9a4a', '#eaf7ff'],
      ['#123a78', '#8fae3c', '#fff4dc'],
      ['#1a2478', '#c0567a', '#ffe8f0'],
      ['#0a4a70', '#e08a3c', '#fff0d8'],
      ['#241c7a', '#2fb0a0', '#e8f0ff'],
    ],
    atmosphere: [0.7, 1.0],
    axisTilt: [0.3, 0.7],
    ringChance: 0.06,
    cityChance: 0.6,
  },
  ice: {
    palettes: [
      ['#24489c', '#7cc4f0', '#f2fcff'],
      ['#3a3a9c', '#a4a8f4', '#fdf2ff'],
      ['#145a78', '#6cd8d8', '#f4fff6'],
      ['#6a2f7c', '#e0a0dc', '#fff4f4'],
      ['#7a3a4a', '#9ccdf0', '#ffffff'],
    ],
    atmosphere: [0.2, 0.5],
    axisTilt: [0.2, 0.9],
    ringChance: 0.12,
    cityChance: 0,
  },
  gasGiant: {
    palettes: [
      ['#7a1f38', '#f0702c', '#ffe39a'],
      ['#4a1a5c', '#d8508c', '#ffd0a8'],
      ['#5a2a1c', '#d0884c', '#fff0d0'],
      ['#1c2a6c', '#5a78e0', '#ffd8b8'],
      ['#0e4a5a', '#38b89c', '#fff2b0'],
      ['#6a1420', '#e8443c', '#ffc46a'],
    ],
    atmosphere: [0.45, 0.8],
    axisTilt: [0.7, 1.15],
    ringChance: 0.45,
    cityChance: 0,
  },
  iceGiant: {
    palettes: [
      ['#123c9c', '#3a9cec', '#c4f8ff'],
      ['#0c5a80', '#34c8cc', '#e0fff0'],
      ['#2c2a98', '#6a80f8', '#dcd8ff'],
      ['#4a2490', '#a070f0', '#ffd4f4'],
      ['#0a4470', '#4ab4d8', '#fff0d0'],
    ],
    atmosphere: [0.6, 0.95],
    axisTilt: [0.8, 1.35],
    ringChance: 0.35,
    cityChance: 0,
  },
};

const CLASS_NAMES = Object.keys(PLANET_PRESETS) as PlanetClass[];

const RINGS = {
  inner: [1.3, 1.55],
  width: [0.55, 1.0],
  tints: ['#ffd9a8', '#e8c8ff', '#b8e4ff', '#ffc0b0', '#f4ecd0'],
} as const;

/** An art-directed planet look for shots and demos. The system generators keep their own presets. */
export function randomPlanetVisual(rng: Rng, classHint?: PlanetClass): PlanetVisual {
  const name = classHint ?? rng.pick(CLASS_NAMES);
  const preset = PLANET_PRESETS[name];
  const palette = rng.pick(preset.palettes);
  const inner = rng.range(...RINGS.inner);
  return {
    type: 'planet',
    class: name,
    palette: [...palette],
    seed: rng.u32(),
    atmosphere: rng.range(...preset.atmosphere),
    rings: rng.chance(preset.ringChance)
      ? { inner, outer: inner + rng.range(...RINGS.width), tint: rng.pick(RINGS.tints) }
      : null,
    axisTilt: rng.range(...preset.axisTilt),
    cityLights: rng.chance(preset.cityChance),
  };
}
