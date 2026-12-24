import type { GroundSpec, PaintSpec, TileData } from '@/sim/ground';
import type { ToHelper } from './helper';
import type { Wish } from './pieces';
import { SUN_PLANET } from './place';
import type { Relief } from './relief';

const TUNING = { helpers: 3, ahead: 2 };

export interface Stuff {
  stuff: Uint8Array<ArrayBuffer>;
  noise: Uint8Array<ArrayBuffer>;
}
type Back =
  | { key: string; tile: TileData }
  | Stuff
  | { reliefs: Relief[] }
  | { patch: Float32Array<ArrayBuffer> };

/** Pieces, materials and the height picture from the background. */
export class Helpers {
  private readonly tilers: { worker: Worker; has: number }[] = [];
  private readonly maker: Worker;
  private readonly asked = new Set<string>();
  private readonly built: { key: string; tile: TileData }[] = [];
  private list: readonly Wish[] = [];
  readonly stuff: Promise<Stuff>;
  readonly reliefs: Promise<Relief[]>;
  readonly patch: Promise<Float32Array<ArrayBuffer>>;

  constructor(spec: GroundSpec, paint: PaintSpec, fail: (words: string) => void) {
    const cores = navigator.hardwareConcurrency || 4;
    const start = () => {
      const worker = new Worker(new URL('./helper.ts', import.meta.url), { type: 'module' });
      worker.onerror = (e) => fail(e.message || 'a helper stopped');
      worker.postMessage({ type: 'ground', spec, paint, sun: SUN_PLANET } satisfies ToHelper);
      return worker;
    };
    for (let i = 0; i < Math.max(1, Math.min(TUNING.helpers, cores - 2)); i++) {
      const own = { worker: start(), has: 0 };
      own.worker.onmessage = ({ data }: MessageEvent<Back>) => {
        if (!('tile' in data)) return;
        own.has--;
        this.asked.delete(data.key);
        this.built.push(data);
        this.send();
      };
      this.tilers.push(own);
    }
    this.maker = start();
    const wait = <T>(pick: (data: Back) => T | undefined, ask: ToHelper) =>
      new Promise<T>((done) => {
        this.maker.addEventListener('message', ({ data }: MessageEvent<Back>) => {
          const found = pick(data);
          if (found) done(found);
        });
        this.maker.postMessage(ask);
      });
    this.reliefs = wait((d) => ('reliefs' in d ? d.reliefs : undefined), { type: 'relief' });
    this.stuff = wait((d) => ('stuff' in d ? d : undefined), { type: 'stuff' });
    this.patch = wait((d) => ('patch' in d ? d.patch : undefined), { type: 'patch' });
    this.patch.then(() => this.maker.terminate());
  }

  want(list: readonly Wish[]): void {
    this.list = list;
    this.send();
  }
  take(): { key: string; tile: TileData } | null {
    return this.built.shift() ?? null;
  }
  get busy(): number {
    return this.asked.size + this.built.length;
  }

  private send(): void {
    for (const { key, id } of this.list) {
      const helper = this.tilers.reduce((a, b) => (b.has < a.has ? b : a));
      if (helper.has >= TUNING.ahead) return;
      if (this.asked.has(key) || this.built.some((b) => b.key === key)) continue;
      this.asked.add(key);
      helper.has++;
      helper.worker.postMessage({ type: 'build', key, id } satisfies ToHelper);
    }
  }
}
