import { Euler, Matrix4, Quaternion, Vector3 } from 'three';

/**
 * What happens when, in seconds, and where, in the home ship's own frame: one unit is 10 m, its nose toward -z. All of it
 * is worked out from the time alone, so the scene can be stopped, wound back and looked at from anywhere.
 */
export const WHEN = {
  /** The claw's shadow falls on the ship, and leaves it. */
  dusk: 8.2,
  dawn: 12.6,
  /** Its heart gathers fire, then the beam meets the shield, which gives way. */
  charge: 14.2,
  beam: 18.4,
  shieldFails: 20.6,
  shieldGone: 21.8,
  /** The beam goes through the ship, and then along it. */
  pierce: 21.9,
  sweep: 22.6,
  sweepEnd: 26.6,
  beamEnd: 26.9,
  /** The ship gives way behind the hangar, then in front of it. */
  breakAft: 26.4,
  breakFore: 27.6,
  /** Fuel sprays out. Then it and its oxygen meet. */
  plume: 30.4,
  blast: 31.9,
  /** The last lamps. */
  dark: 42,
  end: 48,
} as const;

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const SUN = v(-0.95, 0.75, 0.12).normalize();
/** The middle of the tank that goes up. */
export const TANK = v(0, 0, 10.4);

// ---- The claw ----

const CLAW_AT: readonly (readonly [number, number, number, number])[] = [
  [4, -2700, 900, -1500],
  [7, -1450, 640, -640],
  [10, -600, 440, 30],
  [13, 120, 330, 430],
  [16, 540, 205, 560],
  [19, 572, 178, 566],
  [48, 540, 172, 540],
];
const CLAW_TURN: readonly (readonly [number, number, number, number])[] = [
  [4, 0.25, 1.05, -0.5],
  [7, 0.3, 1.2, -0.45],
  [10, 0.35, 2.0, -0.3],
  [13, 0.2, 3.3, 0.1],
  [16, 0.12, 3.75, 0.33],
  [19, 0.1, 3.783, 0.35],
  [48, 0.08, 3.81, 0.33],
];
/** A smooth way through the places of `keys`, each a time and three numbers. */
function along(
  keys: readonly (readonly [number, number, number, number])[],
  t: number,
  out: Vector3,
): Vector3 {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1]![0]) i++;
  const [a, b, c, d] = [
    keys[Math.max(0, i - 1)]!,
    keys[i]!,
    keys[i + 1]!,
    keys[Math.min(keys.length - 1, i + 2)]!,
  ];
  const h = c[0] - b[0];
  const u = clamp01((t - b[0]) / h);
  const slope = (p: typeof a, q: typeof a, k: number) =>
    q[0] === p[0] ? 0 : (q[k]! - p[k]!) / (q[0] - p[0]);
  const at = (k: number) => {
    const [m0, m1] = [slope(a, c, k) * h, slope(b, d, k) * h];
    const [u2, u3] = [u * u, u * u * u];
    return (
      (2 * u3 - 3 * u2 + 1) * b[k]! +
      (u3 - 2 * u2 + u) * m0 +
      (3 * u2 - 2 * u3) * c[k]! +
      (u3 - u2) * m1
    );
  };
  return out.set(at(1), at(2), at(3));
}
const turn = new Vector3();
const euler = new Euler();
/** Where the claw is. Its fire, from which the beam comes, is in its middle. */
export function clawPose(t: number, at: Vector3, way: Quaternion): void {
  along(CLAW_AT, t, at);
  along(CLAW_TURN, t, turn);
  way.setFromEuler(euler.set(turn.x, turn.y, turn.z, 'YXZ'));
}

// ---- The cut ----

/** The beam's end runs from the first of these to the last. */
export const CUT = { from: v(1.1, 1.55, 6.4), to: v(0.7, 1.15, -9.5), width: 0.24 } as const;
export const SOURCE = (() => {
  const p = new Vector3();
  clawPose((WHEN.sweep + WHEN.sweepEnd) / 2, p, new Quaternion());
  return p;
})();
/** Where the beam goes, through the ship. */
export const BEAM_WAY = CUT.from.clone().lerp(CUT.to, 0.5).sub(SOURCE).normalize();
const run = CUT.to.clone().sub(CUT.from);
/** The flat place that the beam sweeps through, and how to read from a point how far along the sweep it is, 0 to 1. */
export const CUT_FACE = run.clone().cross(BEAM_WAY).normalize();
export const CUT_RUN = (() => {
  const side = run.clone().addScaledVector(BEAM_WAY, -run.dot(BEAM_WAY));
  return side.divideScalar(side.dot(run));
})();
/** How far along the cut the beam is. */
export const cutAt = (t: number) => clamp01((t - WHEN.sweep) / (WHEN.sweepEnd - WHEN.sweep));
/** When the beam comes to a place on the cut. */
export const cutTime = (u: number) => WHEN.sweep + u * (WHEN.sweepEnd - WHEN.sweep);
export const cutPoint = (u: number, out = new Vector3()) => out.copy(CUT.from).lerp(CUT.to, u);

/** The shield: an egg round the ship. */
export const SHIELD = { at: v(0, 0, -1), r: v(10.5, 9.5, 25) } as const;
/** Where the beam meets it, aiming at the first place it will cut. */
export const SHIELD_HIT = (() => {
  const d = CUT.from.clone().sub(SOURCE).normalize();
  const o = SOURCE.clone().sub(SHIELD.at).divide(SHIELD.r);
  const e = d.clone().divide(SHIELD.r);
  const [a, b, c] = [e.dot(e), o.dot(e), o.dot(o) - 1];
  const s = (-b - Math.sqrt(b * b - a * c)) / a;
  return SOURCE.clone().addScaledVector(d, s);
})();

// ---- The break ----

/** The parts the ship comes apart into. */
export const PIECES = ['nose', 'middle', 'stern', 'left', 'right', 'engines'] as const;
const FORE = -5.6;
const AFT = 7.4;
/** Which part a bit belongs to, by its middle. `chance` 0 to 1 makes the edges ragged. */
export function pieceOf(x: number, y: number, z: number, chance: number): number {
  const jag = (chance - 0.5) * 1.8 + 0.5 * Math.sin(x * 2.3 + y * 3.1);
  if (z > 14.8) return 5;
  if (z > AFT + jag) return 2;
  if (x < -2.45) return 3;
  if (x > 2.6) return 4;
  return z < FORE + jag ? 0 : 1;
}

interface Drift {
  /** The place it turns about. */
  about: Vector3;
  from: number;
  /** Units a second, and radians a second round each axis, once it has come loose, and what the blast adds. */
  go: Vector3;
  spin: Vector3;
  kick: Vector3;
  tumble: Vector3;
}
const drift = (
  about: Vector3,
  from: number,
  go: Vector3,
  spin: Vector3,
  kick: Vector3,
  tumble: Vector3,
): Drift => ({ about, from, go, spin, kick, tumble });
const DRIFTS: readonly Drift[] = [
  drift(
    v(0, 0, -13),
    WHEN.breakFore,
    v(0.03, 0.22, -0.3),
    v(0.06, 0.02, 0.03),
    v(0.1, 0.5, -1.7),
    v(0.05, 0.05, 0.1),
  ),
  drift(
    v(0, 0, 1),
    WHEN.breakAft,
    v(0, -0.16, -0.12),
    v(-0.055, 0.012, 0.03),
    v(-0.9, -1.2, -2.2),
    v(-0.16, 0.12, 0.2),
  ),
  drift(
    v(0, 0, 11),
    WHEN.breakAft,
    v(0.06, 0.12, 0.32),
    v(0.08, -0.05, 0.02),
    v(0.6, 0.2, 2.6),
    v(0.3, 0.1, 0.1),
  ),
  drift(
    v(-4.4, -0.5, -1),
    WHEN.breakAft + 0.5,
    v(-0.3, -0.06, -0.1),
    v(0.01, 0.045, 0.06),
    v(-2.4, 0.5, -1.6),
    v(0.1, 0.22, 0.24),
  ),
  drift(
    v(3.9, 0, -5),
    WHEN.breakAft + 0.8,
    v(0.34, 0.1, -0.05),
    v(0.02, -0.05, -0.05),
    v(2.6, 1.1, -1.8),
    v(-0.1, -0.16, 0.2),
  ),
  drift(
    v(0, 0, 17),
    WHEN.breakAft,
    v(0.06, 0.12, 0.32),
    v(0.08, -0.05, 0.02),
    v(0.9, 0.8, 9),
    v(0.22, 0.14, 0.3),
  ),
];
/** How far something has come that takes about `ease` seconds to get up to one unit a second. */
const coast = (s: number, ease: number) => (s <= 0 ? 0 : (s * s) / (s + ease));
const q = new Quaternion();
const shift = new Vector3();
const back = new Matrix4();
export function piecePose(piece: number, t: number, out: Matrix4): Matrix4 {
  const d = DRIFTS[piece]!;
  const a = coast(t - d.from, 2.2);
  const b = coast(t - WHEN.blast, 0.12);
  shift.copy(d.go).multiplyScalar(a).addScaledVector(d.kick, b).add(d.about);
  turn.copy(d.spin).multiplyScalar(a).addScaledVector(d.tumble, b);
  const angle = turn.length();
  q.identity();
  if (angle > 0) q.setFromAxisAngle(turn.divideScalar(angle), angle);
  out.makeRotationFromQuaternion(q).setPosition(shift);
  return out.multiply(back.makeTranslation(-d.about.x, -d.about.y, -d.about.z));
}

// ---- The camera ----

export interface Look {
  at: Vector3;
  to: Vector3;
  fov: number;
}
interface Take {
  from: number;
  /** What it shows, for the list under the picture. */
  name: string;
  /** Where it starts and ends: place, what it looks at, angle of view. */
  a: readonly [Vector3, Vector3, number];
  b: readonly [Vector3, Vector3, number];
  /** How unsteady the hand is that holds it. */
  shake: number;
}
export const TAKES: readonly Take[] = [
  {
    ...{ from: 0, name: 'A quiet day', shake: 0.1 },
    a: [v(-26, 7, -36), v(1, 1.5, -4), 34],
    b: [v(-31, 5, -27), v(1, 1.8, -2), 34],
  },
  {
    ...{ from: 6, name: 'It arrives', shake: 0.25 },
    a: [v(27, -3, -13), v(-6, 9, -5), 56],
    b: [v(24, -3.5, -17), v(-6, 11, -1), 60],
  },
  {
    ...{ from: 12.8, name: 'The enemy ship', shake: 0.15 },
    a: [v(-92, -7, -118), v(170, 2, 178), 48],
    b: [v(-58, -5, -84), v(205, 62, 208), 31],
  },
  {
    ...{ from: 18.2, name: 'The shield', shake: 0.5 },
    a: [v(-30, 7, -35), v(3, 3.6, -1), 36],
    b: [v(-27, 7, -31), v(2, 3, 1), 35],
  },
  {
    ...{ from: 21.8, name: 'The laser cuts through', shake: 1 },
    a: [v(-17, 7.5, 0), v(-1, 0.4, 4), 44],
    b: [v(-16, 7, -20), v(-0.5, 0.3, -5), 46],
  },
  {
    ...{ from: 26.2, name: 'It breaks apart', shake: 0.6 },
    a: [v(-27, 10, -14), v(-1, 0.6, 1), 42],
    b: [v(-33, 9, -14), v(-1, 0.8, 2), 42],
  },
  {
    ...{ from: 31.2, name: 'The fuel goes up', shake: 1.2 },
    a: [v(-44, 13, -36), v(0, 1, 3), 40],
    b: [v(-58, 15, -46), v(0, 2, 0), 42],
  },
  {
    ...{ from: 37.5, name: 'What is left', shake: 0.15 },
    a: [v(-20, 7, -48), v(4, 0, -14), 44],
    b: [v(-24, 9, -56), v(4, 4, -12), 44],
  },
];
export const takeAt = (t: number) => TAKES.findLastIndex((k) => t >= k.from);
const wave = (t: number, k: number) =>
  Math.sin(t * 1.7 + k * 5.1) * 0.6 +
  Math.sin(t * 3.9 + k * 2.3) * 0.3 +
  Math.sin(t * 9.1 + k) * 0.1;
/** The blow of the beam and of the blast, felt in the hand. */
export const jolt = (t: number) => {
  const after = (at: number, fade: number) => (t < at ? 0 : Math.exp(-(t - at) / fade));
  return (
    after(WHEN.pierce, 0.5) + 0.6 * after(WHEN.breakAft, 0.6) + 2.2 * after(WHEN.blast + 0.1, 0.9)
  );
};
export function camera(t: number, out: Look): Look {
  const i = Math.max(0, takeAt(t));
  const take = TAKES[i]!;
  const end = TAKES[i + 1]?.from ?? WHEN.end;
  const u = clamp01((t - take.from) / (end - take.from));
  out.at.copy(take.a[0]).lerp(take.b[0], u);
  out.to.copy(take.a[1]).lerp(take.b[1], u);
  out.fov = take.a[2] + (take.b[2] - take.a[2]) * u;
  const far = out.at.distanceTo(out.to);
  const s = take.shake * 0.0022 * far;
  out.to.x += s * wave(t, 1);
  out.to.y += s * wave(t, 2);
  const j = 0.004 * far * jolt(t);
  out.to.x += j * Math.sin(t * 47);
  out.to.y += j * Math.sin(t * 61 + 1);
  return out;
}

/** From 0 to 1: how much of the sun the claw hides from the ship. */
export const shade = (t: number) =>
  smooth(WHEN.dusk, WHEN.dusk + 1.6, t) - smooth(WHEN.dawn - 1.4, WHEN.dawn, t);
/** From 0 to 1: how much fire the heart has gathered. */
export const charge = (t: number) =>
  Math.max(0, smooth(WHEN.charge, WHEN.beam, t) - smooth(WHEN.beamEnd, WHEN.beamEnd + 1.2, t));
export const beamOn = (t: number) =>
  t < WHEN.beam || t > WHEN.beamEnd
    ? 0
    : smooth(WHEN.beam, WHEN.beam + 0.12, t) * (1 - smooth(WHEN.beamEnd - 0.25, WHEN.beamEnd, t));
/** Where the beam ends now, in the ship's frame. */
export function beamEnd(t: number, out: Vector3): Vector3 {
  return t < WHEN.pierce ? out.copy(SHIELD_HIT) : cutPoint(cutAt(t), out);
}
