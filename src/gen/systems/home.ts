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
import { addPickup, type Loot, lootBudget, pickupArc, trailSpots } from './pickups';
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
  innerBeta: 0.24,
  /**
   * `angle` at time `at` puts each planet where the lesson needs it, for a ship that enters the centre
   * lane at the start speed: a swing to the right from 15 s, coreward at about 25 s, past the giant at 34 s.
   */
  planets: [
    { class: 'lava', radius: 2.4, a: 80, angle: 2.5, at: 0 },
    { class: 'terran', radius: 3.4, a: 150, angle: -1.41, at: 16 },
    { class: 'desert', radius: 3.2, a: 225, angle: -0.3, at: 25.4, ring: 40 },
    { class: 'gasGiant', radius: 7, a: 330, angle: 0.79, at: 33.7 },
  ] satisfies HomePlanet[],
  /** Fuel leads from the second swing to the giant. */
  trail: { x: 246, fromY: 20, step: 20, count: 4 },
  scrapArc: { radius: 11, from: 3.6, span: -2, count: 5 },
  snackArc: { radius: 11, from: -1.4, span: 1.2, count: 2 },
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
  const { trail, scrapArc: scrap, snackArc: snack } = TUNING;
  const fuel = trailSpots(trail.x, trail.fromY, trail.step, trail.count);
  for (const spot of fuel) addPickup(d, 'fuel', budget.fuel! / trail.count, spot);
  for (const spot of pickupArc(planets[1]!.id, scrap.radius, scrap.from, scrap.span, scrap.count)) {
    addPickup(d, 'scrap', budget.scrap! / scrap.count, spot);
  }
  for (const spot of pickupArc(planets[2]!.id, snack.radius, snack.from, snack.span, snack.count)) {
    addPickup(d, 'snacks', budget.snacks! / snack.count, spot);
  }
  for (const kind of ['exotic', 'boost'] as const) {
    const amount = budget[kind];
    if (amount) addPickup(d, kind, amount, pickupArc(0, 1.7 * TUNING.star.radius, 0.6, 0, 1)[0]!);
  }
  return finish(d);
}
