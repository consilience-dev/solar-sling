import { derive, makeRng } from '@/core/prng';
import { planets } from '@/sim';
import type { AirLook, GroundLook } from './looks';

/** How a world looks whose numbers came from the rules: its air, its ground and its clouds. No planet is drawn by hand here. */

type Tone = readonly [number, number, number];

const TUNING = {
  /** Light that clean air scatters on each km for each kg/m³, red, green and blue. The Earth's air has 1.2. */
  gas: { of: [0.0048, 0.0112, 0.0275] as Tone, hydrogen: 0.2, carbonDioxide: 1.3 },
  /** Haze over a sea, and dust over a desert, taken out on each km at the ground. */
  haze: 0.003,
  dust: 0.012,
  /** The picture of air ends where so little of it is left, in the heights over which it thins to a third. */
  top: 8.5,
  /** Below this, kg/m³, there is no air to see. */
  least: 0.002,
  thick: 60,
  /** What light in deep gas goes through: haze on each km at 1 bar, and how fast it fails, both for Jupiter's 27 km. */
  deep: { haze: 0.0016, fails: 1.55 },
  /** How far the colours of one giant differ from the next at the same warmth. */
  shade: 0.14,
  /** Columns and rows of the map of how the land lifts clouds. */
  lift: [256, 128] as const,
  /** The widest shapes of clouds, km, on a planet like the Earth. */
  tile: 26,
};

/**
 * What the clouds of a giant look like by the warmth at 1 bar, K (after the classes of Sudarsky and others, 2000): cream
 * and brown ammonia, white water, no clouds and so a deep blue, dark salts, and last the grey of rock droplets.
 */
const GIANTS: readonly (readonly [kelvin: number, zone: Tone, belt: Tone, spot: Tone])[] = [
  [75, [0.5, 0.72, 0.8], [0.32, 0.56, 0.72], [0.75, 0.85, 0.9]],
  [120, [0.7, 0.59, 0.39], [0.52, 0.38, 0.2], [0.72, 0.52, 0.3]],
  [168, [0.7, 0.6, 0.45], [0.42, 0.2, 0.085], [0.52, 0.13, 0.05]],
  [205, [0.88, 0.85, 0.78], [0.6, 0.48, 0.36], [0.75, 0.5, 0.35]],
  [280, [0.9, 0.91, 0.92], [0.66, 0.7, 0.75], [0.8, 0.78, 0.74]],
  [420, [0.4, 0.52, 0.72], [0.2, 0.32, 0.55], [0.55, 0.62, 0.75]],
  [900, [0.26, 0.24, 0.26], [0.1, 0.09, 0.11], [0.32, 0.24, 0.2]],
  [1600, [0.4, 0.37, 0.33], [0.2, 0.17, 0.15], [0.5, 0.36, 0.24]],
];

export interface CloudLook {
  clouds: planets.Clouds;
  zone: Tone;
  belt: Tone;
  spot: Tone;
  under: Tone;
  /** Haze at 1 bar on each km, how fast it grows with depth, where light begins to fail, and over which depth, km. */
  gas: readonly [number, number, number, number];
  /** The lowest and highest place that has any, km. */
  shell: readonly [number, number];
  tile: number;
  seed: number;
  /** See `GroundLook`. */
  isFine?: boolean;
  isTall?: boolean;
  /** How much the land lifts the clouds, on a grid of so many columns and rows. */
  lift?: () => Float32Array;
  liftSize?: readonly [columns: number, rows: number];
}

const mix = (a: Tone, b: Tone, t: number): Tone => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

function tonesAt(kelvin: number) {
  const next = GIANTS.findIndex(([k]) => k > kelvin);
  if (next === 0) return GIANTS[0]!;
  if (next < 0) return GIANTS.at(-1)!;
  const [a, b] = [GIANTS[next - 1]!, GIANTS[next]!];
  const t = (kelvin - a[0]) / (b[0] - a[0]);
  return [kelvin, mix(a[1], b[1], t), mix(a[2], b[2], t), mix(a[3], b[3], t)] as const;
}

/** The air of a world as light goes through it. */
export function airLookOf(world: planets.World): AirLook | null {
  const { air, kind } = world;
  if (!air || air.density < TUNING.least) return null;
  const height = air.height / 1000;
  const { of, hydrogen, carbonDioxide } = TUNING.gas;
  const kin = air.of === 'hydrogen' ? hydrogen : air.of === 'carbonDioxide' ? carbonDioxide : 1;
  const much = Math.min(air.density, TUNING.thick) * kin;
  const isDry = kind === 'desert' || kind === 'cloudy';
  // Wind lifts dust in thin air too, but a sky never holds more than so much of it.
  const grains = world.gas ? 0 : isDry ? TUNING.dust * Math.min(1, air.bar * 40) : TUNING.haze;
  const [r, g, b] = isDry ? (world.ground?.paint.dust ?? [0.6, 0.5, 0.4]) : [1, 1, 1];
  const pale = (x: number) => (isDry ? 0.62 + 0.36 * Math.min(1, x / Math.max(r, g, b)) : 0.96);
  return {
    ...{ height, top: height * TUNING.top, gas: [of[0] * much, of[1] * much, of[2] * much] },
    dust: [grains, grains * 1.02, grains * 1.05],
    ...{ kept: [pale(r), pale(g), pale(b)], throws: [0.68, 0.69, 0.71] },
  };
}

export function groundLookOf(world: planets.World): GroundLook | null {
  if (!world.ground) return null;
  const { paint } = world.ground;
  const isIce = world.kind === 'icy';
  const mean = paint.dust[0] * 0.3 + paint.dust[1] * 0.5 + paint.dust[2] * 0.2;
  const clouded = world.sea > 0 ? 0.3 : isIce ? 0.64 : mean;
  return {
    air: airLookOf(world),
    grain: isIce ? [0.32, 0.3] : [0.5, 0.75],
    wall: isIce ? [0.5, 1, 0.3] : [0.35, 0.8, world.air ? 0.9 : 0.4],
    ...(paint.forest && { litter: mix(paint.forest.roof, paint.dust, 0.12) }),
    albedo: clouded,
  };
}

export function cloudLookOf(world: planets.World): CloudLook | null {
  const clouds = planets.cloudsOf(world);
  if (!clouds) return null;
  const { layers } = clouds;
  const height = (world.air?.height ?? 8000) / 1000;
  const low = Math.min(...layers.map((l) => l.base));
  const high = Math.max(...layers.map((l) => l.top));
  const white: Tone = [0.93, 0.935, 0.94];
  const wide = (TUNING.tile * world.radius) / 6.371e6;
  const seed = world.seed;
  if (!world.gas) {
    const gas = [0, height, 0, 1] as const;
    return {
      ...{ clouds, zone: white, belt: white, spot: white, under: white, gas },
      ...{ shell: [low, high + planets.MOST_LIFT], tile: wide, seed },
      lift: () => planets.liftOf(world, ...TUNING.lift),
      liftSize: TUNING.lift,
    };
  }
  const [, pale, dark, spot] = tonesAt(world.gas.kelvin);
  // Traces that nobody can work out give each its own shade.
  const rng = makeRng(derive(seed, 'shade'));
  const [warm, cool] = [rng.range(-1, 1) * TUNING.shade, rng.range(-1, 1) * TUNING.shade];
  const shade = (t: Tone, k: number): Tone => [t[0] * (1 + warm * k), t[1], t[2] * (1 - cool * k)];
  const [zone, belt] = [shade(pale, 1), shade(dark, 1.8)];
  return {
    ...{ clouds, zone, belt, spot, under: mix(belt, [0.5, 0.42, 0.34], 0.5) },
    gas: [
      (TUNING.deep.haze * 27) / height,
      height * 1.35,
      layers[0]!.base,
      height * TUNING.deep.fails,
    ],
    shell: [-world.gas.floats.depth - 4 * height, high],
    ...{ tile: wide * 0.4, seed },
  };
}

/** The share of light that a body with these clouds gives back, seen from far away. */
export const brightnessOf = ({ zone, belt }: CloudLook): number =>
  0.62 * (0.55 * (zone[0] + zone[1] + zone[2]) + 0.45 * (belt[0] + belt[1] + belt[2])) * (1 / 3);
