let overlay: HTMLPreElement | null = null;
const seen = new Set<string>();

/** Logs an error once, however many frames repeat it. In dev builds it is also shown on the page. */
export function reportError(error: unknown): void {
  const text = error instanceof Error ? (error.stack ?? error.message) : String(error);
  if (seen.has(text)) return;
  seen.add(text);
  console.error(text);
  if (!import.meta.env.DEV) return;
  if (!overlay) {
    overlay = document.createElement('pre');
    overlay.style.cssText =
      'position:fixed;left:0;right:0;bottom:0;max-height:40%;overflow:auto;margin:0;padding:12px;' +
      'background:#300a;color:#fbb;font:12px monospace;z-index:10;white-space:pre-wrap';
    document.body.append(overlay);
  }
  overlay.textContent += `${text}\n`;
}

/** Catches what nothing else caught. */
export function watchErrors(): void {
  if (!import.meta.env.DEV) return;
  window.addEventListener('error', (e) => reportError(e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason));
}
