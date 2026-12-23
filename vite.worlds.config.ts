import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/** The demo of a massive planet: a page of its own, built apart from the game into dist-worlds/. */
export default defineConfig({
  root: fileURLToPath(new URL('./worlds', import.meta.url)),
  base: './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    target: 'es2022',
    outDir: fileURLToPath(new URL('./dist-worlds', import.meta.url)),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
  worker: { format: 'es' },
});
