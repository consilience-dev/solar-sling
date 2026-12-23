/**
 * The scripted first stage: the same layout in every run, with seeded colours.
 * Based on 06-galaxy-and-systems.md section 5, with the first two planets swapped. A planet that is
 * already moving coreward gives nothing to a ship arriving coreward (gain = phi (cos out - cos in)), so
 * the first swing is on a planet that crosses the ship's path, and the second one turns it coreward.
 */
import type { MapNode } from '@/contracts/galaxy';
import type { SystemSpec } from '@/contracts/system';
import { makeRng } from '@/core';
import {
  addBody,
  aimBody,
  circular,
  createDraft,
  finish,
  keplerBeta,
  makePlanet,
  makeStar,
  planetName,
} from './kit';
import {
  addPickup,
  fillArcs,
  harvestArcs,
  type Loot,
  lootBudget,
  pickupArc,
  trailSpots,
} from './pickups';
import type { PlanetClass } from './tables';
import type { GenContext, GenParams } from './types';

interface HomePlanet {
  class: PlanetClass;
  radius: number;
  a: number;
  /** Where the planet is `at` seconds after entry, rad from +x. */
  angle: number;
  at: number;
  /** Wider than usual where a first-time player needs a forgiving catch. */
  ring?: number;
}

const TUNING = {
  radius: 440,
  star: { radius: 18, tempK: 5800 },
  /** Speed on the innermost orbit. The others follow Kepler. */
  innerBeta: 0.289,
  /**
   * `angle` at time `at` puts each planet where the lesson needs it, for a ship that enters the centre
   * lane at the start speed: a swing from 8 s, let go at about 10 s, and the second planet's wide ring
   * waits to the right. Holding until the line overheats at 12 s leads there too.
   */
  planets: [
    { class: 'lava', radius: 2.4, a: 80, angle: 2.5, at: 0 },
    { class: 'terran', radius: 3.4, a: 145, angle: -1.458, at: 9.12, ring: 34.6 },
    { class: 'desert', radius: 3.2, a: 232.6, angle: -0.647, at: 14.37, ring: 51.5 },
    { class: 'gasGiant', radius: 7, a: 335, angle: 0.79, at: 33.7 },
  ] satisfies HomePlanet[],
  /** Fuel leads from the second swing to the giant. */
  trail: { x: 253.6, fromY: 20, step: 20, count: 4, share: 0.4 },
  arcsPerPlanet: 2,
  /** The lesson looks the same in every run. */
  arcSeed: 1,
};

export function homeSystem(node: MapNode, ctx: GenContext): SystemSpec {
  const p: GenParams = { ...ctx, node, attempt: ctx.attempt ?? 0 };
  const rng = makeRng(node.seed);
  const d = createDraft(rng, p, 'sunlike', { radius: TUNING.radius, dir: 1 });
  addBody(d, makeStar(rng, { name: d.name, ...TUNING.star, mass: 1 }));
  const inner = TUNING.planets[0]!.a;
  const planets = TUNING.planets.map((o: HomePlanet, i) => {
    const body = addBody(
      d,
      makePlanet(rng, { name: planetName(d.name, i), class: o.class, radius: o.radius }),
      -1,
      circular(o.a, keplerBeta(TUNING.innerBeta, inner, o.a), 0, d.dir),
    );
    if (o.ring) body.anchor!.ringRadius = o.ring;
    aimBody(body, o.angle, o.at);
    return body;
  });

  const budget: Loot = lootBudget(p);
  const { trail } = TUNING;
  const fuel = trailSpots(trail.x, trail.fromY, trail.step, trail.count);
  const lead = trail.share * budget.fuel!;
  for (const spot of fuel) addPickup(d, 'fuel', lead / trail.count, spot);
  // The two planets of the lesson: scrap on the first, fuel on the second, food at the end of both.
  const fixed = makeRng(TUNING.arcSeed);
  const arcs = [planets[1]!, planets[2]!].map((host) =>
    harvestArcs(d, fixed, host, { count: TUNING.arcsPerPlanet }),
  );
  fillArcs(d, arcs.flat(), { fuel: budget.fuel! - lead, scrap: budget.scrap! }, (arc) => [
    arc.host === planets[1] ? 'scrap' : 'fuel',
  ]);
  for (const [inner] of arcs) {
    addPickup(d, 'snacks', budget.snacks! / arcs.length, inner!.beyond);
  }
  for (const kind of ['exotic', 'boost'] as const) {
    const amount = budget[kind];
    if (amount) addPickup(d, kind, amount, pickupArc(0, 1.7 * TUNING.star.radius, 0.6, 0, 1)[0]!);
  }
  return finish(d);
}
