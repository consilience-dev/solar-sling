import { fileURLToPath } from 'node:url';
import { defineConfig, type UserConfig } from 'vite';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const resolve = { alias: { '@': at('./src') } };

/**
 * The film, live, built apart from the game into dist-film/. With `--mode outside` it builds the engine of the shots
 * from outside the ships instead, a module with its own three.js. tools/film-build.mjs puts the parts together.
 */
export default defineConfig(
  ({ mode }): UserConfig =>
    mode === 'outside'
      ? {
          resolve,
          publicDir: false,
          build: {
            ...{ target: 'es2022', outDir: at('./dist-film/engines/outside'), emptyOutDir: true },
            lib: {
              entry: at('./src/app/attack/engine.ts'),
              formats: ['es'],
              fileName: () => 'engine.js',
            },
            chunkSizeWarningLimit: 2000,
          },
        }
      : {
          root: at('./film'),
          ...{ base: './', resolve },
          build: { target: 'es2022', outDir: at('./dist-film'), emptyOutDir: true },
        },
);
