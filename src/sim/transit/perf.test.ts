import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';
import { fxBusy } from './fixtures';

/** Target on the build container. The assertion allows 5x slower so that a busy CI machine passes. */
const TARGET = 300_000;
const SLACK = 5;

/**
 * Runs in plain Node through tsx, as the bots' command-line tools do. Vitest wraps every imported
 * function in a getter, which makes this code about three times slower than it is in the game.
 */
const BENCHMARK = `
  import { fxBusy } from './src/sim/transit/fixtures.ts';
  import { clone, copyInto } from './src/sim/transit/state.ts';
  import { step } from './src/sim/transit/step.ts';
  import { launch, masher } from './src/sim/transit/test-kit.ts';
  const TICKS = 200_000;
  const s = launch(fxBusy, 0);
  const start = clone(s);
  let best = Infinity;
  for (let round = 0; round < 5; round++) {
    const act = masher(round);
    const t0 = performance.now();
    for (let i = 0; i < TICKS; i++) {
      if (s.outcome !== null) copyInto(s, start);
      step(s, act());
    }
    best = Math.min(best, performance.now() - t0);
  }
  console.log(Math.round(TICKS / (best / 1000)));
`;

it('invariant 12: ticks per second with 12 bodies and a belt of 60 rocks', () => {
  expect(fxBusy.bodies).toHaveLength(12);
  expect(fxBusy.hazards.map((h) => h.kind === 'belt' && h.rocks.length)).toEqual([60]);
  const args = ['--import', 'tsx', '--input-type=module', '--eval', BENCHMARK];
  const rate = Number(execFileSync(process.execPath, args, { encoding: 'utf8' }));
  console.log(`transit: ${rate} ticks/s, target ${TARGET}`);
  expect(rate).toBeGreaterThan(TARGET / SLACK);
}, 60_000);
