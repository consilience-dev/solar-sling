import type { QualitySettings, QualityTier } from '@/contracts';

export interface TierSpec {
  /**
   * Range for dynamic resolution. `max` is the tier's nominal scale, a share of the world's own pixels, which are
   * `maxWorldDpr` for each CSS pixel at most. `min` counts pixels for each CSS pixel, so that a fine display does not
   * end up with a coarser picture than a plain one.
   */
  resolution: { min: number; max: number };
  /** Device pixel ratio used by the world. Extra display pixels are filled by upscaling. */
  maxWorldDpr: number;
  /** Device pixel ratio used by the canvas, and so by the overlay lines. */
  maxCanvasDpr: number;
  msaaSamples: 0 | 4;
  /** For the overlay. Its lines and rings smooth their own edges, so this only helps plain shapes. */
  overlaySamples: 0 | 2 | 4;
  bloomMips: number;
  backdropSize: number;
  /** null = billboards instead of raymarching. `scale` is relative to the world resolution. */
  nebula: { scale: number; steps: number } | null;
  pointStars: number;
  painterly: boolean;
  /** Multiplier on particle counts. */
  particles: number;
}

/** Art bible section 6. */
export const TIERS: Record<QualityTier, TierSpec> = {
  low: {
    // No lower: the saucer is what the player watches, and it turns to mush below this.
    resolution: { min: 0.6, max: 0.6 },
    maxWorldDpr: 1,
    maxCanvasDpr: 1,
    msaaSamples: 0,
    overlaySamples: 0,
    bloomMips: 4,
    backdropSize: 1024,
    nebula: null,
    pointStars: 4000,
    painterly: false,
    particles: 0.25,
  },
  medium: {
    resolution: { min: 0.6, max: 0.8 },
    maxWorldDpr: 1.25,
    maxCanvasDpr: 2,
    msaaSamples: 0,
    overlaySamples: 2,
    bloomMips: 5,
    backdropSize: 2048,
    nebula: { scale: 0.25, steps: 24 },
    pointStars: 8000,
    painterly: false,
    particles: 0.5,
  },
  high: {
    resolution: { min: 0.7, max: 1 },
    // At 1, a MacBook drew a quarter of its pixels. The rest up to its 2 is hard to see after the upscaling.
    maxWorldDpr: 1.5,
    maxCanvasDpr: 2,
    msaaSamples: 4,
    overlaySamples: 4,
    bloomMips: 6,
    backdropSize: 2048,
    nebula: { scale: 0.5, steps: 40 },
    pointStars: 16000,
    painterly: true,
    particles: 1,
  },
  ultra: {
    resolution: { min: 0.75, max: 1 },
    maxWorldDpr: 2,
    maxCanvasDpr: 2,
    msaaSamples: 4,
    overlaySamples: 4,
    bloomMips: 6,
    backdropSize: 4096,
    nebula: { scale: 0.5, steps: 64 },
    pointStars: 32000,
    painterly: true,
    particles: 1.5,
  },
};

/** Settings for a tier with every other option at its default. */
export function defaultQuality(tier: QualityTier): QualitySettings {
  return {
    tier,
    resolutionScale: TIERS[tier].resolution.max,
    painterly: TIERS[tier].painterly,
    pixelMode: false,
    bloom: 1,
    reducedFlashing: false,
    exactBeaming: false,
    shake: 1,
  };
}
