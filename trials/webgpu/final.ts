import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js';
import {
  HalfFloatType,
  LinearFilter,
  NodeMaterial,
  QuadMesh,
  RenderTarget,
  type WebGPURenderer,
} from 'three/webgpu';
import { type Any, Fn, screenCoordinate, texture, uniform, uv, vec4, wgslFn } from './tsl';

const TUNING = { bloom: { strength: 0.16, radius: 0.7, from: 1.2 }, samples: 4 };

const finish =
  wgslFn(`fn finish(light: vec3f, glow: vec3f, open: f32, uv: vec2f, spot: vec2f) -> vec4f {
  var c = (light + glow) * open;
  let off = (uv - 0.5) * vec2f(1.0, 0.8);
  c *= 1.0 - 0.55 * dot2(off);
  // Bright light runs through all three colours to white, as film does it. A fit by Stephen Hill.
  let into = mat3x3f(vec3f(0.59719, 0.076, 0.0284), vec3f(0.35458, 0.90834, 0.13383), vec3f(0.04823, 0.01566, 0.83777));
  let back = mat3x3f(vec3f(1.60475, -0.10208, -0.00327), vec3f(-0.53108, 1.10813, -0.07276), vec3f(-0.07367, -0.00605, 1.07602));
  let v = into * c;
  let r = (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
  c = back * r;
  c = clamp(mix(vec3f(dot(c, vec3f(0.2126, 0.7152, 0.0722))), c, 1.16), vec3f(0.0), vec3f(1.0));
  let s = select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c < vec3f(0.0031308));
  // A little noise, so that a wide sky shows no steps.
  let n = fract(52.9829189 * fract(dot2(spot * vec2f(0.8174, 0.0763))));
  return vec4f(s + (n - 0.5) / 255.0, 1.0);
}
fn dot2(v: vec2f) -> f32 { return dot(v, v); }`);

/** The picture as it is drawn, with light of any strength, and then as it is shown. */
export class Final {
  readonly target = new RenderTarget(4, 4, {
    ...{ type: HalfFloatType, samples: TUNING.samples },
    ...{ minFilter: LinearFilter, magFilter: LinearFilter },
    // The four samples of a dot are needed only until they are made into one. Apple's cards keep them in their own small
    // memory, and to write them out as well would send some 70 to 270 MB through the shared memory in every frame.
    ...{ storeMultisampledColorBuffer: false, storeMultisampledDepthBuffer: false },
  });
  readonly exposure = uniform(0.62);
  private quad: QuadMesh | null = null;

  /** `over` puts what floats in the air over the picture. */
  constructor(private readonly over: (scene: Any) => Any) {}

  build(): void {
    const scene = texture(this.target.texture);
    const material = new NodeMaterial();
    material.name = 'final';
    const { strength, radius, from } = TUNING.bloom;
    const glow = bloom(scene, strength, radius, from);
    material.fragmentNode = Fn(() => {
      const light = this.over(scene);
      return finish({
        ...{ light: light.rgb, glow: vec4(glow).rgb, open: this.exposure, uv: uv() },
        spot: screenCoordinate.xy,
      });
    })();
    this.quad = new QuadMesh(material);
  }

  resize(width: number, height: number): void {
    this.target.setSize(width, height);
  }

  show(renderer: WebGPURenderer): void {
    renderer.setRenderTarget(null);
    this.quad?.render(renderer);
  }
}
