import type { crossing } from '@/sim';
import type { CrossingNow, CrossingPlan, Racer } from '@/ui/race/crossing';

/**
 * How near light speed looks: a bubble of light that stays, or one that closes to a point, or through the canopy that
 * magnifies the dot ahead, or to the naked eye.
 */
export type Look = 'bubble' | 'point' | 'sky' | 'dot';
export const LOOKS = [
  { look: 'bubble', name: 'Bubble' },
  { look: 'point', name: 'Bubble to a point' },
  { look: 'sky', name: 'Colorful sky' },
  { look: 'dot', name: 'True dot' },
] as const;

/** Today's ship and those of the look studies. */
export type Ship = 'today' | 'saucer' | 'ring' | 'arrow';
export const SHIPS = [
  { ship: 'saucer', name: 'Ship 1' },
  { ship: 'ring', name: 'Ship 2' },
  { ship: 'arrow', name: 'Ship 3' },
  { ship: 'today', name: "Today's ship" },
] as const;

/** What PG picks before a crossing, and what the page says about it. No page elements in here. */
export interface Choices {
  lightYears: number;
  /** In units of the gate's mark. `full` is whatever a full burn takes. */
  charge: number | 'full';
  k: number;
  mark: number;
  /** The coast in two seconds, or second for second. */
  isCruise: boolean;
  look: Look;
  ship: Ship;
}

export const DISTANCES = [4, 30, 1_000, 9_000, 27_000] as const;
export const CHARGES = [1, 2, 4, 8, 'full'] as const;
export const SLIDERS = {
  k: { min: 0.1, max: 0.5, step: 0.01 },
  mark: { min: 3, max: 6, step: 0.1 },
} as const;

/**
 * The mark that goes with a push: the coast at the mark stays as long as with the usual push. A coast lasts about
 * 2k times 2 to the levels short, so half the drive time is one more level.
 */
export const markFor = (k: number, usual: Readonly<{ k: number; mark: number }>): number =>
  usual.mark + Math.log2(usual.k / k);

/** Two pushes to choose between without the slider. */
export const PUSHES = [
  { k: 0.2, name: 'Harder' },
  { k: 1 / 3, name: 'Softer' },
] as const;

/**
 * Three ships that cross along with the pilot, so that the boards have something to show. They come to the gate as at
 * the Lighthouse: after so many seconds, and one more for each further mark of charge.
 */
const RIVALS = { gate: 13, perMark: 1, charges: [1, 2, 4] };

type Sums = typeof crossing;
type Crossing = crossing.Crossing;

export const planOf = (sums: Sums, { lightYears, charge, k, mark }: Choices): Crossing =>
  sums.planCrossing(lightYears, charge === 'full' ? sums.chargeFor(0, mark) : charge, { k, mark });

const LAST = { name: 'Last time', color: '#9fe8ff', isOwn: true };

/** Everybody on the boards of the page: the pilot, and the ships that left with another charge. */
export function racersOf(sums: Sums, { lightYears, charge, drive }: Crossing): Racer[] {
  const { gate: opens, perMark, charges } = RIVALS;
  const racer = (name: string, held: number, isYou: boolean): Racer => {
    const gate = opens + perMark * Math.max(0, held - 1);
    return { name, isYou, gate, arrival: gate + sums.secondsAboard(lightYears, held, drive) };
  };
  return [
    racer('You', charge, true),
    ...charges.filter((c) => c !== charge).map((c) => racer(`Charge ${c}`, c, false)),
  ];
}

/** What a race adds to a crossing: the others on the boards, and how the coast is shown. */
export interface Around {
  before?: Crossing | null;
  racers?: readonly Racer[];
  showing?: crossing.Showing;
}

/** The plan as the display wants it. The one flown before it is its ghost, if it had the same distance. */
export function displayPlan(
  sums: Sums,
  c: Crossing,
  { before = null, racers, showing }: Around = {},
): CrossingPlan {
  const burn = { seconds: c.burn, years: c.yearsPerBurn };
  const isGhost = before?.lightYears === c.lightYears && before.topLevel !== c.topLevel;
  return {
    lightYears: c.lightYears,
    topLevel: c.topLevel,
    fullLevel: c.fullLevel,
    sections: { burn, coast: { seconds: c.coast, years: c.yearsCoasting }, brake: burn },
    withTwice: c.levelsShort > 0 ? sums.secondsAboard(c.lightYears, 2 * c.charge, c.drive) : null,
    ghost: isGhost ? { ...LAST, topLevel: before.topLevel } : null,
    ...(racers && { racers }),
    ...(showing && showing.coast < c.coast && { coastShown: showing.coast }),
  };
}

/** `clock` is the ship's, since the start of the race. */
export const displayNow = (s: Readonly<crossing.CrossingState>, clock: number): CrossingNow => ({
  part: s.part,
  isTurning: s.turned > 0 && s.turned < 1,
  level: s.level,
  yearsOutside: s.yearsOutside,
  secondsLeft: s.secondsLeft,
  clock,
});

/** One line to copy and paste. */
export function resultLine(c: Crossing, charge: Choices['charge']): string {
  return [
    `${c.lightYears.toLocaleString('en-US')} light-years`,
    charge === 'full' ? 'full burn' : `charge ${charge}`,
    `top level ${c.topLevel.toFixed(1)}`,
    `${c.aboard.toFixed(1)} s aboard`,
    `${c.coast.toFixed(1)} s of coast`,
    `${c.yearsOutside.toLocaleString('en-US', { maximumFractionDigits: 1 })} years outside`,
    `k ${c.drive.k.toFixed(2)} s`,
    `gate at ${c.drive.mark.toFixed(1)} levels short`,
  ].join(' · ');
}
