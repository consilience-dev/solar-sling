import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/** A flight past a black hole near light speed: a page of its own, built apart from the game into dist-pass/. */
export default defineConfig({
  root: fileURLToPath(new URL('./pass', import.meta.url)),
  base: './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    target: 'es2022',
    outDir: fileURLToPath(new URL('./dist-pass', import.meta.url)),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
  worker: { format: 'es' },
});
