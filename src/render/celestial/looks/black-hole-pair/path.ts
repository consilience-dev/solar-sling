/**
 * The way of light past any number of holes, in the same steps as `holes.frag.glsl`, for the tests. Round one hole it is
 * exact: x'' = -1.5 h L² x / r⁵, where L is the turn that light has about that hole. Round several their bends are added
 * up, which is a good sum far from both and only a likeness between two that nearly touch.
 */
export type Vec = [number, number, number];
export interface Hole {
  at: Vec;
  /** Of the horizon. */
  radius: number;
}

export const PATH = { steps: 150, fine: 0.13, least: 0.015, wide: 0.22 };

const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const plus = (a: Vec, b: Vec, by: number): Vec => [
  a[0] + b[0] * by,
  a[1] + b[1] * by,
  a[2] + b[2] * by,
];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function bendAt(p: Vec, v: Vec, holes: readonly Hole[]): Vec {
  let a: Vec = [0, 0, 0];
  for (const { at, radius } of holes) {
    const d = minus(p, at);
    const rr = dot(d, d);
    const turn = rr * dot(v, v) - dot(d, v) ** 2;
    a = plus(a, d, (-1.5 * radius * turn) / rr ** 2.5);
  }
  return a;
}

/** The direction in which light that is followed backward from an eye gets away, or null if a hole has it. */
export function follow(eye: Vec, ray: Vec, holes: readonly Hole[], end: number): Vec | null {
  let [p, v] = [eye, ray];
  for (let i = 0; i < PATH.steps; i++) {
    let step = Number.POSITIVE_INFINITY;
    for (const { at, radius } of holes) {
      const d = minus(p, at);
      const r = Math.sqrt(dot(d, d));
      if (r < radius) return null;
      const near = PATH.fine * Math.max(r - 0.7 * radius, 0) + PATH.least * radius;
      step = Math.min(step, r > 8 * radius ? PATH.wide * r : near);
    }
    const a = bendAt(p, v, holes);
    const half = plus(v, a, step / 2);
    const middle = plus(p, v, step / 2);
    p = plus(p, half, step);
    v = plus(v, bendAt(middle, half, holes), step);
    if (dot(p, p) > end * end && dot(p, v) > 0) break;
  }
  const long = Math.sqrt(dot(v, v));
  return [v[0] / long, v[1] / long, v[2] / long];
}
