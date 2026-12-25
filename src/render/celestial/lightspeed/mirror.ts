import { BackSide, Mesh, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import { bowAt } from './trip';

/**
 * What the metal of a ship mirrors near light speed: blue light ahead, the ring's gold, and red behind. The element
 * itself is drawn for one camera only, so this plain dome stands in for it while a ship's surroundings are drawn.
 */
const TUNING = { radius: 5000, across: 48, down: 24 } as const;

export interface Mirrored {
  /** Round the ship. Show it only while the surroundings are drawn. */
  dome: Mesh;
  update(level: number, ahead: Vector3): void;
  dispose(): void;
}

export function createMirrored(): Mirrored {
  const uniforms = {
    ...{ uAhead: { value: new Vector3(0, 0, -1) }, uRing: { value: 1 } },
    ...{ uCover: { value: 0 }, uCloud: { value: 0 } },
  };
  const material = new ShaderMaterial({
    ...{ side: BackSide, depthWrite: false, transparent: true, uniforms },
    vertexShader:
      'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uAhead; uniform float uRing, uCover, uCloud; varying vec3 vD;
      void main() {
        float x = acos(clamp(dot(normalize(vD), uAhead), -1.0, 1.0)) / uRing;
        float ring = exp(-pow((x - 1.0) / 0.13, 2.0));
        vec3 c = vec3(0.30, 0.58, 1.35) * (2.4 * exp(-x * x * 9.0) + 0.3 * exp(-x * 1.5)) + vec3(1.0, 0.45, 0.15) * ring * 0.8
          + vec3(0.30, 0.05, 0.03) * uCloud * smoothstep(1.0, 1.4, x) * exp(-max(x - 1.4, 0.0) * 0.6)
          + vec3(0.9, 0.42, 0.18) * 0.35 * smoothstep(0.0, 1.0, -dot(normalize(vD), uAhead));
        gl_FragColor = vec4(c, uCover);
      }`,
  });
  const { radius, across, down } = TUNING;
  const dome = new Mesh(new SphereGeometry(radius, across, down), material);
  dome.name = 'light-speed-mirrored';
  dome.frustumCulled = false;
  dome.visible = false;
  return {
    dome,
    update(level, ahead) {
      const { ring, cover, cloud } = bowAt(level);
      uniforms.uAhead.value.copy(ahead);
      uniforms.uRing.value = ring;
      uniforms.uCover.value = cover;
      uniforms.uCloud.value = cloud;
    },
    dispose() {
      dome.geometry.dispose();
      material.dispose();
    },
  };
}
