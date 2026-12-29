import { Vector3 } from 'three';
import type { Key, Take } from './script';

/**
 * The quiet evening before anything happens. Its pictures play long before the first one of the attack, so nothing of
 * that shows in them. Every event in them stands at a share of the picture's length, as the lengths follow the voices.
 */
const TUNING = {
  /** From the side of the ship, with its hundreds of windows, until it is small above the planet. */
  away: {
    from: { at: new Vector3(11, 1.2, -10), to: new Vector3(1, 0, -3) },
    until: { at: new Vector3(20, 14.5, -66), to: new Vector3(-1, -4, 0) },
    fov: 36,
    long: 6,
    /** Share of the time in which it starts, and in which it comes to rest. */
    soft: 0.18,
    keys: 36,
  },
  tower: { at: new Vector3(-3.63, 3.3, 2.3), to: new Vector3(-0.3, 3.47, 5.98), fov: 27, long: 4 },
  /** A still camera is held by a hand: how far it drifts across in a picture. */
  drift: 0.05,
} as const;
/** When they play, in seconds before the first picture of the attack. */
export const EVENING = { s1g: -60, s1h: -40 } as const;

/** How far a move has come at a share of its time: soft at both ends, and even between them. */
export function eased(u: number, soft: number): number {
  const top = 1 / (1 - soft);
  if (u < soft) return (top * u * u) / (2 * soft);
  if (u > 1 - soft) return 1 - (top * (1 - u) ** 2) / (2 * soft);
  return top * (u - soft / 2);
}
/** Away from the ship: farther by the same factor in every second, so that it looks even. */
function away(): Key[] {
  const { from, until, fov, long, soft, keys } = TUNING.away;
  const grows = until.at.distanceTo(until.to) / from.at.distanceTo(from.to);
  return Array.from({ length: keys + 1 }, (_, i): Key => {
    const k = (grows ** eased(i / keys, soft) - 1) / (grows - 1);
    return [
      (long * i) / keys,
      from.at.clone().lerp(until.at, k),
      from.to.clone().lerp(until.to, k),
      fov,
    ];
  });
}

export const OPENING: readonly Take[] = [
  { ...{ shot: '1g', from: EVENING.s1g, long: TUNING.away.long, shake: 0.02 }, keys: away() },
  {
    ...{ shot: '1h', from: EVENING.s1h, long: TUNING.tower.long, shake: 0.03 },
    keys: [0, 1].map((u): Key => {
      const { at, to, fov, long } = TUNING.tower;
      const x = (u - 0.5) * TUNING.drift;
      return [u * long, at.clone().add(new Vector3(x, 0, 0)), to, fov];
    }),
  },
];

/** How much of a quiet picture is over, 0 to 1. */
export function eveningShare(t: number, shot: '1g' | '1h'): number {
  const { from, long } = OPENING.find((k) => k.shot === shot)!;
  return Math.min(1, Math.max(0, (t - from) / long));
}
