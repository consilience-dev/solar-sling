import type { Color, Texture, WebGLRenderer, WebGLRenderTarget } from 'three';
import type { QualitySettings } from '@/contracts';
import { PALETTES } from '../core/palettes';
import type { RenderContext } from '../core/types';

/** Look of the current frame. Views change these fields; the chain reads them on every render. */
export interface PostParams {
  exposure: number;
  /** 0 = fixed exposure (Transit), 1 = eye adaptation (Cruise). */
  autoExposure: number;
  /** Multiplier on the standard bloom. */
  bloom: number;
  /** 0..1, chromatic aberration. Set it to beta in Cruise, 0 in Transit. */
  aberration: number;
  /** Shadows are lifted toward this colour: the `deep` stop of the region palette, linear. */
  lift: Color;
  vignette: number;
  overlayGlow: number;
  /** 0..1, opacity of everything on the overlay layer. */
  overlay: number;
}

export function defaultPostParams(): PostParams {
  return {
    exposure: 1,
    autoExposure: 0,
    bloom: 1,
    aberration: 0,
    lift: PALETTES.indigo[0]!.clone(),
    vignette: 0.25,
    overlayGlow: 1,
    overlay: 1,
  };
}

export interface PostFilterInput {
  renderer: WebGLRenderer;
  /** Graded world without overlay, display-referred sRGB values in half float. */
  source: Texture;
  /** Must be filled completely, in the same encoding as `source`. */
  target: WebGLRenderTarget;
  width: number;
  height: number;
  params: PostParams;
  quality: QualitySettings;
}

/** Runs between the grade and FXAA, in registration order. */
export interface PostFilter {
  readonly id: string;
  enabled(quality: QualitySettings): boolean;
  setSize(width: number, height: number): void;
  render(input: PostFilterInput): void;
  dispose(): void;
}
export type PostFilterFactory = (ctx: RenderContext) => PostFilter;
