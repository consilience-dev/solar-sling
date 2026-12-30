import type { Built, Planetary, TileSource, Wish } from '@/render/voyage';
import type { ToHelper } from './helper';

const TUNING = {
  /** Helpers in the background. Each keeps its own copy of the measured heights, so there are few. */
  helpers: 2,
  /** With a world that is made up as one goes, and few maps to keep, there can be more. */
  most: 4,
  /** Pieces that a helper has at once: the one it builds and the next, so that it never waits for the page. */
  ahead: 2,
};

/** Pieces from helpers in the background. */
export class HelperTiles implements TileSource {
  private readonly helpers: { worker: Worker; has: number }[] = [];
  private readonly asked = new Set<string>();
  private readonly built: Built[] = [];
  private list: readonly Wish[] = [];

  constructor(planets: readonly Planetary[], onFail: () => void, isMany = false) {
    const count = Math.max(
      1,
      Math.min(isMany ? TUNING.most : TUNING.helpers, (navigator.hardwareConcurrency || 4) - 1),
    );
    for (let i = 0; i < count; i++) {
      const worker = new Worker(new URL('./helper.ts', import.meta.url), { type: 'module' });
      const helper = { worker, has: 0 };
      worker.onerror = onFail;
      worker.onmessage = ({ data }: MessageEvent<Built>) => {
        helper.has--;
        this.asked.delete(`${data.body}/${data.key}`);
        this.built.push(data);
        this.send();
      };
      for (const { body, spec, paint, sun } of planets)
        worker.postMessage({ type: 'ground', body, spec, paint, sun } satisfies ToHelper);
      this.helpers.push(helper);
    }
  }

  get busy(): number {
    return this.asked.size;
  }
  want(list: readonly Wish[]): void {
    this.list = list;
    this.send();
  }
  take(): Built | null {
    return this.built.shift() ?? null;
  }
  close(): void {
    for (const { worker } of this.helpers) worker.terminate();
  }

  private send(): void {
    for (const wish of this.list) {
      const helper = this.helpers.reduce((a, b) => (b.has < a.has ? b : a));
      if (helper.has >= TUNING.ahead) return;
      const { body, key, id, isGrove = false } = wish;
      const name = `${body}/${key}`;
      if (this.asked.has(name) || this.built.some((b) => b.key === key && b.body === body))
        continue;
      this.asked.add(name);
      helper.has++;
      helper.worker.postMessage({ type: 'build', body, key, id, isGrove } satisfies ToHelper);
    }
  }
}
