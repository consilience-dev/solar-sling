import type { Rng } from '@/contracts/core-api';
import type { SystemSpec } from '@/contracts/system';
import { atan2, hypot, lerp, makeRng, TAU } from '@/core';
import {
  addBody,
  addMoon,
  aimBody,
  anchorFor,
  circular,
  classForOrbit,
  createDraft,
  dockGoal,
  finish,
  gainTarget,
  keplerBeta,
  makePlanet,
  makeStar,
  makeStation,
  parTime,
  placeOrbits,
  planetName,
  sizeToPar,
  TABLES,
} from './kit';
import { addPickup, lootBudget, sprinklePickups, trailSpots } from './pickups';
import type { ArchetypeDef, GenParams } from './types';

/**
 * A snack kiosk beside the port lane, which is the default one, so even a poor approach can dock. Everything else stays inside those lanes, so flying
 * straight down the kiosk's lane is always safe and passes some fuel and then the dock.
 */
const TUNING = {
  stageRadius: [420, 460] as const,
  star: { radius: [10, 14] as const, tempK: [3400, 4600] as const, mass: [0.4, 0.75] as const },
  planets: [1, 2] as const,
  /** Chance that the outer planet has a moon. */
  moonChance: 0.4,
  planetRadius: [2, 3] as const,
  minGap: 4,
  /** Clear space between the outermost planet ring and the kiosk's. */
  kioskGap: 6,
  kiosk: {
    name: 'A★ Snack Kiosk',
    beta: 0.025,
    /** How far outside the lane it floats, and how far coreward it is when a ship at par arrives. */
    outside: [8, 13] as const,
    height: [-20, 60] as const,
  },
  /** Fuel on the lane, before the kiosk, and its share of all fuel here. */
  welcome: { fromY: -190, step: 30, count: 4, share: 0.3 },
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

function drawPlan(rng: Rng): Plan {
  const t = TUNING;
  const radius = rng.range(...t.stageRadius);
  const star = rng.float();
  const radii = Array.from({ length: rng.int(...t.planets) }, () => rng.range(...t.planetRadius));
  const orbits = placeOrbits(rng, {
    inner: anchorFor('dwarfStar', lerp(...t.star.radius, star)).ringRadius,
    outer: TABLES.stage.laneOffset * radius - TABLES.anchor.station.ringFloor - t.kioskGap,
    count: radii.length,
    minGap: t.minGap,
    rings: radii.map((r) => anchorFor('planet', r).ringRadius),
  });
  return {
    radius,
    star,
    outside: rng.range(...t.kiosk.outside),
    height: rng.range(...t.kiosk.height),
    radii,
    orbits,
    angles: orbits.map(() => rng.range(0, TAU)),
  };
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

function build(rng: Rng, p: GenParams, plan: Plan): SystemSpec {
  const t = TUNING;
  const d = createDraft(rng, p, 'outpost', { radius: plan.radius });
  const star = addBody(
    d,
    makeStar(rng, {
      name: d.name,
      radius: lerp(...t.star.radius, plan.star),
      tempK: lerp(...t.star.tempK, plan.star),
      mass: lerp(...t.star.mass, plan.star),
    }),
  );
  plan.orbits.forEach((a, i) => {
    const planet = makePlanet(rng, {
      name: planetName(d.name, i),
      class: classForOrbit(rng, a, star.radius),
      radius: plan.radii[i]!,
    });
    addBody(d, planet, -1, circular(a, keplerBeta(0.1, 60, a), plan.angles[i]!, d.dir));
  });
  // The fixed layout has no room for a moon's ring.
  if (plan !== FIXED && rng.chance(t.moonChance)) {
    const host = d.bodies.at(-1)!;
    addMoon(d, rng, host, 0, rng.range(...TABLES.planet.moonOrbit) * host.anchor!.ringRadius);
  }
  sizeToPar(d.bodies, gainTarget(p));

  const lane = -TABLES.stage.laneOffset * d.radius;
  const x = lane - plan.outside;
  const kiosk = addBody(
    d,
    makeStation(rng, t.kiosk.name, 'kiosk'),
    -1,
    circular(hypot(x, plan.height), t.kiosk.beta, 0, d.dir),
  );
  const entryY = Math.sqrt(d.radius * d.radius - lane * lane);
  aimBody(kiosk, atan2(plan.height, x), parTime(p, entryY + plan.height));
  d.dock = dockGoal(kiosk);

  const budget = lootBudget(p);
  const { welcome } = t;
  for (const spot of trailSpots(lane, welcome.fromY, welcome.step, welcome.count)) {
    addPickup(d, 'fuel', (welcome.share * budget.fuel!) / welcome.count, spot);
  }
  sprinklePickups(rng, d, budget);
  return finish(d);
}

export const outpost: ArchetypeDef = {
  id: 'outpost',
  generate: (rng, p) => build(rng, p, drawPlan(rng)),
  fallback: (p) => build(makeRng(p.node.seed), p, FIXED),
};
