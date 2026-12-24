import { Vector3 } from 'three';
import type { momentum } from '@/sim';
import type { FlightPose } from './pose';
import { DESTINATION, isLight, isShut, middleAt, ringAt } from './rings';

const TUNING = {
  /** The camera looks at nothing farther than this off the course, and comes back to it inside the second, rad. */
  most: (60 * Math.PI) / 180,
  again: (50 * Math.PI) / 180,
  /** It goes over to what is nearer to the course by so much, rad. */
  nearer: (10 * Math.PI) / 180,
  /** A slower ship has no course to speak of, and its nose counts, cu/s. */
  still: 30,
  /** Along the course it looks so far ahead, cu. */
  ahead: 5000,
};

/** The course itself, where neither the star nor the gate is near it. */
const COURSE = null;

/**
 * What the ring camera looks at. That is the locked ring. In a system whose gate is still shut there are two things to
 * fly by, the star and the gate, and it is the one nearer to the ship's course: a pilot has to see where the ship goes.
 */
export class Sight {
  private at: number | null = COURSE;
  private isChoosing = false;
  private readonly way = new Vector3();
  private readonly to = new Vector3();

  reset(): void {
    this.isChoosing = false;
  }

  /** Fills `out` with the place to look at, in world axes. Returns which ring that is, or null for the course. */
  update(
    leg: momentum.FlightLeg,
    s: momentum.FlightState,
    pose: Pick<FlightPose, 't' | 'position' | 'velocity' | 'nose'>,
    lock: number,
    out: Vector3,
  ): number | null {
    const star = leg.gates.findIndex((ring, i) => isLight(ring) && !s.gateTaken[i]);
    if (star < 0 || !isShut(leg, s)) {
      this.isChoosing = false;
      middleAt(leg, ringAt(leg, lock), pose.t, out);
      return lock;
    }
    const { way, to } = this;
    way.copy(pose.velocity.length() < TUNING.still ? pose.nose : pose.velocity).normalize();
    const off = (ring: number): number =>
      middleAt(leg, ringAt(leg, ring), pose.t, to).sub(pose.position).angleTo(way);
    const [toStar, toGate] = [off(star), off(DESTINATION)];
    const last = this.isChoosing ? this.at : COURSE;
    // What it looks at now has the better of a near thing.
    const lead = last === star ? -TUNING.nearer : last === DESTINATION ? TUNING.nearer : 0;
    const best = toStar + lead <= toGate ? star : DESTINATION;
    const least = best === star ? toStar : toGate;
    const isNew = this.isChoosing && last === COURSE;
    this.at = least < (isNew ? TUNING.again : TUNING.most) ? best : COURSE;
    this.isChoosing = true;
    if (this.at === COURSE) out.copy(pose.position).addScaledVector(way, TUNING.ahead);
    else middleAt(leg, ringAt(leg, this.at), pose.t, out);
    return this.at;
  }
}
