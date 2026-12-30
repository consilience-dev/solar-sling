import { planets, voyage } from '@/sim';

/**
 * The planet of this test. Which planet the Titan is at is not decided in the story, so this one only has numbers and no
 * name: a world like the one in the film, white and blue, that a person could breathe on. All of it follows from these
 * numbers by the rules of `sim/planets`. Another seed is another planet.
 */
const TUNING = {
  id: '1-story',
  /** In Suns, and thousand million years. */
  star: 1,
  age: 4.6,
  /** In Earths, and AU from its star. */
  mass: 0.9,
  apart: 1,
  water: 0.00023,
  bar: 1,
  seed: 11,
  /** The land: hills by their width, half a main river and the depth of its valley, m. */
  country: { hills: 0.085, river: 130, deep: 60 },
  /** Trees stand off the middle of their places by up to this share. */
  astray: 0.95,
  lands: 2300,
  ranges: 3300,
  snow: { from: 2300, full: 3400 },
};

/** The one system of this page. */
export function storySystem(seed = TUNING.seed): voyage.StarSystem {
  const { id, star, age, mass, apart, water, bar } = TUNING;
  const own = planets.starOf(star, 5);
  const radius = planets.sizeOf(mass, water, 0, 255) * EARTH_KM;
  const system = voyage.madeSystem({
    ...{ address: id, star: own, age },
    planets: [
      {
        ...{ address: `${id}-0`, apart: apart * AU_KM, start: 0.13, moons: [] },
        body: {
          ...{ id: 'planet-0', kind: 'planet', type: 'earth', seed, radius, water, bar },
          mass: mass * planets.EARTH_MASS,
          gas: 0,
        },
      },
    ],
  });
  const body = system.bodies[1]!;
  const { world } = body;
  if (!world?.ground) throw new Error('The planet of this test has no ground');
  const { paint } = world.ground;
  // Lower than bare rock could stand: water has worn this land for long.
  const land = {
    ...world.ground,
    ...{ country: TUNING.country, craters: 0 },
    lands: { ...world.ground.lands!, high: TUNING.lands },
    ranges: { ...world.ground.ranges!, high: TUNING.ranges },
  };
  const sunk = planets.seaLevel({ ...land, maps: [], sunk: 0, sea: undefined }, world.sea);
  const { meadow, dry, scree, rock, dark, wood, snow } = TONES;
  Object.assign(body, {
    world: {
      ...world,
      ground: {
        ...land,
        sunk,
        paint: {
          ...paint,
          ...{ dust: meadow, sand: dry, scree, rock, rock2: dark },
          snow: { tone: snow, ...TUNING.snow },
          forest: { ...paint.forest!, roof: wood, share: 0.6, astray: TUNING.astray },
        },
      },
    },
  });
  return system;
}

/** Light that its ground gives back. Fresh colours, as after rain. */
const TONES = {
  meadow: [0.088, 0.112, 0.034],
  dry: [0.2, 0.17, 0.09],
  scree: [0.155, 0.14, 0.12],
  rock: [0.17, 0.158, 0.145],
  dark: [0.075, 0.072, 0.072],
  wood: [0.02, 0.04, 0.014],
  snow: [0.8, 0.84, 0.88],
} as const;
const EARTH_KM = 6371;
const AU_KM = voyage.AU / 1000;
export const PLANET = `${TUNING.id}-0`;

/** The way down of this test: over a forest, and up a river valley between two snowy ranges. */
export const ROUTE: voyage.Route = {
  low: [-104.4, 12.595],
  over: [
    [-104.335, 12.625],
    [-104.26, 12.662],
    [-104.215, 12.688],
    [-104.165, 12.688],
    [-104.155, 12.64],
  ],
  from: 250,
  ...{ high: 400_000, end: 90, arrive: 1300 },
};

/** Where the flight without a ship ends: over wide woods before the valley, and which way it goes there. */
export function landing(radius: number): { target: voyage.Vec; head: voyage.Vec } {
  /** From the mouth of the valley, along the way and to the right of it, m. */
  const [along, aside] = [-10_000, -6000];
  const mouth = voyage.directionAt(...ROUTE.low);
  const beyond = voyage.directionAt(...ROUTE.over[1]!);
  const way = voyage.levelAt(mouth, mouth.map((x, i) => beyond[i]! - x) as voyage.Vec);
  const right = [
    mouth[1] * way[2] - mouth[2] * way[1],
    mouth[2] * way[0] - mouth[0] * way[2],
    mouth[0] * way[1] - mouth[1] * way[0],
  ];
  const target = voyage.unitOf(
    mouth.map((x, i) => x + (way[i]! * along + right[i]! * aside) / radius) as voyage.Vec,
  );
  return { target, head: voyage.levelAt(target, way) };
}
