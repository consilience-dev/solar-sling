/** Vite plugin for `--mode release`: what players get, without the tools that builders use. */
import { buildInfo, formatBuildInfo } from './build-info.mjs';

const HARNESS = /(?:^@\/|\/)render\/shots\/harness(?:\.ts)?$/;
const STUB = 'virtual-no-shots';

/** Shown by CSS alone while the title screen is up, so the interface needs to know nothing of it. */
const STYLE = `
      #build { position: fixed; right: max(12px, env(safe-area-inset-right)); bottom: max(8px, env(safe-area-inset-bottom)); display: none; color: #cfc6ea; opacity: 0.7; font: 12px/1 system-ui, sans-serif; pointer-events: none; }
      body:has(#ui .title) #build { display: block; }
    `;

export function releasePlugin() {
  return {
    name: 'solar-sling-release',
    enforce: 'pre',
    resolveId: (id) => (HARNESS.test(id) ? STUB : null),
    // A stray `?shot=` link opens the game instead of a blank page.
    load: (id) =>
      id === STUB
        ? 'export const runShot = async () => { location.replace(location.pathname); };'
        : null,
    transformIndexHtml: () => [
      { tag: 'style', children: STYLE, injectTo: 'head' },
      {
        tag: 'small',
        attrs: { id: 'build' },
        children: formatBuildInfo(buildInfo()),
        injectTo: 'body',
      },
    ],
  };
}
