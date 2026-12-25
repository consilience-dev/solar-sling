import { ghosts, type momentum } from '@/sim';
import type { ResultData } from '@/ui/race';
import { arrivalSeconds } from './crossing';
import type { RaceResult, RivalLine } from './ghost-race';
import { type FlightReport, reportLine, uncounted } from './results';

const TUNING = {
  /** A stretch that costs less than this, s, is not worth a word. */
  worth: 0.5,
  /** On a course where the ship cannot be wrecked, the par is only beaten with so few hits. */
  safeHits: 1,
};

/** Medals go to a flight with every ring that beats one of the simulated pilots, the best first. */
const MEDALS = [
  ['legend', 'expert'],
  ['ace', 'gold'],
  ['pilot', 'silver'],
  ['cadet', 'bronze'],
] as const;

/** How far behind a ghost the ship was at a ring it took, in the order it took them. */
export interface Split {
  ring: number;
  name: string;
  seconds: number;
}

/** Both ways to say how fast the stream is, from its rapidity. */
const light = (w: number) => ({ share: Math.tanh(w), yearsPerYear: Math.sinh(w) });

/** Names the stretch between two rings where the ghost gained the most. */
export function tipOf(splits: readonly Split[]): string {
  let most = TUNING.worth;
  let tip = '';
  splits.forEach(({ ring, name, seconds }, i) => {
    const before = splits[i - 1];
    const lost = seconds - (before?.seconds ?? 0);
    if (lost < most || (before && before.name !== name)) return;
    most = lost;
    const where = before
      ? `between ring ${before.ring + 1} and ring ${ring + 1}`
      : `on the way to ring ${ring + 1}`;
    tip = `Look for time ${where}: the ghost of ${name} gained ${lost.toFixed(1)} s there.`;
  });
  return tip;
}

interface Ended {
  report: Readonly<FlightReport>;
  flight: Readonly<Pick<momentum.Flight, 'entryW' | 'w'>>;
  /** Every ghost there was before the flight ended, so that "your best" is the one before it. */
  rivals: readonly RivalLine[];
  race: Readonly<RaceResult>;
  splits: readonly Split[];
  canWatch(id: string): boolean;
}

/** The end of a flight as the result card wants it. */
export function resultData({ report, flight, rivals, race, splits, canWatch }: Ended): ResultData {
  const { gates, gatesOf, hits, isSafe, charge, asks } = report;
  const missed = gatesOf - gates;
  const outcome = report.outcome === 'flying' ? 'wrecked' : report.outcome;
  // In a system the time goes on to the next star, and so does the par, with the least charge that opens the gate.
  const isSystem = charge !== null;
  const seconds =
    isSystem && outcome === 'arrived'
      ? arrivalSeconds(report.seconds, charge, asks)
      : report.seconds;
  const par = isSystem ? arrivalSeconds(report.par, asks, asks) : report.par;
  const mine = { arrived: outcome === 'arrived', seconds, missed };
  const beats = (them: Readonly<RivalLine>): boolean =>
    mine.arrived &&
    ghosts.isBetter(mine, { arrived: true, seconds: them.seconds, missed: them.missed });
  const won =
    missed > 0 || uncounted(report)
      ? undefined
      : MEDALS.find(([id]) => rivals.some((them) => them.id === id && beats(them)));
  // Who beats the Legend is told by how much, even if another ghost flew along.
  const raced = rivals
    .filter(({ id, isOn }) => isOn || (id === 'legend' && won?.[0] === id))
    .sort((a, b) => b.seconds - a.seconds);
  // The best one that was beaten, or the one that was nearest to it.
  const against = raced.findLast(beats) ?? raced[0];
  return {
    outcome,
    seconds,
    rings: { taken: gates, of: gatesOf },
    system: !isSystem
      ? null
      : {
          charge: charge / asks,
          gate: report.seconds,
          splits: race.splits.map(({ name, seconds, gaps }) => ({
            name,
            seconds,
            gap: gaps.find((gap) => gap.name === against?.name)?.seconds ?? null,
          })),
        },
    hits,
    returns: report.returns,
    isSafe,
    // Where hits end no flight, a time only counts when it was flown and not ploughed through.
    par: { seconds: par, hits: isSafe ? TUNING.safeHits : null },
    medal: won ? { name: rivals.find(({ id }) => id === won[0])!.name, tone: won[1] } : null,
    best: race.before && { seconds: race.before.seconds, missed: race.before.missed },
    isBest: race.isBest,
    against: against?.id ?? null,
    rivals: raced.map((them) => ({
      id: them.id,
      name: them.name,
      color: them.color,
      seconds: them.seconds,
      missed: them.missed,
      gap: seconds - them.seconds,
      isBeaten: beats(them),
      canWatch: canWatch(them.id),
    })),
    start: light(flight.entryW),
    end: light(flight.w),
    tip: tipOf(splits),
    uncounted: uncounted(report),
    report: reportLine(report),
  };
}
