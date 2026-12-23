/**
 * Plan search over the fast model. The unit of search is a swing: a node is a free ship right after a
 * release, its children are every (moment to grab, moment to let go) pair along its coasting path.
 *
 * 1. Beam search, repeated with wider beams and shifted release grids until the budget runs out.
 * 2. In between, large-neighbourhood search: cut a good plan at a random swing, jitter the cut and
 *    search the rest again with a narrow beam and a fine grid. This finds the exact ticks.
 */
import type { Rng } from '@/contracts';
import { TICK_HZ } from '@/contracts';
import { clamp, wrapPi } from '@/core/dmath';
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
  perSlot: 2,
  slotTicks: 90,
  /** The button goes down up to this long before a ring is reached, so that an early press is harmless. */
  leadTicks: 30,
  /** Shortest swing worth trying, rad. */
  minSweep: 0.12,
  /** Finished plans kept, and the fewest ticks by which two of them must differ. */
  keep: 24,
  distinctTicks: 12,
  /** Improvement rounds per beam round, their beam and their grid. */
  improvements: 14,
  improveWidth: 4,
  improveReleases: 26,
  improveSpread: 14,
  /** Nodes that lose more rapidity than this on one swing are dropped at once. */
  maxLoss: 0.6,
  /** Dock goals: value lost over the longest flight. */
  dockTimeCost: 0.5,
  fineSteps: [16, 8, 4, 2, 1],
};

export interface Goal {
  /** Allowed exit bearings with their half-width. Empty = any direction. */
  exitBearings: readonly number[];
  exitWindow: number;
  /** Set when the stage is won by docking instead of leaving. */
  dockBody: number;
  dockMaxRapidity: number;
}

export interface Swing {
  body: number;
  press: number;
  release: number;
  boost: boolean;
}

export interface Found {
  root: number;
  swings: Swing[];
  /** What the search maximises: exit rapidity, or for docking a number that falls with time. */
  value: number;
  w: number;
  bearing: number;
  ticks: number;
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
  /** Consider firing one boost charge per swing. */
  useBoost?: boolean;
  seed?: number;
  keep?: number;
  /** Called for every acceptable plan, for searches with an extra test. */
  onFound?: (plan: Found) => void;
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

  constructor(
    private readonly model: FlightModel,
    private readonly goal: Goal,
    private readonly limits: SearchLimits,
  ) {
    this.rng = makeRng(limits.seed ?? 1);
    this.started = model.work;
    this.stopAt = model.work + limits.budget;
    this.maxSlings = Math.min(TUNING.maxSlings, limits.maxSlings ?? TUNING.maxSlings);
  }

  get spent(): number {
    return this.model.work - this.started;
  }

  private get done(): boolean {
    return this.model.work >= this.stopAt;
  }

  /** `roots` are free ships. A root with index r shows up as `root: r` in the plans found. */
  run(roots: readonly Ship[]): Found[] {
    const nodes = roots.map((ship, root) => this.rootNode(ship, root));
    for (const node of nodes) this.judge(node);
    for (let round = 0; !this.done; round++) {
      const width = pick(TUNING.widths, round);
      this.beam(nodes, width, pick(TUNING.grabs, round), pick(TUNING.releases, round));
      const tries = TUNING.improvements * (1 + Math.min(round, TUNING.widths.length));
      for (let i = 0; i < tries && !this.done && this.found.length > 0; i++) this.improve(nodes);
      if (this.found.every((f) => f.swings.length === 0) && round >= TUNING.widths.length) break;
    }
    return this.found;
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
    const at = this.model.at;
    const goal = this.goal;
    if (goal.dockBody >= 0) {
      if (end === End.Docked) this.note(node, this.dockValue(at.tick), rapidity(at), bearingOf(at), at.tick);
    } else if (end === End.Exited) {
      const bearing = bearingOf(at);
      if (acceptable(goal, bearing)) {
        const w = rapidity(at);
        this.note(node, w, w, bearing, at.tick);
      }
    }
    this.score(node);
  }

  private dockValue(tick: number): number {
    return 1 - (TUNING.dockTimeCost * tick) / this.model.maxTick;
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
    const base = docking ? -node.w : node.w;
    node.score = base + TUNING.hope * hope;
    const slotTime = Math.floor(nextTick / TUNING.slotTicks);
    node.slot = slotTime * 4096 + next * 64 + (node.swing === null ? 63 : node.swing.body);
  }

  /** Grabbing the body it has just left again gains nothing honest, see the README on spin zones. */
  private isOwnRing(node: Node, g: Grab): boolean {
    return g.visit === 0 && node.swing !== null && g.body === node.swing.body;
  }

  private note(node: Node, value: number, w: number, bearing: number, tick: number): void {
    const keep = this.limits.keep ?? TUNING.keep;
    const found = this.found;
    const report = this.limits.onFound;
    const worst = found.length < keep ? -Infinity : found[found.length - 1]!.value;
    if (report === undefined && value <= worst) return;
    const swings: Swing[] = [];
    for (let n: Node | null = node; n !== null; n = n.parent) {
      if (n.swing !== null) swings.push(n.swing);
    }
    swings.reverse();
    const plan = { root: node.root, swings, value, w, bearing, ticks: tick };
    report?.(plan);
    if (value <= worst) return;
    const twin = found.findIndex((f) => alike(f, plan));
    if (twin >= 0) {
      if (found[twin]!.value >= value) return;
      found.splice(twin, 1);
    }
    let at = found.length;
    while (at > 0 && found[at - 1]!.value < value) at--;
    found.splice(at, 0, plan);
    if (found.length > keep) found.pop();
  }

  /* ---------- beam ---------- */

  private beam(roots: readonly Node[], width: number, grabs: number, releases: number): void {
    let layer: Node[] = roots.slice();
    while (layer.length > 0 && !this.done) {
      const next: Node[] = [];
      for (const node of layer) {
        if (this.done) break;
        if (node.depth < this.maxSlings) this.expand(node, grabs, releases, next);
      }
      layer = choose(next, width);
    }
  }

  private expand(node: Node, grabs: number, releases: number, out: Node[]): void {
    this.model.coast(node.ship);
    const count = this.pickGrabs(node, grabs);
    for (let i = 0; i < count && !this.done; i++) {
      const g = this.options[i]!;
      const press = this.optionFirst[i]! ? Math.max(g.earliest, g.tick - TUNING.leadTicks) : g.tick;
      this.swings(node, g, press, false, releases, out);
      if (this.limits.useBoost && node.ship.boost >= 1) {
        this.swings(node, g, press, true, releases, out);
      }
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
    press: number,
    boost: boolean,
    releases: number,
    out: Node[],
  ): void {
    const model = this.model;
    model.swing(g.ship, g.body, g.tick, boost);
    this.releaseAll(node, { body: g.body, press, boost }, releases, out);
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
      const node2 = this.child(node, { ...swing, release: tick + 2 }, blankShip(), 0);
      this.note(node2, this.dockValue(tick), 0, 0, tick);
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

  private improve(roots: readonly Node[]): void {
    const rng = this.rng;
    const top = Math.min(this.found.length, 6);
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
    this.model.swing(this.scratch, grabbed, this.scratch.tick + 1, swing.boost);
    const part = { body: grabbed, press, boost: swing.boost };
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
        if (n.depth < this.maxSlings) this.expand(n, 3, TUNING.improveReleases, after);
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
    model.swing(this.scratch, swing.body, this.scratch.tick + 1, swing.boost);
    const i = swing.release - model.holdTick - 1;
    if (i < 0 || i >= model.holdCount) return null;
    const w = model.letGo(i, this.scratch);
    return w < 0 ? null : this.child(node, swing, this.scratch, w);
  }
}

const pick = <T>(list: readonly T[], i: number): T => list[Math.min(i, list.length - 1)]!;

export function acceptable(goal: Goal, bearing: number): boolean {
  if (goal.exitBearings.length === 0) return true;
  for (const b of goal.exitBearings) {
    if (Math.abs(wrapPi(bearing - b)) <= goal.exitWindow) return true;
  }
  return false;
}

function alike(a: Found, b: Found): boolean {
  if (a.root !== b.root || a.swings.length !== b.swings.length) return false;
  return a.swings.every((s, i) => {
    const o = b.swings[i]!;
    return (
      s.body === o.body &&
      s.boost === o.boost &&
      Math.abs(s.press - o.press) < TUNING.distinctTicks &&
      Math.abs(s.release - o.release) < TUNING.distinctTicks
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
export const _unused = [clamp, TICK_HZ];
