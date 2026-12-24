import { bodies } from '@/sim';

/** Everything there is to look at, at a size that a ship can fly round: each body by itself, and the pairs. */
export interface Exhibit {
  id: string;
  name: string;
  /** The real one it is modelled on. */
  after: string;
  about: string;
  group: 'Stars' | 'Dead stars' | 'Black holes' | 'Planets' | 'Pairs';
  /** Made anew each time, since it is plain data. */
  system(): bodies.BodySystem;
  /** Everything of interest is within so many cu of the middle. */
  size: number;
}

type Size = [group: Exhibit['group'], radius: number, pull: number, size?: number];

/** The radius of each body in the exhibition, cu, and the pull at its surface, cu/s². */
const SIZES: Record<bodies.CatalogueId, Size> = {
  'red-dwarf': ['Stars', 450, 110],
  'yellow-star': ['Stars', 900, 80],
  'white-star': ['Stars', 900, 80],
  'blue-giant': ['Stars', 1300, 60],
  'red-giant': ['Stars', 1500, 50],
  'red-supergiant': ['Stars', 3000, 30],
  'stripped-star': ['Stars', 300, 140],
  'brown-dwarf': ['Stars', 500, 90],
  'white-dwarf': ['Dead stars', 240, 147],
  pulsar: ['Dead stars', 90, 160, 260],
  magnetar: ['Dead stars', 90, 160, 260],
  'quiet-black-hole': ['Black holes', 300, 900, 780],
  'feeding-black-hole': ['Black holes', 160, 900, 1250],
  'galactic-centre': ['Black holes', 420, 700, 2300],
  'gas-giant': ['Planets', 1500, 40],
  'ocean-world': ['Planets', 1500, 60],
  'bare-moon': ['Planets', 500, 30],
};

const alone = (type: bodies.CatalogueId): Exhibit => {
  const [group, radius, pull, size = radius] = SIZES[type];
  const { name, after, about, body } = bodies.CATALOGUE[type];
  const system = (): bodies.BodySystem => ({
    ...{ id: type, version: 1, scale: bodies.scaleFor(body, radius, pull) },
    bodies: bodies.bodyOf(type),
  });
  return { ...{ id: type, name, after, about, group }, system, size };
};

const pair = (
  id: keyof typeof bodies.SYSTEMS,
  size: number,
  name: string,
  after: string,
  about: string,
): Exhibit => ({
  ...{ id, name, after, about, size },
  group: 'Pairs',
  system: bodies.SYSTEMS[id],
});

/** All but the systems too wide to see at a glance, such as `two-suns`, whose stars are specks from each other. */
export const EXHIBITS: readonly Exhibit[] = [
  ...(Object.keys(SIZES) as bodies.CatalogueId[]).map(alone),
  pair(
    'black-hole-pair',
    3000,
    'Two black holes',
    'GW150914, the first pair ever heard',
    'Each is seen bent round the other, a moment before they meet.',
  ),
  pair(
    'white-dwarf-pair',
    2300,
    'Two white dwarfs',
    'HM Cancri',
    'The quickest pair of stars known: once round in five and a half minutes, shown at its true speed and size.',
  ),
  pair(
    'touching-stars',
    1500,
    'Two stars that touch',
    'Beta Lyrae',
    'So close that both are drawn out of shape, and gas falls from one to the other.',
  ),
  pair(
    'red-giant-and-dwarf',
    2200,
    'A red giant and a white dwarf',
    'T Coronae Borealis',
    'The dwarf gathers the giant’s gas, and every 80 years it blows up.',
  ),
  pair(
    'shared-skin',
    1700,
    'Two stars in one skin',
    'W Ursae Majoris',
    'Two yellow stars that have grown into each other, and go round in eight hours.',
  ),
];

export const exhibit = (id: string): Exhibit => {
  const found = EXHIBITS.find((e) => e.id === id);
  if (!found) throw new Error(`nothing called ${id}`);
  return found;
};
