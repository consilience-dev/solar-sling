import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  GLSL3,
  type IUniform,
  Mesh,
  ShaderMaterial,
  Vector3,
} from 'three';
import { makeRng } from '@/core/prng';
import streamFrag from './glsl/stream.frag.glsl?raw';
import streamVert from './glsl/stream.vert.glsl?raw';

const TUNING = {
  count: 420,
  seed: 77,
  /** Levels between which they come into view. */
  from: 12,
  full: 19,
  /** The nearest that one passes the ship, where the farthest is 1. */
  nearest: 0.08,
  /** How much of its way each star goes in a second of coast. */
  speed: 0.45,
  /** s: a crossing without a coast covers its middle in about this. */
  least: 0.7,
  /** How far a star of the outermost ring gets, as the tangent of half its angle. */
  reach: 0.62,
  /** Share of the way that its trace is long, and half its width, as such a tangent. */
  trace: [0.045, 0.0011] as const,
  light: 1.5,
};
const CORNERS = [0, 1, 2, 2, 1, 3];

/**
 * Stars that the ship passes. In the middle of a crossing it goes light-years in a second, so the nearest ones move out
 * of the point ahead, past the ship and behind it.
 */
export class Stream {
  readonly object: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly uniforms: Record<string, IUniform> = {
    uShow: { value: 0 },
    uGone: { value: 0 },
    uCourse: { value: new Vector3(0, 0, -1) },
    uSide: { value: new Vector3(1, 0, 0) },
    uHigh: { value: new Vector3(0, 1, 0) },
  };

  constructor() {
    const { count, nearest, reach, trace, light } = TUNING;
    const rng = makeRng(TUNING.seed);
    const stars = new Float32Array(count * 6 * 4);
    const corners = new Float32Array(count * 6 * 3);
    for (let i = 0; i < count; i++) {
      // Even over the disc that the ship flies through.
      const aside = Math.sqrt(nearest ** 2 + rng.float() * (1 - nearest ** 2));
      const star = [rng.float() * 2 * Math.PI, aside, rng.float(), rng.float()];
      CORNERS.forEach((c, k) => {
        stars.set(star, 4 * (6 * i + k));
        corners.set([c & 1 ? 1 : 0, c & 2 ? 1 : -1, 0], 3 * (6 * i + k));
      });
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(corners, 3));
    geometry.setAttribute('aStar', new BufferAttribute(stars, 4));
    this.object = new Mesh(
      geometry,
      new ShaderMaterial({
        name: 'passing-stars',
        glslVersion: GLSL3,
        vertexShader: streamVert,
        fragmentShader: streamFrag,
        uniforms: this.uniforms,
        defines: {
          REACH: reach.toFixed(5),
          TRACE: `vec2(${trace.map((x) => x.toFixed(5)).join(', ')})`,
          LIGHT: light.toFixed(5),
        },
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        premultipliedAlpha: true,
      }),
    );
    this.object.name = 'passing-stars';
    this.object.frustumCulled = false;
    this.object.renderOrder = -790;
  }

  /** `done` is the share of the whole distance, 0 to 1, and `coast` in s. */
  update(course: Vector3, roof: Vector3, level: number, done: number, coast: number): void {
    const { from, full, speed, least } = TUNING;
    const show = Math.min(1, Math.max(0, (level - from) / (full - from)));
    this.object.visible = show > 0;
    this.uniforms.uShow!.value = show;
    this.uniforms.uGone!.value = speed * (coast + least) * done;
    (this.uniforms.uCourse!.value as Vector3).copy(course);
    (this.uniforms.uHigh!.value as Vector3).copy(roof);
    (this.uniforms.uSide!.value as Vector3).crossVectors(course, roof);
  }

  dispose(): void {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
