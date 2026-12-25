import type { BufferGeometry, IUniform, WebGLRenderer } from 'three';
import { BAKE_ORDER } from '../../core/bakeQueue';
import type { RenderContext } from '../../core/types';
import { bakeRocks, bakeStone, type RockPictures } from './bake';
import { levelsOf, net } from './nets';
import { type RockKind, type RockShape, rockShape } from './shape';

/** The rocks that a field is made of. Fields with the same ones share them, so they are painted once. */

export interface SetSpec {
  shapes: number;
  /** Texels along a face, and parts of the finest net along it. */
  size: number;
  fine: number;
  craters: number;
  kind: RockKind;
}

export interface StockSet {
  /** Shapes are numbered through all sets. */
  first: number;
  spec: SetSpec;
  forms: readonly RockShape[];
  /** From fine to coarse. The one that is ground is cut into squares and has none. */
  nets: readonly BufferGeometry[];
  /** The pictures, for every material that draws them. */
  uniforms: Record<
    'uCorners' | 'uNormals' | 'uTints' | 'uHighA' | 'uHighB' | 'uGrain' | 'uShare',
    IUniform
  >;
}

type Rest = () => Promise<unknown>;
const ALL = new WeakMap<WebGLRenderer, Map<string, RockStock>>();

export class RockStock {
  readonly sets: readonly StockSet[];
  private readonly pictures = new Map<StockSet, RockPictures>();
  private grain: ReturnType<typeof bakeStone> | null = null;
  private uses = 0;
  private making: Promise<void> | null = null;

  /** The stock of these sets, painted. Give it back with `release`. */
  static async of(ctx: RenderContext, specs: readonly SetSpec[], rest?: Rest): Promise<RockStock> {
    const { renderer } = ctx;
    const own = ALL.get(renderer) ?? new Map<string, RockStock>();
    ALL.set(renderer, own);
    const key = JSON.stringify(specs);
    const stock = own.get(key) ?? new RockStock(ctx, specs, () => own.delete(key));
    own.set(key, stock);
    stock.uses++;
    stock.making ??= stock.make(rest);
    await stock.making;
    return stock;
  }

  private constructor(
    private readonly ctx: RenderContext,
    specs: readonly SetSpec[],
    private readonly forget: () => void,
  ) {
    let first = 0;
    this.sets = specs.map((spec) => {
      const { shapes, craters, kind, fine } = spec;
      const start = first;
      first += shapes;
      const forms = Array.from({ length: shapes }, (_, i) =>
        rockShape(`stone-${start + i}`, craters, kind),
      );
      const levels = kind === 'ground' ? 0 : levelsOf(fine);
      const none = () => ({ value: null });
      return {
        ...{ first: start, spec, forms },
        nets: Array.from({ length: levels }, (_, l) => net(fine >> l)),
        uniforms: {
          ...{ uCorners: none(), uNormals: none(), uTints: none(), uHighA: none() },
          ...{ uHighB: none(), uGrain: none(), uShare: { value: 1 } },
        },
      };
    });
  }

  private async make(rest?: Rest): Promise<void> {
    const { ctx } = this;
    this.grain?.dispose();
    this.grain = bakeStone(ctx.renderer);
    for (const set of this.sets) {
      const { size, fine } = set.spec;
      const work = bakeRocks(ctx.renderer, ctx.glsl, { shapes: set.forms, size, fine });
      let made: RockPictures | null = null;
      const bake = ctx.bakes.add({
        ...{ name: 'rocks', order: BAKE_ORDER.near, ms: 2 },
        slice() {
          const step = work.next();
          if (step.done) made = step.value;
          return !step.done;
        },
      });
      while (!made) {
        bake.want();
        await rest?.();
      }
      const { corners, normals, tints, highA, highB, share } = made as RockPictures;
      const { uniforms: to } = set;
      const values = [corners, normals, tints, highA, highB, this.grain.texture, share];
      const into = [
        to.uCorners,
        to.uNormals,
        to.uTints,
        to.uHighA,
        to.uHighB,
        to.uGrain,
        to.uShare,
      ];
      into.forEach((uniform, i) => {
        uniform.value = values[i];
      });
      this.pictures.get(set)?.dispose();
      this.pictures.set(set, made);
    }
    // Everybody left while it was painted.
    if (this.uses === 0) this.dispose();
  }

  /** Paints all of it again, after the graphics card has lost it. */
  again(rest?: Rest): Promise<void> {
    const before = this.making;
    const now: Promise<void> = (async () => {
      await before;
      if (this.uses > 0) await this.make(rest);
    })();
    this.making = now;
    return now;
  }

  release(): void {
    if (--this.uses > 0) return;
    this.forget();
    // One that is being painted is thrown away at the end of that.
    if (this.pictures.size === this.sets.length) this.dispose();
  }

  private dispose(): void {
    this.grain?.dispose();
    for (const one of this.pictures.values()) one.dispose();
    for (const { nets } of this.sets) for (const one of nets) one.dispose();
    this.pictures.clear();
  }
}
