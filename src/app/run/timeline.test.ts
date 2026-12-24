import { describe, expect, it } from 'vitest';
import { crossing, starRun } from '@/sim';
import { FIRST_RUN } from './session';
import { timelineOf } from './timeline';

const FRAME = 1 / 60;

/** Flies a plan with a system that takes `seconds` and gives `charge`, for each of its systems. */
function fly(plan: starRun.RunPlan, ...systems: Array<[seconds: number, charge: number]>) {
  const run = starRun.createRun(plan);
  while (!starRun.isOver(run)) {
    if (starRun.awaitedSystem(run) && starRun.sectionOf(run)?.type === 'system') {
      const [seconds, charge] = systems.shift()!;
      starRun.enterSystem(run, { seconds, charge, outcome: 'arrived' });
    }
    starRun.stepRun(run, FRAME);
  }
  return run;
}
const sum = (list: ReadonlyArray<{ seconds: number }>) => list.reduce((s, x) => s + x.seconds, 0);

describe('the timeline of a run', () => {
  const hasty = fly(FIRST_RUN, [13.8, 1]);
  const patient = fly(FIRST_RUN, [17.2, 4]);

  it('adds up to both clocks of the run', () => {
    const { parts, against } = timelineOf(patient, null);
    expect(against).toBeNull();
    expect(parts.map(({ name, note }) => [name, note])).toEqual([
      ['The Lighthouse', 'left with charge 4.0'],
      ['4.2 light-years', `top level ${patient.results[1]!.topLevel!.toFixed(1)}`],
    ]);
    expect(sum(parts.flatMap((p) => p.stretches))).toBeCloseTo(starRun.shipClock(patient), 9);
    const { years, seconds } = starRun.galaxyClock(patient);
    expect(sum(parts.map((p) => p.finish))).toBeCloseTo(seconds, 9);
    expect(parts[1]!.finish.years).toBe(years);
  });

  it('compares each part with the run before, on each clock', () => {
    const { parts, against } = timelineOf(patient, {
      ...{ name: 'Last time', isOwn: true, results: hasty.results },
    });
    const [system, over] = parts;
    expect(system!.difference!.ship).toBeCloseTo(3.4, 9);
    expect(system!.difference!.finish).toBeCloseTo(3.4, 9);
    const gain = crossing.secondsAboard(4.2, 4) - crossing.secondsAboard(4.2, 1);
    expect(gain).toBeLessThan(-1);
    expect(over!.difference!.ship).toBeCloseTo(gain, 9);
    expect(Math.abs(over!.difference!.finish)).toBeLessThan(0.05);
    expect(sum(against!.stretches)).toBeCloseTo(starRun.shipClock(hasty), 9);
  });

  it('tells what twice the charge does, until the drive burns all the way', () => {
    const twice = crossing.secondsAboard(4.2, 2).toFixed(1);
    expect(timelineOf(hasty, null).tip).toBe(
      `With twice the charge, the 4.2 light-years take ${twice} s.`,
    );
    expect(timelineOf(fly(FIRST_RUN, [40, 1000]), null).tip).toBe('');
  });

  it('gives the tip for the crossing where it helps most', () => {
    const far = { type: 'crossing', lightYears: 9000, to: 'Far' } as const;
    const plan = { ...FIRST_RUN, sections: [...FIRST_RUN.sections, FIRST_RUN.sections[0]!, far] };
    const { parts, tip } = timelineOf(fly(plan, [14, 8], [14, 1]), null);
    expect(tip).toContain('the 9,000 light-years');
    expect(parts.map(({ where }) => where)).toEqual([
      'at the Lighthouse',
      'on the 4.2 light-years',
      'at the Lighthouse',
      'on the 9,000 light-years',
    ]);
  });

  it('says that practice is not kept', () => {
    expect(timelineOf(hasty, null).uncounted).toBe('');
    expect(timelineOf({ ...hasty, isPractice: true }, null).uncounted).toContain('Practice');
  });

  it('waits for the end of the run', () => {
    expect(() => timelineOf(starRun.createRun(FIRST_RUN), null)).toThrow();
  });
});
