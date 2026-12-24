import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/** A yard to fly in near light speed: a page of its own, built apart from the game into dist-light/. */
export default defineConfig({
  root: fileURLToPath(new URL('./light', import.meta.url)),
  base: './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    target: 'es2022',
    outDir: fileURLToPath(new URL('./dist-light', import.meta.url)),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
  worker: { format: 'es' },
});
