import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/** The page of all bodies, stars to black holes: a page of its own, built apart from the game into dist-bodies/. */
export default defineConfig({
  root: fileURLToPath(new URL('./bodies', import.meta.url)),
  base: './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    target: 'es2022',
    outDir: fileURLToPath(new URL('./dist-bodies', import.meta.url)),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
  worker: { format: 'es' },
});
