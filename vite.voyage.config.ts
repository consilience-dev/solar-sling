import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/** The flight from a planet's ground to another star: a page of its own, built apart from the game into dist-voyage/. */
export default defineConfig({
  root: fileURLToPath(new URL('./voyage', import.meta.url)),
  base: './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    target: 'es2022',
    outDir: fileURLToPath(new URL('./dist-voyage', import.meta.url)),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
  worker: { format: 'es' },
});
