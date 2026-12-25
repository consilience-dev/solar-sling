import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/** The test copy with every new look in it: the race, the crossing and the black holes behind one door, in dist-ships/. */
export default defineConfig({
  root: fileURLToPath(new URL('./ships', import.meta.url)),
  base: './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    target: 'es2022',
    outDir: fileURLToPath(new URL('./dist-ships', import.meta.url)),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
  worker: { format: 'es' },
});
