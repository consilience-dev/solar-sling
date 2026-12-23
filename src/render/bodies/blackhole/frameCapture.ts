import { HalfFloatType, LinearFilter, type WebGLRenderer, WebGLRenderTarget } from 'three';

/**
 * Copies what has been drawn so far into a texture, in the middle of a render pass, so that a black
 * hole can bend it. Works on multisampled targets, where copyTexSubImage is not allowed.
 */
export class FrameCapture {
  private readonly copy = new WebGLRenderTarget(2, 2, {
    type: HalfFloatType,
    depthBuffer: false,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
  });

  get texture() {
    return this.copy.texture;
  }

  /** False when the current target cannot be copied, for example the canvas itself. */
  grab(renderer: WebGLRenderer): boolean {
    const source = renderer.getRenderTarget();
    if (!source || source.texture.type !== HalfFloatType) return false;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const active = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    const { width, height } = source;
    if (this.copy.width !== width || this.copy.height !== height) this.copy.setSize(width, height);
    renderer.initRenderTarget(this.copy);
    const { __webglFramebuffer: target } = renderer.properties.get(this.copy) as {
      __webglFramebuffer?: WebGLFramebuffer;
    };
    if (target) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, active);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target);
      gl.blitFramebuffer(
        ...[0, 0, width, height, 0, 0, width, height],
        gl.COLOR_BUFFER_BIT,
        gl.NEAREST,
      );
    }
    // Once through three's own cache, once for real, so the two agree whatever happened above.
    renderer.state.bindFramebuffer(gl.FRAMEBUFFER, active);
    gl.bindFramebuffer(gl.FRAMEBUFFER, active);
    return target !== undefined;
  }

  dispose(): void {
    this.copy.dispose();
  }
}
