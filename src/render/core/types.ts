// Canonical content of src/render/core/types.ts. Item R1 commits it. Any render item that starts before R1 is
// merged creates the file with exactly this content so the branches merge cleanly.
//
// World conventions:
//   Transit scene: sim (x, y) maps to world (x, y, 0). 1 su = 1 world unit. Camera sits on +Z looking down -Z, +Y is up-screen (coreward).
//                  A body's local +Z is the orbital-plane normal, pointing at the Transit camera.
//   Cruise scene:  sim (x, y, z) maps to world (x, y, -z). 1 cu = 1 world unit. Forward (coreward) is -Z, +Y is up.
//   All colours are linear; all materials write HDR values (stars > 4.0 at the core).
import type * as THREE from 'three';
import type { BodySpec, BodyVisual, QualitySettings } from '@/contracts';
import type { BakeQueue } from './bakeQueue';

export interface SharedUniforms {
  uTime: THREE.IUniform<number>;
  uResolution: THREE.IUniform<THREE.Vector2>;
  /** Relativity (05-relativity-spec §4). uRelBeta = 0 in Transit. */
  uRelBetaDir: THREE.IUniform<THREE.Vector3>;
  uRelBeta: THREE.IUniform<number>;
  uRelGamma: THREE.IUniform<number>;
  uRelBeam: THREE.IUniform<number>;
  /** How far the eye has opened for a dark sky. 1 is normal. Stars and Milky Way are this much brighter. */
  uRelEye: THREE.IUniform<number>;
  uRelCamPos: THREE.IUniform<THREE.Vector3>;
  uBlackbodyLUT: THREE.IUniform<THREE.Texture | null>;
  uSpectrumLUT: THREE.IUniform<THREE.Texture | null>;
  uBlueNoise: THREE.IUniform<THREE.Texture | null>;
  /** The world's picture while the stars are drawn over it: its alpha hides them. See `star-cover.glsl`. */
  uCover: THREE.IUniform<THREE.Texture | null>;
}

export interface RenderContext {
  renderer: THREE.WebGLRenderer;
  quality: QualitySettings;
  /** One object shared by every material: spread it into ShaderMaterial.uniforms. */
  shared: SharedUniforms;
  /** Whatever is painted into a texture over several frames takes its turn here. */
  bakes: BakeQueue;
  /** Resolve `#include <chunk>` against the shared chunk library. */
  glsl(source: string): string;
  /** Register a shared GLSL chunk under a name (no angle brackets). */
  registerChunk(name: string, source: string): void;
}

export interface LightInfo {
  position: THREE.Vector3;
  /** Linear RGB, normalised so the largest channel is 1. */
  color: THREE.Color;
  intensity: number;
  radius: number;
}

export interface BodyViewFrame {
  time: number;
  dt: number;
  /** Light-emitting bodies, brightest first, at most 4. */
  lights: readonly LightInfo[];
  camera: THREE.Camera;
  /** 0 = Transit top-down map, 1 = Cruise chase view. */
  modeBlend: number;
}

export interface BodyView {
  /** Root object. The owning scene sets its position every frame. */
  readonly object: THREE.Object3D;
  /** `radius` is the body's current collision radius in world units (it can pulse). */
  update(frame: BodyViewFrame, radius: number): void;
  dispose(): void;
}

export type BodyViewFactory<V extends BodyVisual = BodyVisual> = (
  body: BodySpec,
  visual: V,
  ctx: RenderContext,
) => BodyView;

/** Passed to shot setup functions (src/render/shots). */
export interface ShotContext {
  ctx: RenderContext;
  width: number;
  height: number;
  /** Render a scene through the full post chain to the canvas. */
  present(
    scene: THREE.Scene,
    camera: THREE.Camera,
    opts?: { exposure?: number; bloom?: number; painterly?: boolean; pixelMode?: boolean },
  ): void;
  /** Deterministic RNG seed for the shot. */
  seed: number;
}
export interface ShotDef {
  id: string;
  width?: number;
  height?: number;
  expect?: { minLuma?: number; maxLuma?: number; minCoverage?: number; maxClipped?: number };
  setup(shot: ShotContext): Promise<void> | void;
}
