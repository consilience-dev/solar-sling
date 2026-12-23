import { type Camera, type IUniform, Vector3, Vector4 } from 'three';
import type { LightInfo } from '../../core/types';
import chunk from './glsl/small-body-light.glsl?raw';

const TUNING = {
  /** Share of light that always comes from beside the camera, so a backlit object never turns black. */
  keyShare: 0.3,
  keyDirection: [-0.45, 0.75, 0.5],
};

/** GLSL chunk name and source for `RenderContext.registerChunk`. */
export const LIGHT_CHUNK = ['small-body-light', chunk] as const;

const SLOTS = 4;

/** Uniforms for the toon lighting shared by rocks and stations. */
export class LightRig {
  readonly uniforms: Record<'uLightPos' | 'uLightColor' | 'uKey', IUniform> = {
    /** World position, and weight. The weights and the key light sum to 1. */
    uLightPos: { value: Array.from({ length: SLOTS }, () => new Vector4(0, 0, 1, 0)) },
    uLightColor: { value: Array.from({ length: SLOTS }, () => new Vector3()) },
    /** World direction, and weight. */
    uKey: { value: new Vector4(0, 0, 1, 1) },
  };
  private readonly key = new Vector3();

  update(lights: readonly LightInfo[], camera: Camera): void {
    let total = 0;
    for (let i = 0; i < SLOTS; i++) total += Math.max(lights[i]?.intensity ?? 0, 0);
    for (let i = 0; i < SLOTS; i++) {
      const light = lights[i];
      const pos = this.uniforms.uLightPos.value[i] as Vector4;
      pos.w = 0;
      if (!light || total <= 0) continue;
      const { x, y, z } = light.position;
      pos.set(x, y, z, ((1 - TUNING.keyShare) * Math.max(light.intensity, 0)) / total);
      const { r, g, b } = light.color;
      // Some scenes brighten their light colours for planets. Paint and stripes wash out unless the peak stays at 1.
      (this.uniforms.uLightColor.value[i] as Vector3)
        .set(r, g, b)
        .divideScalar(Math.max(r, g, b, 1));
    }
    this.key.fromArray(TUNING.keyDirection).transformDirection(camera.matrixWorld);
    const { x, y, z } = this.key;
    (this.uniforms.uKey.value as Vector4).set(x, y, z, total > 0 ? TUNING.keyShare : 1);
  }
}
