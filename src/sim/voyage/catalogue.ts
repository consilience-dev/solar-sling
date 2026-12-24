import { cos, PI, sin } from '@/core/dmath';
import { CATALOGUE } from '../bodies/index';
import { type PlanetBody, pullOf, sunOver, type World, worldOf } from '../planets';
import { AU, LIGHT_YEAR } from './laws';

/** Real star systems at true size. Bodies stand still: an orbit takes months, and a visit takes a minute. */

export type Vec = [x: number, y: number, z: number];

export interface Air {
  /** kg/m³ at the ground, and the height over which it thins to a third, m. */
  density: number;
  height: number;
}

export interface Body {
  readonly id: string;
  readonly name: string;
  readonly kind: 'star' | 'rock' | 'gas';
  /** m, and the pull at the surface, m/s². */
  readonly radius: number;
  readonly pull: number;
  /** From the star of its system, m. */
  readonly at: Readonly<Vec>;
  /** K, for a star. */
  readonly tempK?: number;
  readonly air?: Air;
  /** What its numbers make of it: its ground, its sea, its clouds. Without it the page has its own list. */
  readonly world?: World;
  /** Unit direction of the north end of its axis, of a body whose belts and rings show it. Without it, straight up. */
  readonly axis?: Readonly<Vec>;
  /** Where the computer sets a ship down, degrees east and north. */
  readonly site?: readonly [longitude: number, latitude: number];
}

export interface StarSystem {
  readonly id: string;
  readonly name: string;
  /** From the Sun, m. The disc of the galaxy lies flat, and its middle is toward -z. */
  readonly at: Readonly<Vec>;
  readonly bodies: readonly Body[];
}

const RAD = PI / 180;

/** The unit direction of a longitude and a latitude: north is +y, and longitude runs from +z toward +x. */
export function directionAt(longitude: number, latitude: number): Vec {
  const [a, b] = [longitude * RAD, latitude * RAD];
  return [cos(b) * sin(a), sin(b), cos(b) * cos(a)];
}

/** From galactic longitude and latitude, degrees, and light-years. */
export function placeAt(l: number, b: number, lightYears: number): Vec {
  const d = lightYears * LIGHT_YEAR;
  const flat = cos(b * RAD) * d;
  return [-flat * sin(l * RAD), d * sin(b * RAD), -flat * cos(l * RAD)];
}

/** A planet that has its star over that longitude and latitude of its own. */
function litAt(longitude: number, latitude: number, distance: number): Vec {
  const [x, y, z] = directionAt(longitude, latitude);
  return [-x * distance, -y * distance, -z * distance];
}

/** A place on a level orbit, by its angle, degrees. */
const orbit = (au: number, angle: number): Vec => [
  au * AU * sin(angle * RAD),
  0,
  au * AU * cos(angle * RAD),
];
const near = (of: Readonly<Vec>, distance: number, angle: number, high = 0): Vec => [
  of[0] + distance * sin(angle * RAD),
  of[1] + distance * sin(high * RAD),
  of[2] + distance * cos(angle * RAD),
];

/** The Sun stands over this place on Mars, so that it is a morning light over the landing site in the canyons. */
const MARS = litAt(-13, 9, 1.524 * AU);
const EARTH = orbit(1, 118);
const JUPITER = orbit(5.2, 72);
const SATURN = orbit(9.54, -150);

/** An axis that leans so many degrees from upright, toward that longitude. */
export const leaning = (lean: number, toward: number): Vec => directionAt(toward, 90 - lean);
/** Saturn leans that way in space for good. So the Sun stands 8.6 degrees south of its rings here, as in late 2026. */
const SATURN_AXIS = leaning(26.7, 139.4);
const JUPITER_AXIS = leaning(3.1, 20);

const SOLAR = { id: 'sun', ...CATALOGUE['yellow-star'].body };
const PROXIMA = CATALOGUE['red-dwarf'].body;
/** What the flight wants to know of a star. There is one list of stars, and it is not here. */
const starOf = ({ radius, kelvin, mass }: Pick<PlanetBody, 'radius' | 'kelvin' | 'mass'>) => ({
  ...{ kind: 'star' as const, radius: radius * 1000, pull: pullOf({ mass, radius }) },
  ...{ at: [0, 0, 0] as Vec, tempK: kelvin ?? 5772 },
});

/** A real body, whose measured numbers go through the same rules as those of a made one. */
function measured(numbers: PlanetBody, au: number, name: string, at: Vec): Body {
  const world = worldOf(numbers, sunOver(SOLAR, au * (AU / 1000), 4.6));
  const { air, gas, radius } = world;
  return {
    ...{
      id: numbers.id,
      name,
      kind: gas ? 'gas' : 'rock',
      radius,
      pull: pullOf(numbers),
      at,
      world,
    },
    ...(air && { air: { density: air.density, height: air.height } }),
    ...(numbers.spin && { axis: numbers.spin.axis }),
  };
}

const sun: StarSystem = {
  id: 'sun',
  name: 'Sun',
  at: [0, 0, 0],
  bodies: [
    { id: 'sun', name: 'Sun', ...starOf(SOLAR) },
    {
      id: 'mercury',
      name: 'Mercury',
      kind: 'rock',
      radius: 2.4397e6,
      pull: 3.7,
      at: orbit(0.39, 20),
    },
    {
      id: 'venus',
      name: 'Venus',
      kind: 'gas',
      radius: 6.0518e6,
      pull: 8.87,
      at: orbit(0.723, -60),
    },
    { id: 'earth', name: 'Earth', kind: 'rock', radius: 6.371e6, pull: 9.81, at: EARTH },
    {
      ...{ id: 'moon', name: 'the Moon', kind: 'rock', radius: 1.7374e6, pull: 1.62 },
      at: near(EARTH, 3.844e8, 40),
    },
    {
      ...{ id: 'mars', name: 'Mars', kind: 'rock', radius: 3.38952e6, pull: 3.711, at: MARS },
      air: { density: 0.02, height: 11_100 },
      site: [-74.943, -11.47],
    },
    {
      ...{ id: 'phobos', name: 'Phobos', kind: 'rock', radius: 1.1267e4, pull: 0.0057 },
      at: near(MARS, 9.376e6, 40, 4),
    },
    measured(
      {
        id: 'jupiter',
        kind: 'planet',
        mass: 9.543e-4,
        radius: 69_911,
        gas: 0.92,
        seed: 4,
        spin: { axis: JUPITER_AXIS, seconds: 35_730 },
      },
      5.2,
      'Jupiter',
      JUPITER,
    ),
    measured(
      {
        ...{ id: 'europa', kind: 'moon', mass: 2.413e-8, radius: 1560.8, water: 0.08 },
        ...{ kneaded: 0.55, seed: 21 },
      },
      5.2,
      'Europa',
      near(JUPITER, 6.711e8, 10),
    ),
    measured(
      {
        id: 'saturn',
        kind: 'planet',
        mass: 2.857e-4,
        radius: 58_232,
        gas: 0.8,
        seed: 6,
        spin: { axis: SATURN_AXIS, seconds: 38_360 },
      },
      9.54,
      'Saturn',
      SATURN,
    ),
  ],
};

const PROXIMA_B = litAt(-52, 4, 0.0485 * AU);
const proxima: StarSystem = {
  id: 'proxima',
  name: 'Proxima Centauri',
  at: placeAt(313.94, -1.93, 4.2465),
  bodies: [
    { id: 'proxima', name: 'Proxima Centauri', ...starOf(PROXIMA) },
    {
      // Only its least mass and its orbit are known. Its size, its ground and its air are made up to fit them.
      ...{ id: 'proxima-b', name: 'Proxima b', kind: 'rock', radius: 6.6e6, pull: 10.4 },
      at: PROXIMA_B,
      air: { density: 0.6, height: 7200 },
      site: [1.469, 12.241],
    },
    {
      id: 'proxima-d',
      name: 'Proxima d',
      kind: 'rock',
      radius: 5.1e6,
      pull: 5.4,
      at: orbit(0.0289, 200),
    },
  ],
};

/** The systems that the flight knows. `openSystem` adds to them. */
export const SYSTEMS: StarSystem[] = [sun, proxima];

export function findBody(id: string): { system: number; body: Body } {
  for (let system = 0; system < SYSTEMS.length; system++) {
    const body = SYSTEMS[system]!.bodies.find((b) => b.id === id);
    if (body) return { system, body };
  }
  throw new Error(`No such body: ${id}`);
}
