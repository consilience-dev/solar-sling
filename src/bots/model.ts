/**
 * A fast twin of the Transit sim for searching. It follows the arithmetic of `sim/transit/step.ts`, but
 *  - body positions are computed once per tick and shared by the whole search,
 *  - in free flight it jumps over every stretch in which nothing can happen (no ring, body, heat zone,
 *    field or hazard can be reached before the end of the jump),
 *  - damage of any kind ends the flight, because no plan may take any.
 * `model.test.ts` checks it against the real sim. Every plan the solver returns is replayed in the real
 * sim as well, so an error in here can cost quality but can never certify an unfair system.
 */
import type { BalanceConfig, HazardSpec, ShipStats, SystemSpec, TransitState } from '@/contracts';
import { C_SU, DT, SHIP_RADIUS_SU, TICK_HZ } from '@/contracts';
import {
  asinh,
  atan2,
  atanh,
  clamp,
  cos,
  hypot,
  log,
  sin,
  sinh,
  TAU,
  tanh,
  wrapPi,
} from '@/core/dmath';
import { addVel, betaOfP, pOfBeta, subVel } from '@/core/lorentz';
import { BODY_STRIDE, PULSE, RADIUS, VX, VY, writeBodies, X, Y } from '@/sim/transit/bodies';
import type { SimState } from '@/sim/transit/state';

const TUNING = {
  /** Longest flight looked at, seconds of system time. */
  maxSeconds: 240,
  /** Share of the wind-up kept by release quality when the balance names none, as the contract says. */
  windKeep: [1, 0.6, 0.3, 0],
  /** Rows added to the body table at a time. */
  tableChunk: 1024,
  /** Inside a ring the ship is sampled at least this often, ticks. */
  ringStride: 4,
  /** Longest tether looked at, ticks. */
  maxHoldTicks: 2400,
  /** Rocks farther than this in distance from the star are not located exactly, ticks. */
  rockNearTicks: 8,
  /** Same constants as the sim (sim/transit/motion.ts, bodies.ts). */
  minWRel: 0.02,
  radialEps: 1e-9,
  maxBodyBeta: 0.9,
  timerSlack: 1e-9,
  /** A body with less sweep left than this cannot be grabbed again, rad. */
  minSweepLeft: 0.05,
  dwNoise: 1e-9,
  minPossibleGain: 1e-6,
  /** By itself the line stops this far out, as a multiple of the radius of the body's heat zone. */
  heatMargin: 1.05,
  /** A boost on a tether shortens the line by this share at once, when the balance does not say. */
  boostReel: 0.2,
};

export const End = { Exited: 0, Docked: 1, Hurt: 2, TimedOut: 3, Engaged: 4 } as const;
export type End = (typeof End)[keyof typeof End];

/** A free-flying ship after `tick`. */
export interface Ship {
  tick: number;
  x: number;
  y: number;
  px: number;
  py: number;
  heat: number;
  /** Whole boost charges left. */
  boost: number;
  /** Bit i: hazard i (a shell) has already given its kick. */
  kicked: number;
  /** First tick on which a tether can engage. */
  ready: number;
  dockTicks: number;
  /** The body last let go of while the ship is still inside its ring, or -1. Its sweep and record go on. */
  sweepBody: number;
  sweep: number;
  /** Shortest line of the visit to `sweepBody`. */
  minR: number;
  /** Medal progress: `dwEarned` of the sim, the sum of `best`. */
  earned: number;
  /** Best swing on each body so far. Never changed in place, so that ships can share it. */
  best: readonly number[];
  /** Rapidity that the speed limit has cut off so far. */
  over: number;
}

const NONE: readonly number[] = [];

export const blankShip = (): Ship => ({
  tick: 0,
  x: 0,
  y: 0,
  px: 0,
  py: 0,
  heat: 0,
  boost: 0,
  kicked: 0,
  ready: 0,
  dockTicks: 0,
  sweepBody: -1,
  sweep: 0,
  minR: 0,
  earned: 0,
  best: NONE,
  over: 0,
});

export function copyShip(dst: Ship, src: Ship): Ship {
  dst.tick = src.tick;
  dst.x = src.x;
  dst.y = src.y;
  dst.px = src.px;
  dst.py = src.py;
  dst.heat = src.heat;
  dst.boost = src.boost;
  dst.kicked = src.kicked;
  dst.ready = src.ready;
  dst.dockTicks = src.dockTicks;
  dst.sweepBody = src.sweepBody;
  dst.sweep = src.sweep;
  dst.minR = src.minR;
  dst.earned = src.earned;
  dst.best = src.best;
  dst.over = src.over;
  return dst;
}

/** A moment at which pressing the button would grab `body`. `ship` is the state just before that tick. */
export interface Grab {
  body: number;
  tick: number;
  ship: Ship;
  /** Earliest press that gives the same grab: nothing else is in range between the two. */
  earliest: number;
  distance: number;
  /** Best rapidity a swing from here can reach: relative rapidity plus the body's own. */
  wBest: number;
  /** Counts up with every new stay inside a ring. 0 = the ring the flight started in. */
  visit: number;
}

const vel = { x: 0, y: 0 };
const bodyVel = { x: 0, y: 0 };
const relVel = { x: 0, y: 0 };
const proper = { x: 0, y: 0 };

/** Numbers per tick in the tether record. */
const HOLD_STRIDE = 11;

/** Position, velocity and size of every body on every tick. Grows on demand. */
class BodyTable {
  rows = 0;
  table = new Float64Array(0);
  time = new Float64Array(0);
  private readonly row: Float64Array;

  constructor(private readonly spec: SystemSpec) {
    this.row = new Float64Array(spec.bodies.length * BODY_STRIDE);
  }

  grow(tick: number): void {
    const size = this.row.length;
    const rows = Math.max(tick + 1, this.rows + TUNING.tableChunk);
    if (rows > this.time.length) {
      const room = Math.max(rows, this.rows * 2);
      const table = new Float64Array(room * size);
      table.set(this.table.subarray(0, this.rows * size));
      const time = new Float64Array(room);
      time.set(this.time.subarray(0, this.rows));
      this.table = table;
      this.time = time;
    }
    for (let k = this.rows; k < rows; k++) {
      // Summed like the sim's clock, so that both see the same times.
      const t = k === 0 ? 0 : this.time[k - 1]! + DT;
      this.time[k] = t;
      writeBodies(this.spec, t, this.row);
      this.table.set(this.row, k * size);
    }
    this.rows = rows;
  }
}

export class FlightModel {
  /** Positions evaluated so far, the measure of search effort. Ticks jumped over are free. */
  work = 0;

  /* ---- result of the last coast ---- */
  end: End = End.TimedOut;
  readonly grabs: Grab[] = [];
  grabCount = 0;
  /** The ship at the end of the last coast. */
  readonly at: Ship = blankShip();

  /* ---- result of the last hold ---- */
  /** Number of recorded hold ticks. Entry i is the state after tick `holdTick + i`. */
  holdCount = 0;
  holdTick = 0;
  holdBody = -1;
  /** True when the hold ended by docking. */
  holdDocked = false;
  /** True when the hold ended because the tether overheats on the next tick. */
  holdOverheated = false;
  private readonly hold = new Float64Array((TUNING.maxHoldTicks + 2) * HOLD_STRIDE);
  private holdDir = 1;
  private holdBoost = 0;
  /** Rapidity, medal progress and cut-off rapidity when the hold began. */
  private holdWIn = 0;
  private holdBest = NONE;
  /** Rapidity from boosts on this tether, before its first tick and after. */
  private kickBefore = 0;
  private kick = 0;
  private holdOver = 0;

  readonly maxTick = TUNING.maxSeconds * TICK_HZ;
  readonly cooldownTicks: number;
  private readonly count: number;
  private readonly rowSize: number;
  private rows = 0;
  private table = new Float64Array(0);
  private time = new Float64Array(0);

  private readonly ring: Float64Array;
  private readonly grabMin: Float64Array;
  /** Added to the current radius for contact, or -Infinity for bodies that cannot be touched. */
  private readonly touch: Float64Array;
  private readonly heatRadius: Float64Array;
  private readonly heatRate: Float64Array;
  /** Upper bound of how fast the body, its surface included, can move, su per tick. */
  private readonly pace: Float64Array;
  private readonly fieldReach: Float64Array;
  private readonly pMin: number;
  private readonly pMax: number;
  private readonly rim: number;
  private readonly hasFields: boolean;
  private readonly hasHazards: boolean;
  private readonly cool: number;
  /** Share of the line reeled in per tick by itself and at full input. */
  private readonly reelAuto: number;
  private readonly reelK: number;
  /** Wind-up per unit of ln(shrink), as a share of the body's own rapidity. */
  private readonly windK: number;
  /** Per body, the most rapidity it can ever give per unit of ln(shrink). */
  private readonly windTop: Float64Array;
  /** Share of the wind-up kept by release quality. */
  private readonly keep: [perfect: number, good: number, ok: number, bad: number];
  /** Time limit of docking in ticks. */
  private readonly dockHold: number;

  constructor(
    readonly spec: SystemSpec,
    readonly stats: ShipStats,
    readonly balance: BalanceConfig,
    private readonly bodies = new BodyTable(spec),
  ) {
    const n = spec.bodies.length;
    this.count = n;
    this.rowSize = n * BODY_STRIDE;
    this.ring = new Float64Array(n);
    this.grabMin = new Float64Array(n);
    this.touch = new Float64Array(n);
    this.heatRadius = new Float64Array(n);
    this.heatRate = new Float64Array(n);
    this.pace = new Float64Array(n);
    this.windTop = new Float64Array(n);
    this.windK = balance.transit.windK * stats.windMul;
    for (let i = 0; i < n; i++) {
      const b = spec.bodies[i]!;
      this.ring[i] = b.anchor === null ? -1 : b.anchor.ringRadius * stats.anchorRingMul;
      this.grabMin[i] = b.anchor === null ? 0 : b.anchor.minRadius;
      this.touch[i] = b.collide === 'none' ? -Infinity : SHIP_RADIUS_SU;
      this.heatRadius[i] = b.heat === null ? -1 : b.heat.radius;
      this.heatRate[i] = b.heat === null ? 0 : b.heat.rate;
      this.pace[i] = this.bodyPace(i);
      this.windTop[i] = this.windK * atanh(Math.min(TUNING.maxBodyBeta, this.topBeta(i)));
    }
    this.fieldReach = Float64Array.from(spec.fields, (f) =>
      f.kind === 'gravity' ? f.maxRadius : f.kind === 'drag' ? f.outer : f.radius,
    );
    this.pMin = sinh(balance.run.minW);
    this.pMax = sinh(balance.run.maxW);
    this.rim = spec.radius;
    this.hasFields = spec.fields.length > 0;
    this.hasHazards = spec.hazards.length > 0;
    this.cool = balance.transit.heatCoolPerSecond * DT;
    this.cooldownTicks = ticksToZero(balance.transit.tetherCooldown);
    const tune = balance.transit;
    const { reelMul } = stats;
    this.reelAuto = tune.reelAuto * reelMul * DT;
    this.reelK = tune.reelK * reelMul * DT;
    const [perfect = 1, good = 1, ok = 1, bad = 1] = balance.transit.windKeep ?? TUNING.windKeep;
    this.keep = [perfect, good, ok, bad];
    this.dockHold = spec.dock === null ? 0 : Math.ceil(spec.dock.holdSeconds * TICK_HZ - 1e-6);
  }

  /** Upper bound of a body's speed in the system, parents included, before the sim's cap. */
  private topBeta(i: number): number {
    let beta = 0;
    for (let j = i; j >= 0; j = this.spec.bodies[j]!.parent) {
      const o = this.spec.bodies[j]!.orbit;
      if (o === null) continue;
      const k = (TAU * o.a) / (o.period * Math.sqrt(1 - o.e * o.e) * C_SU);
      beta += k * (1 + o.e);
    }
    return beta;
  }

  private bodyPace(i: number): number {
    const b = this.spec.bodies[i]!;
    // The sim caps the reported velocity but not the position, so the cap must not be applied here.
    let pace = this.topBeta(i) * C_SU * DT;
    const p = b.pulsation;
    if (p !== null) {
      const size = Math.max(b.radius, b.anchor?.minRadius ?? 0);
      pace += ((size * Math.abs(p.amplitude) * TAU) / p.period) * DT;
    }
    return pace;
  }

  /** Makes sure that body positions are known up to and including `tick`. */
  private ensure(tick: number): void {
    const { bodies } = this;
    if (tick >= bodies.rows) bodies.grow(tick);
    this.rows = bodies.rows;
    this.table = bodies.table;
    this.time = bodies.time;
  }

  /** A second model of the same system. It shares the body table but has its own scratch state. */
  twin(): FlightModel {
    return new FlightModel(this.spec, this.stats, this.balance, this.bodies);
  }

  /** The free ship in a sim state. */
  shipFrom(s: TransitState, out: Ship): Ship {
    out.tick = s.tick;
    out.x = s.x;
    out.y = s.y;
    out.px = s.px;
    out.py = s.py;
    out.heat = s.heat;
    out.boost = Math.floor(s.res.boost);
    out.kicked = 0;
    for (let i = 0; i < s.hazardFlag.length; i++) {
      if (s.hazardFlag[i] === 1) out.kicked |= 1 << i;
    }
    out.ready = s.tick + Math.max(1, ticksToZero(Math.max(s.cooldown, s.stun)));
    out.dockTicks = Math.round(s.dockTimer * TICK_HZ);
    const v = s as SimState;
    out.sweepBody = v.sweepBody;
    out.sweep = v.tSweep;
    out.minR = v.visitMinR;
    out.earned = v.dwEarned;
    out.best = v.bodyBest.slice();
    out.over = 0;
    return out;
  }

  /* ---------- free flight ---------- */

  /**
   * Flies without input. With `press` = -1 it flies to the end and records every chance to grab a body in
   * `grabs`. Otherwise the button goes down on tick `press` and up again on tick `lift`: the flight stops
   * at the grab (`end` = Engaged, `at` = the state just before it), or goes on if there is none.
   * It is cut short (`end` = TimedOut) after tick `until`.
   */
  coast(from: Ship, press = -1, lift = Infinity, until = this.maxTick): End {
    const n = this.count;
    const { ring, grabMin, touch, heatRadius, pace, rowSize } = this;
    const record = press < 0;
    const s = copyShip(this.at, from);
    let x = s.x;
    let y = s.y;
    let k = s.tick;
    let visit = 0;
    let inRing = record;
    let ringBody = -1;
    let clearFrom = k + 1;
    this.grabCount = 0;
    let move = (C_SU * DT) / Math.sqrt(1 + s.px * s.px + s.py * s.py);
    let ship = hypot(s.px, s.py) * move;
    let end: End = End.TimedOut;
    const dockBody = this.spec.dock === null ? -1 : this.spec.dock.body;
    const dockRadius = this.spec.dock === null ? 0 : this.spec.dock.radius;
    while (k < until) {
      this.work++;
      const next = k + 1;
      if (next >= this.rows) this.ensure(next);
      const row = next * rowSize;
      const table = this.table;
      const armed = !record && next >= press && next < lift;
      let free = (this.rim - Math.sqrt(x * x + y * y)) / ship;
      if (!record && next < press) free = Math.min(free, press - next);
      let body = -1;
      let share = Infinity;
      let bodyDistance = 0;
      let busy = false;
      for (let i = 0; i < n; i++) {
        const o = row + i * BODY_STRIDE;
        const dx = x - table[o + X]!;
        const dy = y - table[o + Y]!;
        const d = Math.sqrt(dx * dx + dy * dy);
        const speed = ship + pace[i]!;
        const contact = d - table[o + RADIUS]! - touch[i]!;
        if (contact < free * speed) free = contact / speed;
        const zone = d - heatRadius[i]!;
        if (zone <= 0) busy = true;
        else if (heatRadius[i]! > 0 && zone < free * speed) free = zone / speed;
        const r = ring[i]!;
        if (i === s.sweepBody) {
          // The moment the ship leaves this ring must not be jumped over.
          if (d > r) s.sweepBody = -1;
          else if (r - d < free * speed) free = (r - d) / speed;
        }
        // Like the sim, a body whose sweep is used up does not block the grab of another one.
        if (r > 0 && (record || armed) && !this.isUsedUp(s, i)) {
          if (d > r) {
            if (d - r < free * speed) free = (d - r) / speed;
          } else {
            if (free > TUNING.ringStride) free = TUNING.ringStride;
            if (d >= grabMin[i]! * table[o + PULSE]!) {
              if (d / r < share) {
                share = d / r;
                body = i;
                bodyDistance = d;
              }
            } else free = 0;
          }
        }
        if (i === dockBody) {
          if (d - dockRadius <= speed) busy = true;
          else if (d - dockRadius < free * speed) free = (d - dockRadius) / speed;
        }
      }
      if (body >= 0) {
        // The first moment at which a grab works must not be jumped over.
        if (next < s.ready) free = Math.min(free, s.ready - next);
        if (armed) {
          if (next >= s.ready) {
            end = End.Engaged;
            this.holdBody = body;
            break;
          }
        } else if (record) {
          if (!inRing || body !== ringBody) {
            if (inRing && ringBody >= 0) clearFrom = next;
            visit += ringBody < 0 && k === from.tick ? 0 : 1;
          }
          inRing = true;
          ringBody = body;
          if (next >= s.ready) {
            s.tick = k;
            s.x = x;
            s.y = y;
            this.noteGrab(s, body, next, bodyDistance, clearFrom, visit);
          }
        }
      } else if (record) {
        if (inRing) clearFrom = next;
        inRing = false;
        ringBody = -1;
      }
      if (this.hasFields && !busy) {
        const f = this.fieldTicks(row, x, y, ship);
        if (f < 1) busy = true;
        else if (f < free) free = f;
      }
      if (this.hasHazards && !busy) {
        const h = this.hazardTicks(row, next, x, y, ship);
        if (h < 1) busy = true;
        else if (h < free) free = h;
      }

      if (!busy && free >= 1) {
        const jump = Math.min(Math.floor(free), until - k);
        x += s.px * move * jump;
        y += s.py * move * jump;
        s.heat = Math.max(0, s.heat - this.cool * jump);
        s.dockTicks = 0;
        k += jump;
        continue;
      }

      // One exact tick.
      if (this.hasFields) this.applyFields(row, this.time[next]!, x, y, s);
      if (busy) move = (C_SU * DT) / Math.sqrt(1 + s.px * s.px + s.py * s.py);
      x += s.px * move;
      y += s.py * move;
      k = next;
      if (this.settle(row, k, x, y, s, true)) {
        end = End.Hurt;
        break;
      }
      if (busy) {
        move = (C_SU * DT) / Math.sqrt(1 + s.px * s.px + s.py * s.py);
        ship = hypot(s.px, s.py) * move;
      }
      if (dockBody >= 0 && this.dockTick(row, x, y, s)) {
        end = End.Docked;
        break;
      }
      if (x * x + y * y >= this.rim * this.rim) {
        end = End.Exited;
        break;
      }
    }
    s.tick = k;
    s.x = x;
    s.y = y;
    this.end = end;
    return end;
  }

  private isUsedUp(s: Ship, body: number): boolean {
    return body === s.sweepBody && s.sweep >= this.stats.maxTetherAngle - TUNING.minSweepLeft;
  }

  /** Steers at full deflection for `ticks` ticks. Returns false when the ship is hurt or leaves. */
  turn(ship: Ship, steer: number, ticks: number): boolean {
    const tune = this.balance.transit;
    for (let i = 0; i < ticks; i++) {
      this.work++;
      const next = ship.tick + 1;
      if (next >= this.rows) this.ensure(next);
      const row = next * this.rowSize;
      if (ship.sweepBody >= 0) {
        const o = row + ship.sweepBody * BODY_STRIDE;
        const d = hypot(ship.x - this.table[o + X]!, ship.y - this.table[o + Y]!);
        if (d > this.ring[ship.sweepBody]!) ship.sweepBody = -1;
      }
      const rate =
        (tune.steerRate * this.stats.steerRateMul) / (1 + tune.steerMassK * rapidity(ship));
      const angle = -steer * rate * DT;
      const c = cos(angle);
      const n = sin(angle);
      const px = ship.px;
      ship.px = px * c - ship.py * n;
      ship.py = px * n + ship.py * c;
      if (this.hasFields) this.applyFields(row, this.time[next]!, ship.x, ship.y, ship);
      const move = (C_SU * DT) / Math.sqrt(1 + ship.px * ship.px + ship.py * ship.py);
      ship.x += ship.px * move;
      ship.y += ship.py * move;
      ship.tick = next;
      ship.dockTicks = 0;
      if (this.settle(row, next, ship.x, ship.y, ship, true)) return false;
      if (ship.x * ship.x + ship.y * ship.y >= this.rim * this.rim) return false;
    }
    return true;
  }

  private noteGrab(
    s: Ship,
    body: number,
    tick: number,
    distance: number,
    earliest: number,
    visit: number,
  ): void {
    let g = this.grabs[this.grabCount];
    if (g === undefined) {
      g = { body, tick, ship: blankShip(), earliest, distance, wBest: 0, visit };
      this.grabs.push(g);
    }
    this.grabCount++;
    g.body = body;
    g.tick = tick;
    copyShip(g.ship, s);
    g.earliest = earliest;
    g.distance = distance;
    g.visit = visit;
    const previous = this.grabCount > 1 ? this.grabs[this.grabCount - 2]! : null;
    // Only the first moment of a visit needs it: it hardly changes while the ship crosses the ring.
    if (previous !== null && previous.visit === visit) {
      g.wBest = previous.wBest;
      return;
    }
    const wound = this.windK * log(Math.max(1, this.ring[body]! / this.grabMin[body]!));
    const best = this.relativeRapidity(s, body, tick) + this.bodyRapidity(body, tick) * (1 + wound);
    // A body pays only what beats its best swing so far.
    const wIn = rapidity(s);
    g.wBest = best > wIn ? wIn + Math.max(0, best - wIn - (s.best[body] ?? 0)) : best;
  }

  relativeRapidity(s: Ship, body: number, tick: number): number {
    this.ensure(tick);
    const o = tick * this.rowSize + body * BODY_STRIDE;
    bodyVel.x = this.table[o + VX]!;
    bodyVel.y = this.table[o + VY]!;
    proper.x = s.px;
    proper.y = s.py;
    subVel(bodyVel, betaOfP(proper, vel), relVel);
    return atanh(hypot(relVel.x, relVel.y));
  }

  bodyRapidity(body: number, tick: number): number {
    const o = tick * this.rowSize + body * BODY_STRIDE;
    return atanh(hypot(this.table[o + VX]!, this.table[o + VY]!));
  }

  /** Contacts, hazards and heat of one tick. Returns true when the ship is hurt. */
  private settle(
    row: number,
    tick: number,
    x: number,
    y: number,
    s: Ship,
    isFree: boolean,
  ): boolean {
    const table = this.table;
    let heat = 0;
    for (let i = 0; i < this.count; i++) {
      const o = row + i * BODY_STRIDE;
      const dx = x - table[o + X]!;
      const dy = y - table[o + Y]!;
      const sq = dx * dx + dy * dy;
      const reach = table[o + RADIUS]! + this.touch[i]!;
      if (reach > 0 && sq <= reach * reach) return true;
      const zone = this.heatRadius[i]!;
      if (zone > 0 && sq < zone * zone) {
        const depth = (zone - Math.sqrt(sq)) / (zone - table[o + RADIUS]!);
        heat += this.heatRate[i]! * clamp(depth, 0, 1);
      }
    }
    if (this.hasHazards) {
      const h = this.applyHazards(row, tick, x, y, s, isFree);
      if (h < 0) return true;
      heat += h;
    }
    if (heat > 0) {
      s.heat += heat * this.stats.heatMul * DT;
      return s.heat >= 1;
    }
    s.heat = Math.max(0, s.heat - this.cool);
    return false;
  }

  private dockTick(row: number, x: number, y: number, s: Ship): boolean {
    const goal = this.spec.dock!;
    const o = row + goal.body * BODY_STRIDE;
    if (hypot(x - this.table[o + X]!, y - this.table[o + Y]!) > goal.radius) {
      s.dockTicks = 0;
      return false;
    }
    bodyVel.x = this.table[o + VX]!;
    bodyVel.y = this.table[o + VY]!;
    proper.x = s.px;
    proper.y = s.py;
    subVel(bodyVel, betaOfP(proper, vel), relVel);
    s.dockTicks = hypot(relVel.x, relVel.y) <= goal.maxRelBeta ? s.dockTicks + 1 : 0;
    return s.dockTicks >= this.dockHold;
  }

  private limitSpeed(s: Ship): void {
    const m = hypot(s.px, s.py);
    if (m > 0 && (m > this.pMax || m < this.pMin)) {
      const f = (m > this.pMax ? this.pMax : this.pMin) / m;
      s.px *= f;
      s.py *= f;
    }
  }

  /* ---------- fields ---------- */

  /** Ticks for which no field can touch the ship. */
  private fieldTicks(row: number, x: number, y: number, ship: number): number {
    const fields = this.spec.fields;
    let ticks = Infinity;
    for (let i = 0; i < fields.length; i++) {
      const b = fields[i]!.body;
      const o = row + b * BODY_STRIDE;
      const dx = x - this.table[o + X]!;
      const dy = y - this.table[o + Y]!;
      const gap = Math.sqrt(dx * dx + dy * dy) - this.fieldReach[i]!;
      if (gap <= 0) return 0;
      ticks = Math.min(ticks, gap / (ship + this.pace[b]!));
    }
    return ticks;
  }

  private applyFields(row: number, t: number, x: number, y: number, s: Ship): void {
    const fields = this.spec.fields;
    let ax = 0;
    let ay = 0;
    let keep = 1;
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i]!;
      const o = row + f.body * BODY_STRIDE;
      const dx = x - this.table[o + X]!;
      const dy = y - this.table[o + Y]!;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > this.fieldReach[i]! || d === 0) continue;
      let push = 0;
      switch (f.kind) {
        case 'gravity':
          push = -f.mu / (d * d + f.soft * f.soft);
          break;
        case 'wind':
          push = f.strength * (1 - d / f.radius);
          break;
        case 'drag':
          if (d >= f.inner) keep *= 1 - f.k * DT;
          break;
        case 'gwave':
          push = f.amplitude * cos(2 * (atan2(dy, dx) - f.omega * t) + (TAU * d) / f.wavelength);
          break;
      }
      ax += (push * dx) / d;
      ay += (push * dy) / d;
    }
    s.px = (s.px + ax * DT) * keep;
    s.py = (s.py + ay * DT) * keep;
    this.limitSpeed(s);
  }

  /* ---------- hazards ---------- */

  /** Ticks for which no hazard can touch a ship moving at most `ship` su per tick. */
  private hazardTicks(row: number, tick: number, x: number, y: number, ship: number): number {
    const hazards = this.spec.hazards;
    const t = this.time[tick]!;
    let ticks = Infinity;
    for (let i = 0; i < hazards.length && ticks >= 1; i++) {
      const h = hazards[i]!;
      const o = row + h.body * BODY_STRIDE;
      const dx = x - this.table[o + X]!;
      const dy = y - this.table[o + Y]!;
      const d = Math.sqrt(dx * dx + dy * dy);
      const speed = ship + this.pace[h.body]!;
      switch (h.kind) {
        case 'beam':
          if (d > h.length) ticks = Math.min(ticks, (d - h.length) / speed);
          else if (d < h.innerRadius) ticks = Math.min(ticks, (h.innerRadius - d) / speed);
          else return 0;
          break;
        case 'flare':
          ticks = Math.min(ticks, flareTicks(h, t, d, this.table[o + RADIUS]!, speed));
          break;
        case 'belt':
          ticks = Math.min(ticks, beltTicks(h, t, dx, dy, d, speed));
          break;
        case 'shell':
          ticks = Math.min(
            ticks,
            frontTicks(
              t,
              h.t0,
              h.speed * (t - h.t0),
              h.maxRadius,
              d,
              h.thickness / 2,
              speed,
              h.speed,
            ),
          );
          break;
        case 'jet': {
          if (d > h.length) {
            ticks = Math.min(ticks, (d - h.length) / speed);
            break;
          }
          const off = Math.abs(wrapPi(atan2(dy, dx) - h.angle)) - h.halfWidth;
          if (off <= 0) return 0;
          ticks = Math.min(ticks, (d * sin(Math.min(off, TAU / 4))) / speed);
          break;
        }
      }
    }
    return ticks;
  }

  /** Heat per second from the hazards, or -1 when one of them hits. May push a free ship. */
  private applyHazards(
    row: number,
    tick: number,
    x: number,
    y: number,
    s: Ship,
    isFree: boolean,
  ): number {
    const hazards = this.spec.hazards;
    const t = this.time[tick]!;
    let heat = 0;
    for (let i = 0; i < hazards.length; i++) {
      const h = hazards[i]!;
      const o = row + h.body * BODY_STRIDE;
      const dx = x - this.table[o + X]!;
      const dy = y - this.table[o + Y]!;
      const d = Math.sqrt(dx * dx + dy * dy);
      switch (h.kind) {
        case 'beam': {
          if (d < h.innerRadius || d > h.length || d === 0) break;
          const angle = atan2(dy, dx) - h.phase0 - h.angVel * t;
          const reach = h.halfWidth + SHIP_RADIUS_SU / d;
          for (let j = 0; j < h.count; j++) {
            if (Math.abs(wrapPi(angle - (j * TAU) / h.count)) <= reach) return -1;
          }
          break;
        }
        case 'flare': {
          const surface = this.table[o + RADIUS]!;
          for (let j = 0; j < h.events.length; j++) {
            const e = h.events[j]!;
            if (t < e.t0) continue;
            const front = surface + e.speed * (t - e.t0);
            if (front > e.range || Math.abs(d - front) > e.thickness / 2 + SHIP_RADIUS_SU) continue;
            if (Math.abs(wrapPi(atan2(dy, dx) - e.angle)) <= e.halfWidth) return -1;
          }
          break;
        }
        case 'belt':
          if (beltTicks(h, t, dx, dy, d, 1) <= 0) return -1;
          break;
        case 'shell': {
          const front = h.speed * (t - h.t0);
          if (front <= 0 || front >= h.maxRadius || Math.abs(d - front) > h.thickness / 2) break;
          heat += h.heat;
          if ((s.kicked & (1 << i)) !== 0) break;
          s.kicked |= 1 << i;
          if (isFree && d > 0) {
            s.px += (h.kick * dx) / d;
            s.py += (h.kick * dy) / d;
            this.limitSpeed(s);
          }
          break;
        }
        case 'jet': {
          if (!isFree || d < h.innerRadius || d > h.length) break;
          if (Math.abs(wrapPi(atan2(dy, dx) - h.angle)) > h.halfWidth) break;
          const push = h.dwPerSecond * Math.sqrt(1 + s.px * s.px + s.py * s.py) * DT;
          s.px += push * cos(h.angle);
          s.py += push * sin(h.angle);
          this.limitSpeed(s);
          heat += h.heatRate;
          break;
        }
      }
    }
    return heat;
  }

  /* ---------- tether ---------- */

  /**
   * Grabs `body` on tick `tick` from the free state `from` and holds for as long as that is possible.
   * Fills the hold record. With `boost` a charge is fired on the first tick of the swing.
   * `reel` is the reel input during the whole hold.
   */
  swing(from: Ship, body: number, tick: number, boost = false, reel = 0): void {
    this.ensure(tick + 1);
    const o = tick * this.rowSize + body * BODY_STRIDE;
    const dx = from.x - this.table[o + X]!;
    const dy = from.y - this.table[o + Y]!;
    const d = Math.sqrt(dx * dx + dy * dy);
    bodyVel.x = this.table[o + VX]!;
    bodyVel.y = this.table[o + VY]!;
    proper.x = from.px;
    proper.y = from.py;
    subVel(bodyVel, betaOfP(proper, vel), relVel);
    const cross = dx * relVel.y - dy * relVel.x;
    const dir = Math.abs(cross) < TUNING.radialEps * d || cross > 0 ? 1 : -1;
    const wRel = this.clampWRel(atanh(hypot(relVel.x, relVel.y)));
    const s = copyShip(this.at, from);
    this.holdCount = 0;
    this.holdDocked = false;
    this.holdOverheated = false;
    // The sim does not move the ship on the tick of the grab, but everything else still happens.
    if (this.settle(tick * this.rowSize, tick, from.x, from.y, s, false)) return;
    const again = body === from.sweepBody;
    const sweep = again ? from.sweep : 0;
    const minR = again ? from.minR : d;
    this.holdWIn = rapidity(from);
    this.holdBest = from.best;
    this.holdOver = from.over;
    this.kickBefore = 0;
    this.kick = 0;
    this.record(from.x, from.y, atan2(dy, dx), d, wRel, s, sweep, minR, 0, 0);
    const dock = this.spec.dock;
    const docking = dock !== null && dock.body === body && tanh(wRel) <= dock.maxRelBeta;
    const docked = docking ? from.dockTicks + 1 : 0;
    this.runHold(
      s,
      body,
      tick,
      dir,
      wRel,
      d,
      atan2(dy, dx),
      sweep,
      minR,
      0,
      0,
      boost,
      docked,
      reel,
    );
  }

  /** Continues a tether that already exists in a sim state. */
  swingFrom(state: TransitState, reel = 0): void {
    const s = this.shipFrom(state, this.at);
    this.ensure(state.tick + 1);
    this.holdCount = 0;
    this.holdDocked = false;
    this.holdOverheated = false;
    this.holdWIn = state.tWIn;
    this.holdBest = s.best;
    this.holdOver = 0;
    this.kickBefore = (state as SimState)._kick;
    this.kick = this.kickBefore;
    const { tAngle, tRadius, tWRel, windUp, _windCut } = state as SimState;
    this.record(state.x, state.y, tAngle, tRadius, tWRel, s, s.sweep, s.minR, windUp, _windCut);
    this.runHold(
      s,
      state.tBody,
      state.tick,
      state.tDir,
      state.tWRel,
      state.tRadius,
      state.tAngle,
      s.sweep,
      s.minR,
      windUp,
      _windCut,
      false,
      s.dockTicks,
      reel,
    );
  }

  private runHold(
    s: Ship,
    body: number,
    tick: number,
    dir: number,
    wRel0: number,
    radius0: number,
    angle0: number,
    sweep0: number,
    minR0: number,
    windUp0: number,
    cut0: number,
    boost: boolean,
    dockTicks0: number,
    reelInput: number,
  ): void {
    const b = this.spec.bodies[body]!;
    const { spin, decay } = b;
    this.holdTick = tick;
    this.holdBody = body;
    this.holdDir = dir;
    this.holdBoost = s.boost - (boost ? 1 : 0);
    let wRel = wRel0;
    let radius = radius0;
    let angle = angle0;
    let sweep = sweep0;
    let sine = sin(angle);
    let cosine = cos(angle);
    const dock = this.spec.dock;
    const canDock = dock !== null && dock.body === body;
    let dockTicks = dockTicks0;
    let quiet = 0;
    // Reeling. While nothing limits it, every tick shortens the line in the same ratio.
    const rate = canDock ? 0 : this.reelAuto + this.reelK * reelInput;
    // Negative when the line is let out: below the record of the visit that costs speed, like in the sim.
    const shrinkPerTick = log(1 / (1 - rate));
    // Left alone the line stops short of the body's heat zone. Only the player's own reeling goes deeper.
    const stop = b.heat === null || reelInput > 0 ? 0 : b.heat.radius * TUNING.heatMargin;
    const payOut = Math.max(this.reelAuto, -rate);
    const ringRadius = this.ring[body]!;
    let minR = minR0;
    let windUp = windUp0;
    let cut = cut0;
    let turn = ((C_SU * tanh(wRel)) / radius) * DT;
    const alwaysExact = decay !== null || b.pulsation !== null;
    for (let k = tick + 1; this.holdCount <= TUNING.maxHoldTicks; k++) {
      this.holdOverheated = sweep >= this.stats.maxTetherAngle;
      if (this.holdOverheated || k >= this.maxTick) return;
      this.work++;
      if (k >= this.rows) this.ensure(k);
      const row = k * this.rowSize;
      const o = row + body * BODY_STRIDE;
      const minRadius = this.grabMin[body]! * this.table[o + PULSE]!;
      if (spin !== null || decay !== null) {
        if (spin !== null && radius < spin.zoneRadius) {
          const depth = clamp((spin.zoneRadius - radius) / (spin.zoneRadius - minRadius), 0, 1);
          wRel = this.clampWRel(wRel + spin.sense * dir * spin.rate * depth * DT);
        }
        if (decay !== null && radius < decay.iscoRadius) {
          const depth = clamp((decay.iscoRadius - radius) / (decay.iscoRadius - minRadius), 0, 1);
          radius -= decay.rate * depth * DT;
        }
      }
      const freely = radius * (1 - rate);
      let wanted = Math.max(freely, stop);
      if (radius < stop) {
        // A line that starts inside the zone pays out by itself, except around a body that pulls the ship in.
        wanted = decay === null ? Math.min(stop, radius * (1 + payOut)) : Math.max(freely, radius);
      }
      const sinking = decay !== null && radius < minRadius;
      const next = clamp(wanted, sinking ? radius : minRadius, ringRadius);
      if (next < minR) {
        const free = next === freely && radius <= minR;
        const shrink = free ? shrinkPerTick : log(Math.min(radius, minR) / next);
        // A moving body gives some of its own speed, measured in the system on this very tick.
        const gain = this.windTop[body]! > 0 ? this.windK * this.bodyRapidity(body, k) * shrink : 0;
        windUp += gain;
        cut += Math.max(0, wRel + gain - this.balance.run.maxW);
        wRel = this.clampWRel(wRel + gain);
        minR = next;
      }
      radius = next;
      turn = ((C_SU * tanh(wRel)) / radius) * DT;
      angle += dir * turn;
      sweep += turn;
      sine = sin(angle);
      cosine = cos(angle);
      if (boost && k === tick + 1) {
        const depth = clamp((ringRadius - radius) / (ringRadius - minRadius), 0, 1);
        const oberth = Math.min(this.stats.oberthCap, 1 + this.balance.transit.oberthK * depth);
        const before = wRel;
        wRel = this.clampWRel(wRel + this.stats.boostDw * oberth);
        // The kick is wind-up too: the release decides how much of it is kept.
        this.kick = this.kickBefore + wRel - before;
        windUp += wRel - before;
        if (!canDock) {
          // The charge also pulls the line in, which winds the ship up like reeling does.
          const { boostReel } = this.balance.transit as { boostReel?: number };
          const pull = radius * (1 - (boostReel ?? TUNING.boostReel));
          const low = decay !== null && radius < minRadius ? radius : minRadius;
          const pulled = clamp(pull, low, ringRadius);
          if (pulled < minR) {
            const gain =
              this.windK * this.bodyRapidity(body, k) * log(Math.min(radius, minR) / pulled);
            windUp += gain;
            cut += Math.max(0, wRel + gain - this.balance.run.maxW);
            wRel = this.clampWRel(wRel + gain);
            minR = pulled;
          }
          radius = pulled;
        }
      }
      const x = this.table[o + X]! + radius * cosine;
      const y = this.table[o + Y]! + radius * sine;
      if (quiet > 0 && !alwaysExact) {
        quiet--;
        s.heat = Math.max(0, s.heat - this.cool);
      } else {
        if (this.settle(row, k, x, y, s, false)) return;
        quiet = this.quietTicks(row, k, x, y, body, wRel, radius, rate);
      }
      this.record(x, y, angle, radius, wRel, s, sweep, minR, windUp, cut);
      if (canDock) {
        dockTicks = tanh(wRel) <= dock.maxRelBeta ? dockTicks + 1 : 0;
        if (dockTicks >= this.dockHold) {
          this.holdDocked = true;
          return;
        }
      }
    }
  }

  /** Ticks after this one in which a tethered ship cannot meet anything, its own body's heat included. */
  private quietTicks(
    row: number,
    tick: number,
    x: number,
    y: number,
    own: number,
    wRel: number,
    radius: number,
    rate: number,
  ): number {
    // The most that spinning zones and reeling in can still make of the speed.
    const least = this.grabMin[own]!;
    const wound = rate > 0 && least > 0 ? this.windTop[own]! * log(Math.max(1, radius / least)) : 0;
    const beta = this.spec.bodies[own]!.spin !== null || least <= 0 ? 1 : tanh(wRel + wound);
    const inward = Math.abs(rate) * (rate > 0 ? radius : this.ring[own]!);
    const ship = beta * C_SU * DT + inward + this.pace[own]!;
    let ticks = Infinity;
    for (let i = 0; i < this.count; i++) {
      const o = row + i * BODY_STRIDE;
      const dx = x - this.table[o + X]!;
      const dy = y - this.table[o + Y]!;
      const d = Math.sqrt(dx * dx + dy * dy);
      const reach = Math.max(this.table[o + RADIUS]! + this.touch[i]!, this.heatRadius[i]!);
      if (d <= reach) return 0;
      if (i === own) {
        if (rate > 0 && least < reach) ticks = Math.min(ticks, (d - reach) / inward);
      } else ticks = Math.min(ticks, (d - reach) / (ship + this.pace[i]!));
    }
    if (this.hasHazards) ticks = Math.min(ticks, this.hazardTicks(row, tick, x, y, ship));
    // The gap is measured after this tick's move, so one tick less than for a coasting ship is safe.
    return Math.max(0, Math.floor(Math.min(ticks, TUNING.maxHoldTicks)) - 1);
  }

  private record(
    x: number,
    y: number,
    angle: number,
    radius: number,
    wRel: number,
    ship: Ship,
    sweep: number,
    minR: number,
    windUp: number,
    cut: number,
  ): void {
    const o = this.holdCount * HOLD_STRIDE;
    const h = this.hold;
    h[o] = x;
    h[o + 1] = y;
    h[o + 2] = angle;
    h[o + 3] = radius;
    h[o + 4] = wRel;
    h[o + 5] = ship.heat;
    h[o + 6] = ship.kicked;
    h[o + 7] = sweep;
    h[o + 8] = minR;
    h[o + 9] = windUp;
    h[o + 10] = cut;
    this.holdCount++;
  }

  private clampWRel(w: number): number {
    return clamp(w, TUNING.minWRel, this.balance.run.maxW);
  }

  /** Radians swept by hold entry i. */
  sweepAt(i: number): number {
    return this.hold[i * HOLD_STRIDE + 7]! - this.hold[7]!;
  }

  /** Rapidity after letting go at `angle` with body-frame rapidity `wRel`. Leaves the velocity in `proper`. */
  private exitAt(angle: number, wRel: number): number {
    const speed = this.holdDir * tanh(wRel);
    relVel.x = -sin(angle) * speed;
    relVel.y = cos(angle) * speed;
    pOfBeta(addVel(bodyVel, relVel, vel), proper);
    return asinh(hypot(proper.x, proper.y));
  }

  /** `taken` is what the swing takes of the body's own speed, `possible` all of that speed. */
  private keptShare(taken: number, possible: number): number {
    const [perfect, good, ok, bad] = this.keep;
    if (taken < -TUNING.dwNoise) return bad;
    if (possible <= TUNING.minPossibleGain) return ok;
    const share = taken / possible;
    const t = this.balance.transit;
    if (share >= t.qualityPerfect) return perfect;
    if (share >= t.qualityGood) return good;
    return share >= t.qualityOk ? ok : bad;
  }

  /** Counts a swing for the medal if it is the best on its body so far. */
  private bank(out: Ship, gain: number): void {
    const before = this.holdBest;
    out.best = before;
    if (gain > (before[this.holdBody] ?? 0)) {
      const best = before.slice();
      best[this.holdBody] = gain;
      out.best = best;
    }
    out.earned = 0;
    for (const b of out.best) out.earned += b;
  }

  /**
   * Lets go on tick `holdTick + i + 1` and writes the free ship after that tick. Returns its rapidity, or
   * -1 when the release tick itself hurts.
   */
  letGo(i: number, out: Ship): number {
    const o = i * HOLD_STRIDE;
    const h = this.hold;
    const tick = this.holdTick + i;
    this.ensure(tick + 1);
    const u = tick * this.rowSize + this.holdBody * BODY_STRIDE;
    bodyVel.x = this.table[u + VX]!;
    bodyVel.y = this.table[u + VY]!;
    const angle = h[o + 2]!;
    const wIn = this.holdWIn;
    const cut = h[o + 10]!;
    const wound = h[o + 9]! - cut;
    // Graded by the swing without its wind-up. The grade decides how much of the wind-up is kept.
    const plain = this.clampWRel(h[o + 4]! - wound);
    const keep = this.keptShare(
      this.exitAt(angle, plain) - plain,
      this.bodyRapidity(this.holdBody, tick),
    );
    // At most the spin itself: something may have braked the ship to less than what it wound up.
    const free = this.exitAt(angle, Math.min(h[o + 4]!, plain + keep * wound));
    out.tick = tick + 1;
    out.x = h[o]!;
    out.y = h[o + 1]!;
    // The body pays what beats its best swing so far, and the kept part of a boost in any case.
    const gain = Math.max(0, free - wIn) + keep * cut;
    const kick = i === 0 ? this.kickBefore : this.kick;
    const due =
      wIn + Math.max(gain - (this.holdBest[this.holdBody] ?? 0), Math.min(gain, keep * kick));
    const scale = free > wIn ? sinh(Math.min(free, due)) / sinh(free) : 1;
    out.px = proper.x * scale;
    out.py = proper.y * scale;
    this.limitSpeed(out);
    out.over = this.holdOver + Math.max(0, (free > wIn ? due : free) - rapidity(out));
    this.bank(out, gain);
    out.sweepBody = this.holdBody;
    out.sweep = h[o + 7]!;
    out.minR = h[o + 8]!;
    out.heat = h[o + 5]!;
    out.kicked = h[o + 6]!;
    out.boost = this.holdBoost;
    out.ready = out.tick + this.cooldownTicks;
    out.dockTicks = 0;
    if (this.settle(out.tick * this.rowSize, out.tick, out.x, out.y, out, true)) return -1;
    return rapidity(out);
  }
}

export const rapidity = (s: Ship): number => asinh(hypot(s.px, s.py));
export const bearingOf = (s: Ship): number => atan2(s.px, s.py);

/** Ticks until a countdown of `seconds` reads zero, counted the way the sim counts. */
function ticksToZero(seconds: number): number {
  let left = seconds;
  let ticks = 0;
  while (left > TUNING.timerSlack) {
    left -= DT;
    ticks++;
  }
  return ticks;
}

/** Ticks until a circular front of half-thickness `half` can reach distance `d`. */
function frontTicks(
  t: number,
  t0: number,
  front: number,
  maxRadius: number,
  d: number,
  half: number,
  speed: number,
  frontSpeed: number,
): number {
  if (t < t0) return Math.max(1, (t0 - t) * TICK_HZ);
  if (front > maxRadius + frontSpeed * DT) return Infinity;
  return Math.max(0, Math.abs(d - front) - half) / (speed + frontSpeed * DT);
}

type Hazard<K extends HazardSpec['kind']> = Extract<HazardSpec, { kind: K }>;

function flareTicks(
  h: Hazard<'flare'>,
  t: number,
  d: number,
  surface: number,
  speed: number,
): number {
  let ticks = Infinity;
  for (let i = 0; i < h.events.length; i++) {
    const e = h.events[i]!;
    const front = surface + e.speed * (t - e.t0);
    const half = e.thickness / 2 + SHIP_RADIUS_SU;
    ticks = Math.min(ticks, frontTicks(t, e.t0, front, e.range, d, half, speed, e.speed));
  }
  return ticks;
}

interface Belt {
  angVel: Float64Array;
  /** Distances between which a ship can touch a rock, and the fastest rock in su per tick. */
  inner: number;
  outer: number;
  pace: number;
}
/** Nearer than this many ticks the rocks are looked at one by one. */
const BELT_NEAR = 2;
const belts = new WeakMap<Hazard<'belt'>, Belt>();

function beltOf(h: Hazard<'belt'>): Belt {
  let belt = belts.get(h);
  if (belt !== undefined) return belt;
  belt = { angVel: new Float64Array(h.rocks.length), inner: Infinity, outer: 0, pace: 0 };
  h.rocks.forEach((rock, i) => {
    const ratio = h.rRef / rock.r;
    const angVel = h.angVelRef * ratio * Math.sqrt(ratio);
    const reach = rock.radius + SHIP_RADIUS_SU;
    belt.angVel[i] = angVel;
    belt.inner = Math.min(belt.inner, rock.r - reach);
    belt.outer = Math.max(belt.outer, rock.r + reach);
    belt.pace = Math.max(belt.pace, Math.abs(angVel) * rock.r * DT);
  });
  belts.set(h, belt);
  return belt;
}

/** Ticks until any rock can be reached. 0 or less means contact now. */
function beltTicks(
  h: Hazard<'belt'>,
  t: number,
  dx: number,
  dy: number,
  d: number,
  speed: number,
): number {
  let ticks = Infinity;
  const belt = beltOf(h);
  const outside = Math.max(belt.inner - d, d - belt.outer) / (speed + belt.pace);
  if (outside > BELT_NEAR) return outside;
  for (let i = 0; i < h.rocks.length; i++) {
    const rock = h.rocks[i]!;
    const reach = rock.radius + SHIP_RADIUS_SU;
    const angVel = belt.angVel[i]!;
    const closing = speed + Math.abs(angVel) * rock.r * DT;
    const radial = Math.abs(d - rock.r) - reach;
    if (radial >= ticks * closing) continue;
    if (radial > closing * TUNING.rockNearTicks) {
      ticks = radial / closing;
      continue;
    }
    const angle = rock.angle0 + h.dir * angVel * t;
    const rx = dx - rock.r * cos(angle);
    const ry = dy - rock.r * sin(angle);
    ticks = Math.min(ticks, (Math.sqrt(rx * rx + ry * ry) - reach) / closing);
  }
  return ticks;
}
