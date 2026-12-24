import type { CrossingMoment } from './moment';

/** A crossing for shots and tests only. The game's sums are the simulation's. */
const LY_M = 9.4607e15;
const C = 299_792_458;

export interface SampleCrossing {
  ly: number;
  /** Levels short of the full burn. */
  short: number;
  /** The drive's time, s: light speed over its push. */
  k?: number;
}

export function sampleCrossing({ ly, short, k = 1 / 3 }: SampleCrossing) {
  const length = (ly * LY_M) / (C * k);
  const top = Math.acosh(1 + length / 2) - short * Math.LN2;
  const burn = k * top;
  const coast = (k * (length - 2 * (Math.cosh(top) - 1))) / Math.sinh(top);
  const total = 2 * burn + coast;
  const done = (rapidity: number) => Math.cosh(rapidity) - 1;
  const at = (seconds: number): CrossingMoment => {
    const left = Math.min(total, Math.max(0, total - seconds));
    const gone = Math.min(total, Math.max(0, seconds));
    const rapidity = Math.min(top, gone / k, left / k);
    const near = done(Math.min(top, left / k)) + (Math.max(0, left - burn) / k) * Math.sinh(top);
    const leftLength = left < burn + coast ? near : length - done(gone / k);
    return {
      ...{ seconds, total, burn, coast, level: rapidity / Math.LN2 },
      leftLy: (leftLength * C * k) / LY_M,
    };
  };
  return { total, burn, coast, topLevel: top / Math.LN2, at };
}
