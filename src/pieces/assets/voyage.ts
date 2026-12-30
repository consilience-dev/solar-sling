import { ground, voyage } from '@/sim';
import type { Answer, Answers, Checks, Picture, Thing } from './types';

/** The long flight from one planet's ground to another's. */

const IN = 'render/voyage';
const PAGE = 'no: The long flight has no sound at all yet.';
const GROUND: Answers = {
  blocks: 'yes: The ground stops a ship where it is seen.',
  pulls: 'yes: As strongly as the real one.',
  shines: 'never: It has no light of its own.',
  carries: 'never: It has no air.',
  sounds: PAGE,
  touched: {
    rule: 'yes: The ship scrapes along or bounces.',
    look: 'no: No crater, no dust and no track of the ship.',
    sound: PAGE,
  },
  broken: 'no: Nothing breaks it. The ground cannot be dug into or split.',
  moved: 'no: Every body stands still here.',
  heated: 'no: Its ground never glows or melts.',
  entered: {
    rule: 'yes: A ship can land anywhere, and take off again.',
    look: 'yes: The ground stays sharp down to the landing.',
    sound: PAGE,
  },
  lit: {
    rule: 'yes: Its star stands where it truly does, so it has day and night.',
    look: 'yes: In the colour of its star, with shadows in the ground.',
    sound: 'never: Light makes no sound.',
  },
};
const BALL: Answers = {
  ...GROUND,
  touched: {
    rule: 'yes: The ship scrapes along or bounces.',
    look: 'no: No mark and no splash.',
    sound: PAGE,
  },
  entered:
    'part: A ship can come to rest on it, but it is a smooth ball without ground, sea or depth.',
  lit: {
    rule: 'yes: Its star stands where it truly does, so it has day and night.',
    look: 'yes: In the colour of its star.',
    sound: 'never: Light makes no sound.',
  },
};

/** Deep gas with clouds in it, and no ground. */
const GIANT: Answers = {
  ...GROUND,
  blocks:
    'no: A ship flies into it, sinks, and floats where the gas is as heavy as itself, or higher up where its field bears no more heat.',
  carries: 'part: Its gas slows the ship, and carries it deep down. It has no wind.',
  touched: 'never: It has nothing solid. See "Entered".',
  broken: 'no: Nothing breaks it up or blows it away.',
  moved: 'no: Its clouds stand still, and a ship leaves no trail in them.',
  heated: 'no: Its gas gets hot far down, and that harms no ship.',
  entered: {
    rule: 'yes: It slows the ship and holds it up in the end.',
    look: 'yes: Clouds to fly between, and it gets redder and darker all the way down.',
    sound: PAGE,
  },
};
const SOFT: Answers = {
  ...GIANT,
  pulls: 'never: It is far too light.',
  blocks: 'never: It is a cloud.',
  carries: 'no: It neither slows nor shakes the ship.',
  heated: 'no: They do not boil away.',
  entered: {
    rule: 'no: They do nothing to a ship.',
    look: 'yes: They close round it, and open again.',
    sound: PAGE,
  },
};

/** Judged from the stills `voyage-world-`. */
const AFAR: Readonly<Record<string, Answer>> = {
  sun: 'yes: A glowing disc.',
  proxima: 'yes: The same glow, in red.',
  mercury: 'part: Grey, and hard to tell from the Moon.',
  venus: 'part: A pale ball, much like other hazy worlds.',
  earth: 'yes: Its true lands, sea and clouds.',
  moon: 'yes: Its true dark plains.',
  mars: 'part: Its true dark lands, but soft. The still is made without its map.',
  phobos: 'yes: A lump with its large crater.',
  jupiter: 'part: Bands, and no red spot.',
  europa: 'yes: White, with long brown cracks.',
  saturn: 'yes: Pale belts, and its rings.',
  'proxima-b': 'yes: Tan land and dark forests.',
  'proxima-d': 'yes: Brown, with dark plains.',
};
const NEAR_GAS = 'part: Clouds to fly between, soft close by. Deep down all is black.';
const NOT_THERE = 'no: The rulebook has nothing yet on the long flight.';
const NOT_JUDGED = 'no: The flight lead judges the race, and has not flown this.';
const seen = (id: string, near: Answer, afar = AFAR[id]): Checks => ({
  afar: afar ?? 'no: Nobody has looked at it from afar.',
  near,
  card: 'part: Its name stands in the list of the page, and nothing tells more.',
  physics: NOT_THERE,
  flight: NOT_JUDGED,
});

const isGround = (body: voyage.Body) => ground.groundFor(body) !== null;

/** Every body of the systems that the long flight knows. */
export const WORLDS: readonly Thing[] = voyage.SYSTEMS.flatMap((system) =>
  system.bodies.map((body): Thing => {
    const name = body.name.replace(/^the /, 'The ');
    const common = {
      ...{ id: `voyage/${body.id}`, name, places: ['voyage'] as const },
      about: `At its true size and distance, in the system of ${system.name}.`,
    };
    if (body.kind === 'star')
      return {
        ...common,
        kind: 'star',
        files: [`${IN}/bodies.ts`, 'render/bodies/star/', 'render/crossing/glare.ts'],
        still: `voyage-world-${body.id}`,
        variety: 'part: Any size and heat, in one manner.',
        checks: seen(body.id, 'no: Nobody has looked at it from near.'),
        answers: {
          ...GROUND,
          blocks: 'yes: It stops a ship like ground.',
          shines: 'yes: It lights the ship and its planets.',
          carries: 'no: It has no wind.',
          touched: { rule: 'yes: It stops the ship.', look: 'no: Nothing shows.', sound: PAGE },
          broken: 'no: Nothing destroys a star, and there is no picture or sound of its end.',
          heated: 'no: Its heat is fixed, and it does not heat the ship.',
          entered: 'never: It has no ground.',
          lit: 'never: Its own light drowns any other.',
        },
      };
    const has = isGround(body);
    const isDeep = body.world?.gas !== undefined && body.world.gas !== null;
    const { world } = body;
    return {
      ...common,
      still: `voyage-world-${body.id}`,
      kind: 'world',
      files: isDeep
        ? ['sim/planets/', `${IN}/bodies.ts`, `${IN}/made.ts`, `${IN}/clouds.ts`]
        : has
          ? [
              ...[world ? 'sim/planets/' : 'sim/ground/worlds.ts', `${IN}/bodies.ts`],
              ...[world ? `${IN}/made.ts` : `${IN}/looks.ts`, `${IN}/terrain.ts`],
            ]
          : [`${IN}/bodies.ts`, `${IN}/looks.ts`, 'render/worlds/world.ts', 'render/worlds/looks/'],
      variety: 'never: It is one real world.',
      checks: seen(
        body.id,
        has
          ? 'part: Sharp at the landing. Ground at a middle distance is smooth.'
          : isDeep
            ? NEAR_GAS
            : 'part: A smooth ball under a painted skin, with nothing to come down to.',
      ),
      answers: {
        ...(isDeep ? GIANT : has ? GROUND : BALL),
        ...(body.air &&
          !isDeep && { carries: 'part: Its air slows the ship. It has no wind.' as const }),
      },
    };
  }),
);

/** What the generator makes, by the address of a star. Nobody draws any of them. */
const KINDS = {
  living: [
    'Living world',
    'Seas, clouds, forests and a place to land in the open.',
    GROUND,
    'yes: Seas, land and swirls of cloud.',
    'part: Woods and lakes, but flat land that looks alike from world to world.',
  ],
  desert: [
    'Desert world',
    'Thin air, dust, craters and dry valleys.',
    GROUND,
    'part: Tan with dark plains, much like a bare one.',
    'part: Craters and hills of noise, with no trace of water or wind.',
  ],
  bare: [
    'Bare world',
    'No air at all, and craters on craters.',
    GROUND,
    'part: Grey with dark plains, much like the Moon.',
    'part: Craters and hills of noise, smooth at a middle distance.',
  ],
  icy: [
    'Icy moon',
    'A shell of ice, cracked by the pull of its planet.',
    GROUND,
    'yes: White, with long brown cracks.',
    'part: Ridges and cracks, on an even ground.',
  ],
  giant: [
    'Gas giant',
    'Belts and clouds, coloured by how warm it is.',
    GIANT,
    'part: Belts, much like those of Jupiter.',
    NEAR_GAS,
  ],
  smallGas: [
    'Small gas world',
    'The commonest kind near other stars: a deep mild haze.',
    GIANT,
    'part: A pale blue ball with faint belts.',
    NEAR_GAS,
  ],
} as const;
export const MADE_WORLDS: readonly Thing[] = Object.entries(KINDS).map(
  ([kind, [name, about, answers, afar, near]]) => ({
    ...{ id: `voyage/kind-${kind}`, kind: 'world', name, about, places: ['voyage'] },
    files: ['sim/planets/', 'sim/voyage/made.ts', `${IN}/made.ts`],
    still: `voyage-kind-${kind}`,
    variety: 'yes: Its size, warmth, air, sea, land and colours follow from its numbers.',
    checks: seen(kind, near, afar),
    answers:
      answers === GIANT || kind === 'bare' || kind === 'icy'
        ? answers
        : { ...answers, carries: 'part: Its air slows the ship. It has no wind.' },
  }),
);

export const VOYAGE_THINGS: readonly Thing[] = [
  ...MADE_WORLDS,
  {
    ...{ id: 'voyage/clouds', kind: 'gas', name: 'Clouds of a planet', places: ['voyage'] },
    about: 'One set of clouds from a ball in the distance to the inside of one.',
    files: [`${IN}/clouds.ts`, 'sim/planets/clouds.ts'],
    still: 'voyage-jupiter-clouds',
    variety: 'yes: Height, thickness, colour, belts and storms are data of each planet.',
    checks: {
      afar: 'yes: Belts and swirls on the ball.',
      near: 'part: A ship flies in and between them, and close by they are soft.',
      card: 'no: Nothing tells what they are made of.',
      physics: NOT_THERE,
      flight: NOT_JUDGED,
    },
    answers: SOFT,
  },
  {
    ...{ id: 'voyage/rings', kind: 'gas', name: 'Rings of Saturn', places: ['voyage'] },
    about: 'A sheet of ice as wide and as thick as it was measured, with its gaps.',
    files: [`${IN}/rings.ts`],
    still: 'voyage-saturn',
    variety: 'part: Any rings from a list of edges, but only Saturn has them.',
    checks: {
      afar: 'yes: Broad rings with their dark gaps and shadows.',
      near: 'part: Fine ringlets, and no single lumps of ice.',
      card: 'no: Nothing tells what they are made of.',
      physics: NOT_THERE,
      flight: NOT_JUDGED,
    },
    answers: {
      ...SOFT,
      blocks: 'no: A ship flies through. Really there is a lump of ice every few metres.',
      carries: 'no: They do nothing to a ship.',
      entered: {
        rule: 'no: They do nothing to a ship.',
        look: 'part: A sheet without thickness, and no single lumps of ice.',
        sound: PAGE,
      },
    },
  },
  {
    ...{ id: 'voyage/trees', kind: 'world', name: 'Forest', places: ['voyage'] },
    about: 'Black-leaved trees on Proxima b, a dark land from orbit and single trees on landing.',
    files: [
      'sim/ground/forest.ts',
      `${IN}/trees.ts`,
      `${IN}/tree-shade.ts`,
      `${IN}/glsl/tree-cast.vert.glsl`,
    ],
    still: 'voyage-proxima-low',
    variety: 'part: One kind of tree in several shapes and sizes.',
    checks: {
      afar: 'yes: Dark lands from orbit.',
      near: 'part: Single trees at the landing, all of one kind.',
      card: 'no: Nothing tells what grows there.',
      physics: NOT_THERE,
      flight: NOT_JUDGED,
    },
    answers: {
      ...GROUND,
      blocks: 'no: A ship flies through the trees.',
      pulls: 'never: It is far too light.',
      touched: 'no: A ship flies through, and no branch moves.',
      broken: 'no: No tree falls or splinters.',
      moved: 'no: Nothing bends them, neither wind nor a ship.',
      heated: 'no: They do not burn.',
      entered: {
        rule: 'yes: A ship can land among them.',
        look: 'yes: Every tree stands at its own place.',
        sound: PAGE,
      },
    },
  },
  {
    ...{ id: 'voyage/air', kind: 'gas', name: 'Air of a planet', places: ['voyage'] },
    about: 'Haze, the colour of the sky by day, and the glow round a fast ship.',
    files: [`${IN}/air.ts`, `${IN}/looks.ts`],
    still: 'voyage-proxima-air',
    variety: 'yes: Its gas, its dust and its height are data of each planet.',
    checks: {
      afar: 'yes: A thin blue line over the edge of the world.',
      near: 'yes: Haze, and a sky by day.',
      card: 'no: Nothing tells what it is made of.',
      physics: NOT_THERE,
      flight: NOT_JUDGED,
    },
    answers: {
      blocks: 'never: It is thin gas.',
      pulls: 'never: It is far too light.',
      shines: 'part: The sky lights the ground by day, and not the ship.',
      carries: 'part: It slows the ship. There is no wind.',
      sounds: PAGE,
      touched: 'never: It is not solid. See "Entered".',
      broken: 'no: Nothing blows it away.',
      moved: 'no: A ship leaves no trail in it.',
      heated: {
        rule: 'yes: By how fast the ship goes and how thick the air is.',
        look: 'yes: It glows round the ship.',
        sound: PAGE,
      },
      entered: {
        rule: 'yes: It slows and heats the ship.',
        look: 'yes: The sky brightens and the stars go out.',
        sound: PAGE,
      },
      lit: {
        rule: 'yes: By the star of the system.',
        look: 'yes: Dawn and dusk have their colours.',
        sound: 'never: Light makes no sound.',
      },
    },
  },
];

export const VOYAGE_PICTURES: readonly Picture[] = [
  {
    ...{ id: 'effect/ground', kind: 'shared', name: 'Drawing of the ground', places: ['voyage'] },
    about: 'Cuts a planet’s ground into finer pieces near the ship, for every world alike.',
    files: [
      `${IN}/terrain.ts`,
      `${IN}/relief.ts`,
      'sim/ground/paint.ts',
      '../voyage/public/ground/',
    ],
    variety: 'yes: It draws any world from its numbers.',
  },
];
