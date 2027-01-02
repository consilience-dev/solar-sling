import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { HULLS } from '../study/look';
import { FIGHTING, turnAway } from './fight-script';
import { OPENING } from './opening';

/**
 * What happens when, in seconds of the joined film, and where, in the home ship's own frame: one unit is 10 m, its nose
 * toward -z. All of it is worked out from the time alone, so it can be stopped, wound back and looked at from anywhere.
 * Between the shots listed in TAKES the film is inside the ship.
 */
/** When each picture of the joined film starts that shows the ships from outside. When the film changes, change it here. */
export const SHOT = {
  ...{ s1a: 0, s1b: 3, s1d: 8, s2a: 10.8, s2b: 12.3, s3: 13.5, s4: 17.7, s5a: 22.2, s5b: 25.4 },
  ...{ s6a: 30, s7b: 33.2, s8: 37.6, s9: 40.1, s10: 43.5, s11: 46, s12: 48.4 },
  ...{ s17: 74.6, s20: 83.1, s21: 85.1, s22: 87.1, s27: 98.9, s27b: 101.3 },
  ...{ s35: 135.3, s49: 191, s54: 209.6, s56: 213.6 },
  ...{ s60: 227.33, s62: 236, s64: 244.1, end: 249.1 },
} as const;
const S = SHOT;
/**
 * What waits for PG's word. The film is built without it. `VITE_PROPOSED=still` builds a copy with it.
 * `still`: cameras without pans and zooms, as in STILLS. PG has said yes to the one in 5a.
 * `fight`: guns on the Titan, small shots both ways, and the ship turns away, as in fight.ts.
 * `space`: nothing hangs or drifts like smoke outside. The wound's lips are rolled rims with beads, the air shoots out straight.
 * `ships`: the two new small ships, the Drop and the Ray, at their true size.
 */
const asked = String(import.meta.env.VITE_PROPOSED ?? '').split(',');
export const PROPOSED = {
  still: asked.includes('still'),
  space: asked.includes('space'),
  fight: asked.includes('fight'),
  ships: asked.includes('ships'),
};
/** Is it the picture from his window, with the wreckage of the ship? */
export const inHisWindow = (t: number) => t >= SHOT.s62 && t < SHOT.s64;
/** Is it the picture from above the cut, where its edge melts to a rim? */
export const hasRim = (t: number) => t >= SHOT.s35 && t < SHOT.s35 + 4.7;
/** The blast that tears the ship apart: so long the blasts before it take to run through the right side. */
const LAST = S.s60 - 0.02;
export const WHEN = {
  /** The claw drops out of warp. */
  warp: S.s2b + 0.05,
  /** Its heart gathers fire for one short shot, a warning, which the shield stands. */
  warnCharge: S.s8,
  warn: S.s10 + 0.35,
  warnEnd: S.s11 - 0.2,
  /** The windows turn red, one after another from the nose back. */
  alarm: S.s12 + 0.4,
  /** It rises until it hangs high over the ship, so that its next shot comes down from above. */
  rise: S.s12 + 5,
  risen: S.s20 - 1,
  /** Then for the shot that counts. */
  charge: S.s17,
  beam: S.s21 + 0.2,
  /** The shield opens where the beam meets it. The beam goes on through the hole while the rest still goes out. */
  shieldFails: S.s21 + 1.15,
  pierce: S.s21 + 1.35,
  shieldGone: S.s21 + 1.6,
  /** It runs along the ship. */
  sweep: S.s22 - 0.1,
  sweepEnd: S.s22 + 3.2,
  beamEnd: S.s22 + 3.5,
  /** The lamps of the right side fail, one after another. */
  rightDark: S.s27 + 0.3,
  rightOut: S.s27 + 1.7,
  /** Fire runs through the wound toward the fuel at the stern. */
  spread: S.s35,
  spreadEnd: S.s35 + 4.4,
  /** Something large goes off inside: in the story, behind the man who runs. */
  inner: S.s49,
  /** Six small ships leave the hangar one after another, and his after them. */
  launch: S.s54 - 0.9,
  last: S.s56 + 0.1,
  /** The ship has held together until now. Fuel sprays out, meets its oxygen, and that breaks the ship. */
  plume: LAST - 0.68,
  blast: LAST,
  /** Then one blast lights the next, from the stern to the bow. */
  chain: LAST + 0.22,
  /** The largest of them, which tears the ship apart. */
  second: LAST + 1.45,
  breakAft: LAST + 0.5,
  breakFore: LAST + 1.4,
  /** The last lamps. */
  dark: S.s62 + 3,
  /** The shell of light and dust that the blast throws off passes the camera of shot 60. */
  passes: S.s60 + 2.6,
  /** Light runs round the claw's ring once more. */
  again: S.s64 + 0.7,
  end: S.end,
} as const;

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** In the new look it stands behind and above the ship, so that its flanks lie in shadow and its shoulders shine. */
export const SUN = (HULLS ? v(-0.5, 0.55, 0.62) : v(-0.95, 0.75, 0.12)).normalize();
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
/** How it rises: round the ship, always facing it, by this angle. */
const RISE = { round: v(-0.703, 0, 0.711).normalize(), by: 0.65 } as const;
const lift = new Quaternion();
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
  lift.setFromAxisAngle(RISE.round, RISE.by * smooth(WHEN.rise, WHEN.risen, t));
  at.applyQuaternion(lift);
  way.premultiply(lift);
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
export const SHIELD = { at: v(0, 0, -1), r: v(8.8, 5.1, 22.5) } as const;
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
/** Where along the ship it breaks. */
export const BREAKS = [FORE, AFT] as const;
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
    v(2.6, 1.7, -6.4),
    v(0.1, 0.17, 0.3),
  ),
  drift(
    v(0, 0, 1),
    WHEN.breakAft,
    v(0, -0.16, -0.12),
    v(-0.055, 0.012, 0.03),
    v(-1.6, -3.4, -1.4),
    v(-0.16, 0.12, 0.2),
  ),
  drift(
    v(0, 0, 11),
    WHEN.breakAft,
    v(0.06, 0.12, 0.32),
    v(0.08, -0.05, 0.02),
    v(1.2, 0.5, 5.4),
    v(0.3, 0.1, 0.1),
  ),
  drift(
    v(-4.4, -0.5, -1),
    WHEN.breakAft + 0.5,
    v(-0.3, -0.06, -0.1),
    v(0.01, 0.045, 0.06),
    v(-5.2, 1.6, -3.1),
    v(0.1, 0.22, 0.24),
  ),
  drift(
    v(3.9, 0, -5),
    WHEN.breakAft + 0.8,
    v(0.34, 0.1, -0.05),
    v(0.02, -0.05, -0.05),
    v(6.4, 3.2, -2.2),
    v(-0.1, -0.16, 0.2),
  ),
  drift(
    v(0, 0, 17),
    WHEN.breakAft,
    v(0.06, 0.12, 0.32),
    v(0.08, -0.05, 0.02),
    v(1.8, 2.2, 15),
    v(0.22, 0.14, 0.3),
  ),
];
/** How far something has come that takes about `ease` seconds to get up to one unit a second. */
const coast = (s: number, ease: number) => (s <= 0 ? 0 : (s * s) / (s + ease));
const q = new Quaternion();
const shift = new Vector3();
const back = new Matrix4();
/**
 * The air that rushes out pushes the ship over: it leans a little, by so many radians, and comes to rest in about
 * `ease` seconds.
 */
const PUSH = { about: v(0, 0, -1), turn: v(-0.012, 0.014, -0.045), ease: 14 };
const whole = new Matrix4();
/** How the ship as a whole has turned. */
export function shipPose(t: number, out: Matrix4): Matrix4 {
  const { about, ease } = PUSH;
  const s = Math.max(0, t - WHEN.pierce) / ease;
  turn.copy(PUSH.turn).multiplyScalar(1 - (1 + s) * Math.exp(-s));
  const angle = turn.length();
  q.identity();
  if (angle > 0) q.setFromAxisAngle(turn.divideScalar(angle), angle);
  out.makeRotationFromQuaternion(q).setPosition(about);
  out.multiply(back.makeTranslation(-about.x, -about.y, -about.z));
  return PROPOSED.fight ? turnAway(t, out, back) : out;
}
/**
 * In his window the burnt nose goes by among the other wreckage, about a third as wide as the picture, straight on and
 * always as fast: from where to where, across, up and how far away, and how it turns.
 */
export const GOES_BY = {
  piece: 0,
  about: v(0, 0, -9.3),
  from: [-0.18, -0.2, 58],
  to: [-0.5, -0.32, 50],
  start: v(0.5, 1.9, 0.3),
  spin: v(0.05, 0.12, 0.09),
} as const;
/** When the view from his window begins and ends, in seconds of its shot. */
export const WINDOW_62 = [0.05, 3.5] as const;
/** A place in the view from his window at a time of the shot: across and up, -1 to 1, and how far from his eyes. */
export function inWindow62(
  s: number,
  [across, up, far]: readonly [across: number, up: number, far: number],
): Vector3 {
  const { keys } = TAKES.find((c) => c.shot === '62')!;
  const i = Math.max(
    1,
    Math.min(
      keys.length - 1,
      keys.findIndex(([at]) => at >= s),
    ),
  );
  const [a, b] = [keys[i - 1]!, keys[i]!];
  const k = (s - a[0]) / (b[0] - a[0]);
  const eye = a[1].clone().lerp(b[1], k);
  const ahead = a[2].clone().lerp(b[2], k).sub(eye).normalize();
  const right = ahead
    .clone()
    .cross(v(0, 1, 0))
    .normalize();
  const high = Math.tan((((a[3] + (b[3] - a[3]) * k) / 2) * Math.PI) / 180);
  return eye
    .addScaledVector(ahead, far)
    .addScaledVector(right, across * far * high * (16 / 9))
    .addScaledVector(right.cross(ahead), up * far * high);
}
const goBy = new Quaternion();
interface Part {
  /** The place it turns about. */
  about: Vector3;
  go: Vector3;
  spin: Vector3;
}
/**
 * How the ship parts in the newer film: one blow, and nothing that slows or hurries its parts afterwards. The nose
 * breaks off where the beam had cut, the right hull tears loose, and all the rest stays in one piece. Units and radians a
 * second: the light parts fly faster, so that all of it together goes nowhere.
 */
export const APART: {
  since: number | null;
  at: Vector3;
  nose: Part;
  right: Part;
  rest: Part;
} = {
  /** Seconds since it broke. Null in the older film. The stage sets it for each picture. */
  since: null,
  /** Where the blow came from. */
  at: v(1.4, 0.5, FORE),
  nose: { about: v(0, 0, -12), go: v(-0.5, 0.35, -1.5), spin: v(0.1, 0.07, 0.03) },
  right: { about: v(3.9, 0, -3), go: v(1.5, 0.55, 0.3), spin: v(-0.03, -0.06, 0.11) },
  rest: { about: v(-0.6, 0, 4), go: v(-0.12, -0.16, 0.36), spin: v(-0.028, 0.02, -0.014) },
};
const partOf = (piece: number) =>
  piece === 0 ? APART.nose : piece === 4 ? APART.right : APART.rest;
function partPose(piece: number, since: number, t: number, out: Matrix4): Matrix4 {
  const { about, go, spin } = partOf(piece);
  const age = Math.max(0, since);
  turn.copy(spin);
  const fast = turn.length();
  q.setFromAxisAngle(turn.divideScalar(fast), fast * age);
  out.makeRotationFromQuaternion(q).setPosition(shift.copy(go).multiplyScalar(age).add(about));
  out.multiply(back.makeTranslation(-about.x, -about.y, -about.z));
  return out.premultiply(shipPose(t, whole));
}
export function piecePose(piece: number, t: number, out: Matrix4): Matrix4 {
  if (APART.since !== null) return partPose(piece, APART.since, t, out);
  if (piece === GOES_BY.piece && inHisWindow(t)) {
    const { about, start, spin } = GOES_BY;
    const [from, to] = [inWindow62(0, GOES_BY.from), inWindow62(WINDOW_62[1], GOES_BY.to)];
    const s = t - SHOT.s62;
    shift.copy(from).addScaledVector(turn.copy(to).sub(from), s / WINDOW_62[1]);
    turn.copy(spin);
    const fast = turn.length();
    q.setFromAxisAngle(turn.divideScalar(fast), fast * s);
    turn.copy(start);
    const far = turn.length();
    q.multiply(goBy.setFromAxisAngle(turn.divideScalar(far), far));
    out.makeRotationFromQuaternion(q).setPosition(shift);
    return out.multiply(back.makeTranslation(-about.x, -about.y, -about.z));
  }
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

// ---- The end ----

/** The blasts that run through the right side: when each goes, and where. Each is a little larger than the last. */
const CHAIN = { many: 8, from: v(3.1, 0.5, 9), to: v(2.2, 0.6, -10.5), takes: 1.35, hurry: 0.8 };
export const CHAIN_BLASTS = Array.from({ length: CHAIN.many }, (_, i) => {
  const k = i / (CHAIN.many - 1);
  const side = i % 2 ? 0.5 : -0.5;
  return {
    at: CHAIN.from
      .clone()
      .lerp(CHAIN.to, k)
      .add(v(side, side * 0.7, 0)),
    // They come faster and faster.
    from: WHEN.chain + CHAIN.takes * k ** CHAIN.hurry,
    size: 0.75 + 0.6 * k,
  };
});

/** After the blast has thrown his ship into a tumble, short puffs of its thrusters stop it: how much of it each leaves. */
export const HIS_PUFFS = [
  { at: WHEN.blast + 3.5, left: 0.55 },
  { at: WHEN.blast + 4.1, left: 0.2 },
  { at: WHEN.blast + 4.7, left: 0 },
] as const;

// ---- The camera ----

export interface Look {
  at: Vector3;
  to: Vector3;
  fov: number;
}
/** One moment of a camera: seconds into the shot, where it stands, what it looks at, angle of view. */
export type Key = readonly [number, Vector3, Vector3, number];
export interface Take {
  /** Its number in the joined film. */
  shot: string;
  from: number;
  long: number;
  keys: readonly Key[];
  /** How unsteady the hand is that holds it. */
  shake: number;
  /** Starts and stops softly. Without it, it glides on over the cut. */
  isEased?: boolean;
}
/** A place told from the claw as it stands at a time: across, up, and forward from its heart. */
const byClaw = (t: number, x: number, y: number, z: number) => {
  const [at, way] = [new Vector3(), new Quaternion()];
  clawPose(t, at, way);
  return v(x, y, z).applyQuaternion(way).add(at);
};
/** A place beside the home ship, as the claw sees it: so far across. */
const beside = (t: number, x: number) => byClaw(t, x, 0, 0).sub(byClaw(t, 0, 0, 0));
/** A place on the claw's ring, `a` radians round from its top, `r` from its heart. */
const onRing = (t: number, a: number, r: number, z: number) =>
  byClaw(t, Math.sin(a) * r, Math.cos(a) * r, z);
/** Runs round with the lights of the ring, then whips to the ship. */
const RACE = Array.from({ length: 7 }, (_, i): Key => {
  const a = -2.1 + i * 0.36;
  return [i * 0.3, onRing(S.s9, a, 120, -135), onRing(S.s9, a + 0.32, 225, 0), 58];
});
export const TAKES: readonly Take[] = [
  ...OPENING,
  {
    ...{ shot: '1a', from: S.s1a, long: 3, shake: 0.04, isEased: true },
    keys: [
      [0, v(10.6, 0.5, -8.6), v(4.6, 0, -3.6), 30],
      [1, v(11.2, 0.7, -10.2), v(4.4, 0, -4.4), 30],
      [3, v(9, 9, -43), v(1, -4.4, -2), 40],
    ],
  },
  {
    // What the glass of her window mirrors. The hull round it is in pane.ts.
    ...{ shot: '1b', from: S.s1b, long: 2.4, shake: 0 },
    keys: [
      [0, v(26, 6, 30), v(126, 0, 133), 44],
      [2.4, v(26, 6, 30), v(126, 0, 131), 44],
    ],
  },
  {
    ...{ shot: '1d', from: S.s1d, long: 2.8, shake: 0 },
    keys: [
      [0, v(26, 6, 30), v(126, 2, 131), 36],
      [2.8, v(26, 6, 30), v(126, 2, 129), 36],
    ],
  },
  {
    ...{ shot: '2a', from: S.s2a, long: 1.5, shake: 0.08 },
    keys: [
      [0, v(-2.9, 2.5, -9.5), v(26, 7.6, 48), 50],
      [1.5, v(-2.6, 2.6, -7.6), v(26, 8, 48), 50],
    ],
  },
  {
    ...{ shot: '2b', from: S.s2b, long: 1.2, shake: 0.2 },
    keys: [
      [0, v(-2.6, 2.6, -7.6), v(26, 8, 48), 50],
      [0.06, v(-2.6, 2.6, -7.6), v(26, 8, 48), 50],
      [0.35, v(-6, 3.5, -13.6), v(24, 9, 44), 56],
      [1.2, v(-6.3, 3.6, -14.2), v(24, 9.2, 44), 56],
    ],
  },
  {
    ...{ shot: '3', from: S.s3, long: 4.2, shake: 0.05, isEased: true },
    keys: [
      [0, v(-10, 1.9, -13), v(0.2, -0.3, 2.2), 19],
      [3.3, v(-10, 2, -12.6), v(1.4, 5.2, 3), 22],
      [4.2, v(-10, 2, -12.5), v(1.5, 5.5, 3), 21.6],
    ],
  },
  {
    ...{ shot: '4', from: S.s4, long: 4.5, shake: 0.06 },
    keys: [
      [0, byClaw(S.s4, 318, -60, -500), v(0, 0, 0), 6.6],
      [2.2, byClaw(S.s4, 380, -60, -500), v(0, 0, 0), 5.5],
      [4.5, byClaw(S.s4, 398, -60, -500), v(0, 0, 0), 5],
    ],
  },
  {
    ...{ shot: '5a', from: S.s5a, long: 3.2, shake: 0.06 },
    keys: [
      [0, v(-9.6, 5.1, -4.4), v(-0.2, 3.3, 5), 30],
      [3.2, v(-3.5, 3.5, 2.45), v(-0.72, 3.4, 5.55), 27],
    ],
  },
  {
    ...{ shot: '5b', from: S.s5b, long: 4.6, shake: 0.05 },
    keys: [
      [0, v(-5.2, 2.1, 0.6), v(0.3, 3.3, 6.1), 28],
      [4.6, v(-5.3, 3.4, 0.5), v(0.3, 4.5, 6.1), 24],
    ],
  },
  {
    ...{ shot: '6a', from: S.s6a, long: 1.2, shake: 0.03 },
    keys: [
      [0, byClaw(S.s6a, 20, -30, -150), byClaw(S.s6a, 0, 7, 0), 34],
      [1.2, byClaw(S.s6a, 19, -29, -144), byClaw(S.s6a, 0, 7, 0), 34],
    ],
  },
  {
    ...{ shot: '7b', from: S.s7b, long: 4.4, shake: 0.04 },
    keys: [
      [0, byClaw(S.s7b, -72, 47, -300), beside(S.s7b, 48), 6.4],
      [4.4, byClaw(S.s7b, -69, 45, -285), beside(S.s7b, 40), 5],
    ],
  },
  {
    ...{ shot: '8', from: S.s8, long: 2.5, shake: 0.1, isEased: true },
    keys: [
      [0, v(240, 60, 330), v(545, 215, 545), 58],
      [2.5, v(345, 105, 395), v(556, 190, 552), 46],
    ],
  },
  {
    ...{ shot: '9', from: S.s9, long: 3.4, shake: 0.1 },
    keys: [
      ...RACE,
      [2.15, onRing(S.s9, 0.1, 100, 40), v(0, 1, 0), 5],
      [3.4, onRing(S.s9, 0.12, 98, 60), v(0, 1, 0), 1.9],
    ],
  },
  {
    ...{ shot: '10', from: S.s10, long: 2.5, shake: 0.12 },
    keys: [
      [0, v(-30, 7, -35), v(3, 3.6, -1), 36],
      [2.5, v(-28, 7, -32), v(2, 3, 1), 35],
    ],
  },
  {
    ...{ shot: '11', from: S.s11, long: 2.4, shake: 0.08 },
    keys: [
      [0, v(-5.4, 9, -17), v(3, 4.6, 2), 50],
      [2.4, v(-3.4, 9.3, -13), v(3.7, 4.6, 5.4), 52],
    ],
  },
  {
    ...{ shot: '12', from: S.s12, long: 4.6, shake: 0.06 },
    keys: [
      [0, v(-9.4, 0.1, -14.6), v(-4.4, -0.45, -4), 40],
      [4.6, v(-9.6, 0.1, -5), v(-4.6, -0.5, 4.6), 40],
    ],
  },
  ...(PROPOSED.fight ? FIGHTING : []),
  {
    ...{ shot: '20', from: S.s20, long: 2, shake: 0.1 },
    keys: [
      [0, v(-63.1, -38.7, -36.5), v(-12.8, 11.2, 1.4), 29],
      [2, v(-60.4, -36.4, -34.7), v(-12.8, 11.1, 1.3), 29],
    ],
  },
  {
    ...{ shot: '21', from: S.s21, long: 2, shake: 0.2 },
    keys: [
      [0, v(-2.4, 3.2, -19), v(0.9, 3.4, 4), 46],
      [2, v(-2.2, 2.7, -16.6), v(0.9, 3.5, 4), 46],
    ],
  },
  {
    ...{ shot: '22', from: S.s22, long: 1.5, shake: 0.4 },
    keys: [
      [0, v(-13, 12, 2), v(0.2, 0.7, 4.4), 46],
      [1.5, v(-14, 11.5, -7), v(0.2, 0.7, 0), 47],
    ],
  },
  {
    ...{ shot: '27', from: S.s27, long: 2.4, shake: 0.08 },
    keys: [
      [0, v(16.5, 3.6, -17.5), v(2.3, 0, -2.4), 42],
      [2.4, v(18.5, 4.4, -13.5), v(2.3, 0, -1.2), 42],
    ],
  },
  {
    // The dark enemy over the wounded ship.
    ...{ shot: '27b', from: S.s27b, long: 1.6, shake: 0.06 },
    keys: [
      [0, v(-63.1, -38.7, -36.5), v(-12.8, 11.2, 1.4), 29],
      [1.6, v(-60.4, -36.4, -34.7), v(-12.8, 11.1, 1.3), 29],
    ],
  },
  {
    ...{ shot: '35', from: S.s35, long: 4.7, shake: 0.12 },
    keys: [
      [0, v(4.2, 4, -12), v(0.8, 0.7, -5.4), 46],
      [4.7, v(4.6, 4.4, 1), v(0.8, 1.3, 9), 48],
    ],
  },
  {
    ...{ shot: '54', from: S.s54, long: 2, shake: 0.1 },
    keys: [
      [0, v(-10.6, -3.6, -4), v(-4.6, 1.6, 3.6), 66],
      [2, v(-10.9, -3.6, -4.8), v(-4.9, 1.6, 2.8), 66],
    ],
  },
  {
    ...{ shot: '56', from: S.s56, long: 3.3, shake: 0.1 },
    keys: [
      [0, v(-15.4, -2.2, -1.6), v(-6.2, -0.3, 2.4), 44],
      [0.6, v(-15.8, -2.1, -2), v(-8.6, -0.1, 1.7), 46],
      [1.15, v(-16.6, -1.8, -2.2), v(-14.6, 0.1, 0.2), 56],
      [1.7, v(-18, -0.6, -2), v(-17.8, 1.2, -4.4), 56],
      [2.3, v(-20.8, 3, -2.6), v(-17, 3.7, -8.2), 54],
      [3.3, v(-23.4, 6, -5), v(-10, 5, -8.6), 58],
    ],
  },
  {
    // The claw's ring hangs over the picture and the planet lies under it, so that the light of the blast has a way to go.
    ...{ shot: '60', from: S.s60, long: 6.1, shake: 0.12 },
    keys: [
      [0, v(-41, 5, -29), v(-1, 13.6, 2), 64],
      [2.55, v(-41.5, 5.3, -29.2), v(-1.4, 13.2, 1.4), 64],
      [2.8, v(-43.6, 6, -30.6), v(-1, 14.2, 0.8), 65],
      [3.5, v(-43.4, 6.2, -30.4), v(-1.6, 11.8, 0.6), 62],
      [6.1, v(-46, 8.5, -31.5), v(-3, 8.6, 0.6), 57],
    ],
  },
  {
    ...{ shot: '62', from: S.s62, long: 3.6, shake: 0.08 },
    keys: [
      [0, v(-24.0, -30.0, -34.0), v(3.0, 7.0, 0.0), 30],
      [2.1, v(-41.0, -23.5, -28.0), v(-12.0, 17.7, 2.0), 30],
      [3.6, v(-44.0, -22.5, -28.0), v(-15.6, 19.2, 2.0), 29],
    ],
  },
  {
    ...{ shot: '64', from: S.s64, long: 5, shake: 0 },
    keys: [
      [0, v(-47.0, -12.0, -100.0), v(53.8, 109, 0.8), 54],
      [5, v(-62.0, -18.0, -123.0), v(53.8, 112, 0.8), 60],
    ],
  },
];
/**
 * The moment of the script to draw, `seconds` into a picture that lasts `dur`. A picture lasts as long as the voice over
 * it needs. Its story is slowed or hurried to fit, so that each picture still ends where the next one goes on.
 */
export function momentOf(shot: string, seconds: number, dur: number): number {
  const take = TAKES.find((k) => k.shot === shot);
  if (!take) throw new Error(`No picture ${shot} is seen from outside`);
  return take.from + (seconds * take.long) / dur;
}
export const takeAt = (t: number) => TAKES.findLastIndex((k) => t >= k.from);
const wave = (t: number, k: number) =>
  Math.sin(t * 1.7 + k * 5.1) * 0.6 +
  Math.sin(t * 3.9 + k * 2.3) * 0.3 +
  Math.sin(t * 9.1 + k) * 0.1;
/** The blow of the beam and of the blast, felt in the hand. */
export const jolt = (t: number) => {
  const after = (at: number, fade: number) => (t < at ? 0 : Math.exp(-(t - at) / fade));
  return (
    0.9 * after(WHEN.warp, 0.2) +
    0.5 * after(WHEN.warn, 0.4) +
    0.4 * after(WHEN.beam, 0.4) +
    after(WHEN.pierce, 0.25) +
    0.8 * after(WHEN.inner, 0.5) +
    2.6 * after(WHEN.passes, 0.45)
  );
};
/** How fast a number changes at a key, from the keys on either side of it. At the ends of a soft move it rests. */
function rate(keys: readonly Key[], i: number, isEased: boolean, of: (k: Key) => number): number {
  const [a, b, c] = [keys[i - 1], keys[i]!, keys[i + 1]];
  if (!a || !c) {
    if (isEased) return 0;
    const [p, q] = a ? [a, b] : [b, c!];
    return (of(q) - of(p)) / (q[0] - p[0]);
  }
  const [r0, r1] = [(of(b) - of(a)) / (b[0] - a[0]), (of(c) - of(b)) / (c[0] - b[0])];
  // Where it stops or turns round it stops for a moment, so that it never overshoots.
  return r0 * r1 <= 0 ? 0 : (2 * r0 * r1) / (r0 + r1);
}
interface Held {
  /** Until which second of the shot. */
  until: number;
  /** Stands as the moving camera stands at this second. */
  as: number;
  /** Travels with its aim, always as fast: units a second. It never turns and never zooms. */
  go?: Vector3;
  /** Turns once after something that goes by, from when to when: so far to the right and up, in radians. */
  turns?: { from: number; until: number; right: number; up: number };
}
/** Cameras that hold still, with hard cuts between places. All seconds are those of the take, not of the film. */
/** Slow travels in 9, in units a second: along the ring where the camera stands, and past his ship. */
const ALONG = onRing(S.s9, -0.74 + Math.PI / 2, 1, 0).sub(onRing(S.s9, 0, 0, 0));
const PAST = onRing(S.s9, 0.12, 98, 60)
  .cross(v(0, 1, 0))
  .normalize();
/**
 * With still cameras the light itself runs round the ring in 9: at which angle it is, or null when none runs. It goes
 * by again and again, each time in so many seconds.
 */
const RUNS = { from: -1.62, to: 0.2, each: 0.876 } as const;
export function runOfLight(t: number): number | null {
  if (!PROPOSED.still || t < S.s9 || t >= S.s9 + 1.79) return null;
  const k = ((t - S.s9) / RUNS.each) % 1;
  return RUNS.from + k * (RUNS.to - RUNS.from);
}
export const STILLS: Readonly<Record<string, { shot?: string; held: readonly Held[] }>> = {
  '1a': {
    held: [
      { until: 1.41, as: 0, go: v(0.2, 0.1, -1.2) },
      { until: 99, as: 2.86, go: v(0, 0.2, -1) },
    ],
  },
  '2a': { shot: '2b', held: [{ until: 99, as: 1.2 }] },
  '2b': { held: [{ until: 99, as: 1.2 }] },
  '5a': { held: [{ until: 99, as: 3.13 }] },
  '8': { held: [{ until: 99, as: 1.19 }] },
  '9': {
    held: [
      { until: 1.79, as: 0.9, go: ALONG.multiplyScalar(8) },
      { until: 99, as: 2.79, go: PAST.multiplyScalar(1.1) },
    ],
  },
  '56': {
    held: [
      { until: 1.85, as: 1.13, turns: { from: 1.15, until: 1.8, right: 0.13, up: 0.34 } },
      { until: 99, as: 2.5 },
    ],
  },
};
/** The one knock that a still camera gets as the claw drops out of warp: how long it lasts, and how far it goes. */
const KNOCK = { lasts: 0.45, far: 0.05, fast: 7 } as const;
const UP = v(0, 1, 0);
/** A still camera: where the moving one is at one moment, and from there at most a slow travel along one line. */
function hold(t: number, out: Look, shot: string): Look {
  const { shot: like = shot, held } = STILLS[shot]!;
  const s = t - TAKES.find((k) => k.shot === shot)!.from;
  const i = held.findIndex((h) => s < h.until);
  const { as, go, turns } = held[i]!;
  move(as, TAKES.find((k) => k.shot === like)!, out);
  const since = s - (held[i - 1]?.until ?? 0);
  if (go) for (const p of [out.at, out.to]) p.addScaledVector(go, since);
  if (turns) {
    const way = out.to.clone().sub(out.at);
    const right = v(-way.z, 0, way.x).normalize();
    const k = smooth(turns.from, turns.until, s);
    way.applyAxisAngle(right, turns.up * k).applyAxisAngle(UP, -turns.right * k);
    out.to.copy(out.at).add(way);
  }
  // Every hit turns it by smooth noise, and dies out softly, back to exactly the same picture.
  const left = 1 - (t - WHEN.warp) / KNOCK.lasts;
  if (left > 0 && left <= 1) {
    const much = KNOCK.far * out.at.distanceTo(out.to) * left * left * smooth(1, 0.9, left);
    out.to.x += much * wave(t * KNOCK.fast, 3);
    out.to.y += much * wave(t * KNOCK.fast, 4);
  }
  return out;
}
/** `shot` keeps to one picture, also a little before it starts and after it ends, where its camera glides on. */
export function camera(t: number, out: Look, shot?: string): Look {
  const i = shot ? TAKES.findIndex((k) => k.shot === shot) : Math.max(0, takeAt(t));
  const take = TAKES[i]!;
  if ((PROPOSED.still || take.shot === '5a') && take.shot in STILLS) return hold(t, out, take.shot);
  move(t - take.from, take, out);
  const far = out.at.distanceTo(out.to);
  // The narrower the view, the steadier the hand has to be.
  const lens = out.fov / 40;
  const hand = take.shake * 0.0022 * far * lens;
  out.to.x += hand * wave(t, 1);
  out.to.y += hand * wave(t, 2);
  const j = 0.004 * far * jolt(t) * lens;
  out.to.x += j * Math.sin(t * 47);
  out.to.y += j * Math.sin(t * 61 + 1);
  return out;
}
/** Where a take's camera is, `seconds` into it, before any hand holds it. */
function move(seconds: number, { keys, long, isEased = false }: Take, out: Look): void {
  const s = Math.min(long, Math.max(0, seconds));
  // Over its ends a clip goes on as it was moving there.
  const over = seconds - s;
  const k = Math.min(
    keys.length - 2,
    Math.max(
      0,
      keys.findLastIndex((q) => s >= q[0]),
    ),
  );
  const [a, b] = [keys[k]!, keys[k + 1]!];
  const wide = b[0] - a[0];
  const u = clamp01((s - a[0]) / wide);
  const read = (of: (q: Key) => number) => {
    const [p, q] = [of(a), of(b)];
    const [r0, r1] = [rate(keys, k, isEased, of), rate(keys, k + 1, isEased, of)];
    const [m, n] = [r0 * wide, r1 * wide];
    const [u2, u3] = [u * u, u * u * u];
    return (
      p * (2 * u3 - 3 * u2 + 1) +
      m * (u3 - 2 * u2 + u) +
      q * (3 * u2 - 2 * u3) +
      n * (u3 - u2) +
      over * (over < 0 ? r0 : r1)
    );
  };
  for (const [n, p] of [[1, out.at] as const, [2, out.to] as const])
    p.set(
      read((q) => q[n].x),
      read((q) => q[n].y),
      read((q) => q[n].z),
    );
  out.fov = read((q) => q[3]);
}

/** How far back the fire inside has come: a place along the ship. */
export const FIRE = { from: -8, to: 9 } as const;
export const fireAt = (t: number) =>
  FIRE.from + (FIRE.to - FIRE.from) * clamp01((t - WHEN.spread) / (WHEN.spreadEnd - WHEN.spread));

/** How much of the claw's ring is lit, from its root round to its tip. Its great shot leaves it dark, until the end. */
export const awake = (t: number) =>
  1 - smooth(WHEN.beamEnd, WHEN.beamEnd + 2, t) + smooth(WHEN.again, WHEN.end - 1.5, t);

/** What `charge` is while its fire is spent, and before it wakes. */
const SPENT = -0.345;
const EMBER = -0.25;
/** From 0 to 1: how much fire the heart has gathered. Below 0 it is dark. */
/**
 * How hot the claw's heart is. Before a still camera (8) it grows to the last picture, slowly first and then faster:
 * nothing else moves there.
 */
export const charge = (t: number) => {
  const [from, to] = [S.s8, S.s8 + 2.5];
  if (!PROPOSED.still || t < from || t >= to) return heatAt(t);
  const k = ((t - from) / (to - from)) ** 2.2;
  return heatAt(from) + (heatAt(to) - heatAt(from)) * k;
};
const heatAt = (t: number) => {
  const hump = (from: number, full: number, end: number, fade: number) =>
    Math.max(0, smooth(from, full, t) - smooth(end, end + fade, t));
  // The short rest after its warning, and the long one after the shot that counts, up to one spark.
  const spent =
    smooth(WHEN.warnEnd, WHEN.warnEnd + 0.8, t) * (1 - smooth(WHEN.rise, WHEN.charge, t)) +
    smooth(WHEN.beamEnd, WHEN.beamEnd + 1.2, t) *
      (1 -
        0.055 * smooth(S.s54 + 0.7, S.s54 + 1.1, t) -
        0.945 * smooth(WHEN.end - 1.5, WHEN.end - 1, t));
  const spark = hump(S.s54 + 0.7, S.s54 + 0.85, S.s54 + 1, 0.8);
  // Before it wakes it is an ember.
  const ember = 1 - smooth(WHEN.warnCharge, WHEN.warnCharge + 1.2, t);
  return (
    EMBER * ember +
    Math.max(
      hump(WHEN.warnCharge, WHEN.warn, WHEN.warnEnd, 0.7),
      hump(WHEN.charge, WHEN.beam, WHEN.beamEnd, 1.2),
      0.9 * smooth(WHEN.end - 1.5, WHEN.end - 1, t),
    ) +
    SPENT * spent +
    0.26 * spark
  );
};
/** How long a beam takes to stand at its full strength. */
const RAMP = 0.1;
const shot = (t: number, from: number, to: number) =>
  t < from || t > to ? 0 : smooth(from, from + RAMP, t) * (1 - smooth(to - 0.22, to, t));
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
    out.on = Math.exp(-rest / 2) * (1 - smooth(2, 3.4, rest));
  } else {
    out.press = 1 - smooth(WHEN.pierce, WHEN.pierce + 0.15, t);
    out.load = 0.25 + 0.75 * smooth(from, WHEN.shieldFails, t);
    out.gone = clamp01((t - WHEN.shieldFails) / (WHEN.shieldGone - WHEN.shieldFails));
    out.on = 1;
  }
  // It lights up with the beam, never before it.
  const come = smooth(from, from + RAMP, t);
  out.press *= come;
  out.on *= come;
  return out;
}

/**
 * Three shots look at the home ship from the claw through a very long lens, and would show it on pure black. They get
 * the planet's night side behind it. `low` is how far under the aim its edge lies, `tilt` how it leans, in radians.
 */
const NIGHT = [
  { shot: '4', at: 3.2, low: 0.022, tilt: -0.16 },
  { shot: '7b', at: 2.2, low: 0.037, tilt: -0.2 },
  { shot: '9', at: 3.2, low: 0.0072, tilt: -0.12 },
] as const;
/** How large the planet is in the sky, as half its angle. */
const PLANET = Math.asin(690 / v(300, -900, 500).length());
export const NIGHTS: ReadonlyMap<string, { planet: Vector3; size: number; way: Vector3 }> = new Map(
  NIGHT.map(({ shot, at, low, tilt }) => {
    const look: Look = { at: v(0, 0, 0), to: v(0, 0, 0), fov: 0 };
    camera(TAKES.find((k) => k.shot === shot)!.from + at, look, shot);
    const way = look.to.clone().sub(look.at).normalize();
    const side = way
      .clone()
      .cross(v(0, 1, 0))
      .normalize();
    const down = way.clone().cross(side).applyAxisAngle(way, tilt);
    const turned = PLANET + low;
    const planet = way.clone().multiplyScalar(Math.cos(turned));
    return [shot, { planet: planet.addScaledVector(down, Math.sin(turned)), size: PLANET, way }];
  }),
);
