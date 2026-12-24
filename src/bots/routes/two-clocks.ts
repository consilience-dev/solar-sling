import { CROSSINGS, crossingSeconds } from './clocks';
import type { Check } from './report';

/** The bars of FB4, C4 as it was made proof against a missed run, and Z13. */
const TUNING = {
  /** So little behind the best on the ship's clock is nearly the best, s. */
  flat: 0.3,
  /** The quickest run is so far behind on the ship's clock: s for the steady pilot, a share for the perfect one. */
  behind: 2,
  behindShare: 0.03,
  /** Nearly the best on the ship's clock is so much slower than the quickest. */
  slower: { steady: 0.05, perfect: 0.03 },
  /** The steady pilot's quickest run leaves with no more than this. */
  mark: 1.15,
};
export const FLAT = TUNING.flat;

/** What one plan came to. A steady pilot's is the mean of all their flights, every one of which arrived. */
export interface Run {
  name: string;
  charge: number;
  /** Seconds on each clock, with the shortest crossing. */
  finish: number;
  ship: number;
}
export type Runs = Record<'perfect' | 'steady', Run[]>;

const least = (runs: readonly Run[], clock: 'finish' | 'ship'): Run =>
  runs.reduce((a, b) => (b[clock] < a[clock] ? b : a));
const percent = (share: number): string => `${(100 * share).toFixed(1)}%`;
const bar = (share: number): string => `${Math.round(100 * share)}%`;
const secs = (s: number): string => `${s.toFixed(2)} s`;
const tell = (r: Run): string =>
  `${secs(r.finish)} and ${secs(r.ship)} with ${r.charge.toFixed(2)} (${r.name})`;

/**
 * Whether a pilot has to choose between the clocks, judged on every run that was found, of one search or of several.
 * One run that is good on both is enough to fail.
 */
export function clockChecks(runs: Runs): Check[] {
  return [judge('C4a', 'perfect', runs.perfect), judge('C4b', 'steady', runs.steady), mark(runs)];
}

function judge(id: string, who: keyof Runs, runs: readonly Run[]): Check {
  const T = TUNING;
  const lag = who === 'steady' ? `${T.behind} s` : bar(T.behindShare);
  const asks = `Does the ${who} pilot have to choose: is the quickest run ${lag} behind on the ship's clock, and every run within ${T.flat} s of the best there ${bar(T.slower[who])} slower to finish?`;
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
  const isBehind = who === 'steady' ? behind >= T.behind : Math.min(...shares) >= T.behindShare;
  return {
    id,
    asks,
    verdict: isBehind && slower >= T.slower[who] ? 'pass' : 'fail',
    says: `${runs.length} runs, each on the finish and the ship's clock. Quickest: ${tell(quick)}. Best on the ship's clock: ${tell(young)}. Quickest of the nearly best there: ${tell(near)}. So the quickest is ${secs(behind)} behind on the ship's clock, ${shares.map((s, i) => `${percent(s)} at ${CROSSINGS[i]} light-years`).join(', ')}, and the nearly best is ${percent(slower)} slower to finish`,
  };
}

function mark({ perfect, steady }: Runs): Check {
  const id = 'Z13';
  const asks = `Does the steady pilot's quickest run leave with no more than ${TUNING.mark} of the gate's mark?`;
  if (steady.length === 0) return { id, asks, verdict: 'fail', says: 'no run arrives' };
  const [calm, sharp] = [steady, perfect].map((r) => (r.length > 0 ? least(r, 'finish') : null));
  return {
    id,
    asks,
    verdict: calm!.charge <= TUNING.mark ? 'pass' : 'fail',
    says: `it leaves with ${calm!.charge.toFixed(2)} (${calm!.name})${sharp ? `, and the perfect pilot's with ${sharp.charge.toFixed(2)} (${sharp.name})` : ''}`,
  };
}
