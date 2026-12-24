import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/** A canyon on Mars to fly through: the flight page, opened at that map, built apart from the game into dist-canyon/. */
export default defineConfig({
  root: fileURLToPath(new URL('./canyon', import.meta.url)),
  base: './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    target: 'es2022',
    outDir: fileURLToPath(new URL('./dist-canyon', import.meta.url)),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
  worker: { format: 'es' },
});
