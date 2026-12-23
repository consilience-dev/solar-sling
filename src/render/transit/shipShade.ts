import { GLSL3, Mesh, PlaneGeometry, ShaderMaterial } from 'three';

const TUNING = { darkness: 0.62, halo: 0.2 };

/**
 * A soft dark pool with a faint light edge, drawn under the saucer. Skies can be as bright as the hull,
 * and this is what keeps the ship findable there without recolouring either of them.
 */
export function createShipShade(): Mesh<PlaneGeometry, ShaderMaterial> {
  const mesh = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      name: 'ship-shade',
      glslVersion: GLSL3,
      uniforms: {
        uDarkness: { value: TUNING.darkness },
        uHalo: { value: TUNING.halo },
        uStrength: { value: 1 },
      },
      vertexShader: `out vec2 vUv;
        void main() {
          vUv = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `uniform float uDarkness;
        uniform float uHalo;
        uniform float uStrength;
        in vec2 vUv;
        out vec4 outColor;
        void main() {
          float r = length(vUv);
          float pool = uStrength * uDarkness * (1.0 - smoothstep(0.25, 1.0, r));
          float edge = uStrength * uHalo * exp(-pow((r - 0.62) * 9.0, 2.0));
          outColor = vec4(vec3(0.42, 0.8, 1.0) * edge + vec3(0.004, 0.004, 0.02) * pool, pool);
        }`,
      transparent: true,
      premultipliedAlpha: true, // three.js draws it after the hull, so the depth test keeps it underneath
      depthWrite: false,
    }),
  );
  mesh.name = 'ship-shade';
  mesh.frustumCulled = false;
  return mesh;
}
