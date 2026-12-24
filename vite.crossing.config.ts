import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/** A crossing between two stars: a page of its own, built apart from the game into dist-crossing/. */
export default defineConfig({
  root: fileURLToPath(new URL('./crossing', import.meta.url)),
  base: './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    target: 'es2022',
    outDir: fileURLToPath(new URL('./dist-crossing', import.meta.url)),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
  worker: { format: 'es' },
});
