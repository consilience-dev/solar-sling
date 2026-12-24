import { expect, it } from 'vitest';
import { DEFAULT_BALANCE } from '@/contracts/balance';
import { runConfig } from './fixtures';
import { generateMap } from './index';

it('generates 1,000 maps in under a second', () => {
  const start = performance.now();
  for (let seed = 0; seed < 1000; seed++) generateMap(runConfig(seed), DEFAULT_BALANCE);
  expect(performance.now() - start).toBeLessThan(1000);
});
