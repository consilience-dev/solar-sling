import type { CrossingPlan, Racer, Section } from './model';

const DAYS_A_YEAR = 365.25;
/** Units of the time outside while it is less than a year, the longest first, in days. */
const UNITS = [
  ['day', 1],
  ['hour', 1 / 24],
  ['minute', 1 / 1440],
  ['second', 1 / 86400],
] as const;

export const oneDecimal = (value: number): string => {
  const text = value.toFixed(1);
  return text === '-0.0' ? '0.0' : text;
};

/** "4.2", "30", "27,000": tenths only below a hundred, and only where there are any. */
export function countText(value: number): string {
  const shown = value < 99.95 ? Number(value.toFixed(1)) : Math.round(value);
  return shown.toLocaleString('en-US');
}

/** Years, and while there is less than one, the largest unit that has begun. */
export function outsideText(years: number): string {
  if (years >= 1) return `${years < 99.95 ? oneDecimal(years) : countText(years)} years`;
  const days = years * DAYS_A_YEAR;
  // Rounded down, so that no unit ever reads as the next one.
  const [name, size] = UNITS.find(([, unit]) => days >= unit) ?? UNITS[3];
  const count = Math.floor(days / size + 1e-9);
  return `${count} ${name}${count === 1 ? '' : 's'}`;
}

const total = ({ sections }: CrossingPlan, of: 'seconds' | 'years'): number =>
  sections.burn[of] + sections.coast[of] + sections.brake[of];
export const secondsAboard = (plan: CrossingPlan): number => total(plan, 'seconds');
export const yearsOutside = (plan: CrossingPlan): number => total(plan, 'years');

export const SECTIONS: ReadonlyArray<readonly [Section, string]> = [
  ['burn', 'Burn'],
  ['coast', 'Coast'],
  ['brake', 'Brake'],
];

/** What the ship's computer says, at each change of the crossing. */
export type Change = 'leaving' | 'coasting' | 'turning' | 'braking' | 'arriving' | 'there';

export function computerLine(change: Change, plan: CrossingPlan): string {
  const { coast } = plan.sections;
  switch (change) {
    case 'leaving':
      return `The gate sets your course. ${countText(plan.lightYears)} light-years to the next star.`;
    case 'coasting':
      return plan.coastShown === undefined
        ? `Energy spent. Coasting at level ${oneDecimal(plan.topLevel)}.`
        : `Energy spent. Coasting for ${oneDecimal(coast.seconds)} s, shown in ${oneDecimal(plan.coastShown)}.`;
    case 'turning':
      return 'Turning to brake.';
    case 'braking':
      return 'Braking.';
    case 'arriving':
      return `Arrived. ${oneDecimal(secondsAboard(plan))} seconds for us. ${outsideText(yearsOutside(plan))} outside.`;
    case 'there':
      return 'The drive is empty. This star will fill it.';
  }
}

/** The racers in the order of one of the two clocks. Even ones keep the order they came in. */
export const orderBy = (racers: readonly Racer[], clock: 'gate' | 'arrival'): readonly Racer[] =>
  [...racers].sort((a, b) => a[clock] - b[clock]);
