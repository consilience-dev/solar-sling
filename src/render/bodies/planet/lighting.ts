import { Color, Vector3 } from 'three';
import type { LightInfo } from '../../core/types';

const TUNING = {
  /** HDR brightness of a white surface facing the strongest light. */
  keyLight: 2.1,
  /** How far the light leans toward the camera in the top-down map, so more than half the disc is lit. */
  mapLift: 0.5,
};

export const MAX_PLANET_LIGHTS = 2;

export interface PlanetLights {
  dirs: Vector3[];
  colors: Color[];
}

export function makePlanetLights(): PlanetLights {
  return {
    dirs: Array.from({ length: MAX_PLANET_LIGHTS }, () => new Vector3(0, 0, 1)),
    colors: Array.from({ length: MAX_PLANET_LIGHTS }, () => new Color(0, 0, 0)),
  };
}

/**
 * Fills directions and colours for the two lights that matter most at `center`.
 * Weights follow intensity / distance² and are normalised so the strongest light is always full
 * strength: far-out planets stay readable, and a second sun fades in and out smoothly.
 */
export function updatePlanetLights(
  out: PlanetLights,
  lights: readonly LightInfo[],
  center: Vector3,
  towardCamera: Vector3,
  modeBlend: number,
): void {
  let first = -1;
  let second = -1;
  let firstWeight = 0;
  let secondWeight = 0;
  for (let i = 0; i < lights.length; i++) {
    const l = lights[i]!;
    const weight = l.intensity / Math.max(l.position.distanceToSquared(center), 1e-6);
    if (weight > firstWeight) {
      second = first;
      secondWeight = firstWeight;
      first = i;
      firstWeight = weight;
    } else if (weight > secondWeight) {
      second = i;
      secondWeight = weight;
    }
  }
  const lift = TUNING.mapLift * (1 - modeBlend);
  for (let slot = 0; slot < MAX_PLANET_LIGHTS; slot++) {
    const index = slot === 0 ? first : second;
    const color = out.colors[slot]!;
    if (index < 0) {
      color.setRGB(0, 0, 0);
      continue;
    }
    const light = lights[index]!;
    const share = slot === 0 ? 1 : secondWeight / firstWeight;
    color.copy(light.color).multiplyScalar(TUNING.keyLight * share);
    out.dirs[slot]!.subVectors(light.position, center)
      .normalize()
      .addScaledVector(towardCamera, lift)
      .normalize();
  }
}
