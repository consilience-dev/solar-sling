/** What the sheet and the command line show of the inventory: worked out from its answers and from the game's numbers. */
import {
  ASSETS,
  type Asset,
  CHECKS,
  type Check,
  DOES,
  type Does,
  HAPPENINGS,
  type HappeningId,
  isCourse,
  isThing,
  OWNERS,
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

/** How finished it is. `complete`: nothing that it could do, be or suffer is left without its rule, look and sound. */
export const STEPS = {
  listed: 'Made. Its physics is not checked, or nobody accepted it in flight',
  flown: 'Physics checked and accepted in flight, with other answers still missing',
  complete: 'Checked, accepted in flight, and nothing is missing',
} as const;
export type Step = keyof typeof STEPS;

const DOES_IDS = Object.keys(DOES) as Does[];
const CHECK_IDS = Object.keys(CHECKS) as Check[];
const HAPPENING_IDS = Object.keys(HAPPENINGS) as HappeningId[];
const PART_IDS = Object.keys(PARTS) as Part[];

/** The answers that say something is missing. */
export function missingIn(asset: Asset): string[] {
  const isOpen = (v: Verdict) => v === 'no' || v === 'part';
  const about = isOpen(verdictOf(asset.variety)) ? ['variety'] : [];
  if (isCourse(asset)) return isOpen(verdictOf(asset.flight)) ? [...about, 'flight'] : about;
  if (!isThing(asset)) return about;
  return [
    ...about,
    ...CHECK_IDS.filter((c) => isOpen(verdictOf(asset.checks[c]))),
    ...DOES_IDS.filter((d) => isOpen(verdictOf(asset.answers[d]))),
    ...HAPPENING_IDS.flatMap((h) =>
      PART_IDS.filter((p) => isOpen(verdictOf(partOf(asset.answers[h], p)))).map(
        (p) => `${h}.${p}`,
      ),
    ),
  ];
}
/** None for a sky or a sound: whether one is finished is for people to say, and no answer here could tell. */
export function stepOf(asset: Asset): Step | undefined {
  const missing = missingIn(asset);
  if (isCourse(asset)) return missing.includes('flight') ? 'listed' : 'flown';
  if (!isThing(asset)) return undefined;
  if (missing.includes('physics') || missing.includes('flight')) return 'listed';
  return missing.length > 0 ? 'flown' : 'complete';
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
    owner: OWNERS[asset.owner],
    step: stepOf(asset),
    missing: missingIn(asset).length,
    variety: told(asset.variety),
    uses: sharedBy(asset).map((a) => a.id),
    shaders: madeOf(asset).filter((f) => f.endsWith('.glsl')).length,
    colours: coloursOf(asset),
    numbers: numbers && short(numbers),
    ...(isCourse(asset) && { checks: { flight: told(asset.flight) } }),
    ...(isThing(asset) && {
      ...{ far: asset.far, near: asset.near },
      checks: Object.fromEntries(CHECK_IDS.map((c) => [c, told(asset.checks[c])])),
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
  ...{ checks: CHECKS, steps: STEPS },
  assets: ASSETS.map(rowOf),
});
