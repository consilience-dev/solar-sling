import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/** The practice page: one star, no goal, every move. Built apart from the game into dist-practice/. */
export default defineConfig({
  root: fileURLToPath(new URL('./practice', import.meta.url)),
  base: './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    target: 'es2022',
    outDir: fileURLToPath(new URL('./dist-practice', import.meta.url)),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
  worker: { format: 'es' },
});
