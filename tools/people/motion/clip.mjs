import { readFileSync } from 'node:fs';
import { parse, turn } from './bvh.mjs';

/** Turns a recording into poses of Human Lab's body, 30 a second, with the walked way kept apart. */
export const FPS = 30;
const TUNING = {
  /** Hip to ankle of Human Lab's own body (cm). */
  leg: 83.7,
  /** The heading is smoother than the hips, whose sway stays in the pose (frames). */
  heading: 5,
  smooth: 0.8,
  /** A foot stands while it is slower (cm/s) and lower (cm over its lowest) than this: heel, ball. */
  /** A foot that rests on its toes: hardly moving (cm/s), its ball up to this high (cm). */
  still: 28,
  tiptoe: 15,
  slow: 95,
  low: [6, 4.5],
  /** Ankle and ball of a flat foot (cm). */
  ankle: 7.39,
  ball: 2.08,
};

export const gauss = (list, sigma) => {
  const r = Math.ceil(sigma * 3);
  const k = Array.from({ length: 2 * r + 1 }, (_, i) =>
    Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)),
  );
  const at = (i) => list[Math.max(0, Math.min(list.length - 1, i))];
  const sum = k.reduce((a, b) => a + b);
  return list.map((v, i) =>
    typeof v === 'number'
      ? k.reduce((a, w, j) => a + w * at(i + j - r), 0) / sum
      : v.map((_, c) => k.reduce((a, w, j) => a + w * at(i + j - r)[c], 0) / sum),
  );
};
const unwrap = (list) => {
  const out = [list[0]];
  for (let i = 1; i < list.length; i++) {
    const d = list[i] - list[i - 1];
    out.push(out[i - 1] + Math.atan2(Math.sin(d), Math.cos(d)));
  }
  return out;
};
const flipped = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];

/** These subjects were recorded at 60 frames a second, whatever the files say: at 120 they would take 5.5 steps a second. */
const HALF = /14[123]_\d+\.bvh$/;

/** Returns { n, frames: [{ p, x, z, yaw, con }] }. `Retarget` is Human Lab's, `d` its unpacked rig. */
export function clip(file, Retarget, d) {
  const b = parse(readFileSync(file, 'utf8'));
  const step = (HALF.test(file) ? b.fps / 2 : b.fps) / FPS;
  const rest = b.at(0);
  const still = Object.fromEntries(Object.entries(rest.rot).map(([k, m]) => [k, flipped(m)]));
  const span = (a, c) => Math.hypot(...rest.pos[a].map((v, i) => v - rest.pos[c][i]));
  const s = TUNING.leg / (span('LeftUpLeg', 'LeftLeg') + span('LeftLeg', 'LeftFoot'));
  const src = [];
  for (let f = 1; f < b.frames; f += step) src.push(b.at(Math.round(f)));
  const yaws = src.map(({ pos: { LeftUpLeg: l, RightUpLeg: r } }) =>
    Math.atan2(-(l[2] - r[2]), l[0] - r[0]),
  );
  const yaw = gauss(unwrap(yaws), TUNING.heading);
  const fit = new Retarget(d);
  const flat = { Left: null, Right: null };
  for (const side in flat) {
    const v = rest.pos[`${side}ToeBase`].map((q, i) => q - rest.pos[`${side}Foot`][i]);
    const l = Math.hypot(v[0], v[2]);
    flat[side] = [v[0] / l, 0, v[2] / l];
  }
  const out = src.map(({ pos, rot }, i) => {
    const [c, q] = [Math.cos(yaw[i]), Math.sin(yaw[i])];
    const mid = pos.LeftUpLeg.map((v, k) => (v + pos.RightUpLeg[k]) / 2);
    const local = (v) => [v[0] * c - v[2] * q, v[1], v[0] * q + v[2] * c];
    const at = (v) => local(v.map((x, k) => ((x - mid[k]) * s) / 100));
    const way = (joint, v) => local(turn(rot[joint], turn(still[joint], v)));
    const W = Array.from({ length: 33 }, () => [0, 0, 0]);
    for (const [side, o, x] of [
      ['Left', 0, 1],
      ['Right', 1, -1],
    ]) {
      const put = (n, joint) => {
        W[n + o] = at(pos[`${side}${joint}`]);
      };
      put(11, 'Arm');
      put(13, 'ForeArm');
      put(15, 'Hand');
      put(23, 'UpLeg');
      put(25, 'Leg');
      put(27, 'Foot');
      const from = (n, v, k) => W[n].map((w, j) => w + v[j] * k);
      W[17 + o] = from(15 + o, way(`${side}Hand`, [x * 0.08, 0, -0.03]), 1);
      W[19 + o] = from(15 + o, way(`${side}Hand`, [x * 0.08, 0, 0.03]), 1);
      const foot = way(`${side}Foot`, flat[side]);
      W[29 + o] = from(27 + o, foot, -0.05);
      W[31 + o] = from(27 + o, foot, 0.15);
    }
    const head = { fwd: way('Head', [0, 0, 1]), up: way('Head', [0, 1, 0]) };
    for (let k = 0; k < (i ? 1 : 12); k++) fit.solve({ W, v: Array(33).fill(1), head });
    const p = Array.from(fit.p);
    const hip = fit.J('l_upleg').map((v, k) => (v + fit.J('r_upleg')[k]) / 2);
    p[0] -= hip[0] / 10;
    p[1] += (mid[1] * s - hip[1]) / 10;
    p[2] -= hip[2] / 10;
    return { p, x: mid[0] * s, z: mid[2] * s, yaw: yaw[i] };
  });
  const p = gauss(
    out.map((f) => f.p),
    TUNING.smooth,
  );
  // The floor of the recording, and when each foot stands on it.
  const r = fit.rig;
  const way = p.map((q, i) => {
    r.fk(Float32Array.from(q));
    const [c, z] = [Math.cos(yaw[i]), Math.sin(yaw[i])];
    return ['l_foot', 'l_ball', 'r_foot', 'r_ball'].map((n) => {
      const v = fit.J(n);
      return [v[0] * c + v[2] * z + out[i].x, v[1], -v[0] * z + v[2] * c + out[i].z];
    });
  });
  const lowest = [0, 1, 2, 3].map((k) => {
    const h = way.map((w) => w[k][1]).sort((a, b) => a - b);
    return h[Math.floor(h.length * 0.05)];
  });
  const sink = Math.min(...lowest.map((v, k) => v - (k % 2 ? TUNING.ball : TUNING.ankle)));
  const frames = p.map((q, i) => {
    q[1] -= sink / 10;
    const [a, b] = [way[Math.max(0, i - 1)], way[Math.min(way.length - 1, i + 1)]];
    const time = (Math.min(way.length - 1, i + 1) - Math.max(0, i - 1)) / FPS;
    const con = way[i].map((v, k) => {
      const speed = Math.hypot(...b[k].map((x, j) => x - a[k][j])) / time;
      if (k % 2 && speed < TUNING.still && v[1] < lowest[k] + TUNING.tiptoe) return 1;
      return speed < TUNING.slow && v[1] < lowest[k] + TUNING.low[k % 2] ? 1 : 0;
    });
    return { p: q, x: out[i].x, z: out[i].z, yaw: yaw[i], con };
  });
  return { n: frames.length, frames };
}
