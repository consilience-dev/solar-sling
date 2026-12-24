import { voyage } from '@/sim';

/** Numbers as the display shows them. Each size of world has the unit that a person would use there. */

const three = (x: number): string =>
  x >= 100 ? Math.round(x).toLocaleString('en-US') : x >= 10 ? x.toFixed(1) : x.toFixed(2);

export function lengthWords(metres: number): string {
  const m = Math.max(0, metres);
  if (m < 1000) return `${Math.round(m)} m`;
  if (m < 1e9) return `${three(m / 1000)} km`;
  if (m < 1e11) return `${three(m / 1e9)} million km`;
  if (m < 1e15) return `${three(m / voyage.AU)} au`;
  return `${three(m / voyage.LIGHT_YEAR)} light-years`;
}

/** Metres a second near the ground, then kilometres, then the share of light speed. */
export function speedWords(speed: number): string {
  if (speed < 1000) return `${Math.round(speed)} m/s`;
  if (speed < 0.01 * voyage.LIGHT_SPEED) return `${three(speed / 1000)} km/s`;
  const share = voyage.shareOfLight(speed);
  if (share < 0.99) return `${(100 * share).toFixed(share < 0.1 ? 1 : 0)}% of light speed`;
  // Closer than that, a share says little: what counts is how much slower the ship's clock goes.
  return `light speed, time ${three(voyage.outsideSeconds(speed))} times slower`;
}

export function timeWords(seconds: number): string {
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  if (seconds < 3600)
    return `${Math.floor(seconds / 60)} min ${String(Math.floor(seconds % 60)).padStart(2, '0')} s`;
  if (seconds < 172_800) return `${three(seconds / 3600)} hours`;
  if (seconds < 6.3e7) return `${three(seconds / 86_400)} days`;
  return `${three(seconds / 31_557_600)} years`;
}
