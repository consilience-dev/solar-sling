import type { RenderStats } from '@/contracts';

const TUNING = {
  /** On a Mac laptop F3 belongs to the system, so there is a second key: the one left of the 1. */
  keys: ['F3', 'Backquote'],
  /** Seconds between updates, so the numbers can be read. */
  every: 0.5,
};

/** Frame times on screen, switched with F3 or the key left of the 1. Players use it to tell us how the game runs for them. */
export function createFrameMeter(stats: () => RenderStats | null): {
  /** `dt` is the true time since the last frame, s. `note` is shown on a second line. */
  frame(dt: number, pace: number, note: string): void;
} {
  const element = document.createElement('output');
  element.style.cssText =
    'position:fixed;left:50%;bottom:4px;transform:translateX(-50%);padding:4px 10px;z-index:20;' +
    'white-space:pre;text-align:center;background:#000b;color:#fff;font:14px monospace;pointer-events:none';
  element.hidden = true;
  document.body.append(element);
  window.addEventListener('keydown', (e) => {
    if (!TUNING.keys.includes(e.code) || e.repeat) return;
    e.preventDefault();
    element.hidden = !element.hidden;
  });
  let elapsed = 0;
  let frames = 0;
  let worst = 0;
  return {
    frame(dt, pace, note) {
      elapsed += dt;
      frames++;
      worst = Math.max(worst, dt);
      if (elapsed < TUNING.every) return;
      if (!element.hidden) {
        const s = stats();
        const gpu = s && (s.gpuMs === null ? 'gpu ?' : `gpu ${s.gpuMs.toFixed(1)} ms`);
        const detail = s
          ? ` | cpu ${s.cpuMs.toFixed(1)} ms | ${gpu} | resolution ${Math.round(s.resolutionScale * 100)}%`
          : '';
        element.textContent = `${Math.round(frames / elapsed)} fps | worst ${Math.round(worst * 1000)} ms${detail} | pace ${pace.toFixed(2)}${note && `\nswitch ${note}`}`;
      }
      elapsed = 0;
      frames = 0;
      worst = 0;
    },
  };
}
