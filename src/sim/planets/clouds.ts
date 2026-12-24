import { clamp, smoothstep } from '@/core/dmath';
import { derive, makeRng } from '@/core/prng';
import type { Deck, World } from './types';

/** The clouds of a world, from what the world is: how high they lie, how thick they are and where they gather. */

const TUNING = {
  /** Over the ground of the Earth clouds begin about here and the tallest end there, km, in air that thins over 8.4 km. */
  weather: { base: 1.1, top: 10.5, height: 8.4 },
  /** Light lost on each km of the thickest cloud. A real one takes 20 to 100, and a ship in it would see nothing at all. */
  thick: { weather: 14, gas: 1 },
  /** Shares of the sky that clouds cover, for a world with little open water and for one that has nothing else. */
  cover: [0.42, 0.66] as const,
  /** How far a deck of deep gas reaches up over its base, as a share of the height over which the gas thins to a third. */
  rises: { ammonia: 0.5, sulfide: 0.55, water: 0.85, salt: 0.5, silicate: 0.5 },
  /** Of each deck, the share of the sky under it that it covers. */
  covers: { ammonia: 0.74, sulfide: 0.86, water: 0.55, salt: 0.8, silicate: 0.9 },
};

export interface CloudLayer {
  /** What it is made of. */
  of: Deck['of'];
  /** Of its base and its tallest tops over the radius, km. */
  base: number;
  top: number;
  /** Light that it takes on each km where it is thickest, and the share of the sky that it covers. */
  thick: number;
  cover: number;
}

export interface Clouds {
  /** Belts and zones that the turning of a giant draws out, or the weather over a ground. */
  kind: 'bands' | 'weather';
  /** From the top one down. */
  layers: readonly CloudLayer[];
  /** Wide spots of a giant that turn against the wind: how many, and whether one of them is as great as Jupiter's. */
  spots: number;
  hasGreatSpot: boolean;
  /** Belts from pole to pole. */
  belts: number;
  /** A world that shows its star one side has its clouds under the star, where the air rises. */
  isLocked: boolean;
}

/** The clouds that these numbers make, or null where the sky is clear. */
export function cloudsOf(world: World): Clouds | null {
  const rng = makeRng(derive(world.seed, 'clouds'));
  if (world.gas) {
    const { decks } = world.gas;
    if (decks.length === 0) return null;
    const height = (world.air?.height ?? 27_000) / 1000;
    const layers = decks.slice(0, 3).map(
      (deck): CloudLayer => ({
        ...{ of: deck.of, base: -deck.depth },
        top: -deck.depth + TUNING.rises[deck.of] * height,
        thick: (TUNING.thick.gas * 27) / height,
        cover: TUNING.covers[deck.of],
      }),
    );
    // The faster it turns and the wider it is, the more belts fit. Nobody can see how fast these turn.
    const belts = Math.round(clamp(7 * Math.sqrt(world.radius / 7e7), 3, 9) + rng.range(-1, 1));
    const spots = world.kind === 'hotGiant' ? 0 : rng.int(4, 11);
    return {
      ...{ kind: 'bands', layers, belts, spots, isLocked: world.isLocked },
      hasGreatSpot: world.kind === 'giant' && rng.chance(0.5),
    };
  }
  if (world.sea <= 0 || !world.air) return null;
  const { base, top, height } = TUNING.weather;
  const k = world.air.height / 1000 / height;
  const wet = smoothstep(0.1, 1, world.sea);
  return {
    kind: 'weather',
    layers: [
      {
        ...{ of: 'water', base: base * k, top: top * k },
        thick: (TUNING.thick.weather / k) * Math.min(1, world.air.bar + 0.3),
        cover: TUNING.cover[0] + (TUNING.cover[1] - TUNING.cover[0]) * wet,
      },
    ],
    ...{ spots: 0, hasGreatSpot: false, belts: 0, isLocked: world.isLocked },
  };
}
