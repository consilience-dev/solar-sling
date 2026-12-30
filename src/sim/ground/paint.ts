import { exp, smoothstep } from '@/core/dmath';
import type { ForestSpec } from './forest';
import { newSlope, noise } from './noise';

/** What the ground is made of, as the light it gives back: linear red, green and blue, 0 to 1. */
export type Tone = readonly [red: number, green: number, blue: number];

/** How to colour a planet: dust lies on what is flat, rock shows on what is steep, and its layers differ. */
export interface PaintSpec {
  /** The finest dust, and the darker sand that gathers in what lies low. */
  dust: Tone;
  sand: Tone;
  /** Two kinds of rock, one layer over another. */
  rock: Tone;
  rock2: Tone;
  /** Loose stones below the rock. */
  scree: Tone;
  /** How strongly whole lands differ from each other, for a planet without a picture of its colours. */
  lands?: number;
  /** Ice from this angle from the star on, as the cosine between the two, for a planet that always shows it one side. */
  ice?: {
    tone: Tone;
    from: number;
    full: number;
    /** On a planet that turns, ice lies round the poles: the two numbers are sines of the latitude. */
    isPolar?: boolean;
  };
  /** Snow on what is high: heights where it begins to lie and where it covers all but the steep, m. */
  snow?: { tone: Tone; from: number; full: number };
  /** What wells up through cracks in the ice. */
  stain?: Tone;
  /** Deep water, and how much of it takes the sight of the floor, 1/m. */
  water?: { tone: Tone; dims: number };
  /** Trees, on a planet that has any. */
  forest?: ForestSpec;
}

const TUNING = {
  /** Slopes, m to the m, on which dust gives way to loose stones, and those to bare rock. */
  bare: [0.24, 0.46] as const,
  steep: [0.5, 0.85] as const,
  /** Thickness of the layers of rock that differ in colour, m, thickest first, and how much each counts. */
  layers: [
    [430, 0.55],
    [117, 0.3],
    [31, 0.15],
  ] as const,
  /** Width of the patches of sand and dust, m, widest first, and how much each counts. */
  patches: [
    [61_000, 0.5],
    [7300, 0.4],
    [1100, 0.32],
    [170, 0.24],
    [31, 0.16],
  ] as const,
  /** The same for whole lands. */
  lands: [
    [2_300_000, 1.1],
    [610_000, 0.7],
    [170_000, 0.45],
  ] as const,
  /** A patch narrower than this many points is left out. */
  seen: [2, 4] as const,
};

const bit = newSlope();

export interface Lie {
  height: number;
  slope: number;
  /** -1 on a spur to 1 down in a gully. */
  gully: number;
  /** The cosine between the place and the star, seen from the planet's middle. */
  noon: number;
  /** How deep it lies under water, m, or less than 0. */
  depth?: number;
  /** What came up through cracks, 0 to 1. */
  crack?: number;
}

/** The colour of a place, in the unit direction `x, y, z` of a planet of that radius, into `out`. Returns how much ice lies there, 0 to 1. */
export function paint(
  spec: Readonly<PaintSpec>,
  { height, slope, gully, noon, depth = -1, crack = 0 }: Readonly<Lie>,
  x: number,
  y: number,
  z: number,
  radius: number,
  cell: number,
  out: [number, number, number],
): number {
  const { bare, steep, layers, patches, seen } = TUNING;
  let patch = 0;
  if (spec.lands)
    for (let i = 0; i < TUNING.lands.length; i++) {
      const [wide, much] = TUNING.lands[i]!;
      const k = radius / wide;
      noise(x * k, y * k, z * k, 7051 + i, bit);
      patch += bit.h * much * spec.lands;
    }
  for (let i = 0; i < patches.length; i++) {
    const [wide, much] = patches[i]!;
    const share = smoothstep(seen[0], seen[1], wide / cell);
    if (share <= 0) break;
    const k = radius / wide;
    noise(x * k, y * k, z * k, 7001 + i, bit);
    patch += bit.h * much * share;
  }
  // Which layer of rock this height cuts. The layers are not quite level.
  let layer = 0;
  for (let i = 0; i < layers.length; i++) {
    const [thick, much] = layers[i]!;
    const share = smoothstep(seen[0], seen[1], thick / (cell * Math.max(0.3, slope)));
    if (share <= 0) break;
    noise((height + 260 * patch) / thick, 0.5, 3.7 * i, 7101 + i, bit);
    layer += bit.h * much * share * 2.2;
  }
  const isRock = smoothstep(steep[0], steep[1], slope + 0.12 * layer);
  const isBare = smoothstep(bare[0], bare[1], slope + 0.1 * patch);
  const isSand = smoothstep(-0.05, 0.4, 0.75 * patch + 0.5 * gully * isBare);
  const second = smoothstep(-0.25, 0.25, layer);
  const isIce = spec.ice
    ? spec.ice.isPolar
      ? smoothstep(spec.ice.from, spec.ice.full, Math.abs(y) + 0.05 * patch)
      : smoothstep(spec.ice.from, spec.ice.full, noon + 0.1 * patch)
    : 0;
  // It slides off what is steep, and lies lower down where it finds a hollow.
  const isSnow = spec.snow
    ? smoothstep(spec.snow.from, spec.snow.full, height + 420 * patch + 350 * gully) *
      (1 - smoothstep(0.55, 1.05, slope)) *
      (depth > 0 ? 0 : 1)
    : 0;
  const light = 1 - 0.35 * Math.max(-1, Math.min(1, patch)) - 0.12 * Math.max(0, gully);
  // Wet sand is darker already at the edge.
  const deep = depth > 0 && spec.water ? 1 - 0.45 * exp(-depth * spec.water.dims) : 0;
  for (let k = 0; k < 3; k++) {
    const flat = spec.dust[k]! + (spec.sand[k]! - spec.dust[k]!) * isSand;
    const stone = spec.rock[k]! + (spec.rock2[k]! - spec.rock[k]!) * second;
    let c = flat + (spec.scree[k]! - flat) * isBare;
    c += (stone - c) * isRock;
    c *= light;
    if (crack > 0 && spec.stain) c += (spec.stain[k]! - c) * 0.8 * crack;
    if (deep > 0) c += (spec.water!.tone[k]! - c) * deep;
    if (isSnow > 0) c += (spec.snow!.tone[k]! - c) * isSnow;
    if (isIce > 0) c += (spec.ice!.tone[k]! * (1 - 0.5 * isRock) - c) * isIce;
    out[k] = Math.max(0, Math.min(1, c));
  }
  return isIce;
}
