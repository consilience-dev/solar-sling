import { CROSSINGS, crossingSeconds } from './clocks';
import type { Check } from './report';
import { bar, least, NO_GRAZE, percent, type Run, type Runs, secs } from './runs';

/** The bars of FB4, C4 as it was made proof against a missed run, and Z13. */
const TUNING = {
  /** So little behind the best on the ship's clock is nearly the best, s. */
  flat: 0.3,
  /** The quickest run is so far behind on the ship's clock: this share of the best, and for the steady pilot also s. */
  behind: { steady: 1, perfect: 0 },
  behindShare: 0.03,
  /** Nearly the best on the ship's clock is so much slower than the quickest. */
  slower: { steady: 0.05, perfect: 0.03 },
  /** The perfect pilot's quickest run leaves with no more than this. */
  mark: 1.15,
};
export const FLAT = TUNING.flat;

const tell = (r: Run): string =>
  `${secs(r.finish)} and ${secs(r.ship)} with ${r.charge.toFixed(2)} (${r.name})`;

/**
 * Whether a pilot has to choose between the clocks, judged on every run that was found, of one search or of several.
 * One run that is good on both is enough to fail.
 */
export function clockChecks(runs: Runs): Check[] {
  const { perfect, steady, clear } = runs;
  return [
    judge('C4a', 'perfect', perfect),
    judge('C4b', 'steady', steady),
    ...(clear.steady.length > 0
      ? [{ ...judge('C4b', 'steady', clear.steady, `, ${NO_GRAZE}`), isHeld: false }]
      : []),
    mark(runs),
  ];
}

function judge(id: string, who: 'perfect' | 'steady', runs: readonly Run[], where = ''): Check {
  const T = TUNING;
  const lag = `${T.behind[who] > 0 ? `${T.behind[who]} s and ` : ''}${bar(T.behindShare)}`;
  const asks = `Does the ${who} pilot have to choose${where}: is the quickest run ${lag} behind on the ship's clock, and every run within ${T.flat} s of the best there ${bar(T.slower[who])} slower to finish?`;
  if (runs.length === 0) return { id, asks, verdict: 'fail', says: 'no run arrives' };
  const quick = least(runs, 'finish');
  const young = least(runs, 'ship');
  const near = least(
    runs.filter((r) => r.ship <= young.ship + T.flat),
    'finish',
  );
  const behind = quick.ship - young.ship;
  const on = (r: Run, lightYears: number): number =>
    r.finish + crossingSeconds(r.charge, lightYears);
  // A longer crossing is the same few seconds more for all, and so the share is less.
  const shares = CROSSINGS.map((ly) => behind / Math.min(...runs.map((r) => on(r, ly))));
  const slower = near.finish / quick.finish - 1;
  const isBehind = behind >= T.behind[who] && Math.min(...shares) >= T.behindShare;
  return {
    id,
    asks,
    verdict: isBehind && slower >= T.slower[who] ? 'pass' : 'fail',
    says: `${runs.length} runs, each on the finish and the ship's clock. Quickest: ${tell(quick)}. Best on the ship's clock: ${tell(young)}. Quickest of the nearly best there: ${tell(near)}. So the quickest is ${secs(behind)} behind on the ship's clock, ${shares.map((s, i) => `${percent(s)} at ${CROSSINGS[i]} light-years`).join(', ')}, and the nearly best is ${percent(slower)} slower to finish`,
  };
}

function mark({ perfect, steady }: Runs): Check {
  const id = 'Z13';
  const asks = `Does the perfect pilot's quickest run leave with no more than ${TUNING.mark} of the gate's mark? The steady pilot's is there to read.`;
  const [sharp, calm] = [perfect, steady].map((r) => (r.length > 0 ? least(r, 'finish') : null));
  const leaves = (r: Run): string =>
    `${r.charge.toFixed(2)}, past the star at ${r.shape.speed.toFixed(0)} cu/s (${r.name})`;
  return {
    id,
    asks,
    verdict: sharp && sharp.charge <= TUNING.mark ? 'pass' : 'fail',
    says: `perfect: ${sharp ? leaves(sharp) : 'no run arrives'}. Steady: ${calm ? leaves(calm) : 'no run arrives'}`,
  };
}
