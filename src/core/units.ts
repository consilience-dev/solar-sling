/** Conversions between the frames, clocks and display units defined in contracts/units.ts. */
import type { Vec2 } from '@/contracts/math';
import { atan2, cos, sin, sinh, tanh } from './dmath';

/** Unit vector for a bearing: 0 is coreward (+y), positive turns toward +x. */
export function bearingToVec(bearing: number, out: Vec2): Vec2 {
  out.x = sin(bearing);
  out.y = cos(bearing);
  return out;
}

/** Bearing of a direction of any length, in (-PI, PI]. */
export const vecToBearing = (x: number, y: number): number => atan2(x, y);

/** Proper time aboard for a leg of `legLy` light-years at rapidity `w`. Infinite at w = 0. */
export const shipYears = (legLy: number, w: number): number => legLy / sinh(w);

/** Galaxy-frame time for the same leg. Never less than `legLy`. */
export const galaxyYears = (legLy: number, w: number): number => legLy / tanh(w);

const MIN_DECIMALS = 4;
const MAX_DECIMALS = 12;

/** `0.9950 c`. Decimals are added only when rounding would claim the ship reached light speed. */
export function formatBeta(beta: number): string {
  for (let decimals = MIN_DECIMALS; decimals <= MAX_DECIMALS; decimals++) {
    const text = beta.toFixed(decimals);
    if (Number(text) < 1) return `${text} c`;
  }
  return `0.${'9'.repeat(MAX_DECIMALS)} c`;
}
