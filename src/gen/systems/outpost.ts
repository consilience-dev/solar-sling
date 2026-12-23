import type { Rng } from '@/contracts/core-api';
import type { SystemSpec } from '@/contracts/system';
import { SHIP_RADIUS_SU } from '@/contracts/units';
import { atan2, hypot, lerp, makeRng } from '@/core';
import { type Cast, castChains, chainPickups } from './cast';
import type { Chains } from './chains';
import { passBeside } from './chains';
import { type CheckOptions, chainFallback } from './checks';
import {
  addBody,
  aimBody,
  circular,
  classForOrbit,
  createDraft,
  type Draft,
  dockGoal,
  finish,
  gainTarget,
  keplerBeta,
  makePlanet,
  makeStar,
  makeStation,
  parTime,
  planetName,
  sizeToPar,
  TABLES,
} from './kit';
import { addPickup, lootBudget, sprinklePickups, trailSpots } from './pickups';
import { maxRadius, radialExtent } from './rails';
import type { ArchetypeDef, GenParams } from './types';

/**
 * A snack kiosk beside the port lane, which is the default one, so even a poor approach can dock. The chains of swings
 * start from the other two lanes and lead away to starboard, so flying straight down the kiosk's lane is
 * always safe and follows a line of fuel to the dock.
 */
const TUNING = {
  stageRadius: [420, 460] as const,
  star: { radius: [10, 14] as const, tempK: [3400, 4600] as const, mass: [0.4, 0.75] as const },
  starGap: 4,
  cast: { planet: 3, asteroid: 3, comet: 1, wreck: 3 } satisfies Cast,
  /** Bodies per chain besides the two gates. With the star and the kiosk that makes 14 at most. */
  outer: [4, 5] as const,
  inner: [3, 5] as const,
  kiosk: {
    name: 'A★ Snack Kiosk',
    beta: 0.025,
    /** How far outside the lane it floats, and how far coreward it is when a ship at par arrives. */
    outside: [8, 13] as const,
    height: [-20, 60] as const,
  },
  /**
   * Fuel on the lane from just inside the rim to the kiosk, wherever no body ever sweeps, and its share of
   * all fuel here. The first piece is there within a second or two, which on this lane stands in for a first swing:
   * a ring would catch a ship that just holds the anchor and keep it from the dock.
   */
  welcome: { step: 18, share: 0.3 },
};

interface Plan {
  radius: number;
  star: number;
  outside: number;
  height: number;
  radii: number[];
  orbits: number[];
  angles: number[];
}

const FIXED: Plan = {
  radius: 440,
  star: 0.5,
  outside: 10,
  height: 20,
  radii: [2.4, 2.8],
  orbits: [62, 122],
  angles: [2.2, 4.6],
};

/** With a plan it builds that layout, without one it draws chains of swings away from the kiosk. */
function build(rng: Rng, p: GenParams, plan?: Plan): SystemSpec {
  const t = TUNING;
  // The chains lead to starboard, away from the kiosk's lane.
  const d = createDraft(rng, p, 'outpost', {
    radius: plan?.radius ?? rng.range(...t.stageRadius),
    dir: plan ? undefined : 1,
  });
  const size = plan?.star ?? rng.float();
  const star = addBody(
    d,
    makeStar(rng, {
      name: d.name,
      radius: lerp(...t.star.radius, size),
      tempK: lerp(...t.star.tempK, size),
      mass: lerp(...t.star.mass, size),
    }),
  );
  if (plan) addPlanets(d, rng, plan, star.radius);

  const lane = -TABLES.stage.laneOffset * d.radius;
  const x = lane - (plan?.outside ?? rng.range(...t.kiosk.outside));
  const height = plan?.height ?? rng.range(...t.kiosk.height);
  const kiosk = addBody(
    d,
    makeStation(rng, t.kiosk.name, 'kiosk'),
    -1,
    circular(hypot(x, height), t.kiosk.beta, 0, d.dir),
  );
  const entryY = Math.sqrt(d.radius * d.radius - lane * lane);
  aimBody(kiosk, atan2(height, x), parTime(p, entryY + height));
  d.dock = dockGoal(kiosk);

  let chains: Chains | null = null;
  if (!plan) {
    const least = star.anchor!.ringRadius + t.starGap;
    chains = castChains(d, rng, {
      least,
      cast: t.cast,
      outer: t.outer,
      inner: t.inner,
      openLane: true,
    });
    if (!chains) return build(rng, p, FIXED);
  }

  const budget = lootBudget(p);
  const line = welcomeLine(d, lane, height);
  for (const spot of line)
    addPickup(d, 'fuel', (t.welcome.share * budget.fuel!) / line.length, spot);
  if (chains) chainPickups(rng, d, chains, budget);
  else sprinklePickups(rng, d, budget);
  return finish(d);
}

/** Evenly spaced spots down the lane as far as height `toY`, without those that some body sweeps over. */
function welcomeLine(d: Draft, lane: number, toY: number): ReturnType<typeof trailSpots> {
  const { step } = TUNING.welcome;
  const { stage, pickups } = TABLES;
  const outermost = d.radius - stage.rimMargin;
  const fromY = -Math.sqrt(outermost * outermost - lane * lane);
  const count = Math.floor((toY - fromY) / step) + 1;
  return trailSpots(lane, fromY, step, count).filter(({ r }) =>
    d.bodies.every((b) => {
      const { lo, hi } = radialExtent(d.bodies, b.id);
      const pad = maxRadius(b) + SHIP_RADIUS_SU + pickups.clearance;
      return r < lo - pad || r > hi + pad;
    }),
  );
}

function addPlanets(d: Draft, rng: Rng, plan: Plan, starRadius: number): void {
  plan.orbits.forEach((a, i) => {
    const planet = makePlanet(rng, {
      name: planetName(d.name, i),
      class: classForOrbit(rng, a, starRadius),
      radius: plan.radii[i]!,
    });
    addBody(d, planet, -1, circular(a, keplerBeta(0.1, 60, a), plan.angles[i]!, d.dir));
  });
  passBeside(d);
  sizeToPar(d.bodies, gainTarget(d.p));
}

const CHECKS: CheckOptions = { idleShipLives: true };

export const outpost: ArchetypeDef = {
  id: 'outpost',
  checks: CHECKS,
  generate: (rng, p) => build(rng, p),
  fallback: (p) =>
    chainFallback(
      p,
      CHECKS,
      (rng) => build(rng, p),
      () => build(makeRng(p.node.seed), p, FIXED),
    ),
};
