import { closestOrbit, degrees, dwarfRadius, horizonOf, SUN_RADIUS } from './laws';
import type { Body } from './types';

/**
 * What the Milky Way holds, each a real one whose mass, size and heat are measured. Sizes are in km, or in Suns where it
 * says so. Entries are data alone: to add one, add it here, and give its kind a look in `render/celestial` if it is new.
 */

const EARTH = 1 / 332_946;
const suns = (x: number) => x * SUN_RADIUS;

export interface Entry {
  /**
   * Goes up when a number changes that a flight can feel, since saved flights and maps lean on it. Never for a new look.
   * The name of an entry stays for good.
   */
  version: number;
  /** For a list that a person picks from. */
  name: string;
  /** The real one it is modelled on. */
  after: string;
  /** One plain sentence on what it is. */
  about: string;
  body: Omit<Body, 'id' | 'type'>;
}

const entry = (name: string, after: string, about: string, body: Entry['body']): Entry => ({
  ...{ version: 1, name, after, about },
  body,
});

const UP: [number, number, number] = [0, 1, 0];

/** A hole, and gas from just outside the closest orbit to `reach` times as far, if any reaches it. */
function hole(
  mass: number,
  spin: number,
  gas?: { reach: number; kelvin: number; hasJets?: boolean },
): Entry['body'] {
  const inner = closestOrbit(mass, spin);
  return {
    kind: 'blackHole',
    mass,
    radius: horizonOf(mass, spin),
    spin: { axis: UP, share: spin },
    ...(gas && {
      disc: {
        inner,
        outer: inner * gas.reach,
        kelvin: gas.kelvin,
        ...(gas.hasJets && { hasJets: true }),
      },
    }),
  };
}

const star = (
  mass: number,
  radius: number,
  kelvin: number,
  days: number,
  activity: number,
): Entry['body'] => ({
  ...{ kind: 'star', mass, radius: suns(radius), kelvin, activity },
  spin: { axis: UP, seconds: days * 86_400 },
});

export const CATALOGUE = {
  'red-dwarf': entry(
    'Red dwarf',
    'Proxima Centauri',
    'Three stars in four are like this: small, cool, and given to violent flares.',
    star(0.122, 0.154, 2990, 89, 1),
  ),
  'yellow-star': entry(
    'Yellow star',
    'The Sun',
    'A star in the middle of its life.',
    star(1, 1, 5772, 25, 0.5),
  ),
  'white-star': entry(
    'White star',
    'Sirius A',
    'Twice the weight of the Sun and 25 times as bright.',
    star(2.06, 1.71, 9940, 5.5, 0.1),
  ),
  'blue-giant': entry(
    'Blue giant',
    'Rigel',
    'Burns a hundred thousand times as bright as the Sun and will not last long.',
    star(21, 78.9, 12_100, 25, 0.2),
  ),
  'red-giant': entry(
    'Red giant',
    'Aldebaran',
    'A star like the Sun near its end, swollen to 45 times the size.',
    star(1.16, 45.1, 3900, 520, 0.6),
  ),
  'red-supergiant': entry(
    'Red supergiant',
    'Betelgeuse',
    'So large that in the place of the Sun it would reach past the orbit of Mars.',
    star(16.5, 764, 3600, 13_000, 0.9),
  ),
  'stripped-star': entry(
    'Stripped star',
    'Gamma Velorum, the lighter one',
    'It has blown its own outer layers off, down to the hot core, and the gale still blows.',
    { ...star(9, 4.3, 57_000, 1, 0.8), look: 'wolfRayet' },
  ),
  'brown-dwarf': entry(
    'Brown dwarf',
    'Luhman 16 A',
    'Too light to burn as a star. It glows with the heat it was born with, under bands of cloud.',
    {
      ...{ kind: 'brownDwarf', mass: 0.032, radius: 60_800, kelvin: 1350, activity: 0.5 },
      spin: { axis: UP, seconds: 25_000 },
    },
  ),
  'white-dwarf': entry(
    'White dwarf',
    'Sirius B',
    'The bare core of a dead star: the weight of the Sun in the size of the Earth.',
    {
      ...{ kind: 'whiteDwarf', mass: 1.018, radius: dwarfRadius(1.018), kelvin: 25_200 },
      spin: { axis: UP, seconds: 3600 },
    },
  ),
  pulsar: entry(
    'Pulsar',
    'The Vela pulsar',
    'More than the Sun in a ball the size of a city, turning eleven times a second with two beams.',
    {
      ...{ kind: 'neutronStar', mass: 1.4, radius: 12, kelvin: 1_000_000 },
      spin: { axis: UP, seconds: 0.0893 },
      beams: { tilt: degrees(43), half: degrees(6) },
    },
  ),
  magnetar: entry('Magnetar', 'SGR 1806-20', 'A neutron star with the strongest magnet known.', {
    ...{ kind: 'neutronStar', mass: 1.4, radius: 12, kelvin: 7_000_000, look: 'magnetar' },
    spin: { axis: UP, seconds: 7.55 },
  }),
  'quiet-black-hole': entry(
    'Quiet black hole',
    'Gaia BH1',
    'Nothing falls into it, so it is dark. Only the bent stars behind it give it away.',
    hole(9.6, 0),
  ),
  'feeding-black-hole': entry(
    'Feeding black hole',
    'Cygnus X-1',
    'It draws gas off the star beside it and spins almost as fast as anything can.',
    hole(21.2, 0.95, { reach: 7, kelvin: 12_000, hasJets: true }),
  ),
  'galactic-centre': entry(
    'The black hole at the centre',
    'Sagittarius A*',
    'Four million Suns, at the middle of the Milky Way.',
    hole(4_300_000, 0.9, { reach: 5, kelvin: 5200 }),
  ),
  'gas-giant': entry('Gas giant', 'Jupiter', 'All cloud, and no ground under it.', {
    ...{ kind: 'planet', mass: 317.8 * EARTH, radius: 69_911, look: 'giant' },
    spin: { axis: UP, seconds: 35_730 },
  }),
  'ocean-world': entry('Ocean world', 'The Earth', 'Water, land and weather.', {
    ...{ kind: 'planet', mass: EARTH, radius: 6371, look: 'ocean' },
    spin: { axis: UP, seconds: 86_164 },
  }),
  'bare-moon': entry('Bare moon', 'The Moon', 'Rock and craters under a black sky.', {
    ...{ kind: 'moon', mass: 0.0123 * EARTH, radius: 1737, look: 'moon' },
    spin: { axis: UP, seconds: 2_360_600 },
  }),
} as const satisfies Record<string, Entry>;

export type CatalogueId = keyof typeof CATALOGUE;

/** A body of the catalogue under a name of its own, with any of its numbers changed. */
export function bodyOf(type: CatalogueId, id: string = type, change: Partial<Body> = {}): Body {
  return { ...CATALOGUE[type].body, id, type, ...change };
}
