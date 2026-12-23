import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'node',
      // Many tests fly the real sims for 2 to 3 s. On CI, where files share the CPU, that takes twice as long
      // or more, which the default of 5 s cuts off.
      testTimeout: 30_000,
      exclude: ['**/node_modules/**', 'tools/fixtures/**'],
      include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.ts', 'tools/**/*.test.ts'],
    },
  }),
);
