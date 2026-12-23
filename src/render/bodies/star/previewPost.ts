import {
  type Camera,
  ClampToEdgeWrapping,
  GLSL3,
  HalfFloatType,
  type IUniform,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  RawShaderMaterial,
  type Scene,
  Vector2,
  WebGLRenderTarget,
} from 'three';
import type { ShotContext } from '../../core/types';
import fragment from './previewPost.frag.glsl?raw';

/**
 * Bloom, filmic curve and dither for the star shots only, following art bible section 5.
 * Delete this file and call `shot.present` directly once R1's post chain is on main.
 */

const TUNING = { msaaSamples: 4, mips: 6, bloom: 0.9 };

export function presentPreview(shot: ShotContext, scene: Scene, camera: Camera): void {
  const { renderer } = shot.ctx;
  const flat = new OrthographicCamera();
  const quad = new Mesh(new PlaneGeometry(2, 2));
  quad.frustumCulled = false;

  const target = (w: number, h: number, samples = 0) =>
    new WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
      type: HalfFloatType,
      samples,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      wrapS: ClampToEdgeWrapping,
      wrapT: ClampToEdgeWrapping,
    });
  const pass = (
    mode: string,
    to: WebGLRenderTarget | null,
    a: WebGLRenderTarget,
    b: WebGLRenderTarget | null,
  ) => {
    const uniforms: Record<string, IUniform> = {
      tA: { value: a.texture },
      tB: { value: b?.texture ?? null },
      uTexelA: { value: new Vector2(1 / a.width, 1 / a.height) },
      uTexelB: { value: b ? new Vector2(1 / b.width, 1 / b.height) : new Vector2() },
      uBloom: { value: TUNING.bloom / TUNING.mips },
    };
    const material = new RawShaderMaterial({
      glslVersion: GLSL3,
      defines: { [mode]: 1 },
      uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: `in vec3 position; out vec2 vUv;
        void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: fragment,
    });
    quad.material = material;
    renderer.setRenderTarget(to);
    renderer.render(quad, flat);
    material.dispose();
  };

  const hdr = target(shot.width, shot.height, TUNING.msaaSamples);
  renderer.setRenderTarget(hdr);
  renderer.clear();
  renderer.render(scene, camera);

  const down: WebGLRenderTarget[] = [];
  let source = hdr;
  for (let i = 0; i < TUNING.mips; i++) {
    const next = target(source.width >> 1, source.height >> 1);
    pass(i === 0 ? 'PREFILTER' : 'DOWN', next, source, null);
    down.push(next);
    source = next;
  }
  for (let i = TUNING.mips - 2; i >= 0; i--) {
    const level = down[i]!;
    const sum = target(level.width, level.height);
    pass('UP', sum, level, source);
    source = sum;
  }
  pass('COMPOSITE', null, hdr, source);
}
