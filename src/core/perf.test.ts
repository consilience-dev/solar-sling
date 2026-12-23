import { expect, it } from 'vitest';
import { sin } from './dmath';
import { addVel, subVel } from './lorentz';
import { v2 } from './vec';

/** Targets on the build container. The assertion allows 5x slower so that a busy CI machine passes. */
const TARGETS = { sin: 20e6, 'addVel + subVel': 5e6 };
const SLACK = 5;
const CALLS = 2_000_000;

/** Best of a few rounds, so that JIT warm-up and scheduling noise do not count. */
function callsPerSecond(run: () => number): number {
  let best = Infinity;
  for (let round = 0; round < 4; round++) {
    const start = performance.now();
    const sink = run();
    best = Math.min(best, performance.now() - start);
    expect(sink).not.toBeNaN();
  }
  return CALLS / (best / 1000);
}

it('core maths speed', () => {
  const rates = {
    sin: callsPerSecond(() => {
      let sum = 0;
      for (let i = 0; i < CALLS; i++) sum += sin(i * 0.001);
      return sum;
    }),
    'addVel + subVel': callsPerSecond(() => {
      const u = v2(0.3, 0.4);
      const v = v2(0.9, -0.2);
      for (let i = 0; i < CALLS; i++) {
        u.x = (i & 255) / 512;
        addVel(u, v, v);
        subVel(u, v, v);
      }
      return v.x;
    }),
  };
  for (const name of Object.keys(TARGETS) as Array<keyof typeof TARGETS>) {
    console.log(`${name}: ${(rates[name] / 1e6).toFixed(1)} M/s, target ${TARGETS[name] / 1e6}`);
    expect(rates[name]).toBeGreaterThan(TARGETS[name] / SLACK);
  }
});
