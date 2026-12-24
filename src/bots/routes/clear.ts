import {
  CLOCKS,
  type Clock,
  type Crew,
  type Effort,
  inBatches,
  type Job,
  routesOf,
  score,
  spareOf,
  type Tried,
} from './search';
import { FLAT } from './two-clocks';

const TUNING = {
  /** Of the climbs of a search so large a share for the roads that graze no star. */
  share: 0.4,
};

/** Roads that graze no star, as a hand would fly them. */
export interface Clear {
  /** The perfect pilot's routes, best first. */
  perfect: Record<Clock, Tried[]>;
  steady: Tried[];
}

const isClear = (t: Tried): boolean => spareOf(t) >= 0;
const byClock = (all: readonly Tried[]): Record<Clock, Tried[]> => ({
  finish: routesOf(all.filter(isClear), 'finish'),
  ship: routesOf(all.filter(isClear), 'ship'),
});

/**
 * Searches once more, from all that was found, for the best that either pilot does without grazing a star. `known.perfect`
 * comes from the depth ladder, which has looked for such roads on the ship's clock.
 */
export async function clearRoads(
  crew: Crew,
  effort: Effort,
  known: { perfect: readonly Tried[]; steady: readonly Tried[] },
): Promise<Clear> {
  const count = (of: number): number => Math.max(1, Math.ceil(of * TUNING.share));
  let seed = effort.seed;
  const climbs = (
    from: readonly Tried[],
    more: Pick<Job & { kind: 'climb' }, 'clock' | 'tries' | 'who'> & {
      isBound?: boolean;
      within?: number;
    },
  ): Job[] =>
    from.map(({ plan }) => ({
      kind: 'climb',
      plan,
      seed: seed++,
      isBound: false,
      above: 0,
      ...more,
    }));

  let perfect = [...known.perfect];
  for (const [starts, tries] of [
    [effort.climbs, effort.tries],
    [effort.finals, effort.finalTries],
    [effort.leaders, effort.finalTries],
  ] as const) {
    const from = byClock(perfect).finish.slice(0, count(starts));
    const jobs = climbs(from, { clock: 'finish', tries, who: 'perfect' });
    perfect = [...perfect, ...(await crew(jobs)).flat()];
  }
  const sharp = byClock(perfect);

  const slow = { tries: effort.steadyTries, who: 'steady' as const };
  // Their own ways, pushed out to where they graze nothing, and the perfect pilot's ways, also held to the best of these.
  const calm = (
    await crew(
      CLOCKS.flatMap((clock) => [
        ...climbs(routesOf(known.steady, clock).slice(0, count(effort.steadyClimbs)), {
          ...slow,
          clock,
        }),
        ...climbs(sharp[clock].slice(0, count(effort.steadyClimbs)), { ...slow, clock }),
        ...climbs(sharp[clock].slice(0, 1), { ...slow, clock, isBound: true }),
      ]),
    )
  ).flat();
  // And runs that are nearly the best on both clocks: one of these leaves nothing to choose.
  const young = byClock(calm).ship.slice(0, effort.steadyClimbs);
  const within = young[0] ? score('ship', young[0]) + FLAT : undefined;
  const hunted = (await crew(climbs(young, { ...slow, clock: 'finish', within }))).flat();
  const firm = await crew(
    inBatches(
      [...calm, ...hunted].map((t) => t.plan),
      (plans) => ({ kind: 'steady', plans, starts: 'all' }),
    ),
  );
  return { perfect: sharp, steady: [...known.steady, ...firm.flat()].filter(isClear) };
}
