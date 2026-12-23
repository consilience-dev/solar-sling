import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/** The momentum flight prototype: a page of its own, built apart from the game into dist-proto/. */
export default defineConfig({
  root: fileURLToPath(new URL('./proto', import.meta.url)),
  base: './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    target: 'es2022',
    outDir: fileURLToPath(new URL('./dist-proto', import.meta.url)),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
  worker: { format: 'es' },
});
