import type { WebGLRenderer } from 'three';

type Factors = [src: number, dst: number, srcAlpha: number, dstAlpha: number];

/**
 * While it is on, light that is only added leaves the alpha of the picture alone, so that alpha says how much of what
 * is far away is hidden. three.js adds the alpha of glows up, and its materials give no way to change only that.
 */
export class CoverBlending {
  private isOn = false;
  private asked: Factors | null = null;
  private readonly own: WebGL2RenderingContext['blendFuncSeparate'];

  private constructor(private readonly gl: WebGL2RenderingContext) {
    this.own = gl.blendFuncSeparate.bind(gl);
    gl.blendFuncSeparate = (...factors) => this.set(factors);
    gl.blendFunc = (src, dst) => this.set([src, dst, src, dst]);
  }

  private static readonly made = new WeakMap<object, CoverBlending>();

  static of(renderer: WebGLRenderer): CoverBlending {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const made = CoverBlending.made.get(gl) ?? new CoverBlending(gl);
    CoverBlending.made.set(gl, made);
    return made;
  }

  /** three.js does not ask again for factors that it believes are set, so the last ones are set anew on both sides. */
  during(job: () => void): void {
    this.turn(true);
    try {
      job();
    } finally {
      this.turn(false);
    }
  }

  private turn(isOn: boolean): void {
    this.isOn = isOn;
    if (this.asked) this.set(this.asked);
  }

  private set(factors: Factors): void {
    this.asked = factors;
    const { ONE, ZERO } = this.gl;
    const [src, dst, srcAlpha, dstAlpha] = factors;
    if (this.isOn && dst === ONE && dstAlpha === ONE) this.own(src, dst, ZERO, ONE);
    else this.own(src, dst, srcAlpha, dstAlpha);
  }
}
