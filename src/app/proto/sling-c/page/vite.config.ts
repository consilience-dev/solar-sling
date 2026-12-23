import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** The prototype is a page of its own: `npm run proto:sling-c` builds it to dist-proto/sling-c. */
export default defineConfig({
  root: at('.'),
  base: './',
  resolve: { alias: { '@': at('../../../../') } },
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: {
    target: 'es2022',
    outDir: at('../../../../../dist-proto/sling-c'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
});
