import { ROUND } from './fly';
import type { Check } from './report';
import { bar, clockName, least, percent, type Run, type Runs, secs } from './runs';
import { CLOCKS, type Clock } from './search';
import { inContention } from './surprise';

/** The bars of FB4, Z18, for a system with two stars. */
const TUNING = {
  /** A road past both is so near the best. */
  close: 0.03,
  /** The perfect pilot's best flight on a clock lasts so long from the arrival to the gate, s. */
  leg: { least: 10, most: 14 },
};

/** It passes close by both stars, whether it turns there or not. */
export const isPastBoth = ({ shape }: Pick<Run, 'shape'>): boolean => shape.other !== 'none';
const isRoundOne = ({ shape }: Run): boolean =>
  !shape.isGap && shape.past.filter((p) => p.turn >= ROUND).length === 1;

/** How far it turns at each star. There is no bar for it. */
export const turnsOf = ({ past }: Run['shape']): string =>
  past.map(({ name, turn }) => `${turn.toFixed(0)} degrees at ${name}`).join(' and ');

/**
 * Whether two stars ask for two corners, judged on every run that was found, of one search or of several. Nothing is
 * asked of a system with one star.
 */
export function twoStarChecks(runs: Runs): Check[] {
  if (!runs.perfect.some((r) => r.shape.star !== '')) return [];
  return [
    ...CLOCKS.map((clock) => bothPays(runs, clock)),
    onePays(runs),
    ...CLOCKS.map((clock) => legLasts(runs, clock)),
  ];
}

function bothPays(runs: Runs, clock: Clock): Check {
  const { close } = TUNING;
  const said = (['perfect', 'steady'] as const).map((who) => {
    const some = runs[who].filter(isPastBoth);
    if (some.length === 0)
      return { behind: Number.POSITIVE_INFINITY, says: `${who}: none arrives` };
    const run = least(some, clock);
    const lead = least(runs[who], clock)[clock];
    const late = run[clock] - lead;
    const how = late > 0 ? `${secs(late)} or ${percent(late / lead)} behind` : 'the best';
    return {
      behind: late / lead,
      says: `${who}: ${secs(run[clock])}, ${how} (${run.name}; it turns ${turnsOf(run.shape)})`,
    };
  });
  return {
    id: 'Z18a',
    asks: `Is a road close past both stars the best, or within ${bar(close)} of it, for the perfect pilot on the ${clockName[clock]}?`,
    verdict: said[0]!.behind <= close ? 'pass' : 'fail',
    says: said.map((s) => s.says).join('. '),
  };
}

function onePays(runs: Runs): Check {
  const one = inContention(runs).filter(isRoundOne);
  return {
    id: 'Z18b',
    asks: 'Is a road that turns round one star only in contention on some clock?',
    verdict: one.length > 0 ? 'pass' : 'fail',
    says: one.length > 0 ? `${one.length} of them: ${one.map((r) => r.name).join('; ')}` : 'none',
  };
}

function legLasts({ perfect }: Runs, clock: Clock): Check {
  const { least: from, most } = TUNING.leg;
  const { finish, name } = least(perfect, clock);
  return {
    id: 'Z18c',
    asks: `Does the perfect pilot fly for ${from} to ${most} s on the best road of the ${clockName[clock]}?`,
    verdict: finish >= from && finish <= most ? 'pass' : 'fail',
    says: `${secs(finish)} (${name})`,
  };
}
