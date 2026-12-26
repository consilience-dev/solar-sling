import { MeshPhysicalMaterial, Vector3 } from 'three';
import heatFrag from './glsl/ship-heat.frag.glsl?raw';

/** How hot the ship is, 0 to 1, and the unit vector from it to the star. */
export interface HeatUniforms {
  uHeat: { value: number };
  uHeatWay: { value: Vector3 };
}

export const heatUniforms = (): HeatUniforms => ({
  uHeat: { value: 0 },
  uHeatWay: { value: new Vector3(0, 0, 1) },
});

/** Lets a solid material of a hull glow with the heat. Glass stays clear, so that the crew can be seen. */
export function heated(material: unknown, uniforms: HeatUniforms): void {
  if (!(material instanceof MeshPhysicalMaterial) || material.transparent) return;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const place = '#include <emissivemap_fragment>';
    shader.fragmentShader = `uniform float uHeat;\nuniform vec3 uHeatWay;\n${shader.fragmentShader.replace(place, `${place}\n${heatFrag}`)}`;
  };
  material.customProgramCacheKey = () => 'ship-heat';
}
