import {
  AddEquation,
  CustomBlending,
  HalfFloatType,
  OneFactor,
  type Texture,
  Vector2,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import down from './bloom-down.glsl?raw';
import up from './bloom-up.glsl?raw';
import { FullscreenPass } from './fullscreen';

export interface BloomOptions {
  mips: number;
  /** Light above this level blooms, fading in over `knee` on either side. */
  threshold: number;
  knee: number;
  /** Input is clamped here so one extreme pixel cannot flood the frame. */
  maximum: number;
  /** 0..1, how much each wider mip contributes relative to the previous one. */
  scatter: number;
  /** Blur the input's alpha too, instead of measuring brightness. */
  keepAlpha?: boolean;
}

/** Sizes of the mip chain: the first is half the input, none smaller than 2 px. */
export function mipSizes(width: number, height: number, mips: number): Array<[number, number]> {
  const sizes: Array<[number, number]> = [];
  let w = width;
  let h = height;
  for (let i = 0; i < mips; i++) {
    w = Math.max(2, Math.round(w / 2));
    h = Math.max(2, Math.round(h / 2));
    sizes.push([w, h]);
  }
  return sizes;
}

/** Threshold, 13-tap downsample chain, 9-tap tent upsample chain. The result keeps the energy of its input. */
export class BloomChain {
  /** Multiply the texture by this to normalise the sum over mips. */
  readonly normalise: number;
  private readonly targets: WebGLRenderTarget[];
  private readonly prefilter;
  private readonly downsample;
  private readonly upsample;

  constructor(
    glsl: (source: string) => string,
    private readonly options: BloomOptions,
  ) {
    const { mips, threshold, knee, maximum, scatter } = options;
    let sum = 0;
    let weight = 1;
    for (let i = 0; i < mips; i++) {
      sum += weight;
      weight *= scatter;
    }
    this.normalise = 1 / sum;
    this.targets = Array.from(
      { length: mips },
      () => new WebGLRenderTarget(2, 2, { type: HalfFloatType, depthBuffer: false }),
    );
    const input = () => ({
      tInput: { value: null as Texture | null },
      uTexel: { value: new Vector2() },
    });
    this.prefilter = new FullscreenPass(
      glsl(down),
      {
        ...input(),
        uCurve: { value: new Vector3(threshold, knee, maximum) },
        tSharp: { value: null as Texture | null },
        uHasSharp: { value: false },
      },
      { defines: { PREFILTER: '', ...(options.keepAlpha ? { KEEP_ALPHA: '' } : {}) } },
    );
    this.downsample = new FullscreenPass(glsl(down), input());
    this.upsample = new FullscreenPass(
      glsl(up),
      { ...input(), uScatter: { value: scatter } },
      {
        blending: CustomBlending,
        blendEquation: AddEquation,
        blendSrc: OneFactor,
        blendDst: OneFactor,
      },
    );
  }

  get texture(): Texture {
    return this.targets[0]!.texture;
  }
  /** Never written by the upsample, so its alpha still holds average log luminance. */
  get smallest(): Texture {
    return this.targets[this.targets.length - 1]!.texture;
  }

  setSize(width: number, height: number): void {
    mipSizes(width, height, this.options.mips).forEach(([w, h], i) => {
      this.targets[i]!.setSize(w, h);
    });
  }

  /** `sharp` lies over the input, premultiplied, at any size. */
  render(renderer: WebGLRenderer, input: WebGLRenderTarget, sharp: Texture | null = null): void {
    this.prefilter.uniforms.tSharp.value = sharp;
    this.prefilter.uniforms.uHasSharp.value = sharp !== null;
    let source = input;
    for (let i = 0; i < this.targets.length; i++) {
      const pass = i === 0 ? this.prefilter : this.downsample;
      const target = this.targets[i]!;
      pass.uniforms.tInput.value = source.texture;
      // Half an output texel, which is one input texel except when the first step shrinks by more than two.
      pass.uniforms.uTexel.value.set(0.5 / target.width, 0.5 / target.height);
      pass.render(renderer, target);
      source = target;
    }
    for (let i = this.targets.length - 1; i > 0; i--) {
      const from = this.targets[i]!;
      this.upsample.uniforms.tInput.value = from.texture;
      this.upsample.uniforms.uTexel.value.set(1 / from.width, 1 / from.height);
      this.upsample.render(renderer, this.targets[i - 1]!);
    }
  }

  dispose(): void {
    for (const t of this.targets) t.dispose();
    this.prefilter.dispose();
    this.downsample.dispose();
    this.upsample.dispose();
  }
}
