/**
 * A test page beside the race, for the player to choose from: a sling that holds its circle at full speed. Its anchor
 * grips so much gas, and that gas takes up the turn. What it will do is worked out ahead, so that a pilot sees the next
 * pass of the star, and the end of the grip, before flying them. No rule of the race changes.
 */

import type { HeldWay } from '@/render/momentum/held-way';
import type { momentum } from '@/sim';
import { flyAhead, type PathPoint } from '@/sim/map';
import { type Flight, roomOf } from './adapter';

const TUNING = {
  /** Ship masses of gas that the anchor holds, and the pull that holds 500 cu/s on a circle of 120 cu, cu/s². */
  grip: 20,
  pull: 2100,
  /** So far ahead it looks, s: more than one turn. */
  horizon: 2.6,
  /** Seconds between two looks, and places of the way that are worked out in a frame: 60 steps. */
  every: 0.1,
  places: 10,
  /** The turn is no longer tight once the line pulls less than this share of the most that it pulled. */
  slack: 0.4,
  /** A pass farther off than this is not worth a mark, cu. */
  near: 150,
};

/** What the page's address asks for: `loop` is the test, and `grip20` and `pull1000` move it. Null without it. */
export function loopOf(
  endings: readonly string[],
): Pick<momentum.FlightTuning, 'slingGrip' | 'slingPull'> | null {
  if (!endings.includes('loop')) return null;
  const of = (name: string, usual: number): number => {
    const found = endings.find((ending) => new RegExp(`^${name}\\d+$`).test(ending));
    return found ? Number(found.slice(name.length)) : usual;
  };
  return { slingGrip: of('grip', TUNING.grip), slingPull: of('pull', TUNING.pull) };
}

/** Works out the held way over a few frames, again and again while the sling is out. */
export class HeldAhead {
  way: HeldWay | null = null;
  private work: Generator<PathPoint> | null = null;
  private places: PathPoint[] = [];
  private from: { t: number; leg: Flight['leg']; hull: number } | null = null;
  private most = 0;
  private since = 0;

  update(s: Flight | null, dt: number): void {
    if (!s?.sling) {
      this.way = this.work = null;
      this.most = 0;
      return;
    }
    this.most = Math.max(this.most, s.sling.pull);
    this.since += dt;
    if (!this.work) {
      if (this.way && this.since < TUNING.every) return;
      this.since = 0;
      // The engine goes on as well, along the nose as it stands.
      this.work = flyAhead(s, TUNING.horizon, { sling: true, thrust: s.thrusting });
      this.places = [];
      this.from = { t: s.t, leg: s.leg, hull: s.tuning.radius };
    }
    for (let i = 0; i < TUNING.places; i++) {
      const next = this.work.next();
      if (!next.done) {
        this.places.push(next.value);
        continue;
      }
      this.work = null;
      this.way = this.told();
      return;
    }
  }

  private told(): HeldWay {
    const { places, from, most } = this;
    const last = places.at(-1)!;
    const end = places.find(({ pull = 0 }) => pull < TUNING.slack * most);
    const { t, leg, hull } = from!;
    const rooms = places.map(({ x, y, z, seconds }) =>
      Math.max(0, roomOf({ x, y, z, leg, t: t + seconds }) - hull),
    );
    let pass: HeldWay['pass'] = null;
    places.forEach((place, i) => {
      const [before, room, after] = [rooms[i - 1] ?? 0, rooms[i]!, rooms[i + 1] ?? 0];
      // Where it comes no nearer. The way out of the last pass is not one.
      const isPass = room <= before && room <= after;
      if (isPass && room < (pass?.room ?? TUNING.near)) pass = { ...place, room };
    });
    // It ended before its time, so it met something there.
    if (last.seconds < TUNING.horizon - 1e-6) pass = { ...last, room: 0 };
    return { places, endsIn: end?.seconds ?? null, pass };
  }
}
