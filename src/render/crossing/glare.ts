import {
  AdditiveBlending,
  Color,
  GLSL3,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { RenderContext } from '../core/types';
import glareFrag from './glsl/glare.frag.glsl?raw';
import glareVert from './glsl/glare.vert.glsl?raw';
import { glareOf, type Light } from './light';

const TUNING = {
  /** Half the size of the picture, as a tangent: of a faint point, and what the strongest adds. */
  reach: [0.03, 0.62] as const,
  /** Radius of the bright middle, as a tangent, and how far the soft light goes, in such radii. */
  core: [0.0016, 0.015] as const,
  haloWide: 2.6,
  /** Light of the middle, of the halo, of the rays and of the wide veil. */
  light: [26, 1.8, 1.1, 0.5] as const,
  /** Half the thickness of the galaxy's band over half its length. */
  barThick: 0.13,
  /** The axis of the galaxy's disc in the world. */
  galaxy: new Vector3(0, 1, 0),
};

/** A point of light so strong that the eye makes a glare of it. It has no size of its own. */
export class Glare {
  readonly object: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly to = new Vector3(0, 0, -1);
  private readonly color = new Color();

  constructor(ctx: RenderContext, name: string) {
    const float = (x: number) => x.toFixed(5);
    const vec = (v: readonly number[]) => `vec${v.length}(${v.map(float).join(', ')})`;
    this.object = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        name,
        glslVersion: GLSL3,
        vertexShader: glareVert,
        fragmentShader: ctx.glsl(glareFrag),
        uniforms: {
          uTo: { value: this.to },
          uLevel: { value: TUNING.galaxy },
          uColor: { value: this.color },
          uGlare: { value: 0 },
          uReach: { value: 1 },
          uBar: { value: 0 },
          uPainted: { value: 1 },
        },
        defines: {
          CORE: vec(TUNING.core),
          LIGHT: vec(TUNING.light),
          HALO_WIDE: float(TUNING.haloWide),
          BAR_THICK: float(TUNING.barThick),
        },
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        premultipliedAlpha: true,
      }),
    );
    this.object.name = name;
    this.object.frustumCulled = false;
    this.object.renderOrder = -800;
  }

  /** `painted` 0 leaves out the rays and the veil. `show` 0 to 1 fades it. `bar` is half the length of the band that the light comes from, as a tangent. */
  update(to: Vector3, light: Light, show = 1, bar = 0, painted = 1): number {
    const { reach } = TUNING;
    const { uniforms } = this.object.material;
    const glare = glareOf(light.suns) * show;
    this.to.copy(to);
    this.color.fromArray(light.color);
    uniforms.uGlare!.value = glare;
    uniforms.uBar!.value = bar;
    uniforms.uPainted!.value = painted;
    uniforms.uReach!.value = reach[0] + bar + reach[1] * glare * glare;
    this.object.visible = glare > 0;
    return glare;
  }

  dispose(): void {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
