import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/** The new look in motion, with a test of its speed: a page of its own, built apart from the game into dist-looks/. */
export default defineConfig({
  root: fileURLToPath(new URL('./looks', import.meta.url)),
  base: './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    target: 'es2022',
    outDir: fileURLToPath(new URL('./dist-looks', import.meta.url)),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
  worker: { format: 'es' },
});
