/**
 * A test page beside the race, for the player to choose from: a sling that holds its circle at full speed. Its anchor
 * grips so much gas, and that gas takes up the turn. What it will do is worked out ahead, so that a pilot sees the next
 * pass of the star, and the end of the grip, before flying them. No rule of the race changes.
 */

import type { HeldWay } from '@/render/momentum/held-way';
import type { momentum } from '@/sim';
import { flyAhead, type PathPoint, STAR_HOLD } from '@/sim/map';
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
  /** Round a star the way is shown for so long, s: what comes after is behind it. */
  round: 1.1,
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

/**
 * `hold` is the second test: beside the star the sling takes hold of the star itself. `price12` sets what that takes, in
 * hundredths of a charge. Null without it.
 */
export function holdOf(
  endings: readonly string[],
): Pick<momentum.FlightTuning, 'starField' | 'starPrice'> | null {
  if (!endings.includes('hold')) return null;
  const price = endings.find((ending) => /^price\d+$/.test(ending));
  return price ? { ...STAR_HOLD, starPrice: Number(price.slice(5)) / 100 } : STAR_HOLD;
}

/** Works out the held way over a few frames, again and again while the sling is out. */
export class HeldAhead {
  way: HeldWay | null = null;
  /** What is held is a star, also just after the hold has ended. */
  isStar = false;
  private work: Generator<PathPoint> | null = null;
  private places: PathPoint[] = [];
  private from: { t: number; leg: Flight['leg']; hull: number } | null = null;
  private most = 0;
  private since = 0;

  update(s: Flight | null, dt: number): void {
    const line = s?.sling ?? s?.hold;
    if (!s || !line) {
      this.way = this.work = null;
      this.most = 0;
      return;
    }
    this.isStar = s.hold !== null;
    this.most = Math.max(this.most, line.pull);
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
    // A star lets go at once, and the gas gives way little by little.
    const end = places.find(({ pull }) =>
      this.isStar ? pull === undefined : (pull ?? 0) < TUNING.slack * most,
    );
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
    const shown = this.isStar ? places.filter(({ seconds }) => seconds <= TUNING.round) : places;
    return { places: shown, endsIn: end?.seconds ?? null, pass };
  }
}
