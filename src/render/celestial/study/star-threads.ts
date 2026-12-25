import {
  GLSL3,
  type IUniform,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  type OrthographicCamera,
  PlaneGeometry,
  ShaderMaterial,
  type Texture,
  WebGLCubeRenderTarget,
} from 'three';
import { BAKE_ORDER, type Bake } from '../../core/bakeQueue';
import type { RenderContext } from '../../core/types';
import { withNoise } from './places/sheet';
import silkFrag from './star-silk.frag.glsl?raw';

/**
 * The threads of all stars, painted once on the six sides of a cube. Each coarser level of the texture is painted for
 * itself with a grain twice as coarse, so that a star far away has threads too, and not the grey mean of them.
 */
const TUNING = {
  /** Pixels along a side: on a strong machine, and on a weak one. */
  size: { fine: 1536, plain: 768 },
  /** Cells of the grain in a radius on the finest level of the first size, and never fewer than the second. */
  grains: [330, 34],
  /** Steps to each side along a thread, and how long each is, in cells of the grain. */
  reach: 40,
  stride: 0.24,
  /** Threads that a pixel is the mean of. */
  samples: 4,
  /** What is painted, for each unit of the sum. A long smear is faint. */
  gain: '1.8',
  /** The finest level is painted in so many strips a side, since it is most of the work, and each other in a quarter. */
  strips: 48,
  /** A side no larger than this is there from the start. */
  first: 192,
  cost: 5,
  /** Finer levels come in over so long, s each. */
  blend: 0.5,
};

interface Slice {
  level: number;
  side: number;
  strip: number;
}

const stripsOf = (level: number) => Math.max(1, Math.floor(TUNING.strips / 4 ** level));

/** Everything there is to paint, from coarse to fine, so that a star can be shown early. */
export function slices(levels: number): Slice[] {
  const all: Slice[] = [];
  for (let level = levels - 1; level >= 0; level--)
    for (let side = 0; side < 6; side++)
      for (let strip = 0; strip < stripsOf(level); strip++) all.push({ level, side, strip });
  return all;
}

export class StarThreads {
  readonly uniforms: { uThreads: IUniform<Texture>; uFinest: IUniform<number>; uSides: IUniform };
  private readonly target: WebGLCubeRenderTarget;
  private readonly quad: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly bake: Bake;
  private readonly all: Slice[];
  private readonly size: number;
  private done = 0;

  constructor(
    { renderer, quality, bakes }: RenderContext,
    ways: Texture,
    grain: Texture,
    eye: OrthographicCamera,
  ) {
    const isPlain = quality.tier === 'low';
    this.size = isPlain ? TUNING.size.plain : TUNING.size.fine;
    const levels = Math.floor(Math.log2(this.size)) + 1;
    this.all = slices(levels);
    this.target = new WebGLCubeRenderTarget(this.size, {
      ...{ generateMipmaps: false, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter },
      depthBuffer: false,
    });
    // Tells three.js that every level is painted here.
    this.target.texture.mipmaps = Array.from({ length: levels }, () => ({}) as never);
    const own = {
      uSide: { value: 0 },
      uGrains: { value: 1 },
      uStride: { value: 0.001 },
      uTexel: { value: 0 },
    };
    this.quad = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        ...{ glslVersion: GLSL3, depthTest: false, depthWrite: false },
        defines: { REACH: TUNING.reach, GAIN: TUNING.gain, SAMPLES: TUNING.samples },
        uniforms: {
          ...own,
          ...{ uWays0: { value: ways }, uGrain: { value: grain }, uNoise: { value: null } },
        },
        vertexShader:
          'out vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: withNoise(silkFrag),
      }),
    );
    this.quad.frustumCulled = false;
    this.uniforms = {
      uThreads: { value: this.target.texture },
      uFinest: { value: levels },
      uSides: { value: this.size },
    };
    this.bake = bakes.add({
      ...{ name: 'star-threads', order: BAKE_ORDER.goal, ms: TUNING.cost, meshes: [this.quad] },
      slice: () => {
        const { level, side, strip } = this.all[this.done]!;
        const { target } = this;
        const wide = Math.max(1, this.size >> level);
        const [most, least] = TUNING.grains as [number, number];
        const high = wide / stripsOf(level);
        own.uSide.value = side;
        own.uTexel.value = 2 / wide;
        own.uGrains.value = Math.max(least, ((most / TUNING.size.fine) * this.size) / 2 ** level);
        own.uStride.value = TUNING.stride / own.uGrains.value;
        target.viewport.set(0, 0, wide, wide);
        target.scissor.set(0, strip * high, wide, high);
        target.scissorTest = true;
        renderer.setRenderTarget(target, side, level);
        renderer.render(this.quad, eye);
        return ++this.done < this.all.length;
      },
    });
  }

  /** The finest level that is painted whole. */
  private get finest(): number {
    return this.done >= this.all.length ? 0 : this.all[this.done]!.level + 1;
  }

  update(dt: number): void {
    const { bake, uniforms } = this;
    if (!bake.isDone) {
      // With nothing at all to show, the coarse ones have to come at once.
      while (this.size >> this.finest < TUNING.first && !bake.isDone) bake.want();
      bake.want();
    }
    const { uFinest } = uniforms;
    uFinest.value = Math.max(this.finest, Math.min(uFinest.value, 3) - dt / TUNING.blend);
  }

  /** All of it now, for a page that can wait. */
  finish(): void {
    if (!this.bake.isDone) this.bake.finish();
    this.uniforms.uFinest.value = 0;
  }

  dispose(): void {
    this.bake.cancel();
    this.target.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
  }
}
