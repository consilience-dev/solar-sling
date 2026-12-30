import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/** The flight from orbit down to the ground: a page of its own, built apart from the game into dist-descent/. */
export default defineConfig({
  root: fileURLToPath(new URL('./descent', import.meta.url)),
  base: './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    target: 'es2022',
    outDir: fileURLToPath(new URL('./dist-descent', import.meta.url)),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
  worker: { format: 'es' },
});
