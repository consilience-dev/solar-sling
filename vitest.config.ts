import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

const SKIPPED = ['**/node_modules/**', 'tools/fixtures/**'];
const SPEED = 'src/**/perf.test.ts';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'node',
      // Many tests fly the real sims for 2 to 3 s. On CI, where files share the CPU, that takes twice as long
      // or more, which the default of 5 s cuts off.
      testTimeout: 30_000,
      projects: [
        {
          extends: true,
          test: {
            name: 'all',
            include: [
              'src/**/*.test.{ts,tsx}',
              'tests/**/*.test.ts',
              'tools/**/*.test.ts',
              'trials/**/*.test.ts',
            ],
            exclude: [...SKIPPED, SPEED],
          },
        },
        {
          // These hold a stopwatch, so they run after the others and one at a time.
          extends: true,
          test: {
            name: 'speed',
            include: [SPEED],
            exclude: SKIPPED,
            fileParallelism: false,
            sequence: { groupOrder: 1 },
          },
        },
      ],
    },
  }),
);
