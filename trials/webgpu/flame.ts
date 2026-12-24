import {
  AddEquation,
  CustomBlending,
  DoubleSide,
  NodeMaterial,
  OneFactor,
  ZeroFactor,
} from 'three/webgpu';
import { Fn, normalView, positionView, uv, wgslFn } from './tsl';

const flame = wgslFn(`fn flame(at: vec2f, n: vec3f, p: vec3f, k: f32) -> vec4f {
  let f = abs(dot(normalize(n), normalize(p)));
  let t = 1.0 - at.y;
  let shock = 1.0 + 0.9 * pow(max(0.0, cos((1.0 - t) * 34.0)), 6.0) * smoothstep(0.25, 0.9, t);
  let a = pow(f, 2.2) * pow(t, 2.4) * shock * k;
  return vec4f(mix(vec3f(0.05, 0.25, 1.4), vec3f(1.6, 2.6, 3.4), t * t * f) * a * 1.6, 0.0);
}`);

/** The study ship's engine flame. It adds light, and leaves the distances behind it as they are. */
export function flameMaterial(k: number): NodeMaterial {
  const material = new NodeMaterial();
  material.name = 'flame';
  Object.assign(material, {
    ...{ transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending },
    ...{ blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor },
    ...{ blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor },
  });
  material.fragmentNode = Fn(() => flame({ at: uv(), n: normalView, p: positionView, k }))();
  return material;
}
