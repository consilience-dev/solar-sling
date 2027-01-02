import {
  AdditiveBlending,
  DoubleSide,
  GLSL3,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector4,
} from 'three';

/**
 * The field in the mouth of the hangar. It keeps the air in and lets ships through. It has power of its own, so it stands
 * steady when the ship's great shield is long gone. Hardly seen at rest, it lights up where a ship goes through.
 */
const TUNING = {
  /** The open mouth in the left flank, a little outside it: across, up, along, and its length and height. */
  mouth: { at: [-6.17, -0.55, 2.9], long: 4.4, high: 0.95 },
  /** How many ships at once it answers, and how large its cells are. */
  ships: 3,
  cell: 0.085,
  /** Its light at rest in the open, along its frame, and how much more a ship gives it. */
  rest: 0.05,
  frame: 0.5,
  passed: 2.6,
  /** How fast the ring runs out from a ship, units a second, and how fast that fades. */
  runs: 3.4,
  fades: 2.3,
} as const;
/** A ship that goes through: seconds since then, and where along the ship and how high. */
export interface Pass {
  since: number;
  z: number;
  y: number;
}
export const MOUTH = TUNING.mouth;
const f = (x: number) => x.toFixed(4);

export interface Field {
  mesh: Mesh;
  /** None: it is not there, as in the older film. */
  update(passes: readonly Pass[] | undefined): void;
}
export function hangarField(): Field {
  const { mouth, ships, cell, rest, frame, passed, runs, fades } = TUNING;
  const uPass = { value: Array.from({ length: ships }, () => new Vector4(0, 0, -9, 0)) };
  const m = new ShaderMaterial({
    ...{ glslVersion: GLSL3, side: DoubleSide, transparent: true, depthWrite: false },
    ...{ blending: AdditiveBlending, uniforms: { uPass } },
    vertexShader:
      'out vec2 vAt; void main() { vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `in vec2 vAt; out vec4 outColor; uniform vec4 uPass[${ships}];
      float hexAt(vec2 p) { p = abs(p); return max(dot(p, vec2(0.5, 0.8660254)), p.x); }
      // How near the edge of its cell a place is: 0 in the middle, 1 at the edge.
      float cells(vec2 p) { vec2 r = vec2(1.0, 1.7320508), h = r * 0.5, a = mod(p, r) - h, b = mod(p - h, r) - h; return 2.0 * hexAt(dot(a, a) < dot(b, b) ? a : b); }
      void main() {
        vec2 half1 = vec2(${f(mouth.long / 2)}, ${f(mouth.high / 2)}), in1 = half1 - abs(vAt); float edge = min(in1.x, in1.y);
        float line = cells(vAt / ${f(cell)}), wide = fwidth(line), grid = mix(smoothstep(0.86 - wide, 0.96, line), 0.16, smoothstep(0.25, 0.9, wide));
        float light = ${f(rest)} * (0.5 + 1.6 * grid) + ${f(frame)} * exp(-edge / 0.05);
        for (int i = 0; i < ${ships}; i++) {
          float s = uPass[i].z; if (s < -0.05 || s > 3.0) continue;
          float far = length((vAt - uPass[i].xy) * vec2(1.0, 1.25)), ring = far - 0.42 - ${f(runs)} * max(s, 0.0), on = exp(-max(s, 0.0) * ${f(fades)}) * smoothstep(-0.05, 0.0, s);
          light += ${f(passed)} * on * (exp(-abs(ring) * 9.0) * (0.25 + 1.5 * grid) + 0.5 * exp(-far * 2.2) * grid);
        }
        outColor = vec4(mix(vec3(0.16, 0.5, 1.15), vec3(0.75, 1.15, 1.6), clamp(light * 0.35, 0.0, 1.0)) * light, 1.0);
      }`,
  });
  const mesh = new Mesh(new PlaneGeometry(mouth.long, mouth.high), m);
  // Its left and right run along the ship.
  mesh.rotation.y = -Math.PI / 2;
  mesh.position.set(...mouth.at);
  mesh.visible = false;
  return {
    mesh,
    update(passes) {
      mesh.visible = passes !== undefined;
      for (const [i, to] of uPass.value.entries()) {
        const p = passes?.[i];
        if (p) to.set(p.z - mouth.at[2], p.y - mouth.at[1], p.since, 0);
        else to.set(0, 0, -9, 0);
      }
    },
  };
}
