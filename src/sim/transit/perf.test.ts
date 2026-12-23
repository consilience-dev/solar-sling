import { expect, it } from 'vitest';
import { fxBusy } from './fixtures';
import { clone, copyInto } from './state';
import { step } from './step';
import { launch, masher } from './test-kit';

/** Target on the build container. The assertion allows 5x slower so that a busy CI machine passes. */
const TARGET = 300_000;
const SLACK = 5;
const TICKS = 60_000;

it('invariant 12: ticks per second with 12 bodies and a belt of 60 rocks', () => {
  expect(fxBusy.bodies).toHaveLength(12);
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
  const rate = TICKS / (best / 1000);
  console.log(`transit: ${Math.round(rate)} ticks/s, target ${TARGET}`);
  expect(rate).toBeGreaterThan(TARGET / SLACK);
});
