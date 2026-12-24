import { cos, PI, sin } from '@/core/dmath';
import { derive, makeRng } from '@/core/prng';
import { Ground } from '../ground';
import {
  type Orbiting,
  type PlanetSystem,
  pullOf,
  sunOver,
  systemAt,
  type World,
  worldOf,
} from '../planets';
import {
  type Body,
  directionAt,
  leaning,
  placeAt,
  type StarSystem,
  SYSTEMS,
  type Vec,
} from './catalogue';

/** Star systems that nobody drew: their address gives every world in them, and the flight takes them like the real ones. */

const TUNING = {
  /** Light-years to a made star, and degrees off the disc of the galaxy. */
  away: [8, 13] as const,
  off: 24,
  /** Most giants stand nearly upright, and a few lie on their side like Uranus: the most degrees, and how rare the most is. */
  lean: { most: 100, rare: 3 },
  site: {
    /** Places that are looked at for a landing, on how much of the day side, as the least cosine to the star. */
    places: 500,
    /** The best few are looked at closer: so many of them, so many spots round each, and how far, degrees. */
    ...{ few: 6, spots: 40, round: 0.25 },
    /** Trees keep this far off it, m. */
    glade: 210,
    day: [0.35, 0.9] as const,
    /** m between the points asked about, and the steepest ground, m to the m. */
    cell: 60,
    steep: 0.1,
    /** A place this much over the sea is best, m. */
    shore: 60,
  },
};

type Place = readonly [longitude: number, latitude: number];

const LETTERS = 'bcdefghijklmnop';
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI'];

/** Where a ship can set down by day: flat, dry, and not far from the shore if there is one. */
export function siteOf(world: World, toStar: Readonly<Vec>): Place | undefined {
  if (!world.ground) return undefined;
  const ground = new Ground({ ...world.ground, maps: [] });
  const { places, few, spots, round, day, cell, steep, shore } = TUNING.site;
  const rng = makeRng(derive(world.seed, 'site'));
  const costOf = (place: Place): number => {
    const [x, y, z] = directionAt(...place);
    const sun = x * toStar[0] + y * toStar[1] + z * toStar[2];
    if (sun < day[0] || sun > day[1]) return Number.POSITIVE_INFINITY;
    const height = ground.height(x, y, z, cell);
    if (world.sea > 0 && ground.depth > -8) return Number.POSITIVE_INFINITY;
    const dry = world.sea > 0 ? Math.abs(height - shore) / 150 : 0;
    const lean = ground.slope / steep;
    return lean * lean + dry + Math.max(0, height) / 9000;
  };
  const found = Array.from(
    { length: places },
    (): Place => [rng.range(-180, 180), rng.range(-50, 50)],
  )
    .map((place) => ({ place, cost: costOf(place) }))
    .filter(({ cost }) => cost < Number.POSITIVE_INFINITY)
    .sort((a, b) => a.cost - b.cost);
  let best = found[0];
  for (const { place } of found.slice(0, few))
    for (let i = 0; i < spots; i++) {
      const near: Place = [
        place[0] + rng.range(-round, round),
        place[1] + rng.range(-round, round),
      ];
      const cost = costOf(near);
      if (cost < best!.cost) best = { place: near, cost };
    }
  return best?.place;
}

/** The same world with no trees on its landing place. */
function cleared(world: World, site: Place | undefined): World {
  const { ground } = world;
  if (!site || !ground?.paint.forest) return world;
  const forest = { ...ground.paint.forest, glades: [[...site, TUNING.site.glade] as const] };
  return { ...world, ground: { ...ground, paint: { ...ground.paint, forest } } };
}

/** How the axis of a giant leans. One that always shows its star the same side has long been pulled upright. */
function axisOf(world: World): Vec {
  if (world.isLocked) return [0, 1, 0];
  const rng = makeRng(derive(world.seed, 'lean'));
  const { most, rare } = TUNING.lean;
  let lean = most;
  for (let i = 0; i < rare; i++) lean *= rng.float();
  return leaning(lean, rng.range(-180, 180));
}

function bodyOf(
  orbiting: Orbiting,
  name: string,
  id: string,
  world: World,
  at: Vec,
  hasSite: boolean,
): Body {
  const { gas, air } = world;
  const far = Math.sqrt(at[0] * at[0] + at[1] * at[1] + at[2] * at[2]);
  const site = hasSite ? siteOf(world, [-at[0] / far, -at[1] / far, -at[2] / far]) : undefined;
  return {
    ...{ id, name, kind: gas ? 'gas' : 'rock', radius: world.radius },
    ...{ pull: pullOf(orbiting.body), at, world: cleared(world, site) },
    ...(air && { air: { density: air.density, height: air.height } }),
    ...(site && { site }),
    ...(gas && { axis: axisOf(world) }),
  };
}

/** The system of that address, where the flight can go. */
export function madeSystem(system: PlanetSystem): StarSystem {
  const { star, planets, address, age } = system;
  const called = `Star ${address.split('-')[1]!.toUpperCase()}`;
  const seed = star.seed ?? 1;
  const rng = makeRng(derive(seed, 'place'));
  const radius = star.radius * 1000;
  const bodies: Body[] = [
    {
      ...{ id: address, name: called, kind: 'star', radius, at: [0, 0, 0] },
      ...{ pull: pullOf(star), tempK: star.kelvin ?? 5772 },
    },
  ];
  const round = (of: Readonly<Vec>, o: Orbiting, tilt: number): Vec => {
    const turn = 2 * PI * o.start;
    const d = o.apart * 1000;
    return [of[0] + d * sin(turn), of[1] + d * tilt * sin(turn), of[2] + d * cos(turn)];
  };
  for (const [n, planet] of planets.entries()) {
    const name = `${called.slice(5)} ${LETTERS[n]}`;
    const at = round([0, 0, 0], planet, 0);
    const sun = sunOver(star, planet.apart, age);
    const world = worldOf(planet.body, sun);
    bodies.push(bodyOf(planet, name, planet.address, world, at, true));
    for (const [m, moon] of planet.moons.entries()) {
      const there = worldOf(moon.body, sun);
      const spot = round(at, moon, 0.04);
      bodies.push(bodyOf(moon, `${name} ${ROMAN[m]}`, moon.address, there, spot, true));
    }
  }
  return {
    ...{ id: address, name: called, bodies },
    at: placeAt(rng.range(20, 340), rng.range(-1, 1) * TUNING.off, rng.range(...TUNING.away)),
  };
}

/** If a living world goes round the star of that address. */
export function hasLife(address: string): boolean {
  const { star, planets, age } = systemAt(address);
  return planets.some((p) => worldOf(p.body, sunOver(star, p.apart, age)).hasLife);
}

/** Adds the system of an address to those that the flight knows, once. */
export function openSystem(address: string): StarSystem {
  const known = SYSTEMS.find((s) => s.id === address);
  if (known) return known;
  const made = madeSystem(systemAt(address));
  SYSTEMS.push(made);
  return made;
}
