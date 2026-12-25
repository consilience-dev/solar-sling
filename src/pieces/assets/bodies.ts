import { bodies } from '@/sim';
import { MAPS } from '../maps';
import type { BodyName } from '../types';
import type { Answer, Answers, Checks, Place, Thing } from './types';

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
    sound: 'yes: A hiss over the blow.',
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
    sound: 'yes: A deep blow, louder for a harder hit.',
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
      sound: 'yes: A hiss over the blow.',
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
      sound: 'part: It sounds as on any large rock.',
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
  blackHole: [
    `${LOOKS}/black-hole/`,
    'render/celestial/hole/',
    'render/celestial/shared/drawn-hole.ts',
  ],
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

type BodyChecks = Readonly<
  Pick<Checks, 'afar' | 'near'> & Partial<Pick<Checks, 'physics' | 'flight'>>
>;
const PALE = 'part: A net of pale lines on an even white, and nothing small on it.';
const SOFT = 'part: Large soft patches, blurred, with nothing small in them.';
/** Judged from the stills `-far` and `-near`, 2,000 and 300 units from the skin. */
const SEEN: Readonly<Record<bodies.CatalogueId, BodyChecks>> = {
  'red-dwarf': {
    afar: 'yes: A small orange star with a haze round it.',
    near: 'yes: Cells, dark spots and arcs of gas at its edge.',
  },
  'yellow-star': {
    afar: 'part: Nearly as orange as a red dwarf, so the two are easy to mix up.',
    near: 'yes: Fine cells and arcs of gas at its edge.',
    physics:
      'yes: Its size, and how fast a ship it can turn (rulebook, "Turning, and which body suits which ship").',
  },
  'white-star': {
    afar: 'yes: White, with a pale blue edge.',
    near: PALE,
  },
  'blue-giant': {
    afar: 'part: Only a bluer edge tells it from a white star.',
    near: PALE,
  },
  'red-giant': {
    afar: 'yes: Large bright patches on dark red.',
    near: SOFT,
  },
  'red-supergiant': {
    afar: 'yes: So large that its gas reaches over the edge of the picture.',
    near: SOFT,
  },
  'stripped-star': {
    afar: 'part: It looks the same as a white dwarf.',
    near: PALE,
  },
  'brown-dwarf': {
    afar: 'yes: Dark red, with bands of glowing cloud.',
    near: 'part: Large soft clouds, blurred, with nothing small in them.',
  },
  'white-dwarf': {
    afar: 'yes: A point with a flare that draws the eye.',
    near: 'part: A pale net on blue white. It is a step from looking like a cloudy planet.',
    physics:
      'yes: Its size, and how fast a ship it can turn (rulebook, "Turning, and which body suits which ship").',
    flight: 'yes: The best thing that the page has shown (flight notes 47).',
  },
  pulsar: {
    afar: 'yes: Two beams cross the sky.',
    near: 'part: The ball itself is an even white.',
    physics:
      'yes: Its size, and how fast a ship it can turn (rulebook, "Turning, and which body suits which ship").',
  },
  magnetar: {
    afar: 'part: A violet white point. Its arcs show only from near.',
    near: 'part: Arcs of light round it, but the ball itself is an even white.',
    physics:
      'part: How strong its field is, worked out for a stop that is not built (rulebook, "Four proposed stops, checked").',
  },
  'quiet-black-hole': {
    afar: 'yes: A dark disc in a ring of bent stars.',
    near: 'yes: The dark fills the view, with a thin bright edge.',
    physics:
      'yes: How it turns, catches and slows a ship. It cannot speed one up (rulebook, "Black holes: clocks, slingshots and speed").',
  },
  'feeding-black-hole': {
    afar: 'yes: Its bright gas is bent over it, with a jet.',
    near: 'yes: The dark fills the view, and the gas streams by at its edge.',
    physics:
      'yes: How it turns and catches a ship as it spins (rulebook, "The last track: a hole that spins at the limit").',
  },
  'galactic-centre': {
    afar: 'yes: Its glowing gas fills the sky.',
    near: 'yes: The dark fills the view, with a glow at its edge.',
    physics:
      'yes: Its size, and what a pass does to the clocks (rulebook, "Black holes: clocks, slingshots and speed").',
  },
  'gas-giant': {
    afar: 'yes: Bands in salmon, cream and violet.',
    near: 'part: The bands turn into streaks, with no cloud or storm in them.',
    physics:
      'yes: Its size. It is a wall that turns no ship in a race (rulebook, "Turning, and which body suits which ship").',
  },
  'ocean-world': {
    afar: 'yes: Blue and white, with one large storm.',
    near: 'part: Clouds with soft edges over an even sea.',
    physics:
      'yes: Its size. It turns no ship in a race (rulebook, "Turning, and which body suits which ship").',
  },
  'bare-moon': {
    afar: 'yes: Grey, with craters and a dark side.',
    near: 'yes: Craters down to small ones.',
  },
};
const CARD = 'part: Its name and a line stand on the page of bodies, and nowhere in a flight.';
const NO_LINE = 'no: It has no line of its own yet.';
const notFlown = (places: readonly Place[]): Checks['flight'] =>
  places.includes('race')
    ? 'no: The flight lead has not judged it.'
    : 'no: It is in no map, so nobody has flown at it.';

/** The entries of the catalogue. */
export const BODIES: readonly Thing[] = (
  Object.entries(bodies.CATALOGUE) as [bodies.CatalogueId, bodies.Entry][]
).map(([id, { name, after, about, body }]) => ({
  ...{ id: `body/${id}`, name, about: `${about} After ${after}.` },
  kind: body.kind === 'planet' || body.kind === 'moon' ? 'world' : 'star',
  places: placesOf(id),
  files: ['sim/bodies/catalogue.ts', ...FILES[body.kind]],
  still: `celestial-${id}`,
  far: `celestial-${id}-far`,
  near: `celestial-${id}-near`,
  variety: VARIETY[body.kind],
  answers: BY_KIND[body.kind],
  checks: { card: CARD, physics: NO_LINE, flight: notFlown(placesOf(id)), ...SEEN[id] },
}));

const stream = `${LOOKS}/stream/`;
interface PairWords {
  name: string;
  about: string;
  files: readonly string[];
  still?: string;
  answers?: Partial<Answers>;
  near?: string;
  checks: Pick<Checks, 'afar'> & Partial<Checks>;
}
const PAIRS: Readonly<Record<keyof typeof bodies.SYSTEMS, PairWords>> = {
  'white-dwarf-pair': {
    name: 'Two white dwarfs',
    about: 'One feeds the other with its gas, once round in five and a half minutes.',
    files: [`${LOOKS}/star/`, stream],
    near: 'momentum-system-dwarfs-between',
    checks: {
      afar: 'yes: One white, one golden and egg-shaped, with gas between them.',
      near: 'part: The gas is one soft smear. The skins are pale nets.',
      physics:
        'yes: How far apart they are and how fast they go. Their masses are from memory (rulebook, "The last track: a hole that spins at the limit").',
      flight: 'yes: The race flies between them, and it reads well (flight notes 78.2, point 2).',
    },
  },
  'touching-stars': {
    name: 'Stars that touch',
    about: 'Two hot stars, egg-shaped from each other, and gas between them.',
    files: [`${LOOKS}/star/`, stream],
    checks: { afar: 'yes: Two blue stars, joined by an arc of gas.' },
  },
  'shared-skin': {
    name: 'Stars in one skin',
    about: 'Two yellow stars so close that they share their outer layers.',
    files: [`${LOOKS}/star/`],
    checks: { afar: 'part: Two eggs that touch at a point. The shared skin hardly shows.' },
  },
  'red-giant-and-dwarf': {
    name: 'Red giant and white dwarf',
    about: 'A nova in waiting: the dwarf feeds on the giant.',
    files: [`${LOOKS}/star/`, stream],
    checks: { afar: 'yes: A red ball over a wide whirl of gas.' },
  },
  'black-hole-pair': {
    name: 'Two black holes',
    about: 'A moment before they meet, each seen bent round the other.',
    files: [`${LOOKS}/black-hole-pair/`, 'render/celestial/shared/drawn-hole.ts'],
    answers: BY_KIND.blackHole,
    checks: {
      afar: 'yes: Two dark discs, each with its ring, and the gas bent round both.',
      near: 'part: The two bends of light are only added up. That holds from afar and is a likeness close by.',
      physics:
        'part: How a pair moves and throws a ship, worked out for a stop that is not built (rulebook, "Four proposed stops, checked").',
    },
  },
  'two-suns': {
    name: 'Planet with two suns',
    about: 'An orange and a red star, and a giant planet round both.',
    files: [`${LOOKS}/star/`, `${LOOKS}/planet/`],
    answers: { lit: cold.lit },
    checks: { afar: 'no: It is too wide for one picture, and nobody has taken several.' },
  },
};

/** Systems of several bodies. A stream of gas between two of them is part of the system. */
export const SYSTEMS: readonly Thing[] = (
  Object.entries(PAIRS) as [keyof typeof PAIRS, PairWords][]
).map(([id, { name, about, files, answers, near, checks }]) => ({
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
  ...(near && { near }),
  checks: {
    near: 'no: Nobody has looked at it from near.',
    ...{ card: CARD, physics: NO_LINE, flight: notFlown(placesOf(id)) },
    ...checks,
  },
}));
