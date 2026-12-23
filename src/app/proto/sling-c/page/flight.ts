import { ShipMode, TICK_HZ } from '@/contracts';
import { wrapPi } from '@/core/dmath';
import { bodyState } from '@/sim/transit/bodies';
import { cloneState, copyState, enterSystem, leaveSystem, starGains, starsNow, step } from '../sim';
import { TUNING as RULES } from '../tuning';
import type { ProtoEvent, ProtoState, ProtoSystem, RunState } from '../types';
import type { Cue, Gate, HoldPicture, Meter, Point, Rock } from '../view/picture';
import { Course } from './course';
import type { Controls } from './input';
import { type Candidate, pickNext, waysFrom } from './next';

/** The rules' ticks per real second. */
export const TICK = 1 / TICK_HZ;

/** The fuse flashes for this long before the line snaps, s. */
const LAST_SECONDS = 0.4;

const at = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };

function toCue(e: ProtoEvent, s: ProtoState): Cue | null {
  switch (e.type) {
    case 'grab':
      return { type: 'grab', body: e.body };
    case 'stage':
      return { type: 'stage', stage: e.stage };
    case 'max':
      return { type: 'max' };
    case 'release':
      return {
        type: 'release',
        body: e.body,
        from: e.from,
        to: e.to,
        max: e.max,
        inWindow: e.inWindow,
      };
    case 'snap':
      return { type: 'snap', body: e.body };
    case 'hit':
      return {
        type: 'hit',
        what: e.cause,
        from: e.from,
        to: e.to,
        x: e.x,
        y: e.y,
        hull: !s.system.safe,
      };
    case 'pickup':
      return { type: 'pickup', kind: e.kind, amount: e.added, x: e.x, y: e.y };
    case 'full':
      return { type: 'full', kind: e.kind };
    case 'boost':
      return { type: 'boost', onLine: e.onLine, ...boosted(e.dw, s) };
    case 'rung':
      return { type: 'rung', index: e.rung - 1 };
    case 'gate':
      return { type: 'gate' };
    case 'over':
      return { type: 'dead' };
    default:
      return null;
  }
}

/** What a charge did to the promise, or to the speed itself off the line. */
function boosted(dw: number, s: ProtoState): { from: number; to: number } {
  const to = s.mode === ShipMode.Tethered ? s.hold.promise : s.w;
  return { from: to - dw, to };
}

/** One system being flown, in the page's words. Nothing else in the page reads the rules' own state. */
export class Flight {
  readonly prev: ProtoState;
  readonly curr: ProtoState;
  /** World to go for, or -1 when the gate is next. */
  next = -1;
  /** While holding: where a release can lead, fixed at the grab. -1 is the gate. */
  ways: readonly number[] = [];
  private readonly way = new Course();
  private wayTick = -1;

  constructor(
    readonly system: ProtoSystem,
    run: RunState,
  ) {
    this.curr = enterSystem(system, run);
    this.prev = cloneState(this.curr);
    this.chooseNext();
  }

  get spec() {
    return this.system.spec;
  }
  get gate(): Gate {
    return this.system.gate;
  }
  get entry(): number {
    return this.curr.wEntry;
  }
  get starMarks(): number[] {
    return starGains(this.curr).map((gain) => this.entry + gain);
  }
  get stars(): number {
    return starsNow(this.curr);
  }
  /** Fast enough for all three stars, but something was hit on the way. */
  get hasLostStar(): boolean {
    return this.curr.hits > 0 && this.w >= (this.starMarks[2] ?? Number.POSITIVE_INFINITY);
  }
  get w(): number {
    return this.curr.w;
  }
  /** Rapidity a release in the window would leave with now, or null off the line. */
  get promise(): number | null {
    return this.isHeld ? this.curr.hold.promise : null;
  }
  get isHeld(): boolean {
    return this.curr.mode === ShipMode.Tethered;
  }
  get hold(): HoldPicture | null {
    const { hold } = this.curr;
    if (!this.isHeld) return null;
    // Every hold has its own length.
    const whole = Math.max(hold.time + hold.left, 0.01);
    const isWaiting = hold.full && !hold.hadGreen && hold.time > hold.snapAt - RULES.green.room;
    return {
      stage: hold.stage,
      tension: Math.min(1, hold.time / whole),
      ends: [RULES.hold.white / whole, RULES.hold.gold / whole],
      max: hold.full,
      isLast: hold.left < LAST_SECONDS && !isWaiting,
      isWaiting,
      inWindow: hold.inWindow,
      windowAt: hold.windowAngle,
      windowHalf: RULES.window.half,
    };
  }
  /** Where the ship goes, or would go if the line were let go now. Worked out once a tick at most. */
  get course(): Course {
    const { curr } = this;
    if (this.wayTick !== curr.tick) this.way.update(curr);
    this.wayTick = curr.tick;
    return this.way;
  }
  /** What the hold had promised one tick ago, for a line that has just snapped. */
  get lost(): number {
    return this.prev.hold.promise;
  }
  /** Real seconds in this system. */
  get seconds(): number {
    return this.curr.tick * TICK;
  }
  get hull(): number {
    return this.curr.res.hull;
  }
  get maxHull(): number {
    return RULES.hull.max;
  }
  get fuel(): Meter {
    const { res, stats } = this.curr;
    return { level: res.fuel / Math.max(1, stats.maxFuel), parts: 1, pulse: 0 };
  }
  get boost(): Meter {
    const { res, stats } = this.curr;
    return { level: res.boost / Math.max(1, stats.maxBoost), parts: stats.maxBoost, pulse: 0 };
  }
  get outcome(): 'gate' | 'dead' | null {
    const { outcome } = this.curr;
    return outcome === null ? null : outcome === 'exited' ? 'gate' : 'dead';
  }
  isUsed(body: number): boolean {
    return this.curr.used[body] === 1;
  }
  get used(): boolean[] {
    return Array.from(this.curr.used, (u) => u === 1);
  }

  /** The run as it goes on after this system. */
  leave(): RunState {
    return leaveSystem(this.curr);
  }

  /** Corners of the way through that the system names, from the way in to the gate, or null. */
  route(): Point[] | null {
    const { system, spec, curr } = this;
    if (!system.route) return null;
    const worlds = system.route.map((id) => {
      const { x, y } = bodyState(spec, id, curr.t, at);
      return { x, y };
    });
    return [{ x: curr.x, y: curr.y }, ...worlds, this.gateAt];
  }
  /** Every belt rock where it is now, or will be `ahead` world seconds from now. */
  rocks(ahead = 0): Rock[] {
    const t = this.curr.t + ahead;
    const out: Rock[] = [];
    for (const h of this.spec.hazards) {
      if (h.kind !== 'belt') continue;
      bodyState(this.spec, h.body, t, at);
      for (const rock of h.rocks) {
        const angle = rock.angle0 + h.dir * h.angVelRef * (h.rRef / rock.r) ** 1.5 * t;
        const x = at.x + rock.r * Math.cos(angle);
        const y = at.y + rock.r * Math.sin(angle);
        out.push({ x, y, radius: rock.radius });
      }
    }
    return out;
  }

  /** The middle of the gate. */
  get gateAt(): Point {
    const { gate, spec } = this;
    return { x: spec.radius * Math.sin(gate.bearing), y: spec.radius * Math.cos(gate.bearing) };
  }

  /** Bearing from the ship to the thing to go for, less its own: rad, positive is a turn to the right. */
  get turnToNext(): number {
    const { curr, spec, next } = this;
    const goal = next >= 0 ? bodyState(spec, next, curr.t, at) : this.gateAt;
    return wrapPi(Math.atan2(goal.x - curr.x, goal.y - curr.y) - curr.bearing);
  }

  /** Every world as something to go to. */
  worlds(): Candidate[] {
    const { curr } = this;
    return this.spec.bodies.map(({ id, anchor }) => {
      const { x, y } = bodyState(this.spec, id, curr.t, at);
      const own = this.isHeld && id === curr.tBody;
      const value = this.system.bodies[id]?.value ?? 0;
      return { id, x, y, isSpent: !anchor || value <= 0 || own || this.isUsed(id) };
    });
  }

  private chooseNext(): void {
    const { curr } = this;
    const { goal } = this.course;
    if (this.isHeld) {
      // Fixed for the whole hold, so that nothing in the picture swings round with the arrow.
      if (this.ways.length > 0) return;
      const worlds = this.worlds();
      this.ways = waysFrom(worlds[curr.tBody]!, worlds, this.gateAt);
      this.next = this.ways[0]!;
      return;
    }
    this.ways = [];
    // The mark and the arrow agree wherever the way leads somewhere.
    if (goal !== null) this.next = goal === 'gate' ? -1 : goal;
    else this.next = pickNext(curr, curr.bearing, this.worlds(), this.next);
  }

  /** One fixed tick. Returns what happened in it. */
  step(input: Controls): Cue[] {
    copyState(this.prev, this.curr);
    step(this.curr, input);
    this.chooseNext();
    return this.curr.log.flatMap((e) => toCue(e, this.curr) ?? []);
  }
}
