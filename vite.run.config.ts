import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/** The first run, a system and a crossing in one flight: a page of its own, built apart from the game into dist-run/. */
export default defineConfig({
  root: fileURLToPath(new URL('./run', import.meta.url)),
  base: './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    target: 'es2022',
    outDir: fileURLToPath(new URL('./dist-run', import.meta.url)),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
  worker: { format: 'es' },
});
