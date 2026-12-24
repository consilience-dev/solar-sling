import { acos, clamp, PI } from '@/core/dmath';
import { type Dir, isBelly, landingAt, STEP_SECONDS } from '../flight/index';
import { copyOf, handsOff } from './predict';
import { flyMap, groundUnder } from './step';
import type { Visitor } from './types';

/** What a ship is about to do on a surface. `aside`: its belly is not toward it, so there is no field between them. */
export interface Landing {
  kind: 'glide' | 'bounce' | 'hit' | 'aside';
  surface: number;
  /** Until its field meets the surface. 0 once it has. */
  seconds: number;
  /** The speed straight onto the surface at that moment, cu/s. It decides between the first three. */
  closing: number;
  /** Degrees from the belly to the surface. */
  off: number;
  /** Straight out of the surface where they meet, to the side that the ship is on. */
  normal: Dir;
}

const KINDS = { glide: 'glide', bounce: 'bounce', through: 'hit' } as const;

/**
 * The next surface that the ship comes to within so many seconds with hands off, and what will happen there if it stays
 * turned as it is then. Null when it comes to none. It is flown ahead by the rules themselves, step by step.
 */
export function landingAhead(s: Readonly<Visitor>, seconds = 2): Landing | null {
  const { surfaces } = s.leg;
  if (!surfaces?.length) return null;
  const ahead = copyOf(s);
  const hands = handsOff(s);
  let isOver = false;
  const steps = Math.round(seconds / STEP_SECONDS);
  for (let i = 0; i <= steps && !isOver; i++) {
    const ground = groundUnder(ahead, surfaces);
    if (ground) {
      const { surface, normal: n } = ground;
      const seen = (a: Readonly<Dir>) => a[0] * n[0] + a[1] * n[1] + a[2] * n[2];
      const isDown = ahead.landing !== 'none' && ahead.landed === surface;
      const closing = isDown ? ahead.landedAt : -seen([ahead.vx, ahead.vy, ahead.vz]);
      const landing = isDown ? ahead.landing : landingAt(closing, s.tuning);
      if (landing !== 'none') {
        return {
          kind: isBelly(ahead, ground) ? KINDS[landing] : 'aside',
          surface,
          seconds: i * STEP_SECONDS,
          closing: Math.max(0, closing),
          off: (acos(clamp(seen(ahead.up), -1, 1)) * 180) / PI,
          normal: [...n],
        };
      }
    }
    flyMap(ahead, hands, ({ type }) => {
      if (type === 'crash') isOver = true;
    });
  }
  return null;
}
