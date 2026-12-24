/** What the sheet and the command line show of the inventory: worked out from its answers and from the game's numbers. */
import {
  ASSETS,
  type Asset,
  DOES,
  type Does,
  HAPPENINGS,
  type HappeningId,
  isThing,
  PARTS,
  type Part,
  PICTURES,
  partOf,
  THINGS,
  type Verdict,
  verdictOf,
  wordsOf,
} from '../src/pieces/assets/index';
import { bodies, voyage } from '../src/sim/index';
import { coloursOf, madeOf, sharedBy } from './inventory-files';

/** m³/kg/s². */
const G = 6.674e-11;
const EARTH = { gm: 3.986e14, radius: 6.371e6 };

/**
 * How finished it is. `listed`: it is here, and nobody meets it in a flight. `flown`: a player meets it. `complete`:
 * nothing that it could do, or that could happen to it, is left without its rule, look and sound.
 */
export const STEPS = {
  listed: 'Made, but in no map or mode yet',
  flown: 'In a map or mode, with answers still missing',
  complete: 'In a map or mode, with nothing missing',
} as const;
export type Step = keyof typeof STEPS;

const DOES_IDS = Object.keys(DOES) as Does[];
const HAPPENING_IDS = Object.keys(HAPPENINGS) as HappeningId[];
const PART_IDS = Object.keys(PARTS) as Part[];

/** The answers that say something is missing. */
export function missingIn(asset: Asset): string[] {
  const isOpen = (v: Verdict) => v === 'no' || v === 'part';
  const about = isOpen(verdictOf(asset.variety)) ? ['variety'] : [];
  if (!isThing(asset)) return about;
  return [
    ...about,
    ...DOES_IDS.filter((d) => isOpen(verdictOf(asset.answers[d]))),
    ...HAPPENING_IDS.flatMap((h) =>
      PART_IDS.filter((p) => isOpen(verdictOf(partOf(asset.answers[h], p)))).map(
        (p) => `${h}.${p}`,
      ),
    ),
  ];
}
export function stepOf(asset: Asset): Step {
  if (asset.places.every((p) => p === 'shelf')) return 'listed';
  // Whether a sky, a sound or a map is finished is for people to say: no answers here could tell.
  return !isThing(asset) || missingIn(asset).length > 0 ? 'flown' : 'complete';
}

/** Joules that take a ball apart against its own weight, if it is equally dense all through. Truly dense cores need more. */
const breakingEnergy = (gm: number, radius: number) => (0.6 * gm * gm) / (G * radius);
const EARTH_ENERGY = breakingEnergy(EARTH.gm, EARTH.radius);

interface Numbers {
  /** km. */
  radius: number;
  /** In Earths. */
  mass: number;
  /** What it takes to blow it apart, as many times the Earth's. None for a black hole, which nothing takes apart. */
  energy?: number;
}
const NUMBERS = new Map<string, Numbers>([
  ...Object.entries(bodies.CATALOGUE).map(([id, { body }]): [string, Numbers] => {
    const [gm, radius] = [body.mass * bodies.SUN_GM * 1e9, body.radius * 1e3];
    const energy = body.kind !== 'blackHole' && breakingEnergy(gm, radius) / EARTH_ENERGY;
    return [`body/${id}`, { radius: body.radius, mass: gm / EARTH.gm, ...(energy && { energy }) }];
  }),
  ...voyage.SYSTEMS.flatMap((s) => s.bodies).map(({ id, radius, pull }): [string, Numbers] => {
    const gm = pull * radius * radius;
    return [
      `voyage/${id}`,
      {
        ...{ radius: radius / 1e3, mass: gm / EARTH.gm },
        energy: breakingEnergy(gm, radius) / EARTH_ENERGY,
      },
    ];
  }),
]);

/** Three figures say enough. */
const short = (n: Numbers): Numbers => {
  const cut = (x: number) => Number(x.toPrecision(3));
  return {
    ...{ radius: cut(n.radius), mass: cut(n.mass) },
    ...(n.energy !== undefined && { energy: cut(n.energy) }),
  };
};

const told = (answer: Parameters<typeof wordsOf>[0]) =>
  [verdictOf(answer), wordsOf(answer)] as const;

/** Everything the sheet shows of an asset, as plain data. */
export function rowOf(asset: Asset) {
  const { id, kind, name, about, places, files, still } = asset;
  const numbers = NUMBERS.get(id);
  return {
    ...{ id, kind, name, about, places, files, still },
    step: stepOf(asset),
    missing: missingIn(asset).length,
    variety: told(asset.variety),
    uses: sharedBy(asset).map((a) => a.id),
    shaders: madeOf(asset).filter((f) => f.endsWith('.glsl')).length,
    colours: coloursOf(asset),
    numbers: numbers && short(numbers),
    ...(isThing(asset) && {
      does: Object.fromEntries(DOES_IDS.map((d) => [d, told(asset.answers[d])])),
      happens: Object.fromEntries(
        HAPPENING_IDS.map((h) => [h, PART_IDS.map((p) => told(partOf(asset.answers[h], p)))]),
      ),
    }),
  };
}
export type Row = ReturnType<typeof rowOf>;
export const everything = () => ({
  ...{ kinds: { ...THINGS, ...PICTURES }, does: DOES, happenings: HAPPENINGS, parts: PARTS },
  steps: STEPS,
  assets: ASSETS.map(rowOf),
});
