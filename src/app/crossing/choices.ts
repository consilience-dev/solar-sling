import type { crossing } from '@/sim';
import type { CrossingNow, CrossingPlan } from '@/ui/race/crossing';

/** What PG picks before a crossing, and what the page says about it. No page elements in here. */
export interface Choices {
  lightYears: number;
  /** In units of the gate's mark. `full` is whatever a full burn takes. */
  charge: number | 'full';
  k: number;
  mark: number;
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

type Sums = typeof crossing;
type Crossing = crossing.Crossing;

export const planOf = (sums: Sums, { lightYears, charge, k, mark }: Choices): Crossing =>
  sums.planCrossing(lightYears, charge === 'full' ? sums.chargeFor(0, mark) : charge, { k, mark });

const LAST = { name: 'Last time', color: '#9fe8ff', isOwn: true };

/** The plan as the display wants it. The one flown before it is its ghost, if it had the same distance. */
export function displayPlan(sums: Sums, c: Crossing, before: Crossing | null): CrossingPlan {
  const burn = { seconds: c.burn, years: c.yearsPerBurn };
  const isGhost = before?.lightYears === c.lightYears && before.topLevel !== c.topLevel;
  return {
    lightYears: c.lightYears,
    topLevel: c.topLevel,
    fullLevel: c.fullLevel,
    sections: { burn, coast: { seconds: c.coast, years: c.yearsCoasting }, brake: burn },
    withTwice: c.levelsShort > 0 ? sums.secondsAboard(c.lightYears, 2 * c.charge, c.drive) : null,
    ghost: isGhost ? { ...LAST, topLevel: before.topLevel } : null,
  };
}

export const displayNow = (s: Readonly<crossing.CrossingState>): CrossingNow => ({
  part: s.part,
  isTurning: s.turned > 0 && s.turned < 1,
  level: s.level,
  yearsOutside: s.yearsOutside,
  secondsLeft: s.secondsLeft,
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
