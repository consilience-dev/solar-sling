/** Shared by the shot runner, the e2e test and doctor: build, serve, drive system Chrome. */
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

export const launch = () =>
  chromium.launch({
    executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome',
    args: [
      '--no-sandbox',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
    ],
  });

/** Builds with the shot harness included, into a folder of its own so it never replaces a release. */
export async function buildAndServe() {
  const outDir = 'out/site';
  await build({ root: ROOT, mode: 'harness', logLevel: 'warn', build: { outDir } });
  return serve(outDir);
}

/** Serves a finished build. */
export async function serve(outDir) {
  const server = await preview({
    root: ROOT,
    logLevel: 'warn',
    build: { outDir },
    preview: { host: '127.0.0.1', port: 4180, strictPort: false, open: false },
  });
  const url = server.resolvedUrls?.local[0];
  if (!url) throw new Error('preview server has no local URL');
  return { url, close: () => server.close() };
}

/** Collects everything that should fail a run: page errors, console errors, failed requests. */
export function watchErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(`page error: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console error: ${m.text()}`);
  });
  page.on('requestfailed', (r) => errors.push(`request failed: ${r.url()}`));
  return errors;
}
