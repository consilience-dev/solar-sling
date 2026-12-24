/** One moment of a crossing, on the ship's own clock. The crossing's sums give it, and the view adds nothing to it. */
export interface CrossingMoment {
  /** Seconds since the drive lit. Below 0 the ship still coasts to the gate, above `total` it has arrived. */
  seconds: number;
  /** Seconds aboard for the whole crossing, for one burn, and for the coast. */
  total: number;
  burn: number;
  coast: number;
  /** Base-2 logarithm of the Doppler factor dead ahead. */
  level: number;
  /** Light-years to go, exact down to the last kilometres. */
  leftLy: number;
}

const TUNING = {
  /** Turning end for end, s. */
  flip: 1,
  /** The drive comes up and dies away this fast, s. */
  light: 0.12,
  dark: 0.22,
};

const clamp = (x: number) => Math.min(1, Math.max(0, x));
/** 0 to 1 with a soft start and a soft end, and how fast it goes. */
export const ease = (x: number) => x * x * x * (x * (6 * x - 15) + 10);
export const easeRate = (x: number) => 30 * x * x * (1 - x) * (1 - x);

export interface Flip {
  /** How far the ship has turned, rad: 0 nose first, pi tail first. */
  angle: number;
  /** rad/s. */
  rate: number;
}

/** The turn end for end, in the middle of the crossing, on the wheels inside the hull. */
export function flipAt({ seconds, total }: CrossingMoment): Flip {
  const x = clamp((seconds - total / 2) / TUNING.flip + 0.5);
  return { angle: Math.PI * ease(x), rate: (Math.PI * easeRate(x)) / TUNING.flip };
}

/**
 * How strongly the main drive burns, 0 to 1. It is dark in the coast. A crossing with less coast than the flip needs
 * goes dark for the flip all the same, because no ship can burn sideways and stay on its line.
 */
export function driveAt({ seconds, total, burn }: CrossingMoment): number {
  const { flip, light, dark } = TUNING;
  const off = Math.min(burn, (total - flip) / 2);
  const on = Math.max(total - burn, (total + flip) / 2);
  const lit = (from: number, to: number) =>
    clamp((seconds - from) / light) * (1 - clamp((seconds - to) / dark));
  return Math.max(lit(0, off), lit(on, total));
}
