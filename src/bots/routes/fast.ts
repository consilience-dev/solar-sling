import type { Plan } from './pilot';
import type { Check } from './report';
import { bar, clockName, least, percent, type Run, type Runs, secs } from './runs';
import {
  CLOCKS,
  type Clock,
  type Crew,
  type Effort,
  inBatches,
  type Job,
  type Pace,
  paceOf,
  routesOf,
  type Tried,
} from './search';

/** FB4, Z24a: whether a pilot who flies past the star at full speed is nearly as well off as one who slows down for it. */
const TUNING = {
  /** Full speed, cu/s. */
  speed: 500,
  /** So little behind the pilot's own best is near enough. */
  behind: 0.03,
  /** A slow plan is tried at this speed round its stars, cu/s. */
  quickened: 560,
  /** Of the climbs of a search so large a share for each clock. */
  share: 0.4,
};

/** The first is held, as the planner ruled: it leaves out a ship that dives in fast and then brakes in the light. The second is only there to read. */
const PACES: readonly Pace[] = ['inLight', 'passing'];
const inWords: Record<Pace, string> = {
  passing: `that passes the last star at ${TUNING.speed} cu/s or more`,
  inLight: `that never falls below ${TUNING.speed} cu/s in the strong light`,
};

/** The same plan, but fast round every star. */
function quickened(plan: Plan): Plan {
  const [into, round, out] = plan.speeds;
  const fast = (speed: number): number => Math.max(speed, TUNING.quickened);
  const { second } = plan;
  return {
    ...plan,
    speeds: [fast(into), fast(round), out],
    second: second && { ...second, speed: fast(second.speed) },
  };
}

/** Searches once more, from all that was found, for the best that either pilot does at full speed, in either sense. */
export async function fastRoads(
  crew: Crew,
  effort: Effort,
  known: { perfect: readonly Tried[]; steady: readonly Tried[] },
): Promise<{ perfect: Tried[]; steady: Tried[] }> {
  const perfect: Tried[] = [];
  const steady: Tried[] = [];
  for (const pace of PACES) {
    const found = await atPace(pace, crew, effort, known);
    perfect.push(...found.perfect);
    steady.push(...found.steady);
  }
  return { perfect, steady };
}

async function atPace(
  pace: Pace,
  crew: Crew,
  effort: Effort,
  known: { perfect: readonly Tried[]; steady: readonly Tried[] },
): Promise<{ perfect: Tried[]; steady: Tried[] }> {
  const isFast = (t: Tried): boolean => paceOf(pace, t) >= TUNING.speed;
  const count = (of: number): number => Math.max(1, Math.ceil(of * TUNING.share));
  let seed = effort.seed;
  const climbs = (
    from: readonly Tried[],
    more: Pick<Job & { kind: 'climb' }, 'clock' | 'tries' | 'who'>,
  ): Job[] =>
    from.map(({ plan }) => ({
      kind: 'climb',
      plan,
      seed: seed++,
      isBound: false,
      fast: { pace, speed: TUNING.speed },
      ...more,
    }));
  const best = (all: readonly Tried[], clock: Clock, most: number): Tried[] =>
    routesOf(all, clock).slice(0, count(most));
  /** The best fast ones, and the best of all made faster. */
  const starts = (all: readonly Tried[], clock: Clock, most: number): Tried[] => [
    ...best(all.filter(isFast), clock, most),
    ...best(all, clock, most).map((t) => ({ ...t, plan: quickened(t.plan) })),
  ];

  let perfect = [...known.perfect];
  for (const [i, [most, tries]] of (
    [
      [effort.climbs, effort.tries],
      [effort.finals, effort.finalTries],
      [effort.leaders, effort.finalTries],
    ] as const
  ).entries()) {
    const jobs = CLOCKS.flatMap((clock) =>
      climbs(i === 0 ? starts(perfect, clock, most) : best(perfect.filter(isFast), clock, most), {
        clock,
        tries,
        who: 'perfect',
      }),
    );
    perfect = [...perfect, ...(await crew(jobs)).flat()];
  }
  const sharp = perfect.filter(isFast);

  const slow = { tries: effort.steadyTries, who: 'steady' as const };
  const calm = (
    await crew(
      CLOCKS.flatMap((clock) =>
        climbs(
          [
            ...starts(known.steady, clock, effort.steadyClimbs),
            ...best(sharp, clock, effort.steadyClimbs),
          ],
          { ...slow, clock },
        ),
      ),
    )
  ).flat();
  const firm = await crew(
    inBatches(
      calm.map((t) => t.plan),
      (plans) => ({ kind: 'steady', plans, starts: 'all' }),
    ),
  );
  return {
    perfect: CLOCKS.flatMap((clock) => routesOf(sharp, clock).slice(0, effort.climbs)),
    steady: [...known.steady, ...firm.flat()].filter(isFast),
  };
}

/** Z24a, judged on every run that was found, of one search or of several. */
export const fastChecks = (runs: Runs): Check[] =>
  PACES.flatMap((pace) =>
    (['perfect', 'steady'] as const).flatMap((who) =>
      CLOCKS.map((clock) => fastCheck(pace, who, clock, runs[who])),
    ),
  );

function fastCheck(pace: Pace, who: 'perfect' | 'steady', clock: Clock, all: Run[]): Check {
  const base = {
    id: 'Z24a',
    asks: `Is the ${who} pilot's best run ${inWords[pace]} within ${bar(TUNING.behind)} of their best of all, on the ${clockName[clock]}?`,
    isHeld: pace === 'inLight' && clock === 'ship',
  };
  if (all.length === 0) return { ...base, verdict: 'fail', says: 'no run arrives' };
  const told = (r: Run): string => `${secs(r[clock])} at ${r[pace].toFixed(0)} cu/s (${r.name})`;
  const best = least(all, clock);
  const fast = all.filter((r) => r[pace] >= TUNING.speed);
  if (fast.length === 0)
    return { ...base, verdict: 'fail', says: `no fast run arrives. The best takes ${told(best)}` };
  const quick = least(fast, clock);
  const behind = quick[clock] / best[clock] - 1;
  return {
    ...base,
    verdict: behind <= TUNING.behind ? 'pass' : 'fail',
    says: `${told(quick)}, ${percent(behind)} behind the best, ${told(best)}. It has ${quick.charge.toFixed(2)} at the gate after ${secs(quick.finish)}. ${fast.length} of ${all.length} runs are fast`,
  };
}
