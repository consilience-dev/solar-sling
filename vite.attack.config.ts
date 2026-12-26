import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/** The attack on the home ship, live: a page of its own, built apart from the game into dist-attack/. */
export default defineConfig({
  root: fileURLToPath(new URL('./attack', import.meta.url)),
  base: './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    target: 'es2022',
    outDir: fileURLToPath(new URL('./dist-attack', import.meta.url)),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
  worker: { format: 'es' },
});
