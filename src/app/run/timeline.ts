import { mapOf } from '@/pieces';
import { crossing, starRun } from '@/sim';
import type { RunPart, RunTimeline, Stretch } from '@/ui/race/timeline';

type Results = readonly starRun.SectionResult[];

/** A crossing is planned again from the charge that the ship set out with, which gives the same one. */
function stretchesOf(run: starRun.StarRun, result: starRun.SectionResult, i: number): Stretch[] {
  const section = run.plan.sections[i]!;
  if (section.type === 'system') return [{ doing: 'fly', seconds: result.seconds }];
  const { burn, coast } = crossing.planCrossing(section.lightYears, result.charge, run.drive);
  return [
    { doing: 'burn', seconds: burn },
    { doing: 'coast', seconds: coast },
    { doing: 'brake', seconds: burn },
  ];
}

function partOf(run: starRun.StarRun, before: Results | null, i: number): RunPart {
  const section = run.plan.sections[i]!;
  const result = run.results[i]!;
  const other = before?.[i];
  const shared = {
    stretches: stretchesOf(run, result, i),
    finish: result.galaxy,
    difference: other
      ? {
          ship: result.seconds - other.seconds,
          // The years are those of the distance, the same for every pilot.
          finish: result.galaxy.seconds - other.galaxy.seconds,
        }
      : null,
  };
  if (section.type === 'system') {
    const name = mapOf(section.map)?.name ?? section.map;
    const where = `at ${name.replace(/^The /, 'the ')}`;
    return { name, where, note: `left with charge ${result.charge.toFixed(1)}`, ...shared };
  }
  const isOnly = run.plan.sections.filter(({ type }) => type === 'crossing').length === 1;
  const name = `${section.lightYears.toLocaleString('en-US')} light-years`;
  const where = isOnly ? 'on the crossing' : `on the ${name}`;
  return { name, where, note: `top level ${result.topLevel!.toFixed(1)}`, ...shared };
}

/** The crossing that twice the charge would have shortened most, or nothing after full burns. */
function tipOf({ plan, results, drive }: starRun.StarRun): string {
  let most = 0;
  let tip = '';
  for (const [i, section] of plan.sections.entries()) {
    if (section.type !== 'crossing') continue;
    const { seconds, charge } = results[i]!;
    const withTwice = crossing.secondsAboard(section.lightYears, 2 * charge, drive);
    if (seconds - withTwice <= most) continue;
    most = seconds - withTwice;
    const name = section.lightYears.toLocaleString('en-US');
    tip = `With twice the charge, the ${name} light-years take ${withTwice.toFixed(1)} s.`;
  }
  return tip;
}

/** Another run of the same plan, to compare with: an earlier one of the pilot's, or somebody else's. */
export interface OtherRun {
  name: string;
  isOwn: boolean;
  results: Results;
}

/** The timeline of a run that is over, against another one. */
export function timelineOf(run: starRun.StarRun, other: OtherRun | null): RunTimeline {
  if (!starRun.isOver(run)) throw new Error('The run is not over');
  return {
    parts: run.results.map((_, i) => partOf(run, other?.results ?? null, i)),
    against: other && {
      name: other.name,
      isOwn: other.isOwn,
      stretches: other.results.flatMap((result, i) => stretchesOf(run, result, i)),
    },
    tip: tipOf(run),
    uncounted: run.isPractice ? 'Practice: you flew a part again, so this run is not kept.' : '',
  };
}
