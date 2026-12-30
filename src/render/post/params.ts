import type { Color, Texture, WebGLRenderer, WebGLRenderTarget } from 'three';
import type { QualitySettings } from '@/contracts';
import { PALETTES } from '../core/palettes';
import type { RenderContext } from '../core/types';

/** Look of the current frame. Views change these fields; the chain reads them on every render. */
export interface PostParams {
  exposure: number;
  /** Multiplier on the standard contrast. */
  contrast: number;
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
    contrast: 1,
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
  /** Must be filled completely, in the same encoding as `source`. `null` is the canvas, for final filters. */
  target: WebGLRenderTarget | null;
  /** Size of the target in pixels. */
  width: number;
  height: number;
  /** Final filters only: gameplay marks, linear and premultiplied, at canvas size. `null` when there are none. */
  overlay: Texture | null;
  params: PostParams;
  quality: QualitySettings;
}

/** World filters run between the grade and FXAA, in registration order. */
export interface PostFilter {
  readonly id: string;
  /**
   * `final` runs last and replaces FXAA, overlay glow and the output pass: it writes the canvas itself,
   * including overlay and dither. If several are enabled, the last registered wins. Default `world`.
   * `bend` moves the picture about, ship and stars too: it writes for each place the step, in shares of the picture, to
   * the place that is seen there. Its target is half as large as the world, and `source` means nothing to it.
   */
  readonly stage?: 'world' | 'final' | 'bend';
  /** Final filters only: render the world at this size instead of the tier's while the filter is enabled. */
  worldSize?(canvasWidth: number, canvasHeight: number): { width: number; height: number };
  enabled(quality: QualitySettings): boolean;
  /** World size in pixels. */
  setSize(width: number, height: number): void;
  render(input: PostFilterInput): void;
  dispose(): void;
}
export type PostFilterFactory = (ctx: RenderContext) => PostFilter;
