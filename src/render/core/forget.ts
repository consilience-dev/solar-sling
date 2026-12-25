import type { WebGLRenderer, WebGLRenderTarget } from 'three';
import { platformOf } from './platform';

/**
 * Tells a chip with tiles that the samples of a picture and their depth are not needed any more, once the smoothed picture
 * was made of them. Then it need not write them to memory. three.js does so in one browser only.
 */
export function forgetSamples(renderer: WebGLRenderer, target: WebGLRenderTarget): void {
  if (target.samples === 0 || !platformOf(renderer).hasTiles) return;
  const own = renderer.properties.get(target) as {
    __webglMultisampledFramebuffer?: WebGLFramebuffer;
  };
  const samples = own.__webglMultisampledFramebuffer;
  if (!samples) return;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const depth = target.stencilBuffer ? gl.DEPTH_STENCIL_ATTACHMENT : gl.DEPTH_ATTACHMENT;
  // Through three.js, which remembers what is bound.
  renderer.state.bindFramebuffer(gl.FRAMEBUFFER, samples);
  gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, depth]);
}
