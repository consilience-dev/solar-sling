import { bodies } from '@/sim';
import { MAPS } from '../maps';
import type { BodyName } from '../types';
import type { Answer, Answers, Place, Thing } from './types';

/** Stars, dead stars, black holes and planets, from the catalogue itself, so that a new entry is here at once. */

const LOOKS = 'render/celestial/looks';

const FIXED = 'no: Nothing but its orbit moves it, and nothing shows or sounds.';

const star: Answers = {
  blocks: 'yes: A ship that touches it is thrown clear.',
  pulls: 'yes: By its true mass.',
  shines: 'yes: Its light has the colour of its heat.',
  carries: 'no: It has no wind, and its flares push nobody.',
  sounds: 'no: It is silent, even close by.',
  touched: {
    rule: 'yes: The ship is thrown clear.',
    look: 'part: Gas that falls on it from another star lights up a spot. A ship leaves no mark.',
    sound: 'part: The hit sounds as on any rock.',
  },
  broken: 'no: Nothing destroys a star, and there is no picture or sound of its end.',
  moved: FIXED,
  heated: 'no: Its heat is fixed for the whole flight.',
  entered: 'never: It has no ground.',
  lit: 'never: Its own light drowns any other.',
};
const cold: Answers = {
  ...star,
  shines: 'never: It has no light of its own.',
  carries: 'no: Its air does nothing to a ship here.',
  touched: {
    rule: 'yes: The ship is thrown clear.',
    look: 'no: No crater, and no scar in the clouds.',
    sound: 'part: The hit sounds as on any rock.',
  },
  broken: 'no: Nothing breaks it, and there is no picture or sound of it.',
  heated: 'no: Its ground never glows or melts.',
  entered: 'no: It throws the ship off here. The worlds of the long flight can be landed on.',
  lit: {
    rule: 'part: The side of its star is the bright one. Its warmth follows from nothing.',
    look: 'part: Always the same warm light, whatever the colour of its star.',
    sound: 'never: Light makes no sound.',
  },
};

const BY_KIND: Readonly<Record<bodies.BodyKind, Answers>> = {
  star,
  brownDwarf: { ...star, shines: 'yes: A dull red glow.', carries: 'no: It has no wind.' },
  whiteDwarf: { ...star, carries: 'no: It has no wind.' },
  neutronStar: {
    ...star,
    carries: 'no: Its beams sweep past, but push and hurt nobody.',
    touched: {
      rule: 'yes: The ship is thrown clear.',
      look: 'no: It leaves no mark.',
      sound: 'part: The hit sounds as on any rock.',
    },
  },
  blackHole: {
    ...star,
    blocks: 'yes: A ship is thrown clear at the horizon.',
    pulls: 'yes: By its true mass, and one that spins drags the ship round with it.',
    shines: 'part: Its hot gas lights the ship, but charges nothing.',
    carries: 'no: Its gas and its jets push nobody.',
    touched: {
      rule: 'part: The ship is thrown clear, where a true hole would keep it.',
      look: 'no: Whatever falls in should flare up in its gas.',
      sound: 'part: The hit sounds as on any rock.',
    },
    broken: 'never: Nothing destroys a black hole. It swallows what is shot at it, and grows.',
    heated: 'no: The heat of its gas is fixed.',
    entered: 'no: Nobody can fly in: the ship is thrown out at the horizon.',
    lit: 'never: It bends the light behind it instead.',
  },
  planet: cold,
  moon: { ...cold, carries: 'never: It has no air.' },
};

const FILES: Readonly<Record<bodies.BodyKind, readonly string[]>> = {
  star: [`${LOOKS}/star/`],
  brownDwarf: [`${LOOKS}/star/`],
  whiteDwarf: [`${LOOKS}/star/`],
  neutronStar: [`${LOOKS}/neutron-star/`, 'render/bodies/neutronstar/'],
  blackHole: [`${LOOKS}/black-hole/`, 'render/celestial/shared/drawn-hole.ts'],
  planet: [`${LOOKS}/planet/`, 'render/worlds/looks/', 'render/worlds/world.ts'],
  moon: [`${LOOKS}/planet/`, 'render/worlds/looks/', 'render/worlds/world.ts'],
};

const VARIETY: Readonly<Record<bodies.BodyKind, Answer>> = {
  star: 'yes: Any mass, size, heat, spin and seed makes another.',
  brownDwarf: 'yes: Any mass, size, heat, spin and seed makes another.',
  whiteDwarf: 'yes: Any mass, size, heat, spin and seed makes another.',
  neutronStar: 'yes: Any spin, beam and seed makes another.',
  blackHole: 'yes: Any mass, spin and gas makes another.',
  planet: 'part: Two looks, and a seed shifts their pattern.',
  moon: 'part: One look, and a seed shifts its pattern.',
};

const placesOf = (id: BodyName): Place[] =>
  MAPS.some((map) => map.bodies.includes(id)) ? ['race'] : ['shelf'];

/** The entries of the catalogue. */
export const BODIES: readonly Thing[] = (
  Object.entries(bodies.CATALOGUE) as [bodies.CatalogueId, bodies.Entry][]
).map(([id, { name, after, about, body }]) => ({
  ...{ id: `body/${id}`, name, about: `${about} After ${after}.` },
  kind: body.kind === 'planet' || body.kind === 'moon' ? 'world' : 'star',
  places: placesOf(id),
  files: ['sim/bodies/catalogue.ts', ...FILES[body.kind]],
  still: `celestial-${id}`,
  variety: VARIETY[body.kind],
  answers: BY_KIND[body.kind],
}));

const stream = `${LOOKS}/stream/`;
interface PairWords {
  name: string;
  about: string;
  files: readonly string[];
  still?: string;
  answers?: Partial<Answers>;
}
const PAIRS: Readonly<Record<keyof typeof bodies.SYSTEMS, PairWords>> = {
  'white-dwarf-pair': {
    name: 'Two white dwarfs',
    about: 'One feeds the other with its gas, once round in five and a half minutes.',
    files: [`${LOOKS}/star/`, stream],
  },
  'touching-stars': {
    name: 'Stars that touch',
    about: 'Two hot stars, egg-shaped from each other, and gas between them.',
    files: [`${LOOKS}/star/`, stream],
  },
  'shared-skin': {
    name: 'Stars in one skin',
    about: 'Two yellow stars so close that they share their outer layers.',
    files: [`${LOOKS}/star/`],
  },
  'red-giant-and-dwarf': {
    name: 'Red giant and white dwarf',
    about: 'A nova in waiting: the dwarf feeds on the giant.',
    files: [`${LOOKS}/star/`, stream],
  },
  'black-hole-pair': {
    name: 'Two black holes',
    about: 'A moment before they meet, each seen bent round the other.',
    files: [`${LOOKS}/black-hole-pair/`, 'render/celestial/shared/drawn-hole.ts'],
    answers: BY_KIND.blackHole,
  },
  'two-suns': {
    name: 'Planet with two suns',
    about: 'An orange and a red star, and a giant planet round both.',
    files: [`${LOOKS}/star/`, `${LOOKS}/planet/`],
    answers: { lit: cold.lit },
  },
};

/** Systems of several bodies. A stream of gas between two of them is part of the system. */
export const SYSTEMS: readonly Thing[] = (
  Object.entries(PAIRS) as [keyof typeof PAIRS, PairWords][]
).map(([id, { name, about, files, answers }]) => ({
  ...{ id: `system/${id}`, kind: 'pair', name, about, places: placesOf(id) },
  files: ['sim/bodies/systems.ts', ...files],
  // The planet with two suns is too wide for one still.
  ...(id !== 'two-suns' && { still: `celestial-${id}` }),
  variety: 'yes: Any two bodies at any distance make another.',
  answers: {
    ...star,
    pulls: 'yes: Each by its true mass, while they go round each other.',
    carries: 'no: Gas between them is only a picture and pushes nobody.',
    broken: 'no: Neither can be destroyed, and the other would not fly off if one were gone.',
    ...answers,
  },
}));
