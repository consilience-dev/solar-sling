import type { Check } from './report';
import { bar, clockName, least, percent, type Run, type Runs, secs } from './runs';
import { CLOCKS, type Clock, isSameTrack } from './search';
import { inContention } from './surprise';

/** The bars of FB4, Z18, for a system with two stars. */
const TUNING = {
  /** A road round both is so near the best. */
  close: 0.03,
  /** The perfect pilot's best flight on a clock lasts so long from the arrival to the gate, s. */
  leg: { least: 10, most: 14 },
};

/** It turns close round one star and close round the other. */
export const isRoundBoth = ({ shape }: Pick<Run, 'shape'>): boolean => shape.other !== 'none';
const isRoundOne = (run: Run): boolean => !isRoundBoth(run) && !run.shape.isGap;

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
    const some = runs[who].filter(isRoundBoth);
    if (some.length === 0)
      return { behind: Number.POSITIVE_INFINITY, says: `${who}: none arrives` };
    const run = least(some, clock);
    const lead = least(runs[who], clock)[clock];
    const late = run[clock] - lead;
    const how = late > 0 ? `${secs(late)} or ${percent(late / lead)} behind` : 'the best';
    return { behind: late / lead, says: `${who}: ${secs(run[clock])}, ${how} (${run.name})` };
  });
  return {
    id: 'Z18a',
    asks: `Is a road round both stars the best, or within ${bar(close)} of it, for the perfect pilot on the ${clockName[clock]}?`,
    verdict: said[0]!.behind <= close ? 'pass' : 'fail',
    says: said.map((s) => s.says).join('. '),
  };
}

function onePays(runs: Runs): Check {
  const ways = inContention(runs);
  const round = ways.filter(isRoundBoth);
  // A road that passes the other star only a little wider is the road round both.
  const one = ways
    .filter(isRoundOne)
    .filter((r) => !round.some((b) => isSameTrack(r.shape, b.shape)));
  return {
    id: 'Z18b',
    asks: 'Is a road round one star in contention on some clock, and not only the road round both, flown a little wider?',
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
