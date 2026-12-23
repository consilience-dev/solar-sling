import { expect, it } from 'vitest';
import type { GameEvent } from '@/contracts';
import { tally } from '@/ui/screens/ending';
import { RunTally } from './tally';

it('counts one run and starts the next from zero', () => {
  const run = new RunTally();
  run.events(
    [
      { type: 'ringPass', destination: 0, index: 0, clean: true },
      { type: 'ringPass', destination: 0, index: 1, clean: false },
      { type: 'flowEnd', seconds: 2.5 },
      { type: 'flowEnd', seconds: 1 },
      { type: 'demolish', hazard: 3 },
    ],
    1,
  );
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

it('takes back what the lesson undid, and nothing from the stage before', () => {
  const run = new RunTally();
  const hit: GameEvent = { type: 'demolish', hazard: 1 };
  run.startRun();
  run.events([hit], 9);
  run.startStage();
  run.events([hit], 1);
  run.events([hit], 2);
  run.events([hit], 3);
  run.rewind(1);
  run.publish();
  expect(tally.value?.demolished).toBe(2);
  run.events([hit], 2);
  run.rewind(0);
  run.publish();
  expect(tally.value?.demolished).toBe(1);
});
