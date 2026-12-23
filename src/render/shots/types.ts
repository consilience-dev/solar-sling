import type { WebGLRenderer } from 'three';
import type { ShotContext as CoreShotContext, ShotDef as CoreShotDef } from '../core/types';

/** What the harness really passes: the shared ShotContext plus raw access for app and UI shots. */
export interface ShotContext extends CoreShotContext {
  canvas: HTMLCanvasElement;
  /** Same as `ctx.renderer`. Its drawing buffer is preserved. */
  renderer: WebGLRenderer;
  /** Overlay root for DOM content, laid out at the shot's full size. */
  ui: HTMLElement;
  scale: number;
}

export interface ShotDef extends Omit<CoreShotDef, 'setup'> {
  /** Builds the scene and draws exactly one frame. Must be deterministic: no clock, no Math.random. */
  setup(shot: ShotContext): Promise<void> | void;
}

export interface ShotStatus {
  ready: boolean;
  id: string;
  error?: string;
  /** Every known shot id, set by `?shot=` with an empty id. */
  ids?: string[];
  /** Shot files that could not be used, set together with `ids`. */
  problems?: Array<{ file: string; message: string }>;
  meta?: { width: number; height: number; expect: NonNullable<ShotDef['expect']> };
}

declare global {
  interface Window {
    __shot?: ShotStatus;
  }
}
