/**
 * A black hole or neutron star feeding on a companion star. The compact object races round its orbit and
 * spins the same way, so a swing with the spin that lets go along the orbit collects both gains. Two jets
 * are the express lane: a full ride is worth more than half a par gain and nearly overheats the hull.
 * Two chains of small bodies lead round the pair. The outer one is calm. The inner one runs down to the
 * edge of the pair's reach, through the jets.
 *
 * From the centre lane, pass the compact object on the right (east) to gain when the system turns
 * counter-clockwise, on the left when it turns clockwise. The other side brakes.
 */
import type { Rng } from '@/contracts/core-api';
import type { BodySpec, SystemSpec } from '@/contracts/system';
import { C_SU } from '@/contracts/units';
import { lerp, makeRng, PI, sin, TAU, tanh } from '@/core';
import { type Cast, castChains, chainPickups } from './cast';
import { type CheckOptions, chainFallback } from './checks';
import {
  addBody,
  addPair,
  aimBody,
  aimPair,
  circular,
  createDraft,
  type Draft,
  finish,
  gainTarget,
  gainUnit,
  keplerBeta,
  type LooseBody,
  makeCompact,
  makePlanet,
  makeStar,
  parTime,
  planetName,
  sizeToPar,
  starName,
  TABLES,
} from './kit';
import {
  between,
  capSpeed,
  laneOffset,
  meetInLanes,
  parBeta,
  plainRun,
  spinCoupling,
  stock,
} from './kit-g5';
import { lootBudget, sprinklePickups } from './pickups';
import type { ArchetypeDef, GenParams } from './types';

const TUNING = {
  radius: [445, 500] as const,
  tries: 6,
  holeChance: 0.7,
  horizon: [4, 5.2] as const,
  holeSpin: [0.7, 0.98] as const,
  holeMass: [6, 21] as const,
  neutronMass: 1.5,
  /** In horizon radii. The hot disc fills at most three quarters of the ring. */
  diskOuter: 6.6,
  donor: {
    giantChance: 0.5,
    giant: { radius: [30, 42] as const, tempK: [3600, 5200] as const, mass: [8, 25] as const },
    sunlike: { radius: [16, 24] as const, tempK: [5000, 7000] as const, mass: [3, 9] as const },
    /** Fuel streams off the outer part of the heat zone: from this share of its depth outward. */
    scoopFrom: 0.5,
    scoopRate: 7,
  },
  separation: [110, 170] as const,
  /** Clear space between the two anchor rings. */
  gap: 5,
  /** The compact object's distance from the centre as a share of the separation. */
  compactShare: [0.55, 0.7] as const,
  relBeta: 0.4,
  compactMaxBeta: 0.4,
  /** Half a turn at `spinAt` (horizon radii, or su for a neutron star) is worth this much of the par gain. */
  spinGain: 0.35,
  spinAt: { hole: 2.4, neutron: 11 },
  decayRate: 1,
  /** What the pair's own motion offers, in units of par times boost. The chains supply the rest. */
  pairGain: 0.8,
  chain: {
    /** Clear space between the reach of the pair, rings and heat included, and the lowest chain ring. */
    gap: 4,
    cast: { asteroid: 4, planet: 4, comet: 2, wreck: 2, giant: 1 } satisfies Cast,
    /** Few worlds keep their air here: scorched or frozen ones. */
    classes: ['rocky', 'ice', 'lava'] as const,
  },
  jet: {
    halfWidth: [0.16, 0.21] as const,
    innerRadius: 12,
    length: [230, 290] as const,
    /** Angle between the forward jet and coreward: steep enough that the other jet misses the centre lane. */
    tilt: [0.35, 0.6] as const,
    laneGap: 5,
    /** A full ride at par speed: rapidity in par gains, and heat. */
    gain: 0.6,
    heat: 0.8,
    /** Share of the stage's gain that the jets are trusted to provide. */
    counted: 0.3,
  },
  /** Distance of the exotic matter from the compact object, on the side facing away from the donor. */
  exoticAt: 14,
  /** Loot on the compact object's own arcs, relative to a body of the inner chain. */
  compactWorth: 1.3,
  /** Free space the exotic matter needs from the donor's surface. */
  exoticRoom: 6,
  /** Where the compact object is when a par ship in the centre lane gets level with it. */
  meet: { angle: 1.25 * PI, spread: 0.35 },
  fallback: {
    radius: 580,
    size: 0.5,
    separation: 140,
    share: 0.66,
    tilt: 0.75,
    length: 170,
    planet: { a: 249, angle: 2.8, radius: 3 },
  },
};

function makeAccretor(d: Draft, rng: Rng, hole: boolean, size: number): LooseBody {
  const { p } = d;
  const t = TUNING;
  if (!hole) {
    const loose = makeCompact(rng, 'neutronStar', {
      name: d.name,
      mass: t.neutronMass,
      beams: false,
    });
    return {
      ...loose,
      spin: spinCoupling(p, {
        r: t.spinAt.neutron,
        minRadius: loose.anchor!.minRadius,
        zoneRadius: TABLES.compact.neutronSpinZone,
        gain: t.spinGain * p.dwPar,
        sense: d.dir,
      }),
    };
  }
  const horizon = between(t.horizon, size);
  const loose = makeCompact(rng, 'blackHole', {
    name: d.name,
    mass: between(t.holeMass, size),
    horizon,
    spin: between(t.holeSpin, size),
    jets: true,
  });
  if (loose.visual.type === 'blackHole' && loose.visual.disk) {
    loose.visual.disk.outer = t.diskOuter * horizon;
  }
  return {
    ...loose,
    heat: { ...loose.heat!, radius: t.diskOuter * horizon },
    spin: spinCoupling(p, {
      r: t.spinAt.hole * horizon,
      minRadius: loose.anchor!.minRadius,
      zoneRadius: TABLES.compact.holeSpinZone * horizon,
      gain: t.spinGain * p.dwPar,
      sense: d.dir,
    }),
    decay: { ...loose.decay!, rate: t.decayRate * horizon },
  };
}

function makeDonor(d: Draft, rng: Rng, giant: boolean, size: number): LooseBody {
  const t = TUNING.donor;
  const from = giant ? t.giant : t.sunlike;
  const loose = makeStar(rng, {
    name: starName(d.name, 1),
    radius: between(from.radius, size),
    tempK: between(from.tempK, size),
    mass: between(from.mass, size),
    lumClass: giant ? 'giant' : 'dwarf',
  });
  const zone = loose.heat!.radius;
  return {
    ...loose,
    scoop: {
      inner: lerp(loose.radius, zone, t.scoopFrom),
      outer: zone,
      resource: 'fuel',
      rate: t.scoopRate,
    },
  };
}

/** Adds both jets. `side` is +1 when the forward jet leans east, `tilt` is measured from coreward. */
function addJets(d: Draft, compact: BodySpec, o: JetOpts): void {
  const j = TUNING.jet;
  // Even at the far end of its orbit, a jet must not reach the outer lanes.
  const room = laneOffset(d) - compact.orbit!.a - j.laneGap;
  const length = Math.min(o.length, room / sin(o.tilt + o.halfWidth));
  const seconds = (length - j.innerRadius) / (C_SU * parBeta(d.p));
  const forward = PI / 2 - o.side * o.tilt;
  for (const angle of [forward, forward + PI]) {
    d.hazards.push({
      kind: 'jet',
      body: compact.id,
      angle,
      halfWidth: o.halfWidth,
      innerRadius: j.innerRadius,
      length,
      dwPerSecond: (j.gain * d.p.dwPar) / seconds,
      heatRate: j.heat / seconds,
    });
  }
}
interface JetOpts {
  side: 1 | -1;
  tilt: number;
  halfWidth: number;
  length: number;
}

const orbiterTarget = (p: GenParams): number => {
  const elsewhere = TUNING.spinGain + TUNING.jet.gain * TUNING.jet.counted;
  return Math.max(TABLES.speed.leastTarget, gainTarget(p) - elsewhere * p.dwPar);
};

/** Turns the pair so that the compact object is at `angle` as a par ship in the centre lane reaches it. */
function meetCompact(d: Draft, compact: BodySpec, donor: BodySpec, angle: number): void {
  const mirrored = d.dir > 0 ? angle : PI - angle;
  const t = parTime(d.p, d.radius + compact.orbit!.a * sin(angle));
  aimBody(compact, mirrored, t);
  aimPair(compact, donor);
}

/** Puts the exotic matter in the wake of the compact object. */
function addExotic(d: Draft, compact: BodySpec): void {
  const budget = lootBudget(d.p);
  const { a, meanAnomaly0, period, dir } = compact.orbit!;
  // Circles the common centre in step with the pair, so it always trails out behind the compact object.
  stock(d, 'exotic', budget.exotic ?? 0, [
    {
      body: -1,
      r: a + TUNING.exoticAt,
      angle0: dir * meanAnomaly0,
      angVel: (dir * TAU) / period,
    },
  ]);
}

function layOut(rng: Rng, p: GenParams): SystemSpec | null {
  const t = TUNING;
  const d = createDraft(rng, p, 'xrayBinary', { radius: rng.range(...t.radius) });
  const looseCompact = makeAccretor(d, rng, rng.chance(t.holeChance), rng.float());
  const looseDonor = makeDonor(d, rng, rng.chance(t.donor.giantChance), rng.float());

  // The donor's heat zone never reaches past its own anchor ring or, for a giant, just past it.
  const compactRing = looseCompact.anchor!.ringRadius;
  const donorReach = Math.max(looseDonor.anchor!.ringRadius, looseDonor.heat!.radius);
  const separation = Math.max(rng.range(...t.separation), compactRing + donorReach + t.gap);
  const clearShare = (1 + (looseDonor.radius + t.exoticRoom - t.exoticAt) / separation) / 2;
  const [low, high] = t.compactShare;
  const share = rng.range(Math.max(low, clearShare), high);
  const [compact, donor] = addPair(d, looseCompact, looseDonor, {
    separation,
    massRatio: share / (1 - share),
    relBeta: t.relBeta,
    angle: 0,
  });
  sizeToPar(d.bodies, t.pairGain * gainUnit(p));
  // No body offers more than the kit allows its own.
  capSpeed(d, compact, Math.min(t.compactMaxBeta, tanh(TABLES.chain.most * gainUnit(p))));
  meetCompact(d, compact, donor, t.meet.angle + rng.range(-t.meet.spread, t.meet.spread));

  const reach = Math.max(compact.orbit!.a + compactRing, donor.orbit!.a + donorReach);
  const chains = castChains(d, rng, {
    least: reach + t.chain.gap,
    cast: t.chain.cast,
    classes: t.chain.classes,
  });
  if (!chains) return null;
  addJets(d, compact, {
    side: rng.chance(0.5) ? 1 : -1,
    tilt: rng.range(...t.jet.tilt),
    halfWidth: rng.range(...t.jet.halfWidth),
    length: rng.range(...t.jet.length),
  });
  addExotic(d, compact);
  // The best harvest of all is on the compact object itself.
  chainPickups(rng, d, chains, lootBudget(p), [{ body: compact, worth: t.compactWorth }]);
  return finish(d);
}

/** One of these is the default lane: the centre leads through the pair. */
const OUTER_LANES = [0, 2];

/** Draws again, a few times at most, until a beginner's first swing in either outer lane does not end in a crash. */
function generate(rng: Rng, p: GenParams): SystemSpec {
  for (let i = 0; i < TUNING.tries; i++) {
    const spec = layOut(rng.fork(i), p);
    const survives = (lane: number) => plainRun(spec!, p, lane, true).outcome === 'exited';
    if (spec && OUTER_LANES.every(survives)) return spec;
  }
  return fallback(p);
}

const CHECKS: CheckOptions = { idleShipLives: true };

const fallback = (p: GenParams): SystemSpec =>
  chainFallback(
    p,
    CHECKS,
    (rng, q) => layOut(rng, q) ?? plain(q),
    () => plain(p),
  );

function plain(p: GenParams): SystemSpec {
  const f = TUNING.fallback;
  const rng = makeRng(p.node.seed);
  const d = createDraft(rng, p, 'xrayBinary', { radius: f.radius, dir: 1 });
  const accretor = makeAccretor(d, rng, true, f.size);
  const [compact, donor] = addPair(d, accretor, makeDonor(d, rng, false, f.size), {
    separation: f.separation,
    massRatio: f.share / (1 - f.share),
    relBeta: TUNING.relBeta,
    angle: 0,
  });
  const { planet } = f;
  addBody(
    d,
    makePlanet(rng, { name: planetName(d.name, 0), class: 'ice', radius: planet.radius }),
    -1,
    circular(planet.a, keplerBeta(TUNING.relBeta, f.separation, planet.a), planet.angle, d.dir),
  );
  sizeToPar(d.bodies, orbiterTarget(p));
  capSpeed(d, compact, TUNING.compactMaxBeta);
  meetCompact(d, compact, donor, TUNING.meet.angle);
  meetInLanes(d, makeRng(0), d.bodies.slice(-1));
  addJets(d, compact, {
    side: 1,
    tilt: f.tilt,
    halfWidth: TUNING.jet.halfWidth[0],
    length: f.length,
  });
  addExotic(d, compact);
  sprinklePickups(rng, d, lootBudget(p));
  return finish(d);
}

export const xrayBinary: ArchetypeDef = {
  id: 'xrayBinary',
  checks: CHECKS,
  generate,
  fallback,
};
