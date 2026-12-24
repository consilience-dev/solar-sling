import type { momentum } from '@/sim';
import { isLight } from './rings';

const TUNING = {
  /** Gas this fast is a stream that carries a ship off, and not the whirlpool that holds one at the star, cu/s. */
  stream: 250,
  /** A ship that only brushed the stream still has its speed from it, for so long, s. */
  after: 3,
  /** The view turns to the course once the ship leaves the star faster than the first, and back below the second, cu/s. */
  from: 300,
  to: 200,
};

type Ship = Pick<momentum.FlightState, 'x' | 'y' | 'z' | 'vx' | 'vy' | 'vz' | 'gas'>;

/**
 * Whether a stream has carried the ship off from the star that it charges at. The star is then no place to look at, and
 * neither is a gate somewhere else: the pilot has to see where the ship goes.
 */
export class CarriedOff {
  is = false;
  private sinceStream = Number.POSITIVE_INFINITY;

  reset(): void {
    this.is = false;
    this.sinceStream = Number.POSITIVE_INFINITY;
  }

  update(leg: Pick<momentum.FlightLeg, 'gates'>, s: Readonly<Ship>, dt: number): boolean {
    const star = leg.gates.find(isLight);
    if (!star) {
      this.reset();
      return false;
    }
    this.sinceStream = Math.hypot(...s.gas) > TUNING.stream ? 0 : this.sinceStream + dt;
    const [ax, ay, az] = [s.x - star.x, s.y - star.y, s.z - star.z];
    const leaves = (s.vx * ax + s.vy * ay + s.vz * az) / (Math.hypot(ax, ay, az) || 1);
    this.is = this.is
      ? leaves > TUNING.to
      : leaves > TUNING.from && this.sinceStream <= TUNING.after;
    return this.is;
  }
}
