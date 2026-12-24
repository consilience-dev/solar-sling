import { describe, expect, it } from 'vitest';
import { fetchAllMaps } from '@/pieces/test-kit';
import { ghosts } from '@/sim';
import { isFreeFlight } from './adapter';
import { buildCourse, chooseCourse, courseOf, ROW } from './courses';
import { GhostWatch } from './ghost-watch';
import { flyRow } from './row';

await fetchAllMaps();

const MODEL = { startFuel: 100 };

describe('the row of pickups', () => {
  it('is a course of its own, without rings, clock or rocks', () => {
    const leg = buildCourse(chooseCourse(ROW, 1.5));
    expect(leg.wisps).toHaveLength(5);
    expect(leg.rocks).toHaveLength(0);
    expect(isFreeFlight(leg)).toBe(true);
  });

  it.each(['stall', 'dodge'] as const)('can be watched being taken whole by a %s', async (move) => {
    const run = flyRow(move, 0.8, MODEL)!;
    expect(ghosts.isProven(run, (await courseOf(run))!)).toBe(true);
    const watch = GhostWatch.of(run, buildCourse(chooseCourse(ROW, 1)))!;
    for (let i = 0; i < 1200 && !watch.isOver; i++) {
      watch.frame(1 / 60);
      expect(watch.view?.isFree).toBe(true);
    }
    expect(watch.flight.outcome).toBe('arrived');
    expect(watch.flight.wisps).toBe(5);
    expect(watch.marks.some(({ word }) => word.startsWith(move.toUpperCase()))).toBe(true);
  });
});
