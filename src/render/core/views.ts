import type { Camera, Scene } from 'three';
import type { CruiseView, FrameInfo, TransitView } from '@/contracts';
import type { PostParams } from '../post/params';
import type { RenderContext } from './types';

/** What a Transit or Cruise view gets from the renderer. */
export interface ViewHost {
  readonly ctx: RenderContext;
  /** This view's own look: exposure, lift colour, aberration and so on. Change it at any time. */
  readonly post: PostParams;
  /** 0 = Transit map, 1 = Cruise chase. For BodyViewFrame.modeBlend. */
  readonly modeBlend: number;
  /** Canvas width divided by height. */
  readonly aspect: number;
}

/** What the renderer needs from a view on top of the contract. */
export interface SceneSource {
  readonly scene: Scene;
  readonly camera: Camera;
  /** The canvas or the internal resolution changed. `heightPx` is the canvas height, as the overlay sees it. */
  resize?(aspect: number, heightPx: number): void;
  /** Runs before the main pass, for half-resolution volumes and other offscreen work. */
  prepare?(frame: FrameInfo): void;
  /** The GPU lost everything. three.js re-uploads its own objects; redraw baked textures here. */
  contextRestored?(): void;
}
export type TransitSceneView = TransitView & SceneSource;
export type CruiseSceneView = CruiseView & SceneSource;

type Factory<V> = (host: ViewHost) => V;
const registered: {
  transit: Factory<TransitSceneView> | null;
  cruise: Factory<CruiseSceneView> | null;
} = { transit: null, cruise: null };

/** Call at module load, before GameRenderer.init. Without it a simple debug view is used. */
export function registerTransitView(factory: Factory<TransitSceneView>): void {
  registered.transit = factory;
}
export function registerCruiseView(factory: Factory<CruiseSceneView>): void {
  registered.cruise = factory;
}
export const viewFactories = (): Readonly<typeof registered> => registered;
