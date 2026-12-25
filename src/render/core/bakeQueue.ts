import { type Object3D, OrthographicCamera, type WebGLRenderer, WebGLRenderTarget } from 'three';
import { GpuTimer } from './gpuTimer';

/** What is baked first. Within one step, what is on screen comes first, and then what was asked for first. */
export const BAKE_ORDER = {
  /** A small quick version of something that is on screen with nothing in its place. */
  preview: 0,
  /** The star, planet or black hole that the leg leads to. */
  goal: 1,
  /** The sky round the ship. */
  sky: 2,
  /** Rocks and other things on the way. */
  near: 3,
  /** What is seen only later or looks nearly right without: the sky ahead, galaxies in full size. */
  later: 4,
} as const;

const TUNING = {
  /** GPU time a frame that bakes may take when there is room, and when there is none, ms. */
  budget: { most: 4, least: 1 },
  /** A frame with its bakes should stay below this, so that a slow slice does not make it late, ms. */
  frame: 14,
  /** However slow a slice is, the next one comes after so many frames. */
  mostWait: 6,
  /** Weight of a new measurement of a slice. */
  blend: 0.3,
  /** Calls of `run` for which something counts as on screen after `want`. */
  wanted: 2,
  /** A thing may be wanted so often in a frame, when it is updated and when it is prepared. */
  wants: 2,
  /** Calls of `run` to wait for shaders that are still compiling. After that the bake begins anyway. */
  patience: 600,
};

export interface BakeOptions {
  /** Things with the same name cost about the same for each slice. What is measured for one counts for the next. */
  name: string;
  /** From `BAKE_ORDER`. */
  order: number;
  /** A guess at the GPU time of one slice on a laptop, ms. It counts until a slice was measured, and where nothing can be. */
  ms: number;
  /** Draws one slice. True while there is more to do. Render target, `autoClear` and scissor are put back afterwards. */
  slice(): boolean;
  /**
   * The meshes that the slices draw. Their shaders are compiled in the background first, while other things bake.
   * Without them the first slice compiles them, and the frame waits for that.
   */
  meshes?: readonly Object3D[];
  /** Bake only in frames that asked for it with `want`. For things that may never be seen. */
  isLazy?: boolean;
}

export interface Bake {
  readonly isDone: boolean;
  /**
   * Call it every frame in which the thing is on screen or soon will be. It then goes before others of its order.
   * In a loop that draws no frames, every further call bakes one slice, so that the loop ends.
   */
  want(): void;
  /** Bakes all of it now, for shots and loading screens. */
  finish(): void;
  /** Bakes again from the start, because something changed or the GPU context was lost. Reset your own counters first. */
  again(): void;
  /** Forget it. Call it in `dispose`. */
  cancel(): void;
}

interface Entry extends BakeOptions {
  isDone: boolean;
  /** Count of `run` when it was last wanted. */
  wantedAt: number;
  /** How often it was wanted since then. */
  wants: number;
  waited: number;
  compiling: { isReady(): boolean }[] | null;
}

/**
 * Everything that is painted into a texture over many frames takes turns here, so that together they stay within a few
 * milliseconds a frame. `ctx.bakes` is the one of the game. The renderer runs it before each frame.
 */
export class BakeQueue {
  private readonly entries: Entry[] = [];
  private readonly cost = new Map<string, number>();
  /** Time saved up for slices, ms. One that costs more than a frame's budget waits until enough is there. */
  private credit = 0;
  private sinceSlice = 0;
  private runs = 1;
  private timer: GpuTimer | null = null;
  private readonly camera = new OrthographicCamera();
  private linear: WebGLRenderTarget | null = null;

  constructor(private readonly renderer: WebGLRenderer) {}

  /** Nothing is left to bake but what waits to be wanted. For loading screens. */
  get isIdle(): boolean {
    return !this.entries.some((e) => !e.isLazy || this.isWanted(e));
  }

  /** Measures slices on the GPU from now on, where the browser can. Again after a lost context. */
  measure(): void {
    this.timer = new GpuTimer(this.renderer.getContext() as WebGL2RenderingContext);
  }

  add(options: BakeOptions): Bake {
    const entry: Entry = {
      ...options,
      isDone: false,
      wantedAt: Number.NEGATIVE_INFINITY,
      wants: 0,
      waited: 0,
      compiling: null,
    };
    this.entries.push(entry);
    return {
      get isDone() {
        return entry.isDone;
      },
      want: () => {
        entry.wants = entry.wantedAt === this.runs ? entry.wants + 1 : 1;
        entry.wantedAt = this.runs;
        // Asked again and again with no frame in between: somebody is waiting for it in a loop.
        if (entry.wants > TUNING.wants && !entry.isDone) this.aside(() => this.step(entry));
      },
      finish: () => {
        this.aside(() => {
          while (!entry.isDone) this.step(entry);
        });
      },
      again: () => {
        entry.isDone = false;
        if (!this.entries.includes(entry)) this.entries.push(entry);
      },
      cancel: () => this.drop(entry),
    };
  }

  /** Bakes for one frame. `frameMs` is the GPU time of the frame without its bakes, if it is known. */
  run(frameMs: number | null = null): void {
    const { budget, frame, mostWait } = TUNING;
    this.runs++;
    if (this.entries.length === 0) return;
    const room = frameMs === null ? budget.most : frame - frameMs;
    const share = Math.min(budget.most, Math.max(budget.least, room));
    this.sinceSlice++;
    this.aside(() => {
      let entry = this.next();
      if (!entry) return;
      // Only as much is saved up as the next slice needs, so that cheap ones never come in a pile.
      this.credit = Math.min(this.credit + share, Math.max(share, this.costOf(entry)));
      let { timer } = this;
      for (; entry; entry = this.next()) {
        const { name } = entry;
        const cost = this.costOf(entry);
        if (cost > this.credit && this.sinceSlice < mostWait) return;
        const start = performance.now();
        timer?.begin((ms) => this.learn(name, ms));
        this.step(entry);
        timer?.end();
        const own = this.timer ? performance.now() - start : 0;
        // One measurement a frame: each makes the graphics card finish what it is at.
        timer = null;
        this.credit = Math.max(0, this.credit - Math.max(cost, own));
        this.sinceSlice = 0;
      }
    });
  }

  /** Bakes everything that is wanted now. */
  finishAll(): void {
    this.aside(() => {
      for (let e = this.next(false); e; e = this.next(false)) this.step(e);
    });
  }

  dispose(): void {
    this.entries.length = 0;
    this.timer?.dispose();
    this.linear?.dispose();
  }

  private costOf({ name, ms }: Entry): number {
    return this.cost.get(name) ?? ms;
  }

  private learn(name: string, ms: number): void {
    const last = this.cost.get(name);
    this.cost.set(name, last === undefined ? ms : last + TUNING.blend * (ms - last));
  }

  private isWanted(entry: Entry): boolean {
    return this.runs - entry.wantedAt <= TUNING.wanted;
  }

  private next(canWait = true): Entry | null {
    let best: Entry | null = null;
    for (const entry of this.entries) {
      const wanted = this.isWanted(entry);
      if (entry.isLazy && !wanted) continue;
      const isBetter =
        !best ||
        entry.order < best.order ||
        (entry.order === best.order && wanted && !this.isWanted(best));
      if (isBetter && !(canWait && this.isCompiling(entry))) best = entry;
    }
    return best;
  }

  private step(entry: Entry): void {
    this.renderer.autoClear = false;
    if (entry.slice()) return;
    entry.isDone = true;
    this.drop(entry);
  }

  private drop(entry: Entry): void {
    const i = this.entries.indexOf(entry);
    if (i >= 0) this.entries.splice(i, 1);
  }

  private isCompiling(entry: Entry): boolean {
    if (!entry.meshes) return false;
    entry.compiling ??= this.compile(entry.meshes);
    if (entry.compiling.every((p) => p.isReady())) return false;
    // `next` can ask more than once a frame, so this is a limit and not a count of frames.
    return ++entry.waited < TUNING.patience;
  }

  private compile(meshes: readonly Object3D[]): { isReady(): boolean }[] {
    const { renderer, camera } = this;
    const programs: { isReady(): boolean }[] = [];
    // A shader for the canvas is another one than that for a texture.
    this.linear ??= new WebGLRenderTarget(1, 1, { depthBuffer: false });
    renderer.setRenderTarget(this.linear);
    for (const mesh of meshes) {
      renderer.compile(mesh, camera);
      const { material } = mesh as { material?: object };
      const { currentProgram } = renderer.properties.get(material) as {
        currentProgram?: { isReady(): boolean };
      };
      if (currentProgram) programs.push(currentProgram);
    }
    return programs;
  }

  /** Runs `job` and puts back what the frame depends on. */
  private aside(job: () => void): void {
    const { renderer } = this;
    const target = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace();
    const { autoClear } = renderer;
    try {
      job();
    } finally {
      renderer.autoClear = autoClear;
      renderer.setRenderTarget(target, face);
    }
  }
}
