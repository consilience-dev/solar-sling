import {
  GLSL3,
  HalfFloatType,
  type IUniform,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NoBlending,
  OrthographicCamera,
  PlaneGeometry,
  RepeatWrapping,
  RGBAFormat,
  ShaderMaterial,
  type Texture,
  UnsignedByteType,
  WebGL3DRenderTarget,
  WebGLRenderTarget,
} from 'three';
import type { RenderContext } from '../../core/types';
import grainFrag from './glsl/grain.frag.glsl?raw';
import hashChunk from './glsl/hash.glsl?raw';
import quadVert from './glsl/quad.vert.glsl?raw';
import volumeFrag from './glsl/volume.frag.glsl?raw';
import volumeChunk from './glsl/volume.glsl?raw';

const TUNING = {
  /** The block of noise: texels a side, and cells of noise a side. */
  volume: { size: 128, cells: 16 },
  grain: 512,
  anisotropy: 4,
} as const;

/** Constants that every shader here may use. */
export const NOISE_DEFINES = {
  SIZE: TUNING.volume.size,
  CELLS: TUNING.volume.cells,
};

export interface Picture {
  /** For the queue of all that is baked (../../core/bakeQueue.ts): its name, its place, and a guess at the ms of a tile. */
  name: string;
  order: number;
  ms: number;
  frag: string;
  uniforms: Record<string, IUniform>;
  defines: Record<string, string | number>;
  width: number;
  height: number;
  /** Textures drawn at once. */
  count: number;
  /** Tiles across and down. One is drawn at a time, so that no frame has to wait for a whole picture. */
  tiles: readonly [number, number];
}

/** A picture that is drawn once, tile by tile. */
export interface Baking {
  readonly target: WebGLRenderTarget;
  readonly done: boolean;
  /** Call it in every frame that could show it, until it is done. */
  want(): void;
  /** Draws the rest of it now. */
  finish(): void;
  /** Draws it again from the start, after a lost context. */
  restart(): void;
  dispose(): void;
}

/** Draws the heavy pictures of the deep sky and keeps the noise that they are made of. */
export class DeepBaker {
  readonly grain: WebGLRenderTarget;
  private readonly volume: WebGL3DRenderTarget;
  private readonly quad = new Mesh(new PlaneGeometry(2, 2));
  private readonly camera = new OrthographicCamera();
  private hasNoise = false;

  constructor(private readonly ctx: RenderContext) {
    const { size } = TUNING.volume;
    ctx.registerChunk('deepvolume', volumeChunk);
    ctx.registerChunk('deephash', hashChunk);
    this.volume = new WebGL3DRenderTarget(size, size, size, {
      format: RGBAFormat,
      type: HalfFloatType,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      wrapS: RepeatWrapping,
      wrapT: RepeatWrapping,
      depthBuffer: false,
    });
    this.volume.texture.wrapR = RepeatWrapping;
    this.grain = new WebGLRenderTarget(TUNING.grain, TUNING.grain, {
      format: RGBAFormat,
      type: UnsignedByteType,
      generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      wrapS: RepeatWrapping,
      wrapT: RepeatWrapping,
      depthBuffer: false,
    });
    this.quad.frustumCulled = false;
  }

  /** Forget the noise, after a lost context. */
  restart(): void {
    this.hasNoise = false;
  }

  private material(
    frag: string,
    uniforms: Record<string, IUniform>,
    defines: Record<string, string | number>,
  ): ShaderMaterial {
    return new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: quadVert,
      fragmentShader: this.ctx.glsl(frag),
      uniforms,
      defines: { ...NOISE_DEFINES, ...defines },
      depthTest: false,
      depthWrite: false,
      blending: NoBlending,
    });
  }

  private draw(target: WebGLRenderTarget, material: ShaderMaterial, layer = 0): void {
    const { renderer } = this.ctx;
    const before = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    this.quad.material = material;
    renderer.setRenderTarget(target, layer);
    renderer.render(this.quad, this.camera);
    renderer.setRenderTarget(before);
    renderer.autoClear = autoClear;
  }

  private makeNoise(): void {
    if (this.hasNoise) return;
    this.hasNoise = true;
    const uSlice = { value: 0 };
    const slices = this.material(volumeFrag, { uSlice }, {});
    for (let i = 0; i < TUNING.volume.size; i++) {
      uSlice.value = i;
      this.draw(this.volume, slices, i);
    }
    slices.dispose();
    const threads = this.material(
      grainFrag,
      { uNoise: { value: this.volume.texture }, uSize: { value: TUNING.grain } },
      {},
    );
    this.draw(this.grain, threads);
    threads.dispose();
  }

  bake(picture: Picture): Baking {
    const { width, height, count, tiles } = picture;
    const target = new WebGLRenderTarget(width, height, {
      count,
      format: RGBAFormat,
      type: UnsignedByteType,
      generateMipmaps: false,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      anisotropy: TUNING.anisotropy,
      depthBuffer: false,
    });
    const material = this.material(
      picture.frag,
      { uNoise: { value: this.volume.texture as Texture }, ...picture.uniforms },
      picture.defines,
    );
    const many = tiles[0] * tiles[1];
    let next = 0;
    const quad = new Mesh(this.quad.geometry, material);
    quad.frustumCulled = false;
    const job = this.ctx.bakes.add({
      ...{ name: picture.name, order: picture.order, ms: picture.ms, isLazy: true, meshes: [quad] },
      slice: () => {
        this.makeNoise();
        const x = Math.floor(((next % tiles[0]) * width) / tiles[0]);
        const y = Math.floor((Math.floor(next / tiles[0]) * height) / tiles[1]);
        const x1 = Math.floor((((next % tiles[0]) + 1) * width) / tiles[0]);
        const y1 = Math.floor(((Math.floor(next / tiles[0]) + 1) * height) / tiles[1]);
        const isLast = ++next === many;
        // The smaller levels are made once, after the last tile.
        for (const t of target.textures) t.generateMipmaps = isLast;
        target.scissor.set(x, y, x1 - x, y1 - y);
        target.scissorTest = true;
        this.draw(target, material);
        return !isLast;
      },
    });
    return {
      target,
      get done() {
        return job.isDone;
      },
      want: () => job.want(),
      finish: () => job.finish(),
      restart: () => {
        next = 0;
        job.again();
      },
      dispose: () => {
        job.cancel();
        target.dispose();
        material.dispose();
      },
    };
  }

  dispose(): void {
    this.volume.dispose();
    this.grain.dispose();
    this.quad.geometry.dispose();
  }
}
