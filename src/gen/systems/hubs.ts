/**
 * Chains through bodies that are not on shared shells: a white dwarf in the middle, the hubs of a
 * triple star, stars that move against each other.
 *
 * `layChains` thinks in shells around the origin. This works from positions instead: a ship at par
 * grabs a body, holds it for a moment, lets go along the body's motion and flies on. Every link is
 * measured from where the body is at the release to where the next one is when the ship gets there.
 */
import type { Rng } from '@/contracts/core-api';
import type { Vec2 } from '@/contracts/math';
import type { BodySpec, SystemSpec } from '@/contracts/system';
import type { BodyState } from '@/contracts/transit';
import { C_SU } from '@/contracts/units';
import { asin, atan2, atanh, cos, hypot, PI, sin, TAU, tanh, wrapPi } from '@/core';
import { transitSim } from '@/sim/transit';
import { type ChainOptions, type ChainSlot, type Chains, layChains } from './chains';
import {
  addBody,
  aimBody,
  circular,
  type Draft,
  gainUnit,
  type LooseBody,
  makeBarycentre,
  parEntryW,
} from './kit';
import { maxRadius, orbitBeta } from './rails';
import { type Range, TABLES } from './tables';

const T = TABLES.chain;

const TUNING = {
  /** Below this speed (units of light) a body has no direction of its own: every release is as good. */
  still: 0.004,
  /** Rounds to find when a ship meets a moving body. */
  meetSteps: 5,
  /** All loops around one parent turn at this rate, so they never drift toward each other, s. */
  loopPeriod: 900,
  /** Space between the ring of a new body and any other ring at all times, su. */
  clear: 2,
  /** Search: draws per step, how many of them are followed up, and steps in all per layout. */
  draws: 60,
  phases: 48,
  /** How often a new body joins the circle of an earlier one. */
  join: 0.3,
  follow: 4,
  steps: 120,
  /** Whole layouts tried by `chainThrough`, and by `hubChains` with new shells each time. */
  tries: 8,
  layouts: 40,
  /** Loops aim at the next link with this much scatter, rad. */
  scatter: 0.5,
  /** Best free flight, su, and how many su a radian off the direction of motion counts for. */
  bestGap: 100,
  radian: 200,
  /** Anchorable bodies in a system. */
  mostAnchors: 14,
  /** Bodies `layChains` usually adds, to share out the gain. */
  usualShells: 8,
};

/* ---------- links ---------- */

const NOWHERE: BodyState = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };

const stateOf = (bodies: readonly BodySpec[], id: number, t: number): BodyState =>
  id < 0
    ? { ...NOWHERE }
    : transitSim.bodyState({ bodies } as unknown as SystemSpec, id, t, { ...NOWHERE });

/** Free flight between two rings, su, and the turn away from the first body's motion, rad. */
export interface Link {
  gap: number;
  off: number;
}

/**
 * The link from one body to another for a ship that arrives at `t` and let go of `from` at `leave`.
 * Leave out `leave` to look at both at the same moment. A body at rest can be left in any direction.
 */
export function linkAt(
  spec: { readonly bodies: readonly BodySpec[] },
  from: number,
  to: number,
  t: number,
  leave: number = t,
): Link {
  const p = stateOf(spec.bodies, from, leave);
  const q = stateOf(spec.bodies, to, t);
  const [dx, dy] = [q.x - p.x, q.y - p.y];
  const far = hypot(dx, dy);
  const [mine, other] = [ringOf(spec.bodies[from]!), ringOf(spec.bodies[to]!)];
  const gap = far - mine - other;
  if (hypot(p.vx, p.vy) < TUNING.still) return { gap, off: 0 };
  const straight = Math.abs(wrapPi(atan2(dy, dx) - atan2(p.vy, p.vx)));
  return { gap, off: Math.max(0, straight - asin(Math.min(1, other / Math.max(far, other)))) };
}

/** When a ship that lets go of `from` at `leave` reaches the ring of `to`, at `speed` su/s. */
export function meetTime(
  spec: { readonly bodies: readonly BodySpec[] },
  from: number,
  to: number,
  leave: number,
  speed: number,
): number {
  let t = leave;
  for (let i = 0; i < TUNING.meetSteps; i++) {
    t = leave + Math.max(0, linkAt(spec, from, to, t, leave).gap) / speed;
  }
  return t;
}

export const isGoodLink = (l: Link, maxOff: number = T.maxOff): boolean =>
  l.gap >= T.gap[0] && l.gap <= T.gap[1] && l.off <= maxOff;

/** Speed of a ship at par, su/s. */
export const parSpeed = (d: Pick<Draft, 'p'>): number => C_SU * tanh(parEntryW(d.p));

const ringOf = (b: BodySpec): number => b.anchor?.ringRadius ?? 0;

/* ---------- gain ---------- */

/** Mean speed in the system frame, with everything the body is carried along by. */
function meanBeta(bodies: readonly BodySpec[], id: number): number {
  let sum = 0;
  for (let i = id; i >= 0; i = bodies[i]!.parent) {
    const o = bodies[i]!.orbit;
    if (o) sum += orbitBeta(o) * orbitBeta(o);
  }
  return Math.sqrt(sum);
}

/** Rapidity a perfect swing around the body gives, in units of par. */
export const gainOf = (d: Pick<Draft, 'p' | 'bodies'>, body: BodySpec): number =>
  atanh(meanBeta(d.bodies, body.id)) / gainUnit(d.p);

/** What all anchorable bodies leave over of the system's gain, in units of par. */
export const restGain = (d: Pick<Draft, 'p' | 'bodies'>): number =>
  T.gain - d.bodies.filter((b) => b.anchor).reduce((sum, b) => sum + gainOf(d, b), 0);

/* ---------- room ---------- */

/** Orbits from the body up to `top`, outermost first. */
function ladder(bodies: readonly BodySpec[], id: number, top: number): BodySpec[] {
  const steps: BodySpec[] = [];
  for (let i = id; i !== top && i >= 0; i = bodies[i]!.parent) steps.unshift(bodies[i]!);
  return steps;
}

function reach(steps: readonly BodySpec[]): { lo: number; hi: number } {
  let lo = 0;
  let hi = 0;
  for (const { orbit: o } of steps) {
    if (!o) continue;
    const [near, far] = [o.a * (1 - o.e), o.a * (1 + o.e)];
    lo = Math.max(0, lo - far, near - hi);
    hi += far;
  }
  return { lo, hi };
}

/** Distance two bodies are sure to keep at all times. May be less than they really do. */
export function sureDistance(bodies: readonly BodySpec[], a: number, b: number): number {
  const above = new Set<number>([-1]);
  for (let i = a; i >= 0; i = bodies[i]!.parent) above.add(i);
  let common = b;
  while (!above.has(common)) common = bodies[common]!.parent;
  const [pa, pb] = [ladder(bodies, a, common), ladder(bodies, b, common)];
  const [ea, eb] = [reach(pa), reach(pb)];
  let sure = Math.max(0, ea.lo - eb.hi, eb.lo - ea.hi);
  const [oa, ob] = [pa[0]?.orbit, pb[0]?.orbit];
  // Two circles at one rate: the first steps keep their distance, only the rest moves.
  if (oa && ob && oa.e + ob.e === 0 && oa.dir === ob.dir && sameRate(oa.period, ob.period)) {
    const turn = oa.meanAnomaly0 + oa.dir * oa.argPeri - ob.meanAnomaly0 - ob.dir * ob.argPeri;
    const apart = Math.sqrt(Math.max(0, oa.a * oa.a + ob.a * ob.a - 2 * oa.a * ob.a * cos(turn)));
    sure = Math.max(sure, apart - reach(pa.slice(1)).hi - reach(pb.slice(1)).hi);
  }
  return sure;
}

const RATE_TOLERANCE = 1e-9;
/** Rounding of a distance, su. */
const EDGE = 1e-6;
const sameRate = (p: number, q: number): boolean => Math.abs(p / q - 1) < RATE_TOLERANCE;

/** True when the body's ring stays clear of everything else, for good. */
function hasRoom(d: Draft, id: number): boolean {
  const body = d.bodies[id]!;
  const steps = ladder(d.bodies, id, -1);
  if (reach(steps).hi + ringOf(body) > d.radius - TABLES.stage.rimMargin) return false;
  return d.bodies.every((b) => {
    if (b.id === id || (!b.anchor && b.collide === 'none')) return true;
    const size = b.anchor?.ringRadius ?? maxRadius(b);
    return sureDistance(d.bodies, id, b.id) >= ringOf(body) + size + TUNING.clear;
  });
}

/* ---------- chains ---------- */

/** Where new bodies may orbit. */
export interface FillerOrbit {
  /** Body to circle. The centre of the stage by default. */
  parent?: number;
  /** Distance from the parent, su. */
  a: Range;
  /**
   * With this the body runs on a small circle of such a radius around a slow marker at distance `a`.
   * Such a body can be made to move in any direction, for example straight at the parent, which a
   * body that circles the parent never does.
   */
  loop?: Range;
  ring?: Range;
}

export interface ThroughOptions {
  /** Body the chain sets out from, and when a ship at par gets there. */
  from: number;
  t: number;
  /** Bodies already in the draft that the chain leads through, in flying order. */
  via: readonly number[];
  /** Those of `via` with a circular orbit whose phase may be chosen. Their radius and speed stay. */
  aim?: readonly number[];
  /** Pass through at least this many of `via`, in any order. All of them in order by default. */
  visit?: number;
  /** The chain ends with a link to any one of these. It ends after the last of `via` when omitted. */
  to?: readonly number[];
  /**
   * Any new or passed body may be the one that leads to `to`, not only the last. The player can change
   * chains there, and the end of this one simply leads out of the stage. For wide systems.
   */
  switchAnywhere?: boolean;
  orbits: readonly FillerOrbit[];
  /** New bodies, at least and at most. */
  count: Range;
  /** Makes a new body. Its anchor, parent and orbit are set here. `slot.a` is measured from the centre. */
  make: (slot: ChainSlot) => LooseBody;
  /** Rapidities of the new bodies together, in units of par. What the others leave over by default. */
  gain?: number;
  /** Largest turn for links to new bodies, except from one of `via`. 25 degrees by default. */
  maxOff?: number;
}

export interface Through {
  /** In flying order, without `from` and without the body of `to` it ends at. */
  bodies: BodySpec[];
  /** Those that are new. */
  fillers: BodySpec[];
  /** The body of `to` that the chain leads to, and the body it does so from. */
  end: BodySpec | null;
  switchFrom: BodySpec | null;
  /** When a ship at par gets to each body, by id, `from` and `end` included. */
  times: Map<number, number>;
  /** Points of the free flight along each link, for pickups. */
  paths: Vec2[][];
}

interface Step {
  id: number;
  t: number;
}

interface Way {
  steps: Step[];
  /** The link to one of `to`, and which step it starts from. */
  end: { from: Step; to: Step } | null;
}

/** What stands in for a new body while the search runs. */
const BLANK: LooseBody = {
  kind: 'asteroid',
  name: '',
  radius: 1,
  mass: 0,
  collide: 'bounce',
  damage: 0,
  heat: null,
  scoop: null,
  spin: null,
  decay: null,
  pulsation: null,
  anchor: null,
  visual: { type: 'station', style: 'beacon', seed: 0 },
};
const MARKER: LooseBody = { ...BLANK, collide: 'none' };

/**
 * Leads a chain from `from` through bodies that are already there, with new bodies in between where
 * they are needed. Returns null when it finds no way, and the draft is then as it was.
 */
export function chainThrough(d: Draft, rng: Rng, o: ThroughOptions): Through | null {
  const size = d.bodies.length;
  const phases = (o.aim ?? []).map((id) => d.bodies[id]!.orbit!.meanAnomaly0);
  const gain = o.gain ?? restGain(d);
  for (let i = 0; i < TUNING.tries; i++) {
    const way = search(d, rng, o, rng.int(...o.count), gain);
    if (way) return dress(d, rng, o, way, size);
    d.bodies.length = size;
    (o.aim ?? []).forEach((id, k) => {
      d.bodies[id]!.orbit!.meanAnomaly0 = phases[k]!;
    });
  }
  return null;
}

function search(d: Draft, rng: Rng, o: ThroughOptions, count: number, gain: number): Way | null {
  const speed = parSpeed(d);
  const share = count > 0 ? gain / count : 0;
  if (count > 0 && (share <= 0 || share > T.most)) return null;
  const visit = o.visit ?? o.via.length;
  let left = TUNING.steps;

  const walk = (steps: Step[], open: readonly number[], used: number): Way | null => {
    if (left-- <= 0) return null;
    const p = steps.at(-1)!;
    const leave = p.t + T.holdSeconds;
    const direct = (id: number, from: Step = p): Step | null => {
      const go = from.t + T.holdSeconds;
      const t = meetTime(d, from.id, id, go, speed);
      return isGoodLink(linkAt(d, from.id, id, t, go)) ? { id, t } : null;
    };
    const visited = o.via.length - open.length;
    if (visited >= visit && used === count) {
      if (!o.to) return { steps, end: null };
      const doors = o.switchAnywhere ? steps.slice(1).reverse() : [p];
      for (const from of doors) {
        for (const id of rng.shuffle([...o.to])) {
          const to = steps.some((s) => s.id === id) ? null : direct(id, from);
          if (to) return { steps, end: { from, to } };
        }
      }
    }
    const next = o.visit === undefined ? open.slice(0, 1) : rng.shuffle([...open]);
    for (const id of next) {
      const rest = open.filter((x) => x !== id);
      if (o.aim?.includes(id)) {
        const { orbit } = d.bodies[id]!;
        // The last one should lead to the end of the chain. Which comes next is open otherwise.
        const after = visited + 1 >= visit ? (o.to ?? []) : [];
        const before = orbit!.meanAnomaly0;
        for (const phase of phasesFor(d, rng, p.id, id, leave, speed, after)) {
          orbit!.meanAnomaly0 = phase;
          const t = meetTime(d, p.id, id, leave, speed);
          const found = hasRoom(d, id) && walk([...steps, { id, t }], rest, used);
          if (found) return found;
        }
        orbit!.meanAnomaly0 = before;
      } else {
        const step = direct(id);
        const found = step && walk([...steps, step], rest, used);
        if (found) return found;
      }
    }
    if (used === count) return null;
    const goals = visited < visit ? next : (o.to ?? []);
    // The way to an existing body may turn further when the caller allows it.
    for (const c of drawFillers(d, rng, o, p.id, leave, speed, share, goals)) {
      const size = d.bodies.length;
      const id = add(d, c);
      const found = walk([...steps, { id, t: c.t }], open, used + 1);
      if (found) return found;
      d.bodies.length = size;
    }
    return null;
  };
  return walk([{ id: o.from, t: o.t }], o.via, 0);
}

/** A point at distance `far` from `p` and `a` from `hub`. There are two: `side` picks one. */
function crossing(p: Vec2, far: number, hub: Vec2, a: number, side: number): Vec2 | null {
  const [dx, dy] = [hub.x - p.x, hub.y - p.y];
  const apart = hypot(dx, dy);
  if (apart === 0) return null;
  const along = (far * far - a * a + apart * apart) / (2 * apart);
  if (Math.abs(along) > far) return null;
  const beside = side * Math.sqrt(far * far - along * along);
  return {
    x: p.x + (along * dx - beside * dy) / apart,
    y: p.y + (along * dy + beside * dx) / apart,
  };
}

/** How well a body leads on to the nearest of `goals`. Lower is better. */
function costTo(
  d: Draft,
  rng: Rng,
  id: number,
  t: number,
  goals: readonly number[],
  speed: number,
): number {
  const leave = t + T.holdSeconds;
  let best = Number.POSITIVE_INFINITY;
  for (const g of goals) {
    const l = linkAt(d, id, g, meetTime(d, id, g, leave, speed), leave);
    best = Math.min(best, Math.abs(l.gap - TUNING.bestGap) + TUNING.radian * l.off);
  }
  return goals.length > 0 ? best : rng.float();
}

/** Phases of a body on its own circle that make a good link, best ones first. */
function phasesFor(
  d: Draft,
  rng: Rng,
  from: number,
  id: number,
  leave: number,
  speed: number,
  goals: readonly number[],
): number[] {
  const body = d.bodies[id]!;
  const { orbit } = body;
  const before = orbit!.meanAnomaly0;
  const p = stateOf(d.bodies, from, leave);
  const good: Array<{ phase: number; cost: number }> = [];
  for (let i = 0; i < TUNING.phases; i++) {
    const gap = rng.range(...T.gap);
    const t = leave + gap / speed;
    const hub = stateOf(d.bodies, body.parent, t);
    const far = gap + ringOf(d.bodies[from]!) + ringOf(body);
    const spot = crossing(p, far, hub, orbit!.a, i % 2 === 0 ? 1 : -1);
    if (!spot) continue;
    aimBody(body, atan2(spot.y - hub.y, spot.x - hub.x), t);
    if (!isGoodLink(linkAt(d, from, id, t, leave))) continue;
    good.push({ phase: orbit!.meanAnomaly0, cost: costTo(d, rng, id, t, goals, speed) });
  }
  orbit!.meanAnomaly0 = before;
  return good
    .sort((a, b) => a.cost - b.cost)
    .slice(0, TUNING.follow)
    .map((g) => g.phase);
}

interface Filler {
  parent: number;
  ring: number;
  beta: number;
  /** Distance from the parent of the body, or of its marker. */
  a: number;
  /** Direction from there at the time `t`. */
  angle: number;
  loop: { r: number; angle: number } | null;
  t: number;
  cost: number;
}

/** Puts a stand-in into the draft and returns its id. */
function add(d: Draft, c: Filler): number {
  const anchor = { ringRadius: c.ring, minRadius: T.minRadius };
  let parent = c.parent;
  let [r, angle] = [c.a, c.angle];
  if (c.loop) {
    const orbit = circular(c.a, loopBeta(c.a), 0, d.dir);
    const marker = addBody(d, MARKER, c.parent, orbit);
    aimBody(marker, c.angle, c.t);
    parent = marker.id;
    r = c.loop.r;
    angle = c.loop.angle;
  }
  const body = addBody(d, { ...BLANK, anchor }, parent, circular(r, c.beta, 0, d.dir));
  aimBody(body, angle, c.t);
  return body.id;
}

const loopBeta = (a: number): number => (TAU * a) / (TUNING.loopPeriod * C_SU);

/** Speed around the parent that gives a body `share` of par together with what carries it. */
function ownBeta(d: Draft, parent: number, carried: number, share: number): number {
  const mean = tanh(share * gainUnit(d.p));
  const base = parent >= 0 ? meanBeta(d.bodies, parent) : 0;
  return Math.sqrt(Math.max(0, mean * mean - base * base - carried * carried));
}

/** Draws new bodies that `from` leads to, those that point at a goal first. */
function drawFillers(
  d: Draft,
  rng: Rng,
  o: ThroughOptions,
  from: number,
  leave: number,
  speed: number,
  share: number,
  goals: readonly number[],
): Filler[] {
  const p = stateOf(d.bodies, from, leave);
  const still = hypot(p.vx, p.vy) < TUNING.still;
  const heading = atan2(p.vy, p.vx);
  // Out of a hub the usual limit holds: that release is the prize.
  const maxOff = o.via.includes(from) ? T.maxOff : (o.maxOff ?? T.maxOff);
  const found: Filler[] = [];
  for (let i = 0; i < TUNING.draws; i++) {
    const f = rng.pick(o.orbits);
    const parent = f.parent ?? -1;
    const ring = rng.range(...(f.ring ?? T.ring));
    const gap = rng.range(...T.gap);
    const far = gap + ringOf(d.bodies[from]!) + ring;
    const t = leave + gap / speed;
    const hub = stateOf(d.bodies, parent, t);
    let loop: Filler['loop'] = null;
    let beta: number;
    let spot: Vec2;
    if (f.loop) {
      const spread = still ? PI : maxOff + asin(ring / far);
      const course = heading + rng.range(-spread, spread);
      spot = { x: p.x + far * cos(course), y: p.y + far * sin(course) };
      const r = rng.range(...f.loop);
      beta = ownBeta(d, parent, loopBeta(f.a[1]), share);
      let ahead = rng.range(-PI, PI);
      if (goals.length > 0) {
        const goal = stateOf(d.bodies, rng.pick(goals), t + T.holdSeconds + TUNING.bestGap / speed);
        const scatter = rng.range(-TUNING.scatter, TUNING.scatter);
        ahead = atan2(goal.y - spot.y, goal.x - spot.x) + scatter;
      }
      // It moves that way at the release, a hold after the ship gets there.
      const turned = (beta * C_SU * T.holdSeconds) / r;
      loop = { r, angle: wrapPi(ahead - d.dir * (PI / 2 + turned)) };
      spot.x -= r * cos(loop.angle);
      spot.y -= r * sin(loop.angle);
    } else {
      // Bodies that share a circle and a speed never meet.
      const shared = d.bodies.filter(
        (b) => b.kind === BLANK.kind && b.name === '' && b.anchor && b.parent === parent,
      );
      const a =
        shared.length > 0 && rng.chance(TUNING.join)
          ? rng.pick(shared).orbit!.a
          : rng.range(...f.a);
      const place = crossing(p, far, hub, a, rng.chance(0.5) ? 1 : -1);
      if (!place) continue;
      spot = place;
      beta = ownBeta(d, parent, 0, share);
    }
    const [dx, dy] = [spot.x - hub.x, spot.y - hub.y];
    const a = hypot(dx, dy);
    // The marker carries the body along, more so farther out.
    if (loop) beta = ownBeta(d, parent, loopBeta(a), share);
    if (beta <= 0 || a < f.a[0] - EDGE || a > f.a[1] + EDGE) continue;
    const c: Filler = { parent, ring, beta, a, angle: atan2(dy, dx), loop, t, cost: 0 };
    const size = d.bodies.length;
    const id = add(d, c);
    if (hasRoom(d, id) && isGoodLink(linkAt(d, from, id, t, leave), maxOff)) {
      found.push({ ...c, cost: costTo(d, rng, id, t, goals, speed) });
    }
    d.bodies.length = size;
  }
  return found.sort((x, y) => x.cost - y.cost).slice(0, TUNING.follow);
}

/** Turns the stand-ins into real bodies and collects the result. */
function dress(d: Draft, rng: Rng, o: ThroughOptions, way: Way, size: number): Through {
  const { steps, end } = way;
  let index = d.bodies.slice(0, size).filter((b) => b.anchor).length;
  for (let id = size; id < d.bodies.length; id++) {
    const blank = d.bodies[id]!;
    const { parent, orbit } = blank;
    if (!blank.anchor) {
      const marker = makeBarycentre(rng, `${d.name} buoy ${id - size + 1}`);
      d.bodies[id] = { ...marker, id, parent, orbit };
      continue;
    }
    const ring = blank.anchor.ringRadius;
    const s = stateOf(d.bodies, id, steps.find((x) => x.id === id)!.t);
    const loose = o.make({ role: 'inner', index: index++, a: hypot(s.x, s.y), ring });
    const minRadius = Math.max(T.minRadius, loose.radius + T.surface);
    d.bodies[id] = { ...loose, anchor: { ringRadius: ring, minRadius }, id, parent, orbit };
  }
  const flown = steps.slice(1).map((s) => d.bodies[s.id]!);
  return {
    bodies: flown,
    fillers: flown.filter((b) => b.id >= size),
    end: end && d.bodies[end.to.id]!,
    switchFrom: end && d.bodies[end.from.id]!,
    times: new Map([...steps, ...(end ? [end.to] : [])].map((s) => [s.id, s.t])),
    paths: [
      ...steps.slice(1).map((q, i) => flight(d, steps[i]!, q)),
      ...(end ? [flight(d, end.from, end.to)] : []),
    ],
  };
}

function flight(d: Draft, from: Step, to: Step): Vec2[] {
  const p = stateOf(d.bodies, from.id, from.t + T.holdSeconds);
  const q = stateOf(d.bodies, to.id, to.t);
  const far = hypot(q.x - p.x, q.y - p.y);
  const points: Vec2[] = [];
  const last = far - ringOf(d.bodies[to.id]!);
  for (let s = ringOf(d.bodies[from.id]!) + T.pathStep; s < last; s += T.pathStep) {
    points.push({ x: p.x + ((q.x - p.x) * s) / far, y: p.y + ((q.y - p.y) * s) / far });
  }
  return points;
}

/* ---------- whole systems ---------- */

export interface HubChainOptions extends Omit<ThroughOptions, 'from' | 't' | 'to' | 'gain'> {
  /**
   * Options for the shells around the hubs. `least` or `bands` keep them out of the hubs' way. With
   * `outerOnly` the chain through the hubs starts at the middle gate, otherwise at the last body of
   * the shells' own inner chain, for which one or two bodies are enough.
   */
  shells: Omit<ChainOptions, 'make' | 'gain'>;
}

export interface HubChains extends Chains {
  /** The body of the inner chain that leads to `crossing`: the last one, unless `switchAnywhere`. */
  switchFrom: BodySpec;
}

/**
 * Gates and an outer chain on shells near the rim, and an inner chain that leads through the hubs and
 * back out. Use it in place of `layChains`. Bodies in `via` must already have their speeds. Returns
 * null when it finds no way, and the draft is then as it was.
 */
export function hubChains(d: Draft, rng: Rng, o: HubChainOptions): HubChains | null {
  const size = d.bodies.length;
  const { shells, ...through } = o;
  const rest = restGain(d);
  for (let i = 0; i < TUNING.layouts; i++) {
    const count = rng.int(...o.count);
    const part = Math.min(T.most * count, (rest * count) / (count + TUNING.usualShells));
    const chains = layChains(d, rng, { ...shells, make: o.make, gain: rest - part });
    if (!chains) continue;
    const anchors = d.bodies.filter((b) => b.anchor).length;
    // Without shells for the inner chain it sets out from the gate of the centre lane.
    const start = chains.inner.at(-1) ?? chains.gates.at(-2)!;
    const way =
      anchors + count <= TUNING.mostAnchors
        ? chainThrough(d, rng, {
            ...through,
            count: [count, count],
            from: start.id,
            t: chains.times.get(start.id)!,
            // The last gate counts too: the outer chain starts from it.
            to: [chains.gates.at(-1)!, ...chains.outer].map((b) => b.id),
          })
        : null;
    if (!way) {
      d.bodies.length = size;
      continue;
    }
    // The shells' own way out is not flown any more. Its path comes after those of the inner chain.
    const kept = chains.paths.filter((_, k) => k !== chains.inner.length);
    kept.splice(chains.inner.length, 0, ...way.paths);
    const times = new Map([
      ...chains.times,
      ...way.bodies.map((b) => [b.id, way.times.get(b.id)!] as const),
    ]);
    return {
      ...chains,
      inner: [...chains.inner, ...way.bodies],
      crossing: way.end!,
      switchFrom: way.switchFrom!,
      paths: kept,
      times,
    };
  }
  return null;
}
