/**
 * The simple strategy of 07-economy-and-difficulty.md section 5: what a careful beginner can count on.
 * A few swings, each chosen after seeing where the last one left the ship, a little steering in between,
 * and timing that may be off on every press and release. A swing only counts when every timing tried leads
 * to a state from which the required gain can be reached, by coasting out or by further swings that pass
 * the same test. So a move that `choose` returns can always be followed by another one.
 */
import {
  bearingOf,
  blankShip,
  copyShip,
  End,
  type FlightModel,
  rapidity,
  type Ship,
} from './model';
import { acceptable, type Goal, type Steps, type Swing } from './search';

const TUNING = {
  /** Steering tried before each swing, ticks at full deflection. */
  turns: [12, 26, 45, 70, 100],
  /** Moments to grab per visit to a ring. The first is always the pre-held one. */
  grabs: 4,
  releases: 30,
  minSweep: 0.15,
  /** Same meaning as in search.ts. */
  leadTicks: 30,
  /** Swings that get the full timing test, and how many of those are followed up, by swings left. */
  tested: 60,
  followed: [6, 8, 10],
  /** Release errors tried, in units of the largest one. Presses are tried early, exact and late. */
  lateness: [-1, -0.5, 0, 0.5, 1],
  /** Positions evaluated per call from outside before the strategy gives up. */
  effort: 16_000_000,
  /** At most this many tested swings with the same body and turn. */
  perGroup: 5,
  /** How much of the next swing's possible gain counts when a state is judged at a glance. */
  hope: 0.4,
  /** Glance value lost when the ship cannot simply coast out from a state. */
  strandedCost: 0.12,
  dockValue: 100,
  dockHoldOn: 30,
};

export interface Turn {
  steer: 1 | -1;
  ticks: number;
}

export interface Move {
  turn: Turn | null;
  /** null = coast out of the system. */
  swing: Swing | null;
  /** The lowest medal progress (`dwEarned`) that any of the timings tried leads to. Never below what was asked for. */
  worst: number;
}

export interface StrategyLimits {
  goal: Goal;
  /** Timing error, ticks. */
  jitter: number;
  /** Fuel burnt per tick of full steering. */
  fuelPerTick: number;
}

interface Candidate {
  turn: Turn | null;
  swing: Swing;
  start: Ship;
  glance: number;
  docks: boolean;
  /** Medal progress on coasting out right after exact timing, or -Infinity. */
  out: number;
}

/** Where one of the timings leaves the ship. */
interface State {
  ship: Ship;
  glance: number;
  out: number;
}

interface Root {
  turn: Turn | null;
  ship: Ship;
}

export class SimpleStrategy {
  constructor(
    private readonly model: FlightModel,
    private readonly limits: StrategyLimits,
  ) {}

  /**
   * A next move from `ship` after which medal progress `need` stays within reach, or null.
   * Plans of few swings are looked for first, because a deep search can run out of effort where a short plan
   * exists. It also means that what was proven with n swings is found again after the first of them.
   */
  *choose(ship: Ship, swings: number, fuel: number, need: number): Steps<Move | null> {
    for (let most = Math.min(1, swings); most <= swings; most++) {
      this.stopAt = this.model.work + TUNING.effort;
      const move = yield* this.search(ship, most, fuel, need);
      if (move !== null) return move;
    }
    return null;
  }

  private stopAt = 0;

  private *search(ship: Ship, swings: number, fuel: number, need: number): Steps<Move | null> {
    const roots = this.roots(ship, fuel);
    let best: Move | null = null;
    for (const root of roots) {
      const w = this.wayOut(root.ship);
      if (w >= need && w > (best?.worst ?? -Infinity)) {
        best = { turn: root.turn, swing: null, worst: w };
      }
    }
    if (best !== null || swings === 0) return best;
    const all: Candidate[] = [];
    for (const root of roots) {
      this.list(root, swings - 1, all);
      yield;
    }
    const open: { c: Candidate; states: State[] }[] = [];
    for (const c of shortlist(all, need)) {
      const states = this.test(c, swings - 1);
      yield;
      if (states === null) continue;
      if (c.docks) return { turn: c.turn, swing: c.swing, worst: TUNING.dockValue };
      const worst = Math.min(...states.map((q) => q.out));
      if (worst >= need && worst > (best?.worst ?? -Infinity)) {
        best = { turn: c.turn, swing: c.swing, worst };
      }
      states.sort((a, b) => a.glance - b.glance);
      open.push({ c, states });
    }
    // One swing that is enough whatever the timing is the simplest plan of all.
    if (best !== null || swings === 1) return best;
    open.sort((a, b) => b.states[0]!.glance - a.states[0]!.glance);
    const follow = TUNING.followed[Math.min(swings, TUNING.followed.length) - 1]!;
    for (const { c, states } of open.slice(0, follow)) {
      const left = fuel - (c.turn?.ticks ?? 0) * this.limits.fuelPerTick;
      let worst = Infinity;
      for (const { ship: state, out } of states) {
        if (this.model.work > this.stopAt) return null;
        const next: Move | null =
          out >= need ? null : yield* this.search(state, swings - 1, left, need);
        worst = Math.min(worst, next?.worst ?? out);
        if (worst < need) break;
      }
      if (worst >= need) return { turn: c.turn, swing: c.swing, worst };
    }
    return null;
  }

  /** The ship after a move made with exact timing, or null when it has docked or was hurt. */
  after(ship: Ship, move: Move): Ship | null {
    const next = this.turned(ship, move.turn);
    if (next === null || move.swing === null) return next;
    return this.fly(next, move.swing, 0, 0) === 'free' ? copyShip(blankShip(), this.out) : null;
  }

  private readonly out = blankShip();

  private roots(ship: Ship, fuel: number): Root[] {
    const roots: Root[] = [{ turn: null, ship: copyShip(blankShip(), ship) }];
    for (const steer of [1, -1] as const) {
      let from = copyShip(blankShip(), ship);
      let done = 0;
      for (const ticks of TUNING.turns) {
        if (ticks * this.limits.fuelPerTick > fuel + 1e-9) break;
        from = copyShip(blankShip(), from);
        if (!this.model.turn(from, steer, ticks - done)) break;
        done = ticks;
        roots.push({ turn: { steer, ticks }, ship: from });
      }
    }
    return roots;
  }

  private turned(ship: Ship, turn: Turn | null): Ship | null {
    const next = copyShip(blankShip(), ship);
    return turn === null || this.model.turn(next, turn.steer, turn.ticks) ? next : null;
  }

  /** Rapidity at the rim after coasting, or -Infinity when that is no good end. */
  private wayOut(ship: Ship): number {
    const { goal } = this.limits;
    const end = this.model.coast(ship);
    if (goal.dockBody >= 0) return end === End.Docked ? TUNING.dockValue : -Infinity;
    const at = this.model.at;
    return end === End.Exited && acceptable(goal, bearingOf(at)) ? at.earned : -Infinity;
  }

  /** Medal progress on coasting out of the state last passed to `glance`, or -Infinity. */
  private lastOut = -Infinity;

  /** Value of a state without searching: the way out, or the chance to get back on course. */
  private glance(ship: Ship, swings: number): number {
    const { goal } = this.limits;
    const out = this.wayOut(ship);
    this.lastOut = out;
    const w = rapidity(ship);
    let hope = -Infinity;
    if (swings > 0) {
      const { grabs, grabCount } = this.model;
      for (let i = 0; i < grabCount; i++) {
        const g = grabs[i]!;
        if (g.visit === 0) continue;
        hope = Math.max(hope, g.body === goal.dockBody ? 1 : TUNING.hope * (g.wBest - w));
      }
    }
    if (out > -Infinity) return out + Math.max(0, hope);
    // A course that leaves in the wrong direction or hits something late can still be steered.
    return (goal.dockBody >= 0 ? 0 : ship.earned) + Math.max(0, hope) - TUNING.strandedCost;
  }

  /** Adds every swing from a root, flown with exact timing. */
  private list(root: Root, swingsLeft: number, out: Candidate[]): void {
    const model = this.model;
    model.coast(root.ship);
    const picks: { body: number; tick: number; press: number; ship: Ship }[] = [];
    const { grabs, grabCount } = model;
    for (let from = 0; from < grabCount; ) {
      let to = from + 1;
      let closest = from;
      while (to < grabCount && grabs[to]!.visit === grabs[from]!.visit) {
        if (grabs[to]!.distance < grabs[closest]!.distance) closest = to;
        to++;
      }
      if (grabs[from]!.visit > 0 || root.ship.tick === 0) {
        let last = -1;
        for (let k = 0; k < TUNING.grabs; k++) {
          const i = from + Math.round(((closest - from) * k) / (TUNING.grabs - 1));
          if (i === last) continue;
          last = i;
          const g = grabs[i]!;
          const press = k === 0 ? Math.max(g.earliest, g.tick - TUNING.leadTicks) : g.tick;
          picks.push({ body: g.body, tick: g.tick, press, ship: copyShip(blankShip(), g.ship) });
        }
      }
      from = to;
    }
    const ship = blankShip();
    for (const p of picks) {
      model.swing(p.ship, p.body, p.tick);
      const count = model.holdCount;
      if (count === 0) continue;
      const base = { turn: root.turn, start: root.ship };
      const swing = { body: p.body, press: p.press, boost: false, reel: 0 as const };
      if (model.holdDocked && this.limits.goal.dockBody >= 0) {
        const release = p.tick + count + TUNING.dockHoldOn;
        const glance = TUNING.dockValue - p.tick / model.maxTick;
        out.push({ ...base, swing: { ...swing, release }, glance, docks: true, out: Infinity });
        continue;
      }
      const total = model.sweepAt(count - 1);
      const step = Math.max(0, total - TUNING.minSweep) / TUNING.releases;
      let i = 0;
      let last = -1;
      for (let r = 0; r < TUNING.releases; r++) {
        while (i < count - 1 && model.sweepAt(i) < TUNING.minSweep + r * step) i++;
        if (i === last) continue;
        last = i;
        if (model.letGo(i, ship) < 0) continue;
        const release = p.tick + i + 1;
        const glance = this.glance(ship, swingsLeft);
        out.push({
          ...base,
          swing: { ...swing, release },
          glance,
          docks: false,
          out: this.lastOut,
        });
      }
    }
  }

  /** Flies a candidate with every combination of timing errors. Null when one of them hurts. */
  private test(c: Candidate, swingsLeft: number): State[] | null {
    const { jitter } = this.limits;
    const states: State[] = [];
    for (let a = -1; a <= 1; a++) {
      for (const b of TUNING.lateness) {
        const end = this.fly(c.start, c.swing, a * jitter, Math.round(b * jitter));
        if (end === 'hurt' || (end === 'docked') !== c.docks) return null;
        if (end === 'docked') continue;
        const ship = copyShip(blankShip(), this.out);
        const glance = this.glance(ship, swingsLeft);
        states.push({ ship, glance, out: this.lastOut });
      }
    }
    return states;
  }

  /** One swing with its press and release shifted. The free ship after it is left in `out`. */
  private fly(
    from: Ship,
    swing: Swing,
    pressBy: number,
    releaseBy: number,
  ): 'free' | 'docked' | 'hurt' {
    const model = this.model;
    const press = Math.max(from.tick + 1, swing.press + pressBy);
    const release = Math.max(press + 1, swing.release + releaseBy);
    const end = model.coast(from, press, release, release);
    if (end !== End.Engaged) {
      // A press that catches nothing: the ship has coasted on in the meantime.
      copyShip(this.out, model.at);
      return end === End.TimedOut ? 'free' : end === End.Docked ? 'docked' : 'hurt';
    }
    copyShip(this.out, model.at);
    model.swing(this.out, model.holdBody, this.out.tick + 1);
    const i = release - model.holdTick - 1;
    if (i >= model.holdCount) return model.holdDocked ? 'docked' : 'hurt';
    return model.letGo(i, this.out) < 0 ? 'hurt' : 'free';
  }
}

/** The best at a glance, with a limit on near-copies. Swings that are enough by themselves count apart. */
function shortlist(all: Candidate[], need: number): Candidate[] {
  all.sort((a, b) => b.glance - a.glance);
  const seen = new Map<number, number>();
  const out: Candidate[] = [];
  for (const c of all) {
    const turn = c.turn === null ? 0 : c.turn.steer * c.turn.ticks;
    const group = (c.swing.body * 1000 + turn + 200) * (c.out >= need ? -1 : 1);
    const n = seen.get(group) ?? 0;
    if (n >= TUNING.perGroup) continue;
    seen.set(group, n + 1);
    out.push(c);
    if (out.length >= TUNING.tested) break;
  }
  return out;
}
