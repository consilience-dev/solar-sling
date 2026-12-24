import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/** The WebGPU test, a page of its own beside the game. Built into dist-webgpu/. It shares the flight page's heights. */
export default defineConfig({
  root: fileURLToPath(new URL('./trials/webgpu', import.meta.url)),
  publicDir: fileURLToPath(new URL('./voyage/public', import.meta.url)),
  base: './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    target: 'es2022',
    outDir: fileURLToPath(new URL('./dist-webgpu', import.meta.url)),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
  worker: { format: 'es' },
});
