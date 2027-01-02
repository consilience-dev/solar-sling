import { Matrix4, Quaternion, Vector3 } from 'three';
import { derive, makeRng } from '@/core/prng';
import { APART, TANK } from './script';

/**
 * How the Titan goes to pieces in the newer film: into parts of very different sizes, each a real part of the ship with
 * its plates, decks and frames, bent by the blow. A place belongs to the part whose middle is nearest, where a part with
 * more weight reaches further. Nothing slows them: each keeps the speed and the turn it got.
 */
const TUNING = {
  /** Middles along each hull: across, up, from where to where along the ship, and how many. */
  hulls: [
    { at: [0, 0.2], from: -19, to: 17, many: 7 },
    { at: [-4.4, -0.5], from: -8, to: 12, many: 4 },
    { at: [3.9, 0], from: -14, to: 11, many: 4 },
  ],
  /** How far a middle strays, across and along. */
  strays: [1.1, 1.3],
  /** How much further the largest reach, and how rare they are. */
  weight: { most: 16, rare: 1.5 },
  /** One damaged part that stays large: rooms, a length of hallway and the hatches behind the tower's foot. */
  kept: { at: [-0.6, 0.9, 5.2], weight: 15 },
  /** Units a second: away from the axis, along the ship away from where it began, and by chance. Light ones fly faster. */
  out: [0.7, 4.2],
  along: 0.1,
  chance: 0.7,
  /** Radians a second. */
  spin: [0.035, 0.22],
} as const;

export const CELLS = TUNING.hulls.reduce((n, h) => n + h.many, 1);
export interface Cell {
  at: Vector3;
  weight: number;
  go: Vector3;
  axis: Vector3;
  spin: number;
}
export const cells: readonly Cell[] = (() => {
  const rng = makeRng(derive(0, 'attack-shatter'));
  const { hulls, strays, weight, kept, out, along, chance, spin } = TUNING;
  const some = () => new Vector3(rng.normal(), rng.normal(), rng.normal());
  const make = (at: Vector3, axis: Vector3, w: number): Cell => {
    // 0 for the largest, 1 for the smallest.
    const light = 1 - Math.min(1, w / weight.most);
    const go = at.clone().sub(axis).setZ(0);
    go.addScaledVector(some().setZ(0), 0.5).normalize();
    go.multiplyScalar(out[0] + (out[1] - out[0]) * light * light * rng.range(0.3, 1));
    go.z += (at.z - TANK.z) * along * (0.5 + 0.5 * light);
    go.addScaledVector(some(), chance * light);
    return {
      at,
      weight: w,
      go,
      axis: some().normalize(),
      spin: spin[0] + (spin[1] - spin[0]) * light * rng.range(0.25, 1),
    };
  };
  const all = hulls.flatMap(({ at: [x, y], from, to, many }) =>
    Array.from({ length: many }, (_, i) => {
      const z = from + ((i + 0.5) / many) * (to - from);
      const at = new Vector3(x, y, z);
      at.add(
        new Vector3(
          rng.normal() * strays[0],
          rng.normal() * strays[0] * 0.6,
          rng.normal() * strays[1],
        ),
      );
      return make(at, new Vector3(0, 0, 0), weight.most * rng.float() ** weight.rare);
    }),
  );
  return [make(new Vector3(...kept.at), new Vector3(), kept.weight), ...all];
})();
const q = new Quaternion();
const back = new Matrix4();
const p = new Vector3();
/** Where a part is so long after the break, from where it was on the ship. */
export function cellPose({ at, go, axis, spin }: Cell, since: number, out: Matrix4): Matrix4 {
  const age = Math.max(0, since);
  out.makeRotationFromQuaternion(q.setFromAxisAngle(axis, spin * age));
  out.setPosition(p.copy(at).addScaledVector(go, age));
  return out.multiply(back.makeTranslation(-at.x, -at.y, -at.z));
}
APART.carries = (since, out) => cellPose(cells[0]!, since, out);

/** For the shader: which part a place belongs to, how far it is from that part's torn edge, and how it is bent. */
export const SHATTER = `
  uniform vec4 uShard[${CELLS}]; uniform mat4 uShardPose[${CELLS}];
  float bEdge = 9.0; int bCell = 0;
  // The borders are no planes: the metal tears where it is weak.
  vec3 strayed(vec3 p) { return p + (vec3(soft7(p * 0.55), soft7(p * 0.55 + 11.0), soft7(p * 0.55 + 23.0)) - 0.5) * 3.2; }
  int cellAt(vec3 p) {
    p = strayed(p); int best = 0; float least = 1e9;
    for (int i = 0; i < ${CELLS}; i++) { vec3 d = p - uShard[i].xyz; float far = dot(d, d) - uShard[i].w; if (far < least) { least = far; best = i; } }
    return best;
  }
  float edgeAt(vec3 p, int own) {
    p = strayed(p); vec3 c = uShard[own].xyz, d = p - c; float mine = dot(d, d) - uShard[own].w, edge = 9.0;
    for (int i = 0; i < ${CELLS}; i++) if (i != own) { vec3 e = p - uShard[i].xyz; edge = min(edge, (dot(e, e) - uShard[i].w - mine) / (2.0 * distance(c, uShard[i].xyz))); }
    return edge;
  }
  vec3 bentBy(vec3 p, int own, float age) {
    if (age <= 0.0) return p;
    vec3 c = uShard[own].xyz, q = p - c, r = fract(sin(c * 7.3 + c.zxy * 3.1) * 437.5) - 0.5; vec3 a = normalize(r + vec3(0.0, 0.0, 0.3)), n = normalize(cross(a, vec3(0.3, 0.9, 0.2)));
    float much = smoothstep(0.0, 0.7, age) * (own == 0 ? 0.25 : 1.0), l = dot(q, a), turn = l * r.x * 0.34 * much, s = sin(turn), k = cos(turn);
    q = q * k + cross(a, q) * s + a * dot(a, q) * (1.0 - k);
    q += n * l * l * (r.y * 0.16) * much + (vec3(soft7(p * 1.1), soft7(p * 1.1 + 7.0), soft7(p * 1.1 + 19.0)) - 0.5) * 0.7 * much;
    return c + q;
  }`;
