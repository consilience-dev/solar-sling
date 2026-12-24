import type { TileSource, Wish } from '@/render/voyage';
import { ground, type voyage } from '@/sim';
import type { ToHelper } from './helper';

const TUNING = {
  /** Helpers in the background. Each keeps its own copy of the measured heights, so there are few. */
  helpers: 2,
  /** Pieces that a helper has at once: the one it builds and the next, so that it never waits for the page. */
  ahead: 2,
};

export interface Planetary {
  body: string;
  spec: ground.GroundSpec;
  paint: ground.PaintSpec;
  sun: readonly number[];
}
type Built = { body: string; key: string; tile: ground.TileData };

/** Unit direction from a body to its star. */
export function sunOf(body: voyage.Body): [number, number, number] {
  const [x, y, z] = body.at;
  const l = Math.sqrt(x * x + y * y + z * z) || 1;
  return [-x / l, -y / l, -z / l];
}

/** Builds the pieces in the page itself, as they are asked for. For checks, and for browsers without helpers. */
export class OwnTiles implements TileSource {
  busy = 0;
  private list: readonly Wish[] = [];
  private readonly grounds = new Map<string, Planetary & { ground: ground.Ground }>();

  constructor(
    planets: readonly Planetary[],
    /** Pieces that one frame may build. */
    readonly perFrame = 1,
  ) {
    for (const p of planets) this.grounds.set(p.body, { ...p, ground: new ground.Ground(p.spec) });
  }
  private left = 0;
  want(list: readonly Wish[]): void {
    this.list = [...list];
    this.left = this.perFrame;
  }
  take(): Built | null {
    const [first, ...others] = this.list;
    if (!first || this.left <= 0) return null;
    this.left--;
    this.list = others;
    const { body, key, id } = first;
    const planet = this.grounds.get(body)!;
    return { body, key, tile: ground.buildTile(planet.ground, planet.paint, id, planet.sun) };
  }
}

/** Pieces from helpers in the background. */
export class HelperTiles implements TileSource {
  private readonly helpers: { worker: Worker; has: number }[] = [];
  private readonly asked = new Set<string>();
  private readonly built: Built[] = [];
  private list: readonly Wish[] = [];

  constructor(planets: readonly Planetary[], onFail: () => void) {
    const count = Math.max(1, Math.min(TUNING.helpers, (navigator.hardwareConcurrency || 4) - 1));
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
      const { body, key, id } = wish;
      const name = `${body}/${key}`;
      if (this.asked.has(name) || this.built.some((b) => b.key === key && b.body === body))
        continue;
      this.asked.add(name);
      helper.has++;
      helper.worker.postMessage({ type: 'build', body, key, id } satisfies ToHelper);
    }
  }
}
