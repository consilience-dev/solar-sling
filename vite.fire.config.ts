import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/** A recorded explosion to judge by: a page of its own, built apart from the game into dist-fire/. */
export default defineConfig({
  root: fileURLToPath(new URL('./fire', import.meta.url)),
  base: './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    target: 'es2022',
    outDir: fileURLToPath(new URL('./dist-fire', import.meta.url)),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
  worker: { format: 'es' },
});
