import { clamp, exp, log } from '@/core/dmath';

/**
 * The one rule of speed, from a hover over the ground to the way between two stars.
 *
 * On the screen the ship always flies at the same speeds. What changes is how big things are, and that follows from how
 * far away the nearest ground is: twice as far from it, the engines are geared twice as high. So the way from one size
 * of world to the next is a curve and never a step. Beyond about a light-second it is no liberty any more: a ship that
 * pushes evenly near light speed covers a distance that grows by the same share in every second of its own clock.
 */
export const LAW_TUNING = {
  /** Top speed at the ground, m/s. Slow enough there that the pull of a planet is felt in every push. */
  ground: 110,
  /**
   * Top speed for each metre of height, 1/s: up to these heights, m, and even steps between them. The plan's ruling Z21
   * asks for 0.4 of the height each second, up to light speed at 750,000 km.
   */
  rates: [
    [1e3, 0.4],
    // Here the ship reaches light speed. Beyond, the main drive's push counts, and it grows with the emptiness.
    [7.5e8, 0.4],
    [2e10, 1.5],
    [1e12, 2.4],
    [1e14, 3],
  ] as readonly (readonly [height: number, rate: number])[],
  /** The ship's own top speed in the numbers that its engines are tuned in, cu/s. */
  topSpeed: 600,
};

export const LIGHT_SPEED = 299_792_458;
export const LIGHT_YEAR = 9.4607304725808e15;
export const AU = 1.495978707e11;

/** Top speed for each metre of height, 1/s. */
export function rateAt(height: number): number {
  const { rates } = LAW_TUNING;
  const h = Math.max(height, rates[0]![0]);
  const i = rates.findIndex(([from]) => from > h);
  if (i < 0) return rates.at(-1)![1];
  const [h0, a] = rates[i - 1]!;
  const [h1, b] = rates[i]!;
  return a * exp((log(b / a) * log(h / h0)) / log(h1 / h0));
}

/** The most speed that the engines give at this height, in metres per second of the ship's clock. */
export const topSpeedAt = (height: number): number =>
  LAW_TUNING.ground + rateAt(height) * clamp(height, 0, Number.MAX_VALUE);

/** Metres a second for each cu a second of the ship's own tuning. */
export const gearAt = (height: number): number => topSpeedAt(height) / LAW_TUNING.topSpeed;

/**
 * Speeds here are metres of the galaxy for each second aboard, so they have no limit. This is the share of light speed.
 */
export const shareOfLight = (speed: number): number => {
  const u = speed / LIGHT_SPEED;
  return u / Math.sqrt(1 + u * u);
};
/** Seconds that pass in the galaxy for each second aboard. */
export const outsideSeconds = (speed: number): number => {
  const u = speed / LIGHT_SPEED;
  return Math.sqrt(1 + u * u);
};
/** The level: how often the light from ahead has doubled its frequency. */
export const levelOf = (speed: number): number => {
  const u = speed / LIGHT_SPEED;
  return log(u + Math.sqrt(1 + u * u)) / Math.LN2;
};
