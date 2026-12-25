import {
  type BufferGeometry,
  GLSL3,
  Group,
  Mesh,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  type Texture,
  Vector3,
} from 'three';
import { THROUGH } from './film';
import ballFrag from './glsl/ball.frag.glsl?raw';
import ballVert from './glsl/ball.vert.glsl?raw';
import {
  type GateUniforms,
  join,
  LAMP,
  lamp,
  lampMaterial,
  metal,
  over,
  type Pair,
  parts,
  plate,
  stud,
} from './parts';
import type { Design } from './types';

/**
 * Three rings turn round each other like a gyroscope, with a ball of caught starlight between them. When it is full
 * they swing into one plane, and the ball bursts open into a window.
 */
const TUNING = {
  /** From where to where each ring reaches, and half its depth, radii. */
  rings: [
    { r: [1.0, 1.052], deep: 0.05 },
    { r: [1.064, 1.126], deep: 0.058 },
    { r: [1.138, 1.21], deep: 0.066 },
  ] as { r: Pair; deep: number }[],
  /** How each is tilted when shut, the way of its axis, rad, and how fast it turns, rad/s. */
  tilt: [1.25, 1.05, 0.42],
  axis: [0.35, 1.75, 2.7],
  spin: [0.42, -0.3, 0.16],
  /** They swing past the plane once, by this share. */
  past: 0.12,
  ball: 0.8,
};
const TURN = Math.PI * 2;
const soft = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

export function createRings(uniforms: GateUniforms, map: Texture): Design {
  const object = new Group();
  const bright = metal('#a3adc2', 0.23, uniforms);
  const navy = metal('#2c418c', 0.2, uniforms);
  const gold = metal('#e0a868', 0.18, uniforms);
  const dark = metal('#2a3044', 0.42, uniforms);
  const lights = lampMaterial(uniforms);
  const covers = [bright, navy, bright];

  const rings = TUNING.rings.map(({ r: [r0, r1], deep }, k) => {
    const ring = new Group();
    const add = (all: BufferGeometry[], material: typeof bright | typeof lights) => {
      const mesh = new Mesh(join(all), material);
      mesh.frustumCulled = false;
      ring.add(mesh);
    };
    const wide = r1 - r0;
    const at = (x: number) => r0 + wide * x;
    const count = [18, 12, 16][k]!;
    const sides = [1, -1] as const;
    add([plate([at(0.06), at(0.94)], [-deep * 0.72, deep * 0.72], [0, TURN], 0.004)], dark);
    add(
      sides.flatMap((side) =>
        parts(count, 0.012).flatMap(([a, b], i) =>
          i % 3 === 0
            ? [plate([at(0), at(1)], over(side, deep * 0.35, deep * 1.12), [a, b], 0.007)]
            : [
                plate([at(0), at(0.36)], over(side, deep * 0.35, deep), [a, b], 0.006),
                plate([at(0.62), at(1)], over(side, deep * 0.35, deep), [a, b], 0.006),
              ],
        ),
      ),
      covers[k]!,
    );
    add(
      [
        ...sides.map((side) =>
          plate([at(0.42), at(0.46)], over(side, deep * 0.6, deep * 0.9), [0, TURN], 0.002),
        ),
        // A belt round the outside, and clamps over it.
        plate([r1 - 0.004, r1 + 0.005], [-deep * 0.16, deep * 0.16], [0, TURN], 0.002),
        ...parts(count / 2, 0.24).map((a) =>
          plate([r1 - 0.01, r1 + 0.01], [-deep * 0.5, deep * 0.5], a, 0.004),
        ),
        // The bearings on its axis.
        ...sides.flatMap((side) =>
          [0, Math.PI].flatMap((a) => [
            stud(at(0.5), a, over(side, deep, deep * 1.45), wide * 0.46, 28),
            stud(at(0.5), a, over(side, deep * 1.4, deep * 1.62), wide * 0.24, 6),
          ]),
        ),
      ],
      gold,
    );
    add(
      sides.flatMap((side) =>
        parts(count, 0.05).flatMap(([a, b], i) => {
          if (i % 3 === 0) return [];
          // The middle ring is the gauge.
          if (k !== 1)
            return [lamp([at(0.49), at(0.56)], side, deep * 0.74, [a, b], LAMP.state, 0.9)];
          return Array.from({ length: 6 }, (_, j) => {
            const one = (b - a) / 6;
            return lamp(
              [at(0.47), at(0.6)],
              side,
              deep * 0.74,
              [a + one * j + 0.006, a + one * (j + 1) - 0.006],
              LAMP.gauge,
            );
          });
        }),
      ),
      lights,
    );
    object.add(ring);
    return ring;
  });

  const ball = new Mesh(
    new SphereGeometry(1, 64, 40),
    new ShaderMaterial({
      ...{ name: 'gate-ball', glslVersion: GLSL3, transparent: true, depthWrite: false },
      uniforms: { ...uniforms, uMap: { value: map } },
      ...{ vertexShader: ballVert, fragmentShader: ballFrag },
    }),
  );
  ball.renderOrder = 41;
  ball.frustumCulled = false;
  object.add(ball);

  const [axis, turn, own, forth] = [
    new Vector3(),
    new Quaternion(),
    new Quaternion(),
    new Vector3(0, 0, 1),
  ];
  return {
    ...{ object, metals: [bright, navy, gold, dark], through: THROUGH.window },
    update({ open, time }) {
      const { tilt, axis: ways, spin, past, ball: wide } = TUNING;
      for (const [k, ring] of rings.entries()) {
        const x = soft((open - 0.06 * k) / 0.8);
        const swing = 1 - x - past * Math.sin(Math.PI * Math.min(1, x)) * x;
        // The axis goes round, so that the cage is never at rest.
        const a = ways[k]! + spin[k]! * time;
        axis.set(Math.cos(a), Math.sin(a), 0);
        turn.setFromAxisAngle(axis, tilt[k]! * swing);
        own.setFromAxisAngle(forth, a * 0.6);
        ring.quaternion.copy(turn).multiply(own);
      }
      const grown = soft((open - 0.25) / 0.6);
      ball.scale.setScalar(wide + (1 - wide) * grown);
      ball.scale.z *= 1 - 0.98 * grown;
      ball.visible = grown < 1;
      return soft((open - 0.3) / 0.6);
    },
  };
}
