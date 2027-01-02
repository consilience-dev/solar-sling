import {
  HalfFloatType,
  type PerspectiveCamera,
  type Texture,
  Vector2,
  Vector3,
  Vector4,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { FullscreenPass } from '../../../post/fullscreen';
import bendGlsl from './bend.glsl?raw';
import joinGlsl from './join.glsl?raw';
import lensGlsl from './lens.glsl?raw';

/** The lens of the cameras that stand in space: focus, soft foregrounds, and what strong light does in its glass. */

const TUNING = {
  /** Soft discs are this much as wide as they are tall. */
  oval: 0.74,
  /** The widest soft disc, as a share of the picture's height. */
  most: 0.05,
  red: 0.004,
} as const;

export interface Flare {
  at: readonly [x: number, y: number, z: number];
  strong: number;
  tint: readonly [r: number, g: number, b: number];
  isSky?: boolean;
}
export interface Focus {
  /** What is sharp: so far from the camera, in the scene's units of ten metres. */
  at: number;
  /** How wide the lens is open: 0 is sharp everywhere. In shares of the picture's height, for something at no distance of 1. */
  open: number;
  /** Lights that draw a line in the glass: where, how strong, in what colour. `isSky`: as far as the sun. */
  flares?: readonly Flare[];
  /** Space that bends round a place: how large, how strongly, how much it ripples, and for how long it has. */
  bend?: {
    at: readonly [x: number, y: number, z: number];
    size: number;
    by: number;
    wet: number;
    since: number;
  };
}
export class Lens {
  private readonly soft = target();
  private readonly out = target();
  private readonly bent = target();
  private readonly bend;
  private readonly place = new Vector3();
  private readonly lens;
  private readonly join;
  private size = { w: 0, h: 0 };

  constructor(light: Texture, depth: Texture, near: number, far: number) {
    const { oval, red } = TUNING;
    this.bend = new FullscreenPass(bendGlsl, {
      tLight: { value: light },
      tDepth: { value: depth },
      uBend: { value: new Vector4() },
      uAspect: { value: 1 },
      uWet: { value: 0 },
      uSince: { value: 0 },
    });
    this.lens = new FullscreenPass(lensGlsl, {
      tLight: { value: light },
      tDepth: { value: depth },
      uRange: { value: new Vector2(near, far) },
      uTexel: { value: new Vector2() },
      uFocus: { value: 1 },
      uOpen: { value: 0 },
      uMost: { value: 1 },
      uOval: { value: oval },
    });
    this.join = new FullscreenPass(joinGlsl, {
      tSharp: { value: this.soft.texture },
      tDepth: { value: depth },
      uFlare: { value: [0, 1, 2].map(() => new Vector4()) },
      uTint: { value: [0, 1, 2].map(() => new Vector3()) },
      uAspect: { value: 1 },
      uRed: { value: red },
    });
  }

  get texture(): Texture {
    return this.out.texture;
  }

  render(
    renderer: WebGLRenderer,
    light: WebGLRenderTarget,
    focus: Focus,
    camera: PerspectiveCamera,
  ): WebGLRenderTarget {
    const { width: w, height: h } = light;
    if (this.size.w !== w || this.size.h !== h) {
      this.size = { w, h };
      for (const t of [this.bent, this.soft, this.out]) t.setSize(w, h);
      this.lens.uniforms.uTexel.value.set(1 / w, 1 / h);
      this.lens.uniforms.uMost.value = TUNING.most * h;
    }
    let from = light;
    if (focus.bend) {
      const { at, size, by, wet, since } = focus.bend;
      const b = this.bend.uniforms;
      const p = this.place.set(...at).project(camera);
      b.uBend.value.set(p.x / 2 + 0.5, p.y / 2 + 0.5, size, by);
      b.uAspect.value = w / h;
      b.uWet.value = wet;
      b.uSince.value = since;
      this.bend.render(renderer, this.bent);
      from = this.bent;
    }
    const l = this.lens.uniforms;
    l.tLight.value = from.texture;
    l.uFocus.value = focus.at;
    l.uOpen.value = focus.open * h;
    this.lens.render(renderer, this.soft);
    const j = this.join.uniforms;
    j.uAspect.value = w / h;
    for (const [i, slot] of j.uFlare.value.entries()) {
      const f = focus.flares?.[i];
      if (!f) {
        slot.z = 0;
        continue;
      }
      const p = this.place.set(...f.at);
      if (f.isSky) p.multiplyScalar(5000).add(camera.position);
      p.project(camera);
      slot.set(p.x / 2 + 0.5, p.y / 2 + 0.5, p.z < 1 || f.isSky ? f.strong : 0, f.isSky ? 1 : 0);
      j.uTint.value[i]!.set(...f.tint);
    }
    this.join.render(renderer, this.out);
    return this.out;
  }
}
const target = () => new WebGLRenderTarget(2, 2, { type: HalfFloatType, depthBuffer: false });
