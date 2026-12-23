import { ShipMode, TICK_HZ } from '@/contracts';
import { wrapPi } from '@/core/dmath';
import { bodyState } from '@/sim/transit/bodies';
import { cloneState, copyState, enterSystem, leaveSystem, starGains, starsFor, step } from '../sim';
import { TUNING as RULES } from '../tuning';
import type { ProtoEvent, ProtoState, ProtoSystem, RunState } from '../types';
import type { Cue, Gate, HoldPicture, Meter, Point, Rock } from '../view/picture';
import { Course } from './course';
import type { Controls } from './input';
import { pickNext } from './next';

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
    case 'boost':
      return { type: 'boost', onLine: e.onLine };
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

/** One system being flown, in the page's words. Nothing else in the page reads the rules' own state. */
export class Flight {
  readonly prev: ProtoState;
  readonly curr: ProtoState;
  /** World to go for, or -1 when the gate is next. */
  next = -1;
  private paysInFull = false;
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
    return starsFor(this.entry, this.curr.w, starGains(this.curr));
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
    return {
      stage: hold.stage,
      tension: Math.min(1, hold.time / whole),
      ends: [RULES.hold.white / whole, RULES.hold.gold / whole],
      max: hold.full,
      isLast: hold.left < LAST_SECONDS,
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

  /** The next release pays the body's full value, wherever the ship is on its circle. */
  payInFull(): void {
    this.paysInFull = this.isHeld;
  }

  /** Corners of the way through that the system names, from the way in to the gate, or null. */
  route(): Point[] | null {
    const { system, spec, curr } = this;
    if (!system.route) return null;
    const { bearing } = system.gate;
    const worlds = system.route.map((id) => {
      const { x, y } = bodyState(spec, id, curr.t, at);
      return { x, y };
    });
    const gate = { x: spec.radius * Math.sin(bearing), y: spec.radius * Math.cos(bearing) };
    return [{ x: curr.x, y: curr.y }, ...worlds, gate];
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

  /** Bearing from the ship to the thing to go for, less its own: rad, positive is a turn to the right. */
  get turnToNext(): number {
    const { curr, gate, spec, next } = this;
    const goal =
      next >= 0
        ? bodyState(spec, next, curr.t, at)
        : { x: spec.radius * Math.sin(gate.bearing), y: spec.radius * Math.cos(gate.bearing) };
    return wrapPi(Math.atan2(goal.x - curr.x, goal.y - curr.y) - curr.bearing);
  }

  private chooseNext(): void {
    const { curr } = this;
    // The mark and the arrow agree wherever the way leads somewhere.
    const { goal } = this.course;
    if (goal !== null) {
      this.next = goal === 'gate' ? -1 : goal;
      return;
    }
    const held = this.isHeld;
    const worlds = this.spec.bodies.map(({ id, anchor }) => {
      const { x, y } = bodyState(this.spec, id, curr.t, at);
      const own = held && id === curr.tBody;
      const value = this.system.bodies[id]?.value ?? 0;
      return { id, x, y, isSpent: !anchor || value <= 0 || own || this.isUsed(id) };
    });
    const from = held ? worlds[curr.tBody]! : curr;
    this.next = pickNext(from, held ? this.aim : curr.bearing, held, worlds, this.next);
  }
  /** Bearing of the middle of the release window. */
  private get aim(): number {
    const { hold, tDir } = this.curr;
    return Math.atan2(-tDir * Math.sin(hold.windowAngle), tDir * Math.cos(hold.windowAngle));
  }

  /** One fixed tick. Returns what happened in it. */
  step(input: Controls): Cue[] {
    copyState(this.prev, this.curr);
    // Kept until the release it was meant for.
    step(this.curr, { ...input, payInFull: this.paysInFull });
    if (!this.isHeld) this.paysInFull = false;
    this.chooseNext();
    return this.curr.log.flatMap((e) => toCue(e, this.curr) ?? []);
  }
}
