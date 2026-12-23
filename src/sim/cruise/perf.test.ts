import { expect, it } from 'vitest';
import { DEFAULT_BALANCE } from '@/contracts/balance';
import type { LegSpec } from '@/contracts/cruise';
import { copyInto, create, fxFork, step } from './index';

const TARGET = 300_000;
const TICKS = 50_000;
const ROUNDS = 24;

/** fxFork with its hazards and pickups repeated, shifted along z, up to 40 of each. */
const crowded: LegSpec = {
  ...fxFork,
  hazards: Array.from({ length: 40 }, (_, i) => {
    const hazard = fxFork.hazards[i % fxFork.hazards.length]!;
    return { ...hazard, z: hazard.z + 37 * Math.floor(i / fxFork.hazards.length) };
  }),
  pickups: Array.from({ length: 40 }, (_, i) => {
    const pickup = fxFork.pickups[i % fxFork.pickups.length]!;
    return { ...pickup, id: i, z: pickup.z + 37 * Math.floor(i / fxFork.pickups.length) };
  }),
};

it.each([
  ['fxFork', fxFork],
  ['40 hazards and 40 pickups', crowded],
])('runs at least 300,000 ticks/s: %s', (name, leg) => {
  const { ship, run } = DEFAULT_BALANCE;
  const launch = { bearing: 0, w: 1, targetNode: 2 };
  const start = create(leg, launch, ship, run.start, DEFAULT_BALANCE);
  const s = create(leg, launch, ship, run.start, DEFAULT_BALANCE);
  const input = { yaw: 0, pitch: 0, boost: false, dodge: false };
  // Best of many short rounds. On a shared CI machine a long round is always interrupted by other tests, and
  // then measures them too. A short one can run undisturbed.
  let best = Infinity;
  for (let round = 0; round < ROUNDS; round++) {
    const from = performance.now();
    for (let i = 0; i < TICKS; i++) {
      if (s.outcome !== null) copyInto(s, start);
      input.yaw = (i & 255) < 128 ? 0.3 : -0.3;
      input.dodge = (i & 255) === 0;
      step(s, input);
    }
    best = Math.min(best, performance.now() - from);
  }
  const rate = TICKS / (best / 1000);
  console.log(`cruise ${name}: ${(rate / 1e6).toFixed(2)} M ticks/s, target ${TARGET / 1e6}`);
  expect(rate).toBeGreaterThan(TARGET);
});
