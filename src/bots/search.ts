/**
 * Plan search over the fast model. The unit of search is a swing: a node is a free ship right after a
 * release, its children are every (moment to grab, moment to let go) pair along its coasting path.
 *
 * 1. Beam search, repeated with wider beams and shifted release grids until the budget runs out.
 * 2. In between, large-neighbourhood search: cut a good plan at a random swing, jitter the cut and
 *    search the rest again with a narrow beam and a fine grid. This finds the exact ticks.
 */
import type { Rng, TransitState } from '@/contracts';
import { wrapPi } from '@/core/dmath';
import { makeRng } from '@/core/prng';
import {
  bearingOf,
  blankShip,
  copyShip,
  End,
  type FlightModel,
  type Grab,
  rapidity,
  type Ship,
} from './model';

const TUNING = {
  /** Beam widths of the successive rounds. The last one repeats. */
  widths: [6, 14, 30, 60, 100],
  /** Moments to grab per visit to a ring, and moments to let go per swing, per round. */
  grabs: [3, 4, 5],
  releases: [20, 26, 32],
  /** Longest chain of swings. */
  maxSlings: 12,
  /** How much of the next swing's best possible gain counts toward a node's score. */
  hope: 0.55,
  /** Nodes in one beam with the same body, next body and time slot. */
  perSlot: 1,
  slotTicks: 90,
  /** The button goes down up to this long before a ring is reached, so that an early press is harmless. */
  leadTicks: 30,
  /** Shortest swing worth trying, rad. */
  minSweep: 0.12,
  /** Finished plans kept, and the fewest ticks by which two of them must differ. */
  keep: 24,
  distinctTicks: 12,
  /** Improvement rounds per beam round, how many of the best plans they work on, their beam and their grid. */
  improvements: 30,
  improveTop: 12,
  improveWidth: 4,
  improveReleases: 26,
  improveSpread: 14,
  /** Share of the swings in which full reel input is tried besides none. In the others the line is let out. */
  reelIn: 0.7,
  /** Chance that an improvement round changes the reel of the swing it moves. */
  reelChange: 0.2,
  /** Worth of exit rapidity next to medal progress. It breaks ties and keeps players from braking. */
  speedWorth: 0.15,
  /** Nodes that lose more rapidity than this on one swing are dropped at once. */
  maxLoss: 0.6,
  /** Dock goals: value lost over the longest flight. */
  dockTimeCost: 0.5,
  /** A docking swing is held this many ticks beyond the moment the ship docks. */
  dockHoldOn: 30,
  /** Positions evaluated between two pauses of a sliced search, about 0.5 ms. */
  sliceWork: 4000,
};

export interface Goal {
  /** Allowed exit bearings with their half-width. Empty = any direction. */
  exitBearings: readonly number[];
  exitWindow: number;
  /** Set when the stage is won by docking instead of leaving. */
  dockBody: number;
  dockMaxRapidity: number;
}

export type Reel = -1 | 0 | 1;

export interface Swing {
  body: number;
  press: number;
  release: number;
  boost: boolean;
  /** Reel input during the whole swing: -1 lets the line out, 0 leaves it to itself, 1 reels in. */
  reel: Reel;
}

export interface Found {
  root: number;
  swings: Swing[];
  /** What the search maximises: `worthOf` the ship on exit, or for docking a number that falls with time. */
  value: number;
}

interface Node {
  ship: Ship;
  w: number;
  parent: Node | null;
  root: number;
  swing: Swing | null;
  depth: number;
  score: number;
  slot: number;
}

export interface SearchLimits {
  /** Most positions to evaluate. */
  budget: number;
  maxSlings?: number;
  /** Last tick on which a plan may end. */
  maxTick?: number;
  /** Consider working the reel. Default: true. */
  useReel?: boolean;
  /** Consider firing one boost charge per swing. */
  useBoost?: boolean;
  seed?: number;
  /** Stop as soon as a plan is worth this much, see `Found.value`. */
  enough?: number;
  keep?: number;
  /** Keep only the best plan per sequence of bodies, so that the improvement rounds see different ideas. */
  varied?: boolean;
}

/** Work in slices: every `yield` is a good moment to do something else or to give up. */
export type Steps<T> = Generator<void, T, void>;

export function drain<T>(steps: Steps<T>): T {
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}

export class PlanSearch {
  /** Best plans first. */
  readonly found: Found[] = [];
  private readonly rng: Rng;
  private readonly stopAt: number;
  private readonly maxSlings: number;
  private readonly scratch = blankShip();
  private readonly options: Grab[] = [];
  private readonly optionFirst: boolean[] = [];
  private readonly started: number;
  private nextPause = 0;

  constructor(
    private readonly model: FlightModel,
    private readonly goal: Goal,
    private readonly limits: SearchLimits,
  ) {
    this.rng = makeRng(limits.seed ?? 1);
    this.started = model.work;
    this.stopAt = this.started + limits.budget;
    this.maxSlings = Math.min(TUNING.maxSlings, limits.maxSlings ?? TUNING.maxSlings);
  }

  get spent(): number {
    return this.model.work - this.started;
  }

  private get done(): boolean {
    const best = this.found[0];
    if (best !== undefined && best.value >= (this.limits.enough ?? Infinity)) return true;
    return this.model.work >= this.stopAt;
  }

  /** `roots` are free ships. A root with index r shows up as `root: r` in the plans found. */
  run(roots: readonly Ship[]): Found[] {
    return drain(this.steps(roots));
  }

  /** Plans for a ship that is on a tether now: the first swing of each is the current one. */
  runTethered(state: TransitState): Found[] {
    return drain(this.tetheredSteps(state));
  }

  /** Same as `run`, in slices: gives way every `sliceWork` positions or so. */
  *steps(roots: readonly Ship[]): Steps<Found[]> {
    const nodes = roots.map((ship, root) => this.rootNode(ship, root));
    for (const node of nodes) this.judge(node);
    yield* this.rounds(nodes, null);
    return this.found;
  }

  private *tetheredSteps(state: TransitState): Steps<Found[]> {
    const node = this.rootNode(this.model.shipFrom(state, blankShip()), 0);
    yield* this.rounds([node], state);
    return this.found;
  }

  private *rounds(nodes: readonly Node[], tethered: TransitState | null): Steps<void> {
    for (let round = 0; !this.done; round++) {
      const before = this.model.work;
      const releases = pick(TUNING.releases, round);
      let first = nodes.slice();
      if (tethered !== null) {
        first = [];
        for (const reel of this.limits.useReel === false ? NO_REEL : REELS) {
          this.model.swingFrom(tethered, reel);
          const swing = { body: tethered.tBody, press: tethered.tick, boost: false, reel };
          this.releaseAll(nodes[0]!, swing, releases * 2, first);
        }
      }
      yield* this.beam(first, pick(TUNING.widths, round), pick(TUNING.grabs, round), releases);
      // A tethered start cannot be cut and flown again from the root.
      const canImprove = tethered === null && this.found.length > 0;
      const tries = TUNING.improvements * (1 + Math.min(round, TUNING.widths.length));
      for (let i = 0; i < tries && !this.done && canImprove; i++) yield* this.improve(nodes);
      const idle = this.found.every((f) => f.swings.length === 0);
      if (this.model.work === before) break;
      if (idle && round >= TUNING.widths.length) break;
    }
  }

  private get sliceDone(): boolean {
    if (this.model.work < this.nextPause) return false;
    this.nextPause = this.model.work + TUNING.sliceWork;
    return true;
  }

  private rootNode(ship: Ship, root: number): Node {
    return {
      ship: copyShip(blankShip(), ship),
      w: rapidity(ship),
      parent: null,
      root,
      swing: null,
      depth: 0,
      score: 0,
      slot: 0,
    };
  }

  /** Coasts a node to the end: notes it as a plan if that end is acceptable, and scores it. */
  private judge(node: Node): void {
    const end = this.model.coast(node.ship);
    const late = this.model.at.tick > (this.limits.maxTick ?? Infinity);
    const value = late ? -Infinity : endValue(this.model, end, this.goal);
    if (value > -Infinity) this.note(node, value);
    this.score(node);
  }

  /** Uses the grabs left by the coast in `judge`. */
  private score(node: Node): void {
    const { grabs, grabCount } = this.model;
    let hope = -Infinity;
    let next = -1;
    let nextTick = 0;
    let visit = -1;
    const docking = this.goal.dockBody >= 0;
    for (let i = 0; i < grabCount; i++) {
      const g = grabs[i]!;
      if (g.visit === visit) continue;
      if (g.tick > (this.limits.maxTick ?? Infinity)) break;
      visit = g.visit;
      if (this.isOwnRing(node, g)) continue;
      let gain = g.wBest - node.w;
      if (docking) {
        if (g.body === this.goal.dockBody) {
          const rel = this.model.relativeRapidity(g.ship, g.body, g.tick);
          gain = rel <= this.goal.dockMaxRapidity ? 4 : this.goal.dockMaxRapidity - rel + 1;
        } else gain = 0.5 * this.model.bodyRapidity(g.body, g.tick);
      }
      if (gain > hope) {
        hope = gain;
        next = g.body;
        nextTick = g.tick;
      }
    }
    if (next < 0) {
      node.score = -Infinity;
      return;
    }
    const base = docking ? -node.w : worthOf(node.ship);
    node.score = base + TUNING.hope * hope;
    const slotTime = Math.floor(nextTick / TUNING.slotTicks);
    node.slot = slotTime * 4096 + next * 64 + (node.swing === null ? 63 : node.swing.body);
  }

  /** Grabbing the body it has just left again gains nothing honest, see the README on spin zones. */
  private isOwnRing(node: Node, g: Grab): boolean {
    return g.visit === 0 && node.swing !== null && g.body === node.swing.body;
  }

  private note(node: Node, value: number): void {
    const keep = this.limits.keep ?? TUNING.keep;
    const found = this.found;
    const floor = found.length < keep ? -Infinity : found[found.length - 1]!.value;
    if (value <= floor) return;
    const swings: Swing[] = [];
    for (let n: Node | null = node; n !== null; n = n.parent) {
      if (n.swing !== null) swings.push(n.swing);
    }
    swings.reverse();
    const plan = { root: node.root, swings, value };
    const distinct = this.limits.varied === true ? Infinity : TUNING.distinctTicks;
    const twin = found.findIndex((f) => alike(f, plan, distinct));
    if (twin >= 0) {
      if (found[twin]!.value >= plan.value) return;
      found.splice(twin, 1);
    }
    let at = found.length;
    while (at > 0 && found[at - 1]!.value < plan.value) at--;
    found.splice(at, 0, plan);
    if (found.length > keep) found.pop();
  }

  /* ---------- beam ---------- */

  private *beam(
    roots: readonly Node[],
    width: number,
    grabs: number,
    releases: number,
  ): Steps<void> {
    let layer: Node[] = roots.slice();
    while (layer.length > 0 && !this.done) {
      const next: Node[] = [];
      for (const node of layer) {
        if (this.done) break;
        if (node.depth < this.maxSlings) yield* this.expand(node, grabs, releases, next);
      }
      layer = choose(next, width);
    }
  }

  private *expand(node: Node, grabs: number, releases: number, out: Node[]): Steps<void> {
    this.model.coast(node.ship);
    const count = this.pickGrabs(node, grabs);
    for (let i = 0; i < count && !this.done; i++) {
      const g = this.options[i]!;
      const press = this.optionFirst[i]! ? Math.max(g.earliest, g.tick - TUNING.leadTicks) : g.tick;
      const boosts = this.limits.useBoost && node.ship.boost >= 1 ? BOOSTS : NO_BOOST;
      for (const boost of boosts) this.swings(node, g, { press, boost, reel: 0 }, releases, out);
      if (this.limits.useReel !== false) {
        // Reeling in winds the ship up at once, letting out keeps the swing slow and wide.
        const slow = g.body === this.goal.dockBody || !this.rng.chance(TUNING.reelIn);
        const reel = slow ? -1 : 1;
        for (const boost of boosts) this.swings(node, g, { press, boost, reel }, releases, out);
      }
      if (this.sliceDone) yield;
    }
  }

  /** Copies the most promising moments to grab into `options`. */
  private pickGrabs(node: Node, perVisit: number): number {
    const { grabs, grabCount } = this.model;
    let count = 0;
    for (let start = 0; start < grabCount; ) {
      let stop = start + 1;
      let closest = start;
      while (stop < grabCount && grabs[stop]!.visit === grabs[start]!.visit) {
        if (grabs[stop]!.distance < grabs[closest]!.distance) closest = stop;
        stop++;
      }
      if (!this.isOwnRing(node, grabs[start]!)) {
        this.option(count++, grabs[start]!, true);
        // Between the ring's edge and closest approach, with a shift that differs on every call.
        let last = start;
        for (let i = 1; i < perVisit; i++) {
          const share = (i - this.rng.float() * 0.6) / (perVisit - 1);
          const at = start + Math.round((closest - start) * Math.min(1, share));
          if (at > last) this.option(count++, grabs[at]!, false);
          last = Math.max(last, at);
        }
      }
      start = stop;
    }
    return count;
  }

  private option(i: number, g: Grab, first: boolean): void {
    let slot = this.options[i];
    if (slot === undefined) {
      slot = { ...g, ship: blankShip() };
      this.options.push(slot);
    }
    slot.body = g.body;
    slot.tick = g.tick;
    slot.earliest = g.earliest;
    slot.distance = g.distance;
    slot.wBest = g.wBest;
    slot.visit = g.visit;
    copyShip(slot.ship, g.ship);
    this.optionFirst[i] = first;
  }

  private swings(
    node: Node,
    g: Grab,
    how: Pick<Swing, 'press' | 'boost' | 'reel'>,
    releases: number,
    out: Node[],
  ): void {
    const model = this.model;
    model.swing(g.ship, g.body, g.tick, how.boost, how.reel);
    this.releaseAll(node, { body: g.body, ...how }, releases, out);
  }

  /** Tries releases all along the hold record of the model. */
  private releaseAll(
    node: Node,
    swing: Omit<Swing, 'release'>,
    releases: number,
    out: Node[],
  ): void {
    const model = this.model;
    const count = model.holdCount;
    if (count === 0) return;
    if (model.holdDocked && this.goal.dockBody >= 0) {
      const tick = model.holdTick + count - 1;
      const node2 = this.child(
        node,
        { ...swing, release: tick + TUNING.dockHoldOn },
        blankShip(),
        0,
      );
      this.note(node2, dockValue(model, tick));
      if (this.goal.dockMaxRapidity === Infinity) return;
    }
    const total = model.sweepAt(count - 1);
    const step = Math.max(total - TUNING.minSweep, 0) / releases;
    let i = 0;
    let last = -1;
    const shift = this.rng.float();
    for (let r = 0; r < releases && !this.done; r++) {
      const sweep = TUNING.minSweep + (r + shift) * step;
      while (i < count - 1 && model.sweepAt(i) < sweep) i++;
      if (i === last) continue;
      last = i;
      this.release(node, swing, i, out);
    }
  }

  private release(node: Node, swing: Omit<Swing, 'release'>, i: number, out: Node[]): void {
    const model = this.model;
    const w = model.letGo(i, this.scratch);
    if (w < 0) return;
    if (this.goal.dockBody < 0 && w < node.w - TUNING.maxLoss) return;
    const child = this.child(node, { ...swing, release: model.holdTick + i + 1 }, this.scratch, w);
    this.judge(child);
    if (child.score > -Infinity) out.push(child);
  }

  private child(node: Node, swing: Swing, ship: Ship, w: number): Node {
    return {
      ship: copyShip(blankShip(), ship),
      w,
      parent: node,
      root: node.root,
      swing,
      depth: node.depth + 1,
      score: -Infinity,
      slot: 0,
    };
  }

  /* ---------- improvement ---------- */

  private *improve(roots: readonly Node[]): Steps<void> {
    const rng = this.rng;
    const top = Math.min(this.found.length, TUNING.improveTop);
    const plan = this.found[Math.min(top - 1, Math.floor(rng.float() * rng.float() * top))]!;
    const length = plan.swings.length;
    if (length === 0) return;
    const cut = rng.int(0, length - 1);
    let node: Node | null = roots[plan.root]!;
    for (let i = 0; i < cut && node !== null; i++) node = this.follow(node, plan.swings[i]!);
    if (node === null) return;
    // Jitter the swing at the cut, both ends, then search what comes after it.
    const swing = plan.swings[cut]!;
    const next: Node[] = [];
    const spread = TUNING.improveSpread;
    const shiftPress = rng.chance(0.5) ? 0 : Math.round(rng.normal(0, spread / 2));
    const press = Math.max(node.ship.tick + 1, swing.press + shiftPress);
    if (this.model.coast(node.ship, press, swing.release + spread) !== End.Engaged) return;
    const grabbed = this.model.holdBody;
    copyShip(this.scratch, this.model.at);
    const change = this.limits.useReel !== false && rng.chance(TUNING.reelChange);
    const reel = change ? rng.pick(REELS) : swing.reel;
    this.model.swing(this.scratch, grabbed, this.scratch.tick + 1, swing.boost, reel);
    const part = { body: grabbed, press, boost: swing.boost, reel };
    const around = swing.release - this.model.holdTick - 1;
    const reach = rng.pick([4, 8, 16, 40]);
    for (let r = 0; r < 9; r++) {
      const i = around + Math.round(((r - 4) * reach) / 4);
      if (i >= 0 && i < this.model.holdCount) this.release(node, part, i, next);
    }
    let layer = choose(next, TUNING.improveWidth);
    while (layer.length > 0 && !this.done) {
      const after: Node[] = [];
      for (const n of layer) {
        if (n.depth < this.maxSlings) yield* this.expand(n, 3, TUNING.improveReleases, after);
      }
      layer = choose(after, TUNING.improveWidth);
    }
  }

  /** The node after one given swing, or null when it does not happen as planned. */
  private follow(node: Node, swing: Swing): Node | null {
    const model = this.model;
    if (model.coast(node.ship, swing.press, swing.release) !== End.Engaged) return null;
    if (model.holdBody !== swing.body) return null;
    copyShip(this.scratch, model.at);
    model.swing(this.scratch, swing.body, this.scratch.tick + 1, swing.boost, swing.reel);
    const i = swing.release - model.holdTick - 1;
    if (i < 0 || i >= model.holdCount) return null;
    const w = model.letGo(i, this.scratch);
    return w < 0 ? null : this.child(node, swing, this.scratch, w);
  }
}

const REELS: readonly Reel[] = [0, 1, -1];
const NO_REEL: readonly Reel[] = [0];
const BOOSTS = [false, true] as const;
const NO_BOOST = [false] as const;

/** Medal progress first, then speed. Speed cut off by the limit still counts. */
export const worthOf = (s: Ship): number => s.earned + TUNING.speedWorth * (rapidity(s) + s.over);

const pick = <T>(list: readonly T[], i: number): T => list[Math.min(i, list.length - 1)]!;

export function acceptable(goal: Goal, bearing: number): boolean {
  if (goal.exitBearings.length === 0) return true;
  for (const b of goal.exitBearings) {
    if (Math.abs(wrapPi(bearing - b)) <= goal.exitWindow) return true;
  }
  return false;
}

function alike(a: Found, b: Found, distinctTicks: number): boolean {
  if (a.root !== b.root || a.swings.length !== b.swings.length) return false;
  return a.swings.every((s, i) => {
    const o = b.swings[i]!;
    return (
      s.body === o.body &&
      s.boost === o.boost &&
      Math.abs(s.press - o.press) < distinctTicks &&
      Math.abs(s.release - o.release) < distinctTicks
    );
  });
}

/** The best nodes, but only a few that are about to do the same thing at the same time. */
function choose(nodes: Node[], width: number): Node[] {
  nodes.sort((a, b) => b.score - a.score);
  const used = new Map<number, number>();
  const out: Node[] = [];
  for (const n of nodes) {
    const seen = used.get(n.slot) ?? 0;
    if (seen >= TUNING.perSlot) continue;
    used.set(n.slot, seen + 1);
    out.push(n);
    if (out.length >= width) break;
  }
  return out;
}

/** Docking counts more the sooner it happens. */
const dockValue = (model: FlightModel, tick: number): number =>
  1 - (TUNING.dockTimeCost * tick) / model.maxTick;

/** Value of the coast the model has just finished. */
function endValue(model: FlightModel, end: End, goal: Goal): number {
  const at = model.at;
  if (goal.dockBody >= 0) return end === End.Docked ? dockValue(model, at.tick) : -Infinity;
  return end === End.Exited && acceptable(goal, bearingOf(at)) ? worthOf(at) : -Infinity;
}
