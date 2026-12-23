/**
 * A stellar black hole. Two chains of swings run round it: the outer one keeps its distance, the inner one
 * steps down to the edge of the hole's own ring. The hole is the last peg, for the daring. Its spin pays
 * more the closer the ship swings, the inward spiral starts at three horizon radii, and the horizon ends
 * the run: the whole stage asks how long you dare to hold on.
 *
 * Spin and orbits turn the same way. From the centre lane, pass the hole on the right (east) to gain
 * when the system turns counter-clockwise, on the left when it turns clockwise. The other side brakes.
 */
import type { Rng } from '@/contracts/core-api';
import type { BodySpec, SystemSpec } from '@/contracts/system';
import { makeRng, TAU } from '@/core';
import { type Cast, castChains, chainPickups } from './cast';
import { chainGain, passBeside } from './chains';
import { type CheckOptions, chainFallback } from './checks';
import {
  addBody,
  addPair,
  circular,
  createDraft,
  type Draft,
  finish,
  gainTarget,
  gainUnit,
  keplerBeta,
  makeCompact,
  makePlanet,
  makeStar,
  parEntryW,
  planetName,
  sizeToPar,
  starName,
  TABLES,
} from './kit';
import {
  between,
  laneOffset,
  meetInLanes,
  pieces,
  plainRun,
  softening,
  spinCoupling,
  stock,
  wellStrength,
} from './kit-g5';
import { fillArcs, harvestArcs, lootBudget, sprinklePickups } from './pickups';
import { radialExtent } from './rails';
import type { ArchetypeDef, GenParams } from './types';

const TUNING = {
  /** Rapidities of all moving bodies, in units of par times boost: more than elsewhere, because hazards rule out many lines. */
  gain: 3,
  /** Stage radius at tier 0 and tier 1 for a lone hole. A companion star needs a wider one. */
  radius: { lone: [460, 440] as const, pair: [485, 470] as const, spread: 8 },
  /** A small hole gets a smaller stage and a big one a wider one, by up to this much, su. */
  roomForHole: 25,
  /** Horizon of a lone hole, and of one that shares the middle with a star. */
  horizon: { lone: [4, 10] as const, pair: [4, 5.5] as const },
  spin: [0.6, 0.95] as const,
  mass: [5, 20] as const,
  companionChance: 0.5,
  /** Icy, broken and lost things: nothing here has a sun of its own. */
  cast: { planet: 5, giant: 2, asteroid: 4, comet: 2, wreck: 2 } satisfies Cast,
  classes: ['ice', 'rocky', 'desert'] as const,
  /** Clear space between the middle and the lowest ring of the inner chain. */
  gap: 3,
  star: {
    radius: [9, 13] as const,
    tempK: [3600, 6400] as const,
    /** The hole's distance from the common centre as a share of the separation. */
    holeShare: [0.05, 0.1] as const,
    /** Space between the hole's ring and the star's. */
    room: [6, 14] as const,
    /** Orbital speed of the two around each other, as a share of the par gain. */
    speed: 0.2,
  },
  /** Everything below in horizon radii. */
  diskOuter: [5.6, 6.7] as const,
  /** Half a turn at this distance, in the spin sense, gives `spinGain` times the par gain. */
  spinAt: 2.4,
  spinGain: 0.45,
  /** Inward spiral at the anchor minimum, su/s. Holding on for a full turn from `spinAt` ends in the horizon. */
  decayRate: 8,
  /** A par ship passing at `bendAt` turns by this angle, rad. */
  bendAt: 5,
  bend: [0.42, 0.57] as const,
  /** How far beside the hole the centre lane runs: far enough that the bent path of an idle ship misses it. */
  laneBeside: 5,
  /** The well ends here, or before it touches the outer lanes. It bends the last links of the inner chain only. */
  wellReach: 14,
  wellLaneGap: 12,
  exotic: { r: 2.5, angVel: 0.5 },
  /** Healing pods circle in the hot disc, or wait at the end of the innermost arcs. */
  snack: { r: 3.6, angVel: 0.4, closeChance: [0.25, 0.7] as const },
  /** Harvest arcs around the hole itself, in the disc, with this share of the fuel and scrap. */
  arcs: { least: 4.3, share: 0.35 },
  /** Loot on the arcs of the three gates, relative to a body of the inner chain. */
  gateWorth: 0.5,
  /** Layouts drawn, until one forgives a beginner in every lane. */
  tries: 8,
  /** A plain stage with two planets. It needs no search, so it always works. */
  fallback: {
    radius: 500,
    size: 0.4,
    orbits: [122, 213] as const,
    angles: [2.6, -0.5] as const,
    radii: [3, 5.5] as const,
    classes: ['ice', 'gasGiant'] as const,
    beta1: 0.2,
  },
};

function makeHole(d: Draft, rng: Rng, horizon: number, size: number) {
  const { p } = d;
  const t = TUNING;
  const diskOuter = between(t.diskOuter, rng.float()) * horizon;
  const loose = makeCompact(rng, 'blackHole', {
    name: d.name,
    mass: between(t.mass, size),
    horizon,
    spin: between(t.spin, rng.float()),
  });
  if (loose.visual.type === 'blackHole' && loose.visual.disk) loose.visual.disk.outer = diskOuter;
  return {
    ...loose,
    heat: { ...loose.heat!, radius: diskOuter },
    spin: spinCoupling(p, {
      r: t.spinAt * horizon,
      minRadius: loose.anchor!.minRadius,
      zoneRadius: TABLES.compact.holeSpinZone * horizon,
      gain: t.spinGain * p.dwPar,
      sense: d.dir,
    }),
    decay: { ...loose.decay!, rate: t.decayRate },
  };
}

function addWell(d: Draft, hole: BodySpec, bend: number): void {
  const t = TUNING;
  const maxRadius = Math.min(
    t.wellReach * hole.radius,
    laneOffset(d) - (hole.orbit?.a ?? 0) - t.wellLaneGap,
  );
  d.fields.push({
    kind: 'gravity',
    body: hole.id,
    mu: wellStrength(d.p, t.bendAt * hole.radius, bend, maxRadius),
    soft: softening(hole.radius),
    maxRadius,
  });
}

/** Puts a hole and a star in the middle, close enough for the chains to run round both. */
function addCompanion(d: Draft, rng: Rng, looseHole: ReturnType<typeof makeHole>) {
  const t = TUNING.star;
  const size = rng.float();
  const looseStar = makeStar(rng, {
    name: starName(d.name, 1),
    radius: between(t.radius, size),
    tempK: between(t.tempK, size),
    mass: between(TABLES.star.sunlike.mass, size),
  });
  const share = rng.range(...t.holeShare);
  return addPair(d, looseHole, looseStar, {
    separation: looseHole.anchor!.ringRadius + looseStar.anchor!.ringRadius + rng.range(...t.room),
    massRatio: share / (1 - share),
    relBeta: t.speed * gainTarget(d.p),
    angle: rng.range(0, TAU),
  });
}

function addLoot(d: Draft, rng: Rng, hole: BodySpec): void {
  const { exotic, snack, arcs } = TUNING;
  const budget = lootBudget(d.p);
  const h = hole.radius;
  const circle = (r: number, angVel: number, count: number) => {
    const start = rng.range(0, TAU);
    return Array.from({ length: count }, (_, i) => ({
      body: hole.id,
      r: r * h,
      angle0: start + (TAU * i) / count,
      angVel: d.dir * angVel,
    }));
  };
  if (budget.exotic) {
    stock(d, 'exotic', budget.exotic, circle(exotic.r, exotic.angVel, pieces(budget, 'exotic')));
  }
  if (budget.snacks && rng.chance(between(snack.closeChance, d.tier))) {
    stock(d, 'snacks', budget.snacks, circle(snack.r, snack.angVel, pieces(budget, 'snacks')));
  }
  const around = harvestArcs(d, rng, hole, { least: arcs.least * h, count: 1 });
  const part = { fuel: arcs.share * (budget.fuel ?? 0), scrap: arcs.share * (budget.scrap ?? 0) };
  fillArcs(d, around, part, () => ['fuel', 'scrap'] as const);
}

/** A stage with chains, or null when they found no room this time. */
function layOut(rng: Rng, p: GenParams, paired: boolean): SystemSpec | null {
  const t = TUNING;
  const { spread } = t.radius;
  const radius = between(paired ? t.radius.pair : t.radius.lone, p.node.tier);
  const size = rng.float();
  const d = createDraft(rng, p, 'blackHole', {
    radius: radius + between([-t.roomForHole, t.roomForHole], size) + rng.range(-spread, spread),
  });
  const loose = makeHole(d, rng, between(paired ? t.horizon.pair : t.horizon.lone, size), size);
  const [hole] = paired ? addCompanion(d, rng, loose) : [addBody(d, loose)];

  const chains = castChains(d, rng, {
    least:
      t.gap +
      Math.max(...d.bodies.map((b) => radialExtent(d.bodies, b.id).hi + b.anchor!.ringRadius)),
    cast: t.cast,
    classes: t.classes,
    gain: t.gain - chainGain(d.bodies) / gainUnit(p),
    beside: t.laneBeside * hole!.radius,
  });
  if (!chains) return null;
  addWell(d, hole!, rng.range(...t.bend));
  addLoot(d, rng, hole!);
  // Every lane's first swing has something to collect, so that no way through comes out empty.
  const gates = chains.gates.map((body) => ({ body, worth: t.gateWorth }));
  chainPickups(rng, d, chains, lootBudget(p), gates);
  return finish(d);
}

/** The lanes where a plain quarter turn at the gate can lead into the horizon. From the middle it never does. */
const RISKY_LANES = [2, 0];

/** Whatever lane a beginner takes: a plain swing kills in none, and coasting does no harm in the default one. */
function isKind(spec: SystemSpec, p: GenParams): boolean {
  return (
    RISKY_LANES.every((lane) => plainRun(spec, p, lane, true).outcome === 'exited') &&
    plainRun(spec, p, 0, false, parEntryW(p), true).damageTaken === 0
  );
}

function generate(rng: Rng, p: GenParams): SystemSpec {
  // Outside the redraws, or the kind that needs more of them would become rare.
  const paired = rng.chance(TUNING.companionChance);
  let spec: SystemSpec | null = null;
  for (let i = 0; i < TUNING.tries; i++) {
    const next = layOut(rng.fork(i), p, paired);
    if (next && isKind(next, p)) return next;
    spec ??= next;
  }
  return spec ?? fallback(p);
}

const CHECKS: CheckOptions = { idleShipLives: true };

const fallback = (p: GenParams): SystemSpec =>
  chainFallback(
    p,
    CHECKS,
    (rng, q) => layOut(rng, q, false) ?? plain(q),
    () => plain(p),
  );

function plain(p: GenParams): SystemSpec {
  const f = TUNING.fallback;
  const rng = makeRng(p.node.seed);
  const d = createDraft(rng, p, 'blackHole', { radius: f.radius, dir: 1 });
  const horizon = between(TUNING.horizon.lone, f.size);
  const hole = addBody(d, makeHole(d, makeRng(0), horizon, f.size));
  f.orbits.forEach((a, i) => {
    addBody(
      d,
      makePlanet(rng, { name: planetName(d.name, i), class: f.classes[i]!, radius: f.radii[i]! }),
      -1,
      circular(a, keplerBeta(f.beta1, f.orbits[0], a), f.angles[i]!, d.dir),
    );
  });
  sizeToPar(d.bodies, Math.max(TABLES.speed.leastTarget, gainTarget(p)));
  meetInLanes(d, makeRng(0), d.bodies.slice(-1));
  addWell(d, hole, TUNING.bend[0]);
  passBeside(d, TUNING.laneBeside * hole.radius);
  addLoot(d, rng, hole);
  const hosts = d.bodies.slice(1).map((body) => ({ body, worth: 1 }));
  sprinklePickups(rng, d, lootBudget(p), { hosts });
  return finish(d);
}

export const blackHole: ArchetypeDef = {
  id: 'blackHole',
  checks: CHECKS,
  generate,
  fallback,
};
