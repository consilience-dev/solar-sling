/**
 * A neutron star whose two beams sweep the inner system like the hand of a clock.
 *
 * The outer lanes, the gates and the outer chain lie beyond the tips of the beams: staying out is always
 * safe. The inner chain leads through the field, where each hold has to end before the next beam comes
 * round. Beams, spin and bodies all turn the same way, so good swings run with the beams and stay in the
 * gap behind one for longer. From the centre lane the star's spin pays on the right (east) when the system
 * turns counter-clockwise, and on the left when it turns clockwise.
 */
import type { Rng } from '@/contracts/core-api';
import type { BodySpec, HazardSpec, SystemSpec } from '@/contracts/system';
import { C_SU, SHIP_RADIUS_SU, TICK_HZ } from '@/contracts/units';
import { atan2, hypot, lerp, makeRng, PI, TAU, tanh, wrapPi } from '@/core';
import { transitSim } from '@/sim/transit';
import { type Cast, castChains, chainPickups } from './cast';
import { type Chains, passBeside } from './chains';
import { type CheckOptions, chainFallback } from './checks';
import {
  addBody,
  circular,
  createDraft,
  type Draft,
  finish,
  gainTarget,
  keplerBeta,
  makeCompact,
  makePlanet,
  parEntryW,
  planetName,
  sizeToPar,
  TABLES,
} from './kit';
import {
  between,
  laneOffset,
  meetInLanes,
  pickDir,
  plainRun,
  spinCoupling,
  stock,
  topUp,
  twinBeams,
} from './kit-g5';
import { lootBudget } from './pickups';
import type { ArchetypeDef, GenParams } from './types';

const TUNING = {
  /** Rapidities of all moving bodies, in units of par times boost: more than elsewhere, because hazards rule out many lines. */
  gain: 3,
  /** Small: the inner chain dives well into the beams, and the star itself is in reach from its lowest body. */
  radius: [400, 440] as const,
  mass: [1.2, 2] as const,
  /** Clear space between the star's ring and the lowest chain body's. */
  starGap: 4,
  cast: { planet: 6, asteroid: 3, wreck: 2 } satisfies Cast,
  /** What a supernova leaves behind: scorched rock and frozen cores. */
  planetClasses: ['rocky', 'lava', 'desert', 'ice'] as const,
  /** Rapidity from half a turn at the anchor minimum, in units of the par gain. */
  spinGain: 0.5,
  beam: {
    halfWidth: [0.1, 0.12] as const,
    innerRadius: 8,
    /** Space between the tip of a beam and the outer lanes. */
    laneGap: 5,
    /** Turning speed at tier 0 and tier 1, rad/s, with some spread: slow enough to fly behind a beam. */
    angVel: [0.24, 0.33] as const,
    angVelSpread: 0.06,
    stunSeconds: 0.8,
  },
  /** How the beams are timed: see timeBeams. */
  timing: {
    /** Rotation angles tried over half a turn. */
    phases: 36,
    /** Time between two looks at a flight, ticks, and at a hold, s. */
    stepTicks: 6,
    step: 0.1,
    /** A hold on the inner chain, s, and the rounds it takes to settle on an arrival time. */
    holdSeconds: 2,
    arrivalSteps: 4,
    /** Extra width given to the beams, rad: covers what happens between two looks. */
    margin: 0.02,
    /** Longest flight, ticks. */
    longest: 60 * TICK_HZ,
    /** An unharmed beginner counts as much as this many unharmed holds. */
    beginnerWorth: 3,
    /** Layouts tried until one has room for the chains and lets a beginner out alive from every lane. */
    tries: 6,
  },
  magnetar: {
    regions: ['cmz', 'nuclearCluster'] as readonly string[],
    chance: 0.4,
    heatRadius: 16,
    halfWidth: [0.13, 0.16] as const,
    /** Magnetars turn slowly. The result stays above the slowest allowed beam. */
    slowdown: 0.75,
    leastAngVel: 0.18,
  },
  /** Exotic matter circles just outside the spin zone (20 su), in the path of the beams. */
  exotic: { r: [24, 30] as const, angVel: 0.15 },
  fallback: {
    radius: 620,
    orbits: [105, 271] as const,
    angles: [2.4, -0.7] as const,
    radii: [2.6, 3.2] as const,
    classes: ['lava', 'ice'] as const,
    size: 0.5,
    /** Rapidity of the two planets in units of the usual target: there are only two of them. */
    headroom: 1.8,
    laneOffset: [0.75, 0.9] as const,
    beta1: 0.2,
  },
};

/** The star and its beams. The beams go into the draft right away, and get their timing in the end. */
function addPulsar(d: Draft, rng: Rng, size: number, magnetar: boolean): BodySpec {
  const { p } = d;
  const m = TUNING.magnetar;
  const b = TUNING.beam;
  const halfWidth = between(magnetar ? m.halfWidth : b.halfWidth, size);
  const loose = makeCompact(rng, 'neutronStar', {
    name: d.name,
    mass: between(TUNING.mass, size),
    beamHalfAngle: halfWidth,
    magnetar,
  });
  const star = addBody(d, {
    ...loose,
    heat: magnetar ? { ...loose.heat!, radius: m.heatRadius } : loose.heat,
    spin: spinCoupling(p, {
      r: loose.anchor!.minRadius,
      minRadius: loose.anchor!.minRadius,
      zoneRadius: TABLES.compact.neutronSpinZone,
      gain: TUNING.spinGain * p.dwPar,
      sense: d.dir,
    }),
  });
  const usual = between(b.angVel, d.tier) + lerp(-b.angVelSpread, b.angVelSpread, size);
  const angVel = magnetar ? Math.max(m.leastAngVel, usual * m.slowdown) : usual;
  d.hazards.push(
    twinBeams({
      body: star.id,
      halfWidth,
      innerRadius: b.innerRadius,
      length: laneOffset(d) - b.laneGap,
      angVel: d.dir * angVel,
      phase0: 0,
      stunSeconds: b.stunSeconds,
    }),
  );
  return star;
}

type Beam = Extract<HazardSpec, { kind: 'beam' }>;

/** The rotation angles tried for the beams, over half a turn. */
const phaseAt = (i: number): number => (PI * i) / TUNING.timing.phases;

/** Watches a flight and keeps, for every rotation angle, whether the beams have missed the ship so far. */
class Track {
  readonly clear = new Array<boolean>(TUNING.timing.phases).fill(true);

  constructor(private readonly beam: Beam) {}

  add(x: number, y: number, t: number): void {
    const { beam } = this;
    const r = hypot(x, y);
    if (r > beam.length + SHIP_RADIUS_SU || r < beam.innerRadius) return;
    const reach = beam.halfWidth + SHIP_RADIUS_SU / r + TUNING.timing.margin;
    const angle = atan2(y, x) - beam.angVel * t;
    // Rotation angles that would put a beam here. They repeat every half turn, because there are two beams.
    const { phases } = TUNING.timing;
    const last = Math.floor(((angle + reach) * phases) / PI);
    for (let i = Math.ceil(((angle - reach) * phases) / PI); i <= last; i++) {
      this.clear[((i % phases) + phases) % phases] = false;
    }
  }
}

/**
 * Turns the beams so that a beginner's swing goes unharmed from as many lanes as possible, and as many holds
 * along the inner chain as possible fall between two beams. The flights are flown once without beams.
 */
function timeBeams(
  p: GenParams,
  spec: SystemSpec,
  inner: readonly BodySpec[],
  lanes: readonly number[],
): void {
  const beam = spec.hazards.find((h): h is Beam => h.kind === 'beam')!;
  const plain = beginnerTracks(p, spec, beam, lanes);
  const holds = holdTracks(p, spec, beam, inner);
  let best = -1;
  for (let i = 0; i < TUNING.timing.phases; i++) {
    const open = (tracks: Track[]) => tracks.filter((track) => track.clear[i]).length;
    const score = TUNING.timing.beginnerWorth * open(plain) + open(holds);
    if (score <= best) continue;
    best = score;
    beam.phase0 = wrapPi(phaseAt(i));
  }
}

/** One swing for a quarter turn round the first body in reach of each lane, then straight on. */
function beginnerTracks(
  p: GenParams,
  system: SystemSpec,
  beam: Beam,
  lanes: readonly number[],
): Track[] {
  const { ship, run } = p.balance;
  const spec = { ...system, hazards: [], pickups: [] };
  return lanes.map((lane) => {
    const track = new Track(beam);
    const s = transitSim.create(spec, { lane, w: parEntryW(p) }, ship, { ...run.start }, p.balance);
    let anchor = true;
    for (let i = 0; i < TUNING.timing.longest && !s.outcome; i++) {
      if (s.tethers > 0 && s.tSweep >= PI / 2) anchor = false;
      transitSim.step(s, { anchor, steer: 0, boost: false });
      if (s.tick % TUNING.timing.stepTicks !== 0) continue;
      track.add(s.x, s.y, s.t);
      const outbound = s.x * s.px + s.y * s.py > 0;
      if (!anchor && outbound && hypot(s.x, s.y) > beam.length + SHIP_RADIUS_SU) break;
    }
    return track;
  });
}

/** The ship at each body of the inner chain, for as long as a normal hold takes. */
function holdTracks(
  p: GenParams,
  spec: SystemSpec,
  beam: Beam,
  inner: readonly BodySpec[],
): Track[] {
  const { step, holdSeconds, arrivalSteps } = TUNING.timing;
  const speed = C_SU * tanh(parEntryW(p));
  const at = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };
  // From the start of the centre lane, always on to where the next body will be on arrival.
  let from = { x: 0, y: -spec.radius, ring: 0 };
  let t = 0;
  return inner.map((body) => {
    const ring = body.anchor!.ringRadius;
    let arrival = t;
    for (let i = 0; i < arrivalSteps; i++) {
      transitSim.bodyState(spec, body.id, arrival, at);
      const gap = hypot(at.x - from.x, at.y - from.y) - ring - from.ring;
      arrival = t + Math.max(0, gap) / speed;
    }
    t = arrival + holdSeconds;
    const track = new Track(beam);
    for (let u = arrival; u <= t; u += step) {
      transitSim.bodyState(spec, body.id, u, at);
      track.add(at.x, at.y, u);
    }
    from = { x: at.x, y: at.y, ring };
    return track;
  });
}

/** The prize: exotic matter that circles just outside the spin zone, where the beams pass. */
function addPrize(d: Draft, rng: Rng, star: BodySpec, exotic: number): void {
  const { r, angVel } = TUNING.exotic;
  stock(d, 'exotic', exotic, [
    { body: star.id, r: rng.range(...r), angle0: rng.range(0, TAU), angVel: d.dir * angVel },
  ]);
}

function layOut(rng: Rng, p: GenParams, magnetar: boolean): SystemSpec | null {
  const d = createDraft(rng, p, 'pulsar', {
    radius: rng.range(...TUNING.radius),
    dir: pickDir(rng),
  });
  const star = addPulsar(d, rng, rng.float(), magnetar);
  const chains: Chains | null = castChains(d, rng, {
    least: star.anchor!.ringRadius + TUNING.starGap,
    cast: TUNING.cast,
    classes: TUNING.planetClasses,
    gain: TUNING.gain,
  });
  // Without a body in the beams there is nothing to dare.
  const { length } = d.hazards.find((h): h is Beam => h.kind === 'beam')!;
  if (!chains?.inner.some((b) => b.orbit!.a - b.anchor!.ringRadius < length)) return null;
  const { exotic, ...rest } = lootBudget(p);
  addPrize(d, rng, star, exotic ?? 0);
  // Everything else sits on the chains, the richest arcs and the healing pods on the deepest bodies.
  chainPickups(rng, d, chains, rest);
  const spec = finish(d);
  timeBeams(p, spec, [chains.gates[1]!, ...chains.inner], [0, 1, 2]);
  return spec;
}

function generate(rng: Rng, p: GenParams): SystemSpec {
  const { regions, chance } = TUNING.magnetar;
  const magnetar = regions.includes(p.node.region) && rng.chance(chance);
  for (let i = 0; i < TUNING.timing.tries; i++) {
    const spec = layOut(rng.fork(i), p, magnetar);
    if (!spec) continue;
    const survives = (lane: number) => plainRun(spec, p, lane, true).outcome === 'exited';
    if (spec.entryLanes.every((_, lane) => survives(lane))) return spec;
  }
  return fallback(p);
}

const CHECKS: CheckOptions = { idleShipLives: true };

const fallback = (p: GenParams): SystemSpec =>
  chainFallback(
    p,
    CHECKS,
    (rng, q) => layOut(rng, q, false) ?? plain(q),
    () => plain(p),
  );

/** Two planets on fixed orbits. The outer one meets the default lane. */
function plain(p: GenParams): SystemSpec {
  const f = TUNING.fallback;
  const rng = makeRng(p.node.seed);
  const d = createDraft(rng, p, 'pulsar', { radius: f.radius, dir: 1 });
  const star = addPulsar(d, rng, f.size, false);
  passBeside(d);
  f.orbits.forEach((a, i) => {
    addBody(
      d,
      makePlanet(rng, { name: planetName(d.name, i), class: f.classes[i]!, radius: f.radii[i]! }),
      -1,
      circular(a, keplerBeta(f.beta1, f.orbits[0], a), f.angles[i]!, d.dir),
    );
  });
  sizeToPar(d.bodies, f.headroom * gainTarget(p));
  meetInLanes(d, makeRng(0), d.bodies.slice(-1), f.laneOffset);
  addPrize(d, rng, star, lootBudget(p).exotic ?? 0);
  topUp(rng, d);
  const spec = finish(d);
  timeBeams(p, spec, d.bodies.slice(1), [0]);
  return spec;
}

export const pulsar: ArchetypeDef = {
  id: 'pulsar',
  checks: CHECKS,
  generate,
  fallback,
};
