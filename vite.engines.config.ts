import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/** The engines of the ship, to be compared without flying: a page of its own, built apart from the game into dist-engines/. */
export default defineConfig({
  root: fileURLToPath(new URL('./engines', import.meta.url)),
  base: './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    target: 'es2022',
    outDir: fileURLToPath(new URL('./dist-engines', import.meta.url)),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
  worker: { format: 'es' },
});
