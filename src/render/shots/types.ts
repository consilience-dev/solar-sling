import type { WebGLRenderer } from 'three';

export interface ShotContext {
  canvas: HTMLCanvasElement;
  /** Sized to the shot times the requested scale. Its drawing buffer is preserved. */
  renderer: WebGLRenderer;
  /** Overlay root for DOM content, laid out at the shot's full size. */
  ui: HTMLElement;
  /** Drawing buffer size in pixels, after scaling. */
  width: number;
  height: number;
  scale: number;
}

export interface ShotDef {
  /** Must equal the file name: `<id>.shot.ts`. */
  id: string;
  /** Defaults to 1280 x 720. */
  width?: number;
  height?: number;
  /** Limits on the whole image, each 0..1. */
  expect?: { minLuma?: number; maxLuma?: number; minCoverage?: number; maxClipped?: number };
  /** Builds the scene and draws exactly one frame. Must be deterministic: no clock, no Math.random. */
  setup(ctx: ShotContext): Promise<void> | void;
}

export interface ShotStatus {
  ready: boolean;
  id: string;
  error?: string;
  meta?: { width: number; height: number; expect: NonNullable<ShotDef['expect']> };
}

declare global {
  interface Window {
    __shot?: ShotStatus;
  }
}
