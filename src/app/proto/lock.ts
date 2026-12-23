/** Which ring the camera is locked on, as Rocket League's ball cam is on the ball, and what Y does. */

import type { momentum } from '@/sim';

const TUNING = {
  /** Below this speed the ship's motion says little, so the nose stands for it, cu/s. */
  still: 30,
  /** A ring counts as ahead within this angle of the motion, as a cosine: 70 degrees. */
  ahead: 0.342,
  /** A ring left behind closer than this was missed, and not just far away, cu. */
  missed: 400,
  /** And only when it is well behind: 120 degrees. Just before a ring's edge its middle lies far to the side. */
  passed: -0.5,
};

/** The lock on the destination gate, beside the indexes of the rings. */
export const GATE = -1;

type Flight = Pick<
  momentum.FlightState,
  'x' | 'y' | 'z' | 'vx' | 'vy' | 'vz' | 'nose' | 'gateTaken'
>;
type Course = Pick<momentum.FlightLeg, 'gates' | 'destination'>;

export class RingLock {
  index = GATE;
  /** Free camera: it looks where the ship is moving and not at the ring. */
  isFree = false;
  /** Rings taken after the ship had left them behind. */
  goneBackFor = 0;
  private readonly missed = new Set<number>();

  constructor(private course: Course) {
    this.reset(course);
  }

  /** A new flight. The choice of camera stays with the player. */
  reset(course: Course): void {
    this.course = course;
    this.index = course.gates.length > 0 ? 0 : GATE;
    this.goneBackFor = 0;
    this.missed.clear();
  }

  /** After each tick: moves on from a ring that was taken, and stays on one that was missed. */
  follow(s: Readonly<Flight>): void {
    this.course.gates.forEach((_, i) => {
      if (s.gateTaken[i]) {
        if (this.missed.delete(i)) this.goneBackFor += 1;
        return;
      }
      const { cos, distance } = this.toward(s, i);
      if (cos < TUNING.passed && distance < TUNING.missed) this.missed.add(i);
    });
    if (this.index === GATE || !s.gateTaken[this.index]) return;
    const next = this.course.gates.findIndex((_, i) => i > this.index && !s.gateTaken[i]);
    this.index = next < 0 ? GATE : next;
  }

  /**
   * Y. From the free camera it locks the ring ahead. With the locked ring behind, it locks the one ahead
   * instead. With the locked ring ahead, it frees the camera. `isToggle` is the plain rule: every press
   * changes the camera, and coming back to the ring always picks a new one.
   */
  press(s: Readonly<Flight>, isToggle = false): void {
    const isBehind = this.toward(s, this.index).cos < 0;
    this.isFree = !this.isFree && (isToggle || !isBehind);
    if (!this.isFree) this.index = this.pick(s);
  }

  /** The nearest untaken ring ahead, the gate counting as one, or the nearest of all if none is ahead. */
  private pick(s: Readonly<Flight>): number {
    let best = GATE;
    let least = Number.POSITIVE_INFINITY;
    let bestIsAhead = false;
    for (let i = GATE; i < this.course.gates.length; i++) {
      if (i !== GATE && s.gateTaken[i]) continue;
      const { cos, distance } = this.toward(s, i);
      const isAhead = cos >= TUNING.ahead;
      if (bestIsAhead && !isAhead) continue;
      if (isAhead === bestIsAhead && distance >= least) continue;
      best = i;
      least = distance;
      bestIsAhead = isAhead;
    }
    return best;
  }

  /** How far a ring is, and the cosine of the angle between the way to it and the ship's motion. */
  private toward(s: Readonly<Flight>, index: number): { cos: number; distance: number } {
    const ring = index === GATE ? this.course.destination : this.course.gates[index]!;
    const to = [ring.x - s.x, ring.y - s.y, ring.z - s.z] as const;
    const distance = Math.hypot(...to);
    const speed = Math.hypot(s.vx, s.vy, s.vz);
    const way = speed < TUNING.still ? s.nose : ([s.vx, s.vy, s.vz] as const);
    const size = distance * Math.hypot(...way);
    const cos = size > 0 ? (to[0] * way[0] + to[1] * way[1] + to[2] * way[2]) / size : 1;
    return { cos, distance };
  }
}
