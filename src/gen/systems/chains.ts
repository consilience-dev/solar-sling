/**
 * Chains of swings: every ordinary system is a path of pegs, each one in reach of the last.
 *
 * Bodies share a few orbits ("shells"), so neighbours on one shell never drift apart and neighbours
 * on different shells drift slowly. All geometry here is worked out in a frame where everything turns
 * counter-clockwise; `d.dir` mirrors it at the end.
 *
 *   gates   one body near the start of each lane, all on the outermost shell
 *   outer   from the last gate round the outside: safe, slow bodies, small gains
 *   inner   from the middle gate down toward the centre and back out to the outer chain
 */
import type { Rng } from '@/contracts/core-api';
import type { Vec2 } from '@/contracts/math';
import type { BodySpec } from '@/contracts/system';
import { C_SU, SHIP_RADIUS_SU } from '@/contracts/units';
import { asin, atan2, atanh, cos, hypot, PI, sin, tanh, wrapPi } from '@/core';
import { addBody, aimBody, circular, type Draft, gainUnit, type LooseBody, parEntryW } from './kit';
import { maxRadius, orbitBeta, radialExtent } from './rails';
import { type Range, TABLES } from './tables';

export type ChainRole = 'gate' | 'outer' | 'inner';

/** A place in a chain, before it has a body. */
export interface ChainSlot {
  role: ChainRole;
  /** Position in the order of placement, for names. */
  index: number;
  /** Orbit radius, su. */
  a: number;
  /** Anchor ring radius the body will get, su. */
  ring: number;
}

export interface ChainOptions {
  /** Makes the body for a slot. The kit sets its anchor. */
  make: (slot: ChainSlot) => LooseBody;
  /** No ring of a chain body comes closer to the centre than this, su. */
  least: number;
  /** Radii that chain bodies with their rings may use. Everything from `least` to the rim by default. */
  bands?: readonly Range[];
  /** Radii for the inner chain alone, when it must differ. */
  innerBands?: readonly Range[];
  /** Bodies wanted besides the three gates. */
  outer?: Range;
  inner?: Range;
  /**
   * How far beside the middle the centre lane and its gate run, su. By default just outside the heat of
   * what is there. Give more where gravity bends the path, and less than 0 for the side of the chains.
   */
  beside?: number;
  /** Largest turn of the first link inward, rad. Only for bands that leave no gentler way in. */
  firstOff?: number;
  /** Leaves out the gate of the first lane, which no chain starts from. */
  openLane?: boolean;
  /** Lays no inner chain. `hubChains` leads one through existing bodies instead. */
  outerOnly?: boolean;
  /** Sum of the rapidities of all chain bodies, in units of par. By default what the bodies already there leave over. */
  gain?: number;
}

export interface Chains {
  /** Port to starboard when bodies turn counter-clockwise, the other way round otherwise. */
  gates: BodySpec[];
  /** In flying order, without the gates. */
  outer: BodySpec[];
  /** In flying order, starting after the middle gate. */
  inner: BodySpec[];
  /** The body of the outer chain, or its gate, that the end of the inner chain leads to. */
  crossing: BodySpec;
  /** Points of the free flight along each link, for pickups. The inner chain's links come first. */
  paths: Vec2[][];
  /** When a ship at par gets to each chain body, by body id, s. */
  times: Map<number, number>;
}

interface Shell {
  a: number;
  ring: number;
}

/** A slot with its angle at the moment a ship at par gets there. */
interface Peg extends Shell {
  role: ChainRole;
  angle: number;
  t: number;
}

const T = TABLES.chain;

const at = (p: { a: number; angle: number }) => ({ x: p.a * cos(p.angle), y: p.a * sin(p.angle) });

/** Free flight from ring to ring, and how far the way there is from the direction of motion at `p`. */
export function hop(
  p: Pick<Peg, 'a' | 'angle' | 'ring'>,
  q: Pick<Peg, 'a' | 'angle' | 'ring'>,
): { gap: number; off: number } {
  const [from, to] = [at(p), at(q)];
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const far = hypot(dx, dy);
  const straight = Math.abs(wrapPi(atan2(dy, dx) - (p.angle + PI / 2)));
  // Reaching any part of the ring is enough.
  const off = Math.max(0, straight - asin(Math.min(1, q.ring / far)));
  return { gap: far - p.ring - q.ring, off };
}

const isLink = (p: Peg, q: Peg, maxOff: number = T.maxOff): boolean => {
  const { gap, off } = hop(p, q);
  return gap >= T.gap[0] && gap <= T.gap[1] && off <= maxOff;
};

/** Radii where a ring of this size disturbs nothing that is already there. */
function free(d: Draft, a: number, ring: number, bands: readonly Range[]): boolean {
  if (!bands.some(([lo, hi]) => a - ring >= lo && a + ring <= hi)) return false;
  return d.bodies.every((b) => {
    const { lo, hi } = radialExtent(d.bodies, b.id);
    const size = b.anchor?.ringRadius ?? b.radius;
    if (hi === 0) return true;
    return a + ring < lo - size || a - ring > hi + size;
  });
}

/** Shells from the gates inward, their rings clear of each other. */
function layShells(d: Draft, rng: Rng, gate: Shell, o: ChainOptions, rim: number): Shell[] {
  const bands = [...(o.bands ?? [[o.least, rim] as Range]), ...(o.innerBands ?? [])];
  const shells = [gate];
  let edge = gate.a - gate.ring;
  while (edge > o.least) {
    const ring = rng.range(...T.ring);
    const a = edge - ring - rng.range(...T.shellGap);
    if (a - ring < o.least) break;
    if (free(d, a, ring, bands)) {
      shells.push({ a, ring });
      edge = a - ring;
    } else edge -= T.search;
  }
  return shells;
}

/** How far beside the middle a ship must pass to miss the central star or pair and its heat. */
function besideCentre(d: Draft): number {
  const reach = d.bodies
    .filter((b) => b.collide !== 'none')
    .map((b) => radialExtent(d.bodies, b.id).hi + Math.max(b.heat?.radius ?? 0, maxRadius(b)));
  const beside = Math.max(0, ...reach) + SHIP_RADIUS_SU + T.laneClear;
  // A centre this wide leaves no room beside it.
  return beside > T.widestCentre * d.radius ? 0 : beside;
}

/** Moves the centre lane beside the star, so that a ship that does nothing misses it. layChains calls it. */
export function passBeside(d: Draft, beside = besideCentre(d)): void {
  if (beside !== 0) d.centreLane = -d.dir * beside;
}

/** Lines the three gates up with the lanes: a ship at par grabs one soon after it enters. */
function layGates(d: Draft, rng: Rng, shell: Shell, speed: number): Peg[] {
  const lane = TABLES.stage.laneOffset * d.radius;
  return [-lane, d.dir * (d.centreLane ?? 0), lane].map((x, i) => {
    // The outer gates sit on the inside of their lanes, which brings the middle one within reach.
    // The middle one leans toward the first, which has no chain of its own and needs a way on.
    const side = i === 1 ? -1 : -Math.sign(x);
    const tx = x + side * rng.range(...T.gateOffset) * shell.ring;
    const ty = -Math.sqrt(shell.a * shell.a - tx * tx);
    const start = -Math.sqrt(d.radius * d.radius - x * x);
    return { ...shell, role: 'gate', angle: atan2(ty, tx), t: (ty - start) / speed };
  });
}

/** All pegs that could follow `p` on the given shells. */
function linksFrom(
  p: Peg,
  shells: readonly Shell[],
  taken: readonly Peg[],
  role: ChainRole,
  speed: number,
  maxOff: number = T.maxOff,
): Peg[] {
  const found: Peg[] = [];
  for (const shell of shells) {
    for (let turn = T.turnStep; turn < T.maxTurn; turn += T.turnStep) {
      const q: Peg = { ...shell, role, angle: p.angle + turn, t: 0 };
      if (!isLink(p, q, maxOff)) continue;
      const blocked = taken.some((o) => {
        if (o.a !== q.a) return false;
        const apart = 2 * q.a * sin(Math.abs(wrapPi(o.angle - q.angle)) / 2);
        return apart < o.ring + q.ring + T.clear;
      });
      if (blocked) continue;
      q.t = p.t + T.holdSeconds + hop(p, q).gap / speed;
      found.push(q);
    }
  }
  return found;
}

/** Round the outside, swapping shells, until a good release leads out of the stage. */
function walkOuter(
  rng: Rng,
  start: Peg,
  shells: Shell[],
  taken: Peg[],
  count: Range,
  speed: number,
): Peg[] | null {
  const chain: Peg[] = [];
  let p = start;
  while (chain.length < count[1]) {
    const next = linksFrom(p, shells, [...taken, ...chain], 'outer', speed);
    const others = next.filter((q) => q.a !== p.a);
    if (next.length === 0) break;
    p = rng.pick(others.length > 0 && rng.chance(T.swapChance) ? others : next);
    chain.push(p);
    if (chain.length >= count[0] && p.angle > T.outerEnd) break;
  }
  return chain.length >= count[0] ? chain : null;
}

/** Down to the lowest shell as fast as the links allow, then on until one leads to the outer chain. */
function walkInner(
  rng: Rng,
  start: Peg,
  shells: Shell[],
  outer: Peg[],
  taken: Peg[],
  count: Range,
  speed: number,
  first: number,
): { chain: Peg[]; crossing: number } | null {
  const chain: Peg[] = [];
  let p = start;
  let diving = true;
  // How far down it goes varies. In a wide stage the lowest shells have no way back out.
  const dives = rng.int(...T.dives);
  while (chain.length < count[1]) {
    // The way in is the brave one. Close to the centre even the neighbouring shell lies further inward
    // than the usual limit allows.
    const maxOff = diving ? (chain.length === 0 ? first : T.diveOff) : T.maxOff;
    const next = linksFrom(p, shells, [...taken, ...outer, ...chain], 'inner', speed, maxOff);
    if (next.length === 0) return null;
    const lowest = Math.min(...next.map((q) => q.a));
    diving = diving && lowest < p.a && chain.length < dives;
    const lead = next.filter((q) => (diving ? q.a === lowest : q.a >= p.a));
    p = rng.pick(lead.length ? lead : next);
    chain.push(p);
    const crossing = outer.findIndex((q) => isLink(p, q));
    if (chain.length >= count[0] && crossing >= 0) return { chain, crossing };
  }
  return null;
}

/**
 * Fills the stage with chains. Call it after the central bodies and before pickups and hazards. It
 * also sets the speeds of its own bodies, so do not call sizeToPar afterwards. Returns null when this stage has
 * no room for them, in which case nothing was added.
 */
export function layChains(d: Draft, rng: Rng, o: ChainOptions): Chains | null {
  const speed = C_SU * tanh(parEntryW(d.p));
  const rim = d.radius - TABLES.stage.rimMargin;
  const bands = o.bands ?? [[o.least, rim] as Range];
  passBeside(d, o.beside);
  const first = o.firstOff ?? T.maxOff;
  const room = T.mostBodies - d.bodies.filter((b) => b.anchor).length;
  const offered = chainGain(d.bodies.filter((b) => b.anchor)) / gainUnit(d.p);
  const gain = o.gain ?? Math.max(T.leastGain, T.gain - offered);
  // Of a few layouts that work, the one that dives deepest wins.
  let best: { gates: Peg[]; outer: Peg[]; inner: Peg[]; crossing: number; low: number } | null =
    null;
  let found = 0;
  for (let i = 0; i < T.tries && found < T.layouts; i++) {
    const gate: Shell = { a: d.radius - rng.range(...T.gateDepth), ring: T.gateRing };
    if (!free(d, gate.a, gate.ring, bands)) continue;
    const shells = layShells(d, rng, gate, o, rim);
    const inBand = (list: readonly Range[]) =>
      shells.filter((s) => list.some(([lo, hi]) => s.a - s.ring >= lo && s.a + s.ring <= hi));
    const gates = layGates(d, rng, gate, speed);
    // A way on from the first gate is worth some searching, but a wide stage may have no room for it.
    const early = i < T.linkedShare * T.tries;
    if (early && !o.openLane && !isLink(gates[0]!, gates[1]!)) continue;
    const outerShells = inBand(bands).slice(0, T.outerShells);
    const outer = walkOuter(rng, gates[2]!, outerShells, gates, o.outer ?? T.outer, speed);
    if (!outer) continue;
    const innerShells = inBand(o.innerBands ?? bands).filter((s) => s !== gate);
    if (innerShells.length === 0 && !o.outerOnly) continue;
    const dive = o.outerOnly
      ? { chain: [], crossing: 0 }
      : walkInner(rng, gates[1]!, innerShells, outer, gates, o.inner ?? T.inner, speed, first);
    if (!dive) continue;
    const pegs = [...gates.slice(o.openLane ? 1 : 0), ...outer, ...dive.chain];
    if (pegs.length > room) continue;
    const betas = speeds(d, pegs, gain);
    if (crowded(pegs, betas)) continue;
    // The first link inward has to survive a long hold, while the next body runs ahead on its lower orbit.
    const later = (p: Peg) => ({
      ...p,
      angle: p.angle + (betas[pegs.indexOf(p)]! * C_SU * T.windSeconds) / p.a,
    });
    const into = dive.chain[0];
    if (into && hop(later(gates[1]!), later(into)).off > Math.max(T.lateOff, first)) continue;
    found++;
    const low = Math.min(...dive.chain.map((q) => q.a));
    if (!best || low < best.low) {
      best = { gates, outer, inner: dive.chain, crossing: dive.crossing, low };
    }
  }
  return best && place(d, { ...o, gain }, best.gates, best.outer, best.inner, best.crossing);
}

/** True when two rings on one shell overlap: the angles of the pegs hold at different times. */
function crowded(pegs: readonly Peg[], betas: readonly number[]): boolean {
  const start = pegs.map((p, i) => p.angle - (betas[i]! * C_SU * p.t) / p.a);
  return pegs.some((p, i) =>
    pegs.some((q, j) => {
      if (j <= i || q.a !== p.a) return false;
      const apart = 2 * p.a * sin(Math.abs(wrapPi(start[i]! - start[j]!)) / 2);
      return apart < p.ring + q.ring + T.clear;
    }),
  );
}

function place(
  d: Draft,
  o: ChainOptions & { gain: number },
  gates: Peg[],
  outer: Peg[],
  inner: Peg[],
  crossing: number,
): Chains {
  const flown = gates.slice(o.openLane ? 1 : 0);
  // Innermost first, for the names.
  const pegs = [...flown, ...outer, ...inner].sort((p, q) => p.a - q.a);
  const betas = speeds(d, pegs, o.gain);
  const bodies = new Map<Peg, BodySpec>();
  pegs.forEach((peg, index) => {
    const { role, a, ring } = peg;
    const loose = o.make({ role, index, a, ring });
    const minRadius = Math.max(T.minRadius, loose.radius + T.surface);
    const orbit = circular(a, betas[index]!, 0, d.dir);
    const body = addBody(d, { ...loose, anchor: { ringRadius: ring, minRadius } }, -1, orbit);
    // Every body is where the chain needs it when a ship at par arrives.
    aimBody(body, d.dir > 0 ? peg.angle : PI - peg.angle, peg.t);
    bodies.set(peg, body);
  });
  const of = (list: Peg[]) => list.map((p) => bodies.get(p)!);
  const links = [
    ...pairs([gates[1]!, ...inner, outer[crossing]!]),
    ...pairs([gates[2]!, ...outer]),
    ...pairs(flown),
  ];
  return {
    gates: of(flown),
    outer: of(outer),
    inner: of(inner),
    crossing: bodies.get(outer[crossing]!)!,
    paths: links.map(([p, q]) => path(d, p, q)),
    times: new Map(pegs.map((p) => [bodies.get(p)!.id, p.t])),
  };
}

const pairs = (pegs: Peg[]): Array<[Peg, Peg]> =>
  pegs.slice(1).map((q, i) => [pegs[i]!, q] as [Peg, Peg]);

function path(d: Draft, p: Peg, q: Peg): Vec2[] {
  const [from, to] = [at(p), at(q)];
  const far = hypot(to.x - from.x, to.y - from.y);
  const points: Vec2[] = [];
  for (let s = p.ring + T.pathStep; s < far - q.ring; s += T.pathStep) {
    const x = from.x + ((to.x - from.x) * s) / far;
    points.push({ x: d.dir * x, y: from.y + ((to.y - from.y) * s) / far });
  }
  return points;
}

/** Kepler speeds: the rapidities add up to `gain` times par, and none is above its limit. */
function speeds(d: Draft, pegs: readonly Peg[], gain: number): number[] {
  const par = gainUnit(d.p);
  const cap = tanh(T.most * par);
  const at = (k: number) => pegs.map((p) => Math.min(cap, k / Math.sqrt(p.a)));
  const total = (k: number) => at(k).reduce((sum, beta) => sum + atanh(beta), 0);
  let lo = 0;
  let hi = cap * Math.sqrt(Math.max(...pegs.map((p) => p.a)));
  for (let i = 0; i < T.speedSteps; i++) {
    const mid = (lo + hi) / 2;
    if (total(mid) < gain * par) lo = mid;
    else hi = mid;
  }
  return at(hi);
}

/** What the bodies of a chain offer together, as rapidity. */
export const chainGain = (chain: readonly BodySpec[]): number =>
  chain.reduce((sum, b) => sum + (b.orbit ? atanh(orbitBeta(b.orbit)) : 0), 0);
