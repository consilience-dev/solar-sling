import { expect, it } from 'vitest';
import { tally } from '@/ui/screens/ending';
import { RunTally } from './tally';

it('counts one run and starts the next from zero', () => {
  const run = new RunTally();
  run.events([
    { type: 'ringPass', destination: 0, index: 0, clean: true },
    { type: 'ringPass', destination: 0, index: 1, clean: false },
    { type: 'flowEnd', seconds: 2.5 },
    { type: 'flowEnd', seconds: 1 },
    { type: 'demolish', hazard: 3 },
  ]);
  run.publish();
  expect(tally.value).toEqual({
    perfects: 0,
    pickups: 0,
    cleanRings: 1,
    demolished: 1,
    flowSeconds: 3.5,
  });
  run.startRun();
  expect(tally.value).toBeNull();
  run.publish();
  expect(tally.value?.flowSeconds).toBe(0);
});
