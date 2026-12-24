import {
  AdditiveBlending,
  GLSL3,
  type IUniform,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { RenderContext } from '../core/types';
import screenVert from '../cruise/sky/glsl/screen.vert.glsl?raw';
import afterglowFrag from './glsl/afterglow.frag.glsl?raw';

const TUNING = {
  /** K, at rest: the Big Bang's afterglow, and the galaxy's dust. */
  tempK: [2.7255, 20] as const,
  /** The dust is seen between these levels, and is gone between the next two, where the afterglow outshines it. */
  dust: { from: 5.6, full: 7.5, fade: 10.5, gone: 13 },
  /** Below this level neither glows. */
  from: 5.6,
  /** Brightness of the afterglow and of the dust. */
  light: [0.4, 0.5] as const,
  /** Temperatures at which a glow comes into sight and at which it is full, K. */
  sight: [560, 5200] as const,
  /** The mottles: how many fit across the view, share of the temperature, and share of the brightness. */
  mottle: [6.5, 0.32, 1.1] as const,
  /** Half the thickness of the galaxy's band of dust, as a sine. */
  band: 0.2,
  galaxy: new Vector3(0, 1, 0),
};

const smooth = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** What is inside the point ahead, magnified: the oldest light there is, and the galaxy's dust in front of it. */
export class Afterglow {
  readonly object: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly uniforms: Record<string, IUniform>;

  constructor(ctx: RenderContext) {
    const float = (x: number) => x.toFixed(5);
    const vec = (v: readonly number[]) => `vec${v.length}(${v.map(float).join(', ')})`;
    this.uniforms = {
      ...ctx.shared,
      uDust: { value: 0 },
      uSide: { value: new Vector3(1, 0, 0) },
      uHigh: { value: new Vector3(0, 1, 0) },
      uGalaxy: { value: TUNING.galaxy },
    };
    this.object = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        name: 'afterglow',
        glslVersion: GLSL3,
        vertexShader: screenVert,
        fragmentShader: ctx.glsl(afterglowFrag),
        uniforms: this.uniforms,
        defines: {
          TEMP_K: vec(TUNING.tempK),
          LIGHT: vec(TUNING.light),
          SIGHT: vec(TUNING.sight.map((t) => Math.log(t))),
          MOTTLE: vec(TUNING.mottle),
          BAND: float(TUNING.band),
        },
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        premultipliedAlpha: true,
      }),
    );
    this.object.name = 'afterglow';
    this.object.frustumCulled = false;
    this.object.renderOrder = -810;
  }

  /** `roof` is square to the course. */
  update(course: Vector3, roof: Vector3, level: number): void {
    const { dust, from } = TUNING;
    this.object.visible = level > from;
    this.uniforms.uDust!.value =
      smooth(dust.from, dust.full, level) * (1 - smooth(dust.fade, dust.gone, level));
    (this.uniforms.uHigh!.value as Vector3).copy(roof);
    (this.uniforms.uSide!.value as Vector3).crossVectors(course, roof);
  }

  dispose(): void {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
