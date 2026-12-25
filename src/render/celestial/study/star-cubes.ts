import {
  GLSL3,
  type IUniform,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  ShaderMaterial,
  WebGLCubeRenderTarget,
} from 'three';
import { BAKE_ORDER, type Bake } from '../../core/bakeQueue';
import type { RenderContext } from '../../core/types';
import { withNoise } from './places/sheet';
import bakeFrag from './star-bake.frag.glsl?raw';
import { StarThreads } from './star-threads';
import { borrowVolume, grainVolume, returnVolume } from './volume';

/**
 * The broad shapes of every star, painted on the six sides of a cube now and then, so that no pixel has to work them out.
 * There are two sets of them, some time apart, and the picture goes over from one to the other while the older is unseen
 * and painted anew: so the regions of a star live and drift.
 */
const TUNING = {
  size: 512,
  /** Time between two sets, s, and the share of it in which only one is seen. */
  apart: 24,
  still: 0.35,
  sides: 6,
  /** A guess of what one side costs, ms. */
  cost: 1,
};

export interface CubeUniforms {
  [name: string]: IUniform;
}

/** Which two moments are seen at a time, and how far it is from the first to the second. */
export function moments(time: number): { first: number; second: number; share: number } {
  const { apart, still } = TUNING;
  const first = Math.floor(time / apart);
  const x = Math.max(0, (time / apart - first - still) / (1 - still));
  return { first, second: first + 1, share: x * x * (3 - 2 * x) };
}

class Moment {
  readonly ways = target();
  readonly masks = target();
  /** The moment it shows, or null before the first. */
  moment: number | null = null;
  done = 0;
  bake!: Bake;
}

const target = () =>
  new WebGLCubeRenderTarget(TUNING.size, {
    ...{ generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter },
    depthBuffer: false,
  });

export class StarCubes {
  readonly uniforms: CubeUniforms;
  private readonly sets = [new Moment(), new Moment()] as const;
  private readonly grain = grainVolume();
  private readonly threads: StarThreads;
  private readonly quad: Mesh<PlaneGeometry, ShaderMaterial>;

  constructor(ctx: RenderContext) {
    const { renderer } = ctx;
    const own = { uSide: { value: 0 }, uWhat: { value: 0 }, uClock: { value: 0 } };
    this.quad = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        ...{ glslVersion: GLSL3, depthTest: false, depthWrite: false },
        uniforms: { ...own, uNoise: { value: borrowVolume() } },
        vertexShader:
          'out vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: withNoise(bakeFrag),
      }),
    );
    this.quad.frustumCulled = false;
    const eye = new OrthographicCamera();
    for (const set of this.sets)
      set.bake = ctx.bakes.add({
        ...{ name: 'star-cube', order: BAKE_ORDER.near, ms: TUNING.cost, meshes: [this.quad] },
        slice: () => {
          if (set.moment === null) return false;
          const { sides } = TUNING;
          own.uSide.value = set.done % sides;
          own.uWhat.value = Math.floor(set.done / sides);
          own.uClock.value = set.moment * TUNING.apart;
          renderer.setRenderTarget(own.uWhat.value ? set.masks : set.ways, own.uSide.value);
          renderer.render(this.quad, eye);
          return ++set.done < 2 * sides;
        },
      });
    const [a, b] = this.sets;
    this.threads = new StarThreads(ctx, a.ways.texture, this.grain, eye);
    this.uniforms = {
      ...{ uWays0: { value: a.ways.texture }, uWays1: { value: b.ways.texture } },
      ...{ uMasks0: { value: a.masks.texture }, uMasks1: { value: b.masks.texture } },
      ...{ uShare: { value: 0 }, uGrain: { value: this.grain } },
      ...this.threads.uniforms,
    };
  }

  /** Before a frame that shows a star. */
  update(time: number, dt: number): void {
    const { first, second, share } = moments(time);
    for (const moment of [first, second]) {
      const set = this.sets[Math.abs(moment) % 2]!;
      if (set.moment !== moment) {
        set.moment = moment;
        set.done = 0;
        set.bake.again();
      }
      // One that is seen has to be there. Otherwise it takes its turn.
      if (moment === first || share > 0) {
        if (!set.bake.isDone) set.bake.finish();
      } else set.bake.want();
    }
    this.uniforms.uShare!.value = first % 2 === 0 ? share : 1 - share;
    // They follow the ways of the first set.
    if (this.sets[0].done === 0) this.sets[0].bake.finish();
    this.threads.update(dt);
  }

  /** All that is still to be painted, now. */
  finish(): void {
    this.threads.finish();
  }

  dispose(): void {
    this.threads.dispose();
    for (const { ways, masks, bake } of this.sets) {
      bake.cancel();
      ways.dispose();
      masks.dispose();
    }
    this.grain.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
    returnVolume();
  }
}

/** All stars of a picture share them, each turned its own way. */
let shared: { ctx: RenderContext; cubes: StarCubes; users: number } | null = null;

export function borrowCubes(ctx: RenderContext): StarCubes {
  if (shared?.ctx.renderer !== ctx.renderer) shared = null;
  shared ??= { ctx, cubes: new StarCubes(ctx), users: 0 };
  shared.users++;
  return shared.cubes;
}

export function returnCubes(cubes: StarCubes): void {
  if (shared?.cubes !== cubes || --shared.users > 0) return;
  cubes.dispose();
  shared = null;
}
