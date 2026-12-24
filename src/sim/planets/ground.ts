import { clamp, cos, sin, smoothstep } from '@/core/dmath';
import { derive, makeRng } from '@/core/prng';
import {
  Ground,
  type GroundSpec,
  type PaintSpec,
  type Tone,
  type WorldGround,
} from '../ground/index';
import type { PlanetBody, World } from './types';

/** The ground of a world, from what the world is. */

const TUNING = {
  /** Rock can carry mountains this high where things weigh as much as on the Earth, m. Half the pull, twice the height. */
  mountains: 7000,
  highest: 21_000,
  /** The height between a planet's basins and its highlands on the Earth, m, and the most of it. */
  lands: 4200,
  most: 9000,
  /** Craters of a ground that nothing ever wore down. */
  craters: 0.55,
  /** How many places are asked for the level of the sea, how far apart the points are, m, and how deep the last hill is
   * under a sea that covers all, m. */
  sea: { places: 700, cell: 60_000, drowned: 1200 },
};
const GOLDEN = 2.399963;

const mix = (a: Tone, b: Tone, t: number): Tone => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const times = (a: Tone, k: number): Tone => [a[0] * k, a[1] * k, a[2] * k];

/** Light that rocks give back: dark lava, grey rock, pale rock, and iron rust. */
const ROCKS = {
  lava: [0.075, 0.07, 0.068],
  grey: [0.15, 0.143, 0.132],
  pale: [0.3, 0.27, 0.225],
  rust: [0.34, 0.185, 0.1],
  ice: [0.52, 0.54, 0.55],
  // Salt and sulphur that the rays of a giant's magnet have browned.
  stain: [0.3, 0.17, 0.095],
} as const satisfies Record<string, Tone>;

export function groundOf(world: World, body: PlanetBody): Omit<WorldGround, 'files'> {
  const { kind, seed, radius, pull, air } = world;
  const rng = makeRng(derive(seed, 'ground'));
  const weigh = 9.81 / pull;
  const isIce = kind === 'icy';
  const kneaded = body.kneaded ?? 0;
  // Air, water and heat from the inside all wear craters away.
  const worn = Math.max(
    smoothstep(0.004, 0.5, air?.bar ?? 0),
    world.sea > 0 ? 1 : 0,
    kneaded,
    kind === 'lava' ? 0.9 : 0,
  );
  const wide = clamp(radius * rng.range(0.55, 0.9), 2e4, 6e6);
  const rough = isIce ? 0.12 + 0.2 * (1 - kneaded) : 1;
  const high = Math.min(TUNING.most, radius * 0.004, TUNING.lands * Math.sqrt(weigh)) * rough;
  const tall = Math.min(TUNING.highest, radius * 0.004, TUNING.mountains * weigh);
  const lives = kind === 'temperate' || kind === 'ocean' || kind === 'cloudy' || kind === 'desert';
  const spec: Omit<GroundSpec, 'maps'> = {
    ...{ radius, seed: seed & 0xffff },
    lands: { wide, high, crags: isIce ? 0.5 : rng.range(0.15, 0.4) },
    ...(lives && {
      ranges: { wide: 80_000, high: tall, share: rng.range(0.3, 0.6), isOnLand: true },
    }),
    ...(isIce && {
      cracks: { wide: 0.14 * radius, high: 320 * kneaded + 60, share: 0.35 + 0.65 * kneaded },
    }),
    plains: isIce ? 0.012 : 0.007,
    slopes: isIce ? 0.04 : 0.085,
    craters: TUNING.craters * (1 - 0.93 * worn),
    gullies: lives ? 1 : 0,
    layers: lives ? rng.range(0.2, 0.7) : 0,
  };
  const paint = paintOf(world, kneaded);
  if (world.sea <= 0 && !air) return { ...spec, paint };
  // The radius of a planet goes to its sea, and without one to its middle height. So does the pressure of its air.
  const sunk = seaLevel({ ...spec, maps: [] }, world.sea > 0 ? world.sea : 0.5);
  return { ...spec, sunk, ...(world.sea > 0 && { sea: 0 }), paint };
}

/** The height that has this share of a ground below it, m: found by asking the ground all over the ball. */
export function seaLevel(spec: GroundSpec, share: number): number {
  const { places, cell, drowned } = TUNING.sea;
  const ground = new Ground(spec);
  const heights = new Float64Array(places);
  for (let i = 0; i < places; i++) {
    const y = 1 - (2 * i + 1) / places;
    const flat = Math.sqrt(1 - y * y);
    heights[i] = ground.height(flat * cos(i * GOLDEN), y, flat * sin(i * GOLDEN), cell);
  }
  heights.sort();
  if (share >= 1) return heights[places - 1]! + drowned;
  return heights[Math.floor(share * (places - 1))]!;
}

function paintOf(world: World, kneaded: number): PaintSpec {
  const { kind, seed, kelvin, air } = world;
  const rng = makeRng(derive(seed, 'paint'));
  const light = rng.range(0.8, 1.2);
  if (kind === 'icy') {
    const ice = times(ROCKS.ice, rng.range(0.85, 1.05));
    return {
      ...{ dust: ice, sand: mix(ice, ROCKS.stain, 0.2 + 0.4 * kneaded), scree: times(ice, 0.85) },
      ...{ rock: times(ice, 0.9), rock2: mix(ice, ROCKS.grey, 0.4), lands: 0.8 },
      stain: mix(ROCKS.stain, ROCKS.grey, 0.7 * (1 - kneaded)),
    };
  }
  // Air with a little oxygen or water in it rusts the iron in the dust.
  const soil: Tone = [0.2, 0.15, 0.095];
  const meadow: Tone = [0.105, 0.115, 0.045];
  const rust = air && kind !== 'cloudy' ? rng.range(0.15, 1) : 0;
  const rock = mix(ROCKS.grey, rng.chance(0.4) ? ROCKS.pale : ROCKS.lava, rng.range(0, 0.7));
  const dry = mix(times(ROCKS.pale, 0.9), ROCKS.rust, rust);
  // Where plants grow the ground is their own dead leaves, and grass where no trees stand.
  const dust = world.hasLife ? mix(mix(dry, soil, 0.6), meadow, rng.range(0.6, 0.95)) : dry;
  const isBare = kind === 'bare' || kind === 'lava';
  return {
    dust: times(isBare ? mix(rock, ROCKS.pale, 0.12) : dust, light),
    sand: times(
      world.hasLife
        ? mix(mix(dry, soil, 0.75), meadow, 0.3)
        : mix(ROCKS.lava, dust, isBare ? 0 : 0.3),
      light,
    ),
    scree: times(mix(rock, dust, 0.4), light),
    rock: times(rock, light),
    rock2: times(mix(rock, ROCKS.lava, 0.6), light),
    lands: 0.9,
    ...(world.ice > 0 && { ice: iceOf(world) }),
    ...(world.sea > 0 && { water: { tone: [0.004, 0.018, 0.027] as const, dims: 0.3 } }),
    ...(world.hasLife && {
      forest: {
        ...{ share: rng.range(0.5, 0.7), isPolar: !world.isLocked, above: 3 },
        // Trees stop some way up, where the air is too cold: 6.5 K for each km.
        low: Math.max(300, (kelvin - 283) * 120),
        high: Math.max(1200, (kelvin - 268) * 150),
        slopes: [0.4, 0.75],
        warm: world.isLocked ? [0.25, 0.5] : [0.3, 0.55],
        roof: leafOf(world),
        ...{ tall: clamp(17 * Math.sqrt(9.81 / world.pull), 8, 40), glades: [] },
      },
    }),
  };
}

/** Where ice lies: by the way to the star on a locked world, and by the way to the pole on one that turns. */
function iceOf(world: World): PaintSpec['ice'] {
  const tone: Tone = [0.76, 0.8, 0.83];
  if (world.isLocked) return { tone, from: 0.3, full: 0.12 };
  const edge = 1 - Math.min(0.95, world.ice);
  return { tone, from: edge - 0.06, full: edge + 0.05, isPolar: true };
}

/** A guess: under a small red star leaves would keep nearly all the light, and look almost black. */
function leafOf(world: World): Tone {
  const rng = makeRng(derive(world.seed, 'leaf'));
  const green: Tone = [0.028, 0.05, 0.016];
  return world.isLocked
    ? [0.03, 0.036, 0.019]
    : mix(green, [0.05, 0.046, 0.018], rng.range(0, 0.6));
}
