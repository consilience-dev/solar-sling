/**
 * A test page beside the race, for the player to choose from: a sling that holds its circle at full speed. Its anchor
 * grips so much gas, and that gas takes up the turn. What it will do is worked out ahead, so that a pilot sees the next
 * pass of the star, and the end of the grip, before flying them. No rule of the race changes.
 */

import type { HeldWay } from '@/render/momentum/held-way';
import { map, type momentum } from '@/sim';
import { flyAhead, isInReach, type PathPoint, STAR_HOLD, waitsFor } from '@/sim/map';
import { type Flight, isStar, nearestTo } from './adapter';
import { FLING } from './fling';
import { type Climb, type Lap, lapOf } from './laps';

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

type LoopTuning = Pick<momentum.FlightTuning, 'slingGrip' | 'slingPull'> &
  Partial<Pick<momentum.FlightTuning, 'slingLong' | 'slingFling' | 'ceiling'>>;

/** What the page's address asks for: `loop` is the test, and `grip20` and `pull1000` move it. `long` is the other test: the
 * same line, which a fast ship throws farther. With `fling` as well the gas flings the ship. Null without either. */
export function loopOf(endings: readonly string[]): LoopTuning | null {
  const isLong = endings.includes('long');
  if (!isLong && !endings.includes('loop')) return null;
  const of = (name: string, usual: number): number => {
    const found = endings.find((ending) => new RegExp(`^${name}\\d+$`).test(ending));
    return found ? Number(found.slice(name.length)) : usual;
  };
  const slingGrip = of('grip', TUNING.grip);
  const far = isLong && (endings.includes('fling') ? FLING : { slingLong: true });
  return { slingGrip, slingPull: of('pull', TUNING.pull), ...far };
}

/**
 * `hold` is the second test: beside the star the sling takes hold of the star itself. `cost200` sets what that takes, in
 * hundredths of the usual, and `amps24` the most current, in tenths of a million amperes. With
 * `slide` a ship that is too fast for its circle slides out no farther than it has to. Null without it.
 */
export function holdOf(
  endings: readonly string[],
): Pick<momentum.FlightTuning, 'starField' | 'starPrice' | 'starAmps' | 'starSlide'> | null {
  if (!endings.includes('hold')) return null;
  const of = (name: string): number | null => {
    const found = endings.find((ending) => new RegExp(`^${name}\\d+$`).test(ending));
    return found ? Number(found.slice(name.length)) : null;
  };
  const amps = of('amps');
  return {
    ...STAR_HOLD,
    starPrice: (STAR_HOLD.starPrice * (of('cost') ?? 100)) / 100,
    ...(amps !== null && { starAmps: amps / 10 }),
    ...(endings.includes('slide') && { starSlide: true }),
  };
}

/**
 * In the bowl of a fed star: what a pilot has to do for the star to take hold, or null. SLING is the button. The ship may
 * wait with the button down, or be free.
 */
export function bowlLine(s: Flight): string | null {
  if (s.hold || s.sling) return null;
  if (s.holdWaits) {
    const what = waitsFor(s);
    if (what === 'face') return 'You are heading into the star. Steer off it';
    if (what === 'plane') return 'Keep holding, and level out on the blue ring';
    return 'Keep holding. The star is about to catch you';
  }
  // Whoever has held it once has let go to leave.
  return isInReach(s) && !map.isGateOpen(s) && s.slingSeconds === 0
    ? 'You are on the ring. Hold SLING'
    : null;
}

/** Works out the held way over a few frames, again and again while the sling is out. */
export class HeldAhead {
  way: HeldWay | null = null;
  /** What is held is a star, also just after the hold has ended. */
  isStar = false;
  /** What the held way runs into, and when by the clock of the map. */
  met: { t: number; what: 'star' | 'rock' | 'thick gas' } | null = null;
  /** What this lap round a fed star comes to, or null anywhere else. */
  lap: Lap | null = null;
  /** Why the star will let go, or has. */
  ends: PathPoint['ends'];
  private work: Generator<PathPoint> | null = null;
  private places: PathPoint[] = [];
  private from: { t: number; leg: Flight['leg']; hull: number; isFling: boolean } | null = null;
  private most = 0;
  private since = 0;

  /** `climb` is the stick that lifts a held ship out of a bowl. */
  update(s: Flight | null, dt: number, climb: Climb = { pitch: 1, yaw: 0 }): void {
    const line = s?.sling ?? s?.hold;
    if (!s || !line) {
      this.way = this.work = this.met = this.lap = null;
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
      this.from = {
        t: s.t,
        leg: s.leg,
        hull: s.tuning.radius,
        isFling: s.tuning.slingFling === true,
      };
    }
    for (let i = 0; i < TUNING.places; i++) {
      const next = this.work.next();
      if (!next.done) {
        this.places.push(next.value);
        continue;
      }
      this.work = null;
      this.way = this.told();
      this.lap = lapOf(s, this.places, climb);
      return;
    }
  }

  private told(): HeldWay {
    const { places, from, most } = this;
    const last = places.at(-1)!;
    // A star lets go at once, and the gas gives way little by little.
    const isSlack = ({ pull }: PathPoint, of = most): boolean =>
      this.isStar ? pull === undefined : (pull ?? 0) < TUNING.slack * of;
    // A knot in gas that comes at the ship slackens the line for a moment before it bites. So there the end is after the last bite.
    const peak = Math.max(most, ...places.map(({ pull }) => pull ?? 0));
    const end = this.from!.isFling
      ? places[places.findLastIndex((place) => !isSlack(place, peak)) + 1]
      : places.find((place) => isSlack(place));
    this.ends = places.find(({ ends }) => ends)?.ends;
    const { t, leg, hull } = from!;
    const nears = places.map(({ x, y, z, seconds }) => {
      const { index, room, skin } = nearestTo({ x, y, z, leg, t: t + seconds });
      return { index, room: Math.max(0, room - hull), skin };
    });
    const isHit = last.isHit === true || last.isGas === true;
    const met = nears.at(-1)!;
    const what = last.isGas ? 'thick gas' : isStar(leg, met.index) ? 'star' : 'rock';
    this.met = isHit ? { t: t + last.seconds, what } : null;
    let pass: HeldWay['pass'] = null;
    nears.forEach(({ room, skin }, i) => {
      const [before, after] = [nears[i - 1]?.room ?? 0, nears[i + 1]?.room ?? 0];
      // Where it comes no nearer. The way out of the last pass is not one, and round a star it is as near all the way.
      const isPass = !this.isStar && room <= before && room <= after;
      if (isPass && room < (pass?.room ?? TUNING.near)) pass = { ...places[i]!, room, skin };
    });
    if (isHit) pass = { ...last, room: 0, skin: met.skin };
    const shown = this.isStar ? places.filter(({ seconds }) => seconds <= TUNING.round) : places;
    return { places: shown, endsIn: end?.seconds ?? null, pass };
  }
}
