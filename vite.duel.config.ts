import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig } from 'vite';
import descent from './vite.descent.config.ts';

/** The same flight as the WebGPU test page, in WebGL2, to compare the two. Built into dist-duel/. */
export default mergeConfig(
  descent,
  defineConfig({
    root: fileURLToPath(new URL('./duel', import.meta.url)),
    build: { outDir: fileURLToPath(new URL('./dist-duel', import.meta.url)) },
  }),
);
