import type { BeltRock, HazardSpec } from '@/contracts';
import { C_SU } from '@/contracts';
import { cos, sin } from '@/core/dmath';

export type Belt = Extract<HazardSpec, { kind: 'belt' }>;

const out = { x: 0, y: 0, vx: 0, vy: 0 };

/** Place of a belt rock relative to the belt's body, su, and its velocity in units of light speed. Reused. */
export function rockAt(belt: Belt, rock: BeltRock, t: number): typeof out {
  const ratio = belt.rRef / rock.r;
  const spin = belt.dir * belt.angVelRef * ratio * Math.sqrt(ratio);
  const angle = rock.angle0 + spin * t;
  const speed = (spin * rock.r) / C_SU;
  out.x = rock.r * cos(angle);
  out.y = rock.r * sin(angle);
  out.vx = -speed * sin(angle);
  out.vy = speed * cos(angle);
  return out;
}
