/** Which ring the camera is locked on, as Rocket League's ball cam is on the ball, and what Y does. */

import { map, type momentum } from '@/sim';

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
  'x' | 'y' | 'z' | 'vx' | 'vy' | 'vz' | 't' | 'nose' | 'gateTaken' | 'returns'
>;
type Course = Pick<momentum.FlightLeg, 'gates' | 'destination' | 'lamps'>;
type Place = { x: number; y: number; z: number };

/** `ring` counts from 1, as the player does. */
export interface Miss {
  ring: number;
  camera: 'ring' | 'free';
}

export class RingLock {
  index = GATE;
  /** Free camera: it looks where the ship is moving and not at the ring. */
  isFree = false;
  /** Rings taken after the ship had left them behind. */
  goneBackFor = 0;
  private readonly missed = new Set<number>();
  private returns = 0;
  /** Every ring that was flown past, in order, and the camera in use then. */
  readonly misses: Miss[] = [];

  constructor(private course: Course) {
    this.reset(course);
  }

  /** A new flight. The choice of camera stays with the player. */
  reset(course: Course): void {
    this.course = course;
    this.index = course.gates.length > 0 ? 0 : GATE;
    this.goneBackFor = 0;
    this.missed.clear();
    this.returns = 0;
    this.misses.length = 0;
  }

  /** After each tick: moves on from a ring that was taken, and stays on one that was missed. */
  follow(s: Readonly<Flight>): void {
    if (s.returns > this.returns) this.goBack(s);
    this.course.gates.forEach(({ isBonus, light }, i) => {
      if (isBonus) return;
      if (s.gateTaken[i]) {
        if (this.missed.delete(i)) this.goneBackFor += 1;
        return;
      }
      const { cos, distance } = this.toward(s, i);
      // A star is flown by, and never through.
      if (light) return;
      if (cos >= TUNING.passed || distance >= TUNING.missed || this.missed.has(i)) return;
      this.missed.add(i);
      this.misses.push({ ring: i + 1, camera: this.isFree ? 'free' : 'ring' });
    });
    if (this.index === GATE || !s.gateTaken[this.index]) return;
    const next = this.course.gates.findIndex(
      ({ isBonus }, i) => i > this.index && !isBonus && !s.gateTaken[i],
    );
    this.index = next < 0 ? GATE : next;
  }

  /** The ship was set back to its last ring and flies at the next one, which can be missed once more. */
  private goBack(s: Readonly<Flight>): void {
    this.returns = s.returns;
    this.missed.clear();
    this.index = this.course.gates.findIndex(({ isBonus }, i) => !isBonus && !s.gateTaken[i]);
  }

  /** Y: frees the camera, or locks it on the ring ahead. A ring that was missed stays locked until then. */
  press(s: Readonly<Flight>): void {
    this.isFree = !this.isFree;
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

  /** Where it is now. A star to charge at that moves says which of the lamps it is. */
  private placeOf(index: number, t: number): Place {
    const { gates, destination, lamps } = this.course;
    const ring: Place & { lamp?: number } = index === GATE ? destination : gates[index]!;
    const star = ring.lamp === undefined ? undefined : lamps?.[ring.lamp];
    if (!star) return ring;
    const [x, y, z] = map.placeAt(star, t, [0, 0, 0]);
    return { x, y, z };
  }

  /** How far a ring is, and the cosine of the angle between the way to it and the ship's motion. */
  private toward(s: Readonly<Flight>, index: number): { cos: number; distance: number } {
    const ring = this.placeOf(index, s.t);
    const to = [ring.x - s.x, ring.y - s.y, ring.z - s.z] as const;
    const distance = Math.hypot(...to);
    const speed = Math.hypot(s.vx, s.vy, s.vz);
    const way = speed < TUNING.still ? s.nose : ([s.vx, s.vy, s.vz] as const);
    const size = distance * Math.hypot(...way);
    const cos = size > 0 ? (to[0] * way[0] + to[1] * way[1] + to[2] * way[2]) / size : 1;
    return { cos, distance };
  }
}
