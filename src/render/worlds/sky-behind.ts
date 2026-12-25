import {
  type CubeTexture,
  HalfFloatType,
  type PerspectiveCamera,
  type Texture,
  WebGLRenderTarget,
} from 'three';
import { seeingAll } from '../core/sharp';
import type { RenderContext } from '../core/types';
import type { CruiseLayer } from '../cruise/layers';

/** The sky of a frame and nothing else, for a black hole to bend. */
export class SkyBehind {
  private readonly target = new WebGLRenderTarget(2, 2, {
    type: HalfFloatType,
    depthBuffer: false,
  });
  /** The whole sky at rest, for light from outside the frame. Null until it is painted. */
  rest: CubeTexture | null = null;

  get texture(): Texture {
    return this.target.texture;
  }

  /** `sky` is all that is far behind. Call after its layers did their own offscreen work. */
  take(
    { renderer, shared }: RenderContext,
    sky: readonly CruiseLayer[],
    camera: PerspectiveCamera,
  ): void {
    const { target } = this;
    const { x, y } = shared.uResolution.value;
    if (target.width !== x || target.height !== y) target.setSize(x, y);
    this.rest = sky.find((layer) => layer.restSky)?.restSky ?? null;
    const before = renderer.getRenderTarget();
    const { autoClear } = renderer;
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.autoClear = false;
    seeingAll(camera, () => {
      for (const { object } of sky) renderer.render(object, camera);
    });
    renderer.autoClear = autoClear;
    renderer.setRenderTarget(before);
  }

  dispose(): void {
    this.target.dispose();
  }
}
