import {
  GLSL3,
  HalfFloatType,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  RawShaderMaterial,
  WebGLRenderTarget,
} from 'three';
import type { RenderContext, ShotContext } from '../core/types';

const TUNING = { msaaSamples: 4 };

/** Stand-in for the post chain: HDR target, filmic-ish curve, sRGB. Replaced when the real chain lands. */
export function createPresent(
  ctx: RenderContext,
  width: number,
  height: number,
): ShotContext['present'] {
  const target = new WebGLRenderTarget(width, height, {
    type: HalfFloatType,
    samples: TUNING.msaaSamples,
  });
  const material = new RawShaderMaterial({
    glslVersion: GLSL3,
    depthTest: false,
    depthWrite: false,
    uniforms: { tHdr: { value: target.texture }, uExposure: { value: 1 } },
    vertexShader: 'in vec3 position; void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `precision highp float;
      uniform sampler2D tHdr;
      uniform float uExposure;
      out vec4 outColor;
      void main() {
        vec3 c = max(texelFetch(tHdr, ivec2(gl_FragCoord.xy), 0).rgb, 0.0) * uExposure;
        c = 1.0 - exp(-c);
        c = mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
        outColor = vec4(c, 1.0);
      }`,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const flat = new OrthographicCamera();
  return (scene, camera, opts) => {
    material.uniforms.uExposure!.value = opts?.exposure ?? 1;
    ctx.renderer.setRenderTarget(target);
    ctx.renderer.clear();
    ctx.renderer.render(scene, camera);
    ctx.renderer.setRenderTarget(null);
    ctx.renderer.render(quad, flat);
  };
}
