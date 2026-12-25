import {
  type BufferGeometry,
  type Camera,
  HalfFloatType,
  type IUniform,
  LinearFilter,
  Mesh,
  Scene,
  type ShaderMaterial,
  WebGLRenderTarget,
} from 'three';
import type { RenderContext } from '../../core/types';

const TUNING = {
  /** Share of the width and height of the world. A texel of the painted sky is still wider than a pixel of this. */
  share: 0.5,
} as const;

/**
 * The painted sky holds nothing finer than three or four pixels, and its colours are costly to work out. So they are worked
 * out for every second pixel each way, just before the frame, and the frame only looks them up. Any other camera, such as
 * the one of a mirror, gets the sky in full.
 */
export class HalfSky {
  readonly uniforms = {
    uHalf: { value: null as WebGLRenderTarget['texture'] | null },
    uIsHalf: { value: false },
  } satisfies Record<string, IUniform>;
  private readonly target = new WebGLRenderTarget(1, 1, {
    ...{ type: HalfFloatType, depthBuffer: false },
    ...{ minFilter: LinearFilter, magFilter: LinearFilter },
  });
  private readonly scene = new Scene();
  /** The camera that the picture is for. None before the first one and after `forget`. */
  private camera: Camera | null = null;

  constructor(private readonly ctx: RenderContext) {}

  /** Lets `mesh`, with a material that has these uniforms, use the picture wherever it fits. */
  serve(mesh: Mesh<BufferGeometry, ShaderMaterial>): void {
    const { uIsHalf, uHalf } = this.uniforms;
    const choose = (isHalf: boolean) => {
      uIsHalf.value = isHalf;
      // While the picture is drawn it must not be bound for reading.
      uHalf.value = isHalf ? this.target.texture : null;
      mesh.material.uniformsNeedUpdate = true;
    };
    const source = new Mesh(mesh.geometry, mesh.material);
    source.frustumCulled = false;
    source.onBeforeRender = () => choose(false);
    mesh.onBeforeRender = (_renderer, _scene, camera) => choose(camera === this.camera);
    this.scene.add(source);
  }

  /** Just before the frame is drawn, when the camera and the speed are set. */
  draw(camera: Camera): void {
    const { renderer, shared } = this.ctx;
    const { x, y } = shared.uResolution.value;
    const [width, height] = [x, y].map((n) => Math.max(1, Math.ceil(n * TUNING.share)));
    if (this.target.width !== width || this.target.height !== height)
      this.target.setSize(width!, height!);
    this.camera = null;
    const before = renderer.getRenderTarget();
    const { autoClear } = renderer;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.target);
    // Every pixel is painted over, and a graphics card made of tiles would load the old ones without this.
    renderer.clear(true, false, false);
    renderer.render(this.scene, camera);
    renderer.setRenderTarget(before);
    renderer.autoClear = autoClear;
    this.camera = camera;
  }

  /** The picture is of an earlier moment now. */
  forget(): void {
    this.camera = null;
  }

  dispose(): void {
    this.target.dispose();
  }
}
