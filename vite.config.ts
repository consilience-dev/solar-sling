import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { releasePlugin } from './tools/release-plugin.mjs';

/**
 * Two builds: `--mode release` is what players get. Any other mode also holds the shot harness
 * and is what `npm run shots` and `npm run e2e` drive.
 */
export default defineConfig(({ mode }) => ({
  base: './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  plugins: mode === 'release' ? [releasePlugin()] : [],
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
  worker: { format: 'es' },
}));
