import { Euler, Matrix4, Quaternion, Vector3 } from 'three';

/**
 * What happens when, in seconds, and where, in the home ship's own frame: one unit is 10 m, its nose toward -z. All of it
 * is worked out from the time alone, so the scene can be stopped, wound back and looked at from anywhere.
 */
export const WHEN = {
  /** The claw drops out of warp. */
  warp: 6,
  /** Its heart gathers fire for one short shot, a warning, which the shield stands. */
  warnCharge: 31.2,
  warn: 35.2,
  warnEnd: 36.7,
  /** Then for the shot that counts. */
  charge: 45.6,
  beam: 49.2,
  /** The shield opens where the beam meets it. The beam goes on through the hole while the rest still goes out. */
  shieldFails: 50.35,
  pierce: 50.6,
  shieldGone: 52.1,
  /** It runs along the ship. */
  sweep: 51.9,
  sweepEnd: 55.9,
  beamEnd: 56.2,
  /** The ship holds together and burns. Something large goes off inside it: in the story, behind the man who runs. */
  inner: 64.6,
  /** Then the ship gives way behind the hangar, and in front of it. */
  breakAft: 68,
  breakFore: 69.2,
  /** Fuel sprays out. Then it and its oxygen meet. */
  plume: 72,
  blast: 73.5,
  /** The last lamps. */
  dark: 83.6,
  end: 90,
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

/** Where it stands once it is here, at `warp` and at `end`: it only drifts. */
const CLAW = {
  at: [v(573, 178.5, 567), v(538, 171.5, 538)],
  turn: [v(0.101, 3.782, 0.351), v(0.079, 3.811, 0.329)],
} as const;
/** The way it comes, from far behind the place where it stops. */
export const WARP_WAY = v(-0.68, -0.26, -0.69).normalize();
const WARP = {
  /** How far off it is at first, and how fast that closes: all of it within a few pictures, then the last of it softly. */
  far: 15000,
  snap: 0.035,
  brake: 95,
  ease: 0.5,
  /** How many times as long as it is it seems at first. */
  stretch: 16,
  relax: 0.06,
};
const euler = new Euler();
const turn = new Vector3();
/** Where the claw is. Its fire, from which the beam comes, is in its middle. */
export function clawPose(t: number, at: Vector3, way: Quaternion): void {
  const u = clamp01((t - WHEN.warp) / (WHEN.end - WHEN.warp));
  const s = Math.max(0, t - WHEN.warp);
  at.copy(CLAW.at[0]).lerp(CLAW.at[1], u);
  const behind = WARP.far * Math.exp(-s / WARP.snap) + WARP.brake * Math.exp(-s / WARP.ease);
  at.addScaledVector(WARP_WAY, -behind);
  turn.copy(CLAW.turn[0]).lerp(CLAW.turn[1], u);
  way.setFromEuler(euler.set(turn.x, turn.y, turn.z, 'YXZ'));
}
/** How much longer than it is the claw seems, along its way, as it comes. */
export const warpStretch = (t: number) =>
  1 + WARP.stretch * Math.exp(-Math.max(0, t - WHEN.warp) / WARP.relax);

// ---- The cut ----

/** The beam's end runs from the first of these to the last. */
export const CUT = { from: v(1.1, 1.55, 6.4), to: v(0.7, 1.15, -9.5), width: 0.4 } as const;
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
/**
 * The air that rushes out pushes the ship over: it slowly starts to roll, and to turn its nose. In radians a second,
 * once `ease` seconds of pushing have passed.
 */
const PUSH = { about: v(0, 0, -1), spin: v(-0.006, 0.007, -0.017), ease: 5 };
const whole = new Matrix4();
/** How the ship as a whole has turned. */
export function shipPose(t: number, out: Matrix4): Matrix4 {
  const { about, spin, ease } = PUSH;
  turn.copy(spin).multiplyScalar(coast(t - WHEN.pierce, ease));
  const angle = turn.length();
  q.identity();
  if (angle > 0) q.setFromAxisAngle(turn.divideScalar(angle), angle);
  out.makeRotationFromQuaternion(q).setPosition(about);
  return out.multiply(back.makeTranslation(-about.x, -about.y, -about.z));
}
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
  out.multiply(back.makeTranslation(-d.about.x, -d.about.y, -d.about.z));
  return out.premultiply(shipPose(t, whole));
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
    b: [v(-30, 5.5, -29), v(1, 1.8, -2), 34],
  },
  {
    ...{ from: 4.2, name: 'Out of warp', shake: 0.15 },
    a: [v(-46, -5, -52), v(120, 38, 104), 52],
    b: [v(-43, -5, -50), v(120, 41, 106), 50],
  },
  {
    ...{ from: 9.8, name: 'Face to face', shake: 0.08 },
    a: [v(2686, 718, 1901), v(608, 170, 511), 12.5],
    b: [v(2650, 700, 1960), v(608, 166, 511), 11],
  },
  {
    ...{ from: 15.6, name: 'The captain calls', shake: 0.08 },
    a: [v(-13, 6.4, -9), v(0.4, 3.2, 3.4), 34],
    b: [v(-7.4, 4.9, -0.6), v(0.5, 3.6, 4.6), 32],
  },
  {
    ...{ from: 21.4, name: 'No answer', shake: 0.05 },
    a: [v(430, 60, 470), v(570, 215, 560), 60],
    b: [v(438, 70, 462), v(566, 205, 560), 57],
  },
  {
    ...{ from: 23.6, name: 'It calls again', shake: 0.1 },
    a: [v(-9, 5.2, -30), v(60, 21, 66), 40],
    b: [v(-7.6, 4.6, -27), v(60, 23, 66), 37],
  },
  {
    ...{ from: 28.2, name: 'Still nothing', shake: 0.05 },
    a: [v(760, 262, 640), v(80, 20, 70), 26],
    b: [v(748, 258, 634), v(80, 20, 70), 24],
  },
  {
    ...{ from: 31, name: 'It takes aim', shake: 0.15 },
    a: [v(-92, -7, -118), v(170, 2, 178), 48],
    b: [v(-58, -5, -84), v(205, 62, 208), 31],
  },
  {
    ...{ from: 35, name: 'A warning shot', shake: 0.5 },
    a: [v(-30, 7, -35), v(3, 3.6, -1), 36],
    b: [v(-28, 7, -32), v(2, 3, 1), 35],
  },
  {
    ...{ from: 38.4, name: 'The shield holds', shake: 0.15 },
    a: [v(-31, -3, -27), v(8, 6, 6), 44],
    b: [v(-28, -3.5, -31), v(8, 7, 6), 44],
  },
  {
    ...{ from: 45.8, name: 'It charges again', shake: 0.12 },
    a: [v(240, 60, 330), v(545, 215, 545), 58],
    b: [v(300, 80, 360), v(550, 200, 550), 50],
  },
  {
    ...{ from: 49, name: 'The shield breaks', shake: 0.7 },
    a: [v(-29, 8, -31), v(1.5, 3, 0.5), 37],
    b: [v(-23, 7.5, -22), v(1, 2, 3.5), 36],
  },
  {
    ...{ from: 51.6, name: 'The laser cuts through', shake: 1 },
    a: [v(-17, 7.5, 0), v(-1, 0.4, 4), 44],
    b: [v(-16, 7, -20), v(-0.5, 0.3, -5), 46],
  },
  {
    ...{ from: 55.7, name: 'It holds together', shake: 0.3 },
    a: [v(-22, 10, -26), v(0, 0.4, -2), 42],
    b: [v(-28, 7, -20), v(0, 0.6, -1), 42],
  },
  {
    ...{ from: 59.3, name: 'The crew', shake: 0.1 },
    a: [v(-8.2, 2.6, -11.6), v(-1.6, 0.5, -3.6), 40],
    b: [v(-8.8, 2.9, -8.6), v(-1.4, 0.4, -2), 40],
  },
  {
    ...{ from: 63.9, name: 'It still holds', shake: 0.4 },
    a: [v(-29, 7, -19), v(0, 0.6, -1), 42],
    b: [v(-31, 6, -15), v(0, 0.8, 0), 42],
  },
  {
    ...{ from: 67.7, name: 'It breaks apart', shake: 0.6 },
    a: [v(-27, 10, -14), v(-1, 0.6, 1), 42],
    b: [v(-33, 9, -14), v(-1, 0.8, 2), 42],
  },
  {
    ...{ from: 72.8, name: 'The fuel goes up', shake: 1.2 },
    a: [v(-44, 13, -36), v(0, 1, 3), 40],
    b: [v(-58, 15, -46), v(0, 2, 0), 42],
  },
  {
    ...{ from: 79.1, name: 'What is left', shake: 0.15 },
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
    0.9 * after(WHEN.warp, 0.35) +
    0.5 * after(WHEN.warn, 0.4) +
    0.4 * after(WHEN.beam, 0.4) +
    after(WHEN.pierce, 0.5) +
    0.8 * after(WHEN.inner, 0.5) +
    0.6 * after(WHEN.breakAft, 0.6) +
    2.2 * after(WHEN.blast + 0.1, 0.9)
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

/** From 0 to 1: how much fire the heart has gathered. */
export const charge = (t: number) => {
  const hump = (from: number, full: number, end: number, fade: number) =>
    Math.max(0, smooth(from, full, t) - smooth(end, end + fade, t));
  return Math.max(
    hump(WHEN.warnCharge, WHEN.warn, WHEN.warnEnd, 1.6),
    hump(WHEN.charge, WHEN.beam, WHEN.beamEnd, 1.2),
  );
};
const shot = (t: number, from: number, to: number) =>
  t < from || t > to ? 0 : smooth(from, from + 0.1, t) * (1 - smooth(to - 0.22, to, t));
export const beamOn = (t: number) =>
  shot(t, WHEN.warn, WHEN.warnEnd) + shot(t, WHEN.beam, WHEN.beamEnd);
/** How long the beam takes from the shield to the hull. */
const LEAP = 0.1;
/** Where the beam ends now, in the ship's frame. */
export function beamEnd(t: number, out: Vector3): Vector3 {
  if (t < WHEN.pierce) return out.copy(SHIELD_HIT);
  cutPoint(cutAt(t), out).applyMatrix4(shipPose(t, whole));
  return out.lerpVectors(SHIELD_HIT, out, clamp01((t - WHEN.pierce) / LEAP));
}

/** How the shield stands. */
export interface Shield {
  /** How bright it is, 0 where it does not show. */
  on: number;
  /** How hard the beam presses on it now. */
  press: number;
  /** How overloaded it is, and how much of it is gone. 0 to 1. */
  load: number;
  gone: number;
  /** Seconds since the last shot met it. */
  since: number;
}
/** The warning leaves it weaker, so that the second shot has less to break. */
export function shieldAt(t: number, out: Shield): Shield {
  const isFirst = t < WHEN.beam;
  const from = isFirst ? WHEN.warn : WHEN.beam;
  out.since = t - from;
  out.press = 0;
  out.load = 0;
  out.gone = 0;
  out.on = 0;
  if (t < from || t > WHEN.shieldGone) return out;
  if (isFirst) {
    const rest = Math.max(0, t - WHEN.warnEnd);
    out.press = Math.exp(-rest / 0.18);
    out.load = 0.42 * smooth(from + 0.1, WHEN.warnEnd, t) * Math.exp(-rest / 1.1);
    out.on = Math.exp(-rest / 1.3) * (1 - smooth(4, 6, rest));
  } else {
    out.press = 1 - smooth(WHEN.pierce, WHEN.pierce + 0.15, t);
    out.load = 0.25 + 0.75 * smooth(from, WHEN.shieldFails + 0.2, t);
    out.gone = clamp01((t - WHEN.shieldFails) / (WHEN.shieldGone - WHEN.shieldFails));
    out.on = 1;
  }
  return out;
}
