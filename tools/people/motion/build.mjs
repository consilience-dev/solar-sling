/**
 * Lays recorded movements one after another, plants the feet, puts the hands on the door, and writes one movement for
 * the scene. See README.md for how to run it.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { clip, FPS, gauss } from './clip.mjs';
import { stride } from './sprint.mjs';
import * as S from './stage.mjs';

const TUNING = {
  /** The run is one of these many steps when it is laid out. */
  phases: 40,
  /** Two steps of a run take from, to this many frames. */
  cycle: [18, 27],
  /** and take him at least this far (cm). */
  far: 180,
  /** How much of the arm as it was a frame ago is kept while the hand holds its place. */
  steady: 0.88,
  /** Elbow: how far out from the body and down it hangs when a hand is on the door (cm). */
  elbow: { out: 9, down: 20 },
  /** How softly the door stops him (cm). */
  soft: 5,
  /** Of a lean, this share is taken back at the hips when he runs. */
  along: 0.7,
  /** An arm that reaches for something too far away points at it, this far stretched (cm). */
  reach: 47,
  /** His fingers begin to go up when the door is this many reaches away. */
  fingers: 1.3,
  /** Other than in a sprint, the lower foot is never further over the floor than this (cm). */
  hop: 6,
  /** The legs stop following his lean when he stands (s). */
  stands: 0.3,
  walks: 10,
  iterations: 14,
  smooth: 0.9,
};
const [lab, clips, body, out] = process.argv.slice(2);
if (!out) throw new Error('build.mjs HUMANLAB/site CLIPS_FOLDER him.json out.json');
const load = (f) => import(`${lab}/js/${f}.js`);
const [
  { Retarget, Fit },
  { unpack, inflate },
  { Motion },
  { Rig },
  { ARM, LEG },
  { HANDS, applyHand, blendHand },
] = await Promise.all(['track/retarget', 'data', 'motion', 'rig', 'ik', 'hands'].map(load));
const open = async (f) => {
  const b = readFileSync(f);
  return unpack(await inflate(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)));
};
const d = await open(`${lab}/data/rig.bin`);
const cache = {};
const clipOf = (n) => (cache[n] ??= clip(`${clips}/${n}.bvh`, Retarget, d));

const smooth = (x) => {
  const q = Math.min(1, Math.max(0, x));
  return q * q * (3 - 2 * q);
};
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const N = Math.round(S.LENGTH * FPS);
const BODY = 68;

/** The speed of a frame in his own directions, and how fast he turns. */
function flow(c, f) {
  const i = Math.max(0, Math.min(c.n - 2, Math.floor(f)));
  const [a, b] = [c.frames[i], c.frames[i + 1]];
  return { vx: (b.x - a.x) * FPS, vz: (b.z - a.z) * FPS, spin: (b.yaw - a.yaw) * FPS };
}
function pose(c, f) {
  const x = Math.max(0, Math.min(c.n - 1.001, f));
  const i = Math.floor(x);
  const [a, b] = [c.frames[i], c.frames[i + 1]];
  return {
    p: mix(a.p, b.p, x - i),
    yaw: a.yaw + (b.yaw - a.yaw) * (x - i),
    con: (x - i < 0.5 ? a : b).con,
  };
}
const heading = (c, from, to) => {
  const [a, b] = [Math.round(from), Math.min(c.n - 1, Math.round(to))].map((i) => c.frames[i]);
  return Math.atan2(b.x - a.x, b.z - a.z);
};
const apart = (a, b) => {
  let sum = 0;
  for (let i = 3; i < BODY; i++) sum += (a[i] - b[i]) ** 2;
  return sum;
};

const index = new Rig(d).P;
/** Which way each thigh's bend swings his foot forward. */
const forward = Object.fromEntries(
  ['l', 'r'].map((s) => {
    const rig = new Rig(d);
    const p = new Float32Array(204);
    const z = (v) => {
      p[rig.P[`${s}_upleg_rz`]] = v;
      rig.fk(p);
      return rig.t[rig.J[`${s}_foot`] * 3 + 2];
    };
    return [s, Math.sign(z(0.3) - z(0))];
  }),
);
/** One cycle of a recorded run that ends as it began, from left foot forward, in TUNING.phases steps. */
function cycle(name) {
  const c = clipOf(name);
  let best = null;
  for (let i = 1; i < c.n - TUNING.cycle[0] - 1; i++)
    for (let j = i + TUNING.cycle[0]; j < Math.min(c.n - 1, i + 27); j++) {
      const [a, b] = [c.frames[i].p, c.frames[j].p];
      const [a2, b2] = [c.frames[i - 1].p, c.frames[j - 1].p];
      const [u, v] = [c.frames[i], c.frames[j]];
      if (Math.hypot(v.x - u.x, v.z - u.z) < TUNING.far) continue;
      const e =
        apart(a, b) +
        4 *
          apart(
            a.map((v, k) => v - a2[k]),
            b.map((v, k) => v - b2[k]),
          );
      if (!best || e < best.e) best = { e, i, j };
    }
  const { i, j } = best;
  const n = TUNING.phases;
  const way = heading(c, i, j);
  const speed = Math.hypot(c.frames[j].x - c.frames[i].x, c.frames[j].z - c.frames[i].z);
  const list = Array.from({ length: n }, (_, k) => {
    const u = k / n;
    const q = pose(c, i + u * (j - i));
    // What is left between the end and the beginning is spread over the cycle.
    const p = q.p.map((v, a) => v - (c.frames[j].p[a] - c.frames[i].p[a]) * (u - 0.5));
    return { p, lean: wrap(q.yaw - way), con: q.con };
  });
  const lead = list.map(
    ({ p }) => forward.l * p[index.l_upleg_rz] - forward.r * p[index.r_upleg_rz],
  );
  const start = lead.indexOf(Math.max(...lead));
  console.log('run', name, 'frames', i, j, 'gap', best.e.toFixed(3), 'cm', speed.toFixed(0));
  return { list: list.map((_, k) => list[(k + start) % n]), way: speed };
}

const runs = S.RUNS.map(cycle);
const ARMS = new Set([...ARM('l')[0], ...ARM('r')[0]].map((n) => index[n]));
/** Everything from the hips down. */
const LEGS = new Set(
  Object.entries(index).flatMap(([n, i]) =>
    /^root_t[xyz]|^root_r|_(upleg|knee|lowleg|foot|ball)_/.test(n) ? [i] : [],
  ),
);
for (const { list } of runs) {
  const mean = list[0].p.map((_, i) => list.reduce((a, q) => a + q.p[i], 0) / list.length);
  for (const q of list)
    q.p = q.p.map((v, i) => {
      const drive = LEGS.has(i) && i > index.root_rz ? 0 : ARMS.has(i) ? S.DRIVE.arms : 1;
      return mean[i] + (v - mean[i]) * drive;
    });
}
const LEAD = 0.73;
/** The run at a phase: the three recorded runs in a slowly changing mixture. */
function running(phase, t) {
  const w = runs.map((_, k) => 0.35 + 0.3 * Math.sin(t * (0.9 + k * 0.23) + k * 2.1));
  const sum = w.reduce((a, b) => a + b);
  const x = (((phase % 1) + 1) % 1) * TUNING.phases;
  const i = Math.floor(x);
  const at = runs.map(({ list }) => {
    const [a, b] = [list[i], list[(i + 1) % TUNING.phases]];
    return { p: mix(a.p, b.p, x - i), lean: a.lean + (b.lean - a.lean) * (x - i), con: a.con };
  });
  const p = at[0].p.map((_, k) => at.reduce((a, q, r) => a + q.p[k] * w[r], 0) / sum);
  const lean = at.reduce((a, q, r) => a + q.lean * w[r], 0) / sum;
  // Its phase 0 is where the left thigh is furthest forward, which is LEAD of its leg's cycle.
  const con = [];
  for (const part of [phase + LEAD, phase + LEAD + 0.5]) {
    const u = ((part % 1) + 1) % 1;
    con.push(0, u < S.SPRINT.down ? 1 : 0);
  }
  return { p, lean, pump: 1, con, phase, speed: S.SPRINT.speed };
}
/** The phase of the run that looks most like a pose. */
function like(p, t) {
  let best = [Infinity, 0];
  for (let k = 0; k < 80; k++) {
    const e = apart(running(k / 80, t).p, p);
    if (e < best[0]) best = [e, k / 80];
  }
  return best;
}

// Lay the segments out. A run takes its phase from what comes before it, and what follows it starts when his legs fit.
const segments = S.SEGMENTS.map((s) => ({ rate: 1, from: 0, ...s }));
segments.forEach((s, i) => {
  if (s.run) {
    const before = segments[i - 1];
    if (!before) {
      s.phase = 1 - LEAD - S.TUNING.boot / S.TUNING.stride;
      return;
    }
    if (s.lands) {
      s.phase = 0.5 - LEAD - (s.lands.r - s.t) / S.TUNING.stride;
      return;
    }
    const q = pose(clipOf(before.clip), (before.from + (s.t - before.t) * before.rate) * FPS);
    const [e, phase] = like(q.p, s.t);
    s.phase = phase;
    console.log('run from', s.t, 'fits', e.toFixed(2));
    return;
  }
  const c = clipOf(s.clip);
  const before = segments[i - 1];
  if (before?.run) {
    let best = null;
    for (let move = -8; move <= 8; move++) {
      const t = s.t + move / FPS;
      const e = apart(
        running(before.phase + (t - before.t) / S.TUNING.stride, t).p,
        pose(c, s.from * FPS).p,
      );
      if (!best || e < best[0]) best = [e, t];
    }
    console.log(s.clip, 'moved from', s.t, 'to', best[1].toFixed(2), 'fits', best[0].toFixed(2));
    s.t = best[1];
  }
  const first = s.from * FPS;
  s.turn =
    s.travels === undefined
      ? s.faces - pose(c, first).yaw
      : s.travels - heading(c, first, Math.min(c.n - 1, first + 0.8 * s.rate * FPS));
  if (s.heads) s.turn = s.travels - heading(c, ...s.heads.map((t) => t * FPS));
});
const sample = (s, t) => {
  if (s.run) {
    const q = running(s.phase + (t - s.t) / S.TUNING.stride, t);
    const yaw = s.travels + q.lean;
    return { ...q, yaw, vx: Math.sin(s.travels) * q.speed, vz: Math.cos(s.travels) * q.speed };
  }
  const c = clipOf(s.clip);
  const f = (s.from + (t - s.t) * s.rate) * FPS;
  const q = pose(c, f);
  const v = f < c.n - 1 && f > 0 ? flow(c, f) : { vx: 0, vz: 0 };
  const [co, si] = [Math.cos(s.turn), Math.sin(s.turn)];
  return {
    ...{ p: q.p, con: q.con, yaw: q.yaw + s.turn },
    ...{ vx: (v.vx * co + v.vz * si) * s.rate, vz: (-v.vx * si + v.vz * co) * s.rate },
  };
};
const track = [];
for (let k = 0; k < N; k++) {
  const t = k / FPS;
  let got = null;
  segments.forEach((s) => {
    const blend = s.blend ?? S.TUNING.blend;
    const w = got ? smooth((t - s.t) / blend + 0.5) : 1;
    if (w <= 0) return;
    if (!got || w >= 1) {
      got = sample(s, t);
      got.back = s.back ?? 0;
      got.pump ??= 0;
      got.phase ??= 0;
      return;
    }
    const q = sample(s, t);
    got = {
      p: mix(got.p, q.p, w),
      yaw: got.yaw + wrap(q.yaw - got.yaw) * w,
      con: w > 0.5 ? q.con : got.con,
      phase: q.pump ? q.phase : got.phase,
      pump: got.pump + ((q.pump ?? 0) - got.pump) * w,
      ...{ vx: got.vx + (q.vx - got.vx) * w, vz: got.vz + (q.vz - got.vz) * w },
      back: got.back + ((s.back ?? 0) - got.back) * w,
    };
  });
  track.push(got);
}
let [x, z] = [0, 0];
for (const q of track) {
  Object.assign(q, { x, z });
  x += q.vx / FPS;
  z += q.vz / FPS;
}
for (let k = 1; k < N; k++) track[k].yaw = track[k - 1].yaw + wrap(track[k].yaw - track[k - 1].yaw);
// In front of the door he stays in front of the door.
const [hold, go] = S.HELD.map((t) => Math.round(t * FPS));
const off = track.map((q, k) => {
  const at = track[Math.min(go, Math.max(hold, k))];
  return [at.x, at.z + at.back];
});
gauss(off, 9).forEach((o, k) => {
  track[k].x -= o[0];
  track[k].z -= o[1];
});

// Then he turns and goes, at his own pace.
{
  const [a, b] = S.TURNS.goes;
  const [first, last] = [a, b].map((t) => Math.round(t * FPS));
  let at = track[first].z;
  const x = track[first].x;
  const [from, to] = S.TURNS.yaw;
  const start = track[first].yaw;
  const was = track[last].z;
  for (let k = first; k < N; k++) {
    const t = k / FPS;
    const q = track[k];
    if (k <= last) {
      q.z = at;
      at -= (S.SPRINT.speed * smooth((t - a) / (b - a))) / FPS;
    } else q.z += at - was;
    const near = 1 - smooth((t - from) / 0.6);
    q.x = x * near;
    const round = start + (Math.PI - start) * smooth((t - from) / (to - from));
    const own = Math.PI + wrap(q.yaw - Math.PI);
    q.yaw = round + (own - round) * smooth((t - to) / 0.3);
  }
}
// At the door he stands as in another recording, with both feet on the floor.
{
  const { clip: name, from, to, over, nearer } = S.STANDS;
  const c = clipOf(name);
  const long = to - from;
  const mid = pose(c, ((from + to) / 2) * FPS).yaw;
  const [a, b] = S.HELD;
  track.forEach((q, k) => {
    const t = k / FPS;
    const w = smooth((t - a) / over + 0.5) * (1 - smooth((t - b) / (over / 2) + 0.5));
    if (!w) return;
    const u = ((t - a + 60) / long) % 2;
    const s = pose(c, (from + (u < 1 ? u : 2 - u) * long) * FPS);
    q.p = q.p.map((v, i) => (LEGS.has(i) ? v + (s.p[i] - v) * w : v));
    q.yaw += wrap(wrap(s.yaw - mid) - q.yaw) * w;
    q.z += nearer * w;
    if (w > 0.5) q.con = s.con;
  });
}
/** 0 far below 0, x far above it, round between. */
const soften = (x) => (x > 30 ? x : Math.log(1 + Math.exp(x)));
const come = S.COMES;
track.forEach((q, k) => {
  const t = k / FPS;
  if (t >= come.until) return;
  const far = smooth((t - come.until + come.over) / come.over);
  const clear = come.by - (come.by + S.STANDS.nearer + 5 * TUNING.soft) * far;
  q.z = -clear - TUNING.soft * soften((-q.z - clear) / TUNING.soft);
});

// His own body from here on.
const him = JSON.parse(readFileSync(body, 'utf8'));
d.offs.set(him.offs);
const rig = new Rig(d);
const { P } = rig;
const p0 = Float32Array.from(him.p);
const m = new Motion(rig, await open(`${lab}/data/motion.bin`));
Object.assign(m, {
  scale: him.scale,
  legLen: him.legLen,
  footLen: him.footLen,
  thick: him.thick,
  wide: him.wide,
});
Object.assign(m, { restHead: him.restHead, hipFix: 0 });
m.bounds = null;
m.ground = () => 0;
const key = (list, t) => {
  const i = list.findLastIndex((q) => t >= q.t);
  return {
    q: list[i],
    was: list[Math.max(0, i - 1)],
    k: smooth((t - list[i].t) / (list[i].over ?? 0.35)),
  };
};
/** One value of `CARRIAGE`, eased from the one before. */
const carried = (name, t) => {
  let v = 0;
  for (const c of S.CARRIAGE)
    v += ((c[name] ?? 0) - v) * smooth((t - c.t) / (c.over ?? 0.35) + 0.5);
  return v;
};
const fits = Object.fromEntries(
  ['l', 'r'].map((s) => {
    const names = ARM(s)[0];
    const ends = ['_lowarm', '_wrist', '_middle1', '_index1', '_pinky1'].map((n) => s + n);
    // Shoulder blade, upper arm, elbow, forearm, wrist.
    const rest = [0.5, 0.5, 0.01, 0.002, 0.002, 0.001, 0.01, 0.03, 0.03];
    return [
      s,
      new Fit(
        rig,
        names,
        ends,
        rest,
        rest.map(() => 0.004),
        { [`${s}_elbow_bend`]: [0.05, 2.45] },
      ),
    ];
  }),
);
const unit = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((q) => q / l);
};
const palmOf = (w, i, k, s) => {
  const [a, b] = [i.map((v, q) => v - w[q]), k.map((v, q) => v - w[q])];
  const n = unit([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]);
  return s === 'l' ? n.map((v) => -v) : n;
};
const legs = Object.fromEntries(
  ['l', 'r'].map((s) => [
    s,
    new Fit(
      rig,
      LEG(s)[0],
      ['_lowleg', '_foot', '_ball'].map((n) => s + n),
      [0.05, 0.02, 0.0005, 0.0005, 0.1, 0.02, 0.1],
      [0.02, 0.01, 0.002, 0.002, 0.02, 0.01, 0.02],
    ),
  ]),
);
const bones = (() => {
  rig.fk(p0);
  const long = (a, b) => Math.hypot(...m.J(a).map((v, i) => v - m.J(b)[i]));
  return [long('l_upleg', 'l_lowleg'), long('l_lowleg', 'l_foot'), long('l_foot', 'l_ball')];
})();
/** The floor under his ankle and under the ball of his foot when it stands flat (cm). */
const FLAT = { ankle: 7.39 + him.thick, ball: 2.08 + him.thick };
/** Knee, ankle and ball of a sprinting leg in the world. */
function sprinting(s, q) {
  const side = s === 'l' ? 1 : -1;
  const hip = m.toWorld(m.J(`${s}_upleg`));
  const at = stride(S.SPRINT.cycle, q.phase + LEAD + (s === 'l' ? 0 : 0.5), bones);
  const [c, si] = [Math.cos(q.travels), Math.sin(q.travels)];
  const out = side * S.SPRINT.apart;
  const middle = q.x * c - q.z * si;
  const off = hip[0] * c - hip[2] * si - middle;
  return at.map(([z, y], i) => {
    const x = middle + off + (out - off) * [0.4, 0.9, 1][i];
    const ahead = hip[0] * si + hip[2] * c + z;
    return [x * c + ahead * si, hip[1] + y, -x * si + ahead * c];
  });
}
/** Knee, ankle and ball while he turns from the door: see TURNS. `null` when that foot has left. */
const stood = {};
function turning(s, t, q) {
  const { left, right } = S.TURNS;
  if (!stood[s]) {
    const [a, b] = [`${s}_foot`, `${s}_ball`].map((n) => m.toWorld(m.J(n)));
    stood[s] = { b, yaw: Math.atan2(b[0] - a[0], b[2] - a[2]), z: q.z };
  }
  const was = stood[s];
  let [ball, yaw, tip] = [was.b, was.yaw, 0];
  if (s === 'l') {
    const k = smooth((t - left.leaves) / (left.lands - left.leaves));
    ball = mix(was.b, [left.x, 0, was.z + left.z], k);
    yaw = was.yaw + (Math.PI - 0.15 - was.yaw) * k;
    ball[1] = FLAT.ball + left.up * Math.sin(Math.PI * k) ** 1.2;
    tip = 0.75 * Math.sin(Math.PI * Math.min(1, k * 1.25)) + 0.9 * smooth((t - 40.42) / 0.2);
  } else {
    ball = [was.b[0], FLAT.ball, was.b[2]];
    yaw = Math.max(was.yaw, q.yaw - right.twist);
    tip = 1.05 * smooth((t - S.TURNS.yaw[0]) / (right.until - S.TURNS.yaw[0]));
  }
  const flat = Math.asin((FLAT.ankle - FLAT.ball) / bones[2]);
  const back = bones[2] * Math.cos(flat + tip);
  const ankle = [
    ball[0] - Math.sin(yaw) * back,
    ball[1] + bones[2] * Math.sin(flat + tip),
    ball[2] - Math.cos(yaw) * back,
  ];
  // The knee points half where the foot points and half where he goes.
  const hip = m.toWorld(m.J(`${s}_upleg`));
  const way = ankle.map((v, i) => v - hip[i]);
  const long = Math.min(Math.hypot(...way), bones[0] + bones[1] - 0.2);
  const u = unit(way);
  const a = (bones[0] ** 2 - bones[1] ** 2 + long ** 2) / (2 * long);
  const h = Math.sqrt(Math.max(0, bones[0] ** 2 - a ** 2));
  const face = yaw + wrap(q.yaw - yaw) * 0.5;
  const f = [Math.sin(face), 0, Math.cos(face)];
  const d = f.reduce((e, v, i) => e + v * u[i], 0);
  const n = unit(f.map((v, i) => v - u[i] * d));
  return [hip.map((v, i) => v + u[i] * a + n[i] * h), ankle, ball];
}
/** Lifts or lowers his hips by `by` cm at most as much as `much`. */
function hips(to, much) {
  const [l, r] = ['l_upleg', 'r_upleg'].map((n) => m.toWorld(m.J(n))[1]);
  p[1] += ((to - (l + r) / 2) * much) / 10;
  rig.fk(p);
}
function putLeg(s, goal, much) {
  const names = ['lowleg', 'foot', 'ball'].map((n) => `${s}_${n}`);
  const to = goal.map((v, i) => mix(m.J(names[i]), m.toLocal(v), much));
  legs[s].run(
    p,
    (R) => {
      names.forEach((n, i) => {
        const v = m.J(n);
        for (let a = 0; a < 3; a++) R[i * 3 + a] = (to[i][a] - v[a]) * [0.1, 0.25, 0.25][i];
      });
      return 9;
    },
    TUNING.iterations,
  );
  rig.fk(p);
}
/** Swings an arm that runs further forward, with a bent elbow. */
function pump(s, much) {
  const [A, B, C] = ['uparm', 'lowarm', 'wrist'].map((n) => m.J(`${s}_${n}`));
  const [a, b] = [B.map((v, i) => v - A[i]), C.map((v, i) => v - B[i])];
  const { was, now, folds, aside } = S.PUMP;
  const is = (Math.atan2(a[2], -a[1]) * 180) / Math.PI;
  const wants = now[0] + ((is - was[0]) / (was[1] - was[0])) * (now[1] - now[0]);
  const by = ((wants - is) * much * Math.PI) / 180;
  const [c, si] = [Math.cos(by), Math.sin(by)];
  const swung = (v) => [v[0], v[1] * c + v[2] * si, v[2] * c - v[1] * si];
  const [u, f] = [swung(a), swung(b)];
  const [lu, lf] = [Math.hypot(...u), Math.hypot(...f)];
  const reach = Math.hypot(...u.map((v, i) => v + f[i]));
  const bent = reach + (Math.min(folds[1], Math.max(folds[0], reach)) - reach) * much;
  const cos = Math.max(-1, Math.min(1, (bent ** 2 - lu ** 2 - lf ** 2) / (2 * lu * lf)));
  const [along, ahead] = [unit(u), unit(f)];
  const dot = along.reduce((q, v, i) => q + v * ahead[i], 0);
  const across = unit(ahead.map((v, i) => v - along[i] * dot));
  const sin = Math.sqrt(1 - cos * cos);
  const fore = along.map((v, i) => v * cos + across[i] * sin);
  const elbow = A.map((v, i) => v + u[i]);
  const side = s === 'l' ? 1 : -1;
  const within = Math.max(0, aside - (elbow[0] + fore[0] * lf) * side);
  fore[0] += (side * within * much) / lf;
  const l = Math.hypot(...fore);
  for (let i = 0; i < 3; i++) fore[i] /= l;
  const wrist = elbow.map((v, i) => v + fore[i] * lf);
  fits[s].run(
    p,
    (R) => {
      const [e, w, h] = ['lowarm', 'wrist', 'middle1'].map((n) => m.J(`${s}_${n}`));
      const hand = unit(h.map((v, i) => v - w[i]));
      const flat = palmOf(w, m.J(`${s}_index1`), m.J(`${s}_pinky1`), s);
      for (let i = 0; i < 3; i++) {
        R[i] = (wrist[i] - w[i]) * 0.25;
        R[3 + i] = (elbow[i] - e[i]) * 0.25;
        R[6 + i] = (fore[i] - hand[i]) * 0.5 * much;
        R[9 + i] = ((i ? 0 : s === 'l' ? -1 : 1) - flat[i]) * 0.3 * much;
      }
      return 12;
    },
    TUNING.iterations,
  );
  rig.fk(p);
}
/** A wrist's way through a hit: up and back, then down onto the door. */
function swing(side, t) {
  let [up, back] = [0, 0];
  for (const h of S.HITS)
    if (h.on.includes(side)) {
      const { falls, rises } = S.SWING;
      const dt = t - h.t;
      const k = dt < 0 ? smooth(1 + (dt + falls) / rises) * smooth(-dt / falls) : 0;
      up = Math.max(up, dt < -falls ? smooth(1 + (dt + falls) / rises) : k);
      back = Math.max(back, dt < -falls ? smooth(1 + (dt + falls) / rises) : k);
    }
  return [up * S.SWING.up, back * S.SWING.back];
}
const look = (t, q) => {
  const { at } = key(S.LOOKS, t).q;
  const way = t > S.HELD[1] ? -1 : 1;
  return {
    her: [0, 158, 620],
    lock: [58, 118, S.TUNING.door],
    down: [4, 96, S.TUNING.door],
    ahead: [q.x, 154, q.z + 800 * way],
  }[at];
};
/** How he holds his back when he runs. */
const level = running(0, 0).p;
const kept = { l: null, r: null };
const memory = { l: null, r: null };
const reached = [];
const p = Float32Array.from(him.p);
const frames = track.map((q, k) => {
  const t = k / FPS;
  const dt = 1 / FPS;
  for (let i = 0; i < BODY; i++) p[i] = q.p[i];
  p[1] = ((p[1] * 10 + 87.9) * him.scale - 87.9) / 10 - carried('sink', t) / 10;
  const upright = carried('upright', t);
  for (const n of ['spine_bend0', 'spine_bend1', 'spine_bend2', 'spine_bend3', 'root_rx'])
    if (P[n] !== undefined) p[P[n]] += (level[P[n]] - p[P[n]]) * upright;
  // Leaning forward, he brings his legs along.
  p[P.root_rx] += carried('lean', t);
  const [stands, leaves] = S.HELD.map((h) => smooth((t - h) / TUNING.stands + 0.5));
  const runs = (1 - stands + leaves) * TUNING.along;
  for (const s of 'lr') p[P[`${s}_upleg_rz`]] += forward[s] * carried('lean', t) * runs;
  p[P.spine_bend0] += carried('bow', t) * 0.5;
  p[P.spine_bend1] += carried('bow', t) * 0.5;
  m.pos.x = q.x;
  m.pos.z = q.z;
  m.yaw = q.yaw;
  m.speed = Math.hypot(q.vx, q.vz);
  m.time = t;
  // Human Lab puts both feet flat when he is slower than this; here the recording says how he stands.
  m.speed = Math.max(TUNING.walks, m.speed);
  m.look = look(t, q);
  if (k === 0) for (let i = 0; i < 60; i++) m.lookAt(dt, p.slice(), {});
  m.lookAt(dt, p, {});
  rig.fk(p);
  const { over, hip } = S.TURNS;
  const turns = t >= S.TURNS.left.leaves - 0.07 && t < S.TURNS.left.until + over;
  if (q.pump > 0.01) {
    // Lowest in the middle of a stance, highest between two.
    const [low, rise] = S.SPRINT.hip;
    const mid = (q.phase + LEAD - S.SPRINT.down / 2) * 2;
    hips(low + rise * (0.5 - 0.5 * Math.cos(2 * Math.PI * mid)), q.pump);
  }
  if (turns) {
    const [a, b] = S.TURNS.yaw;
    hips(hip, smooth((t - a) / 0.25) * (1 - smooth((t - b + 0.05) / 0.2)));
  }
  for (const s of 'lr') {
    const { until } = s === 'l' ? S.TURNS.left : S.TURNS.right;
    const leaves = smooth((t - until) / over);
    if (turns && leaves < 1) {
      const goal = turning(s, t, q);
      const next = leaves > 0 ? sprinting(s, { ...q, travels: Math.PI }) : goal;
      putLeg(
        s,
        goal.map((v, i) => mix(v, next[i], leaves)),
        1,
      );
      const o = s === 'l' ? 0 : 2;
      const down = t < until && (s === 'r' || t < S.TURNS.left.leaves || t >= S.TURNS.left.lands);
      q.con = q.con.map((v, i) => (i === o ? 0 : i === o + 1 ? Number(down) : v));
    } else if (q.pump > 0.01)
      putLeg(s, sprinting(s, { ...q, travels: t > S.HELD[1] ? Math.PI : 0 }), turns ? 1 : q.pump);
  }
  const lowest = Math.min(...['l_ball', 'r_ball'].map((n) => m.J(n)[1])) - FLAT.ball;
  if (lowest > TUNING.hop && !turns) {
    p[1] -= ((lowest - TUNING.hop) * (1 - q.pump)) / 10;
    rig.fk(p);
  }
  m.solveFeet(dt, p, q.con);
  rig.fk(p);
  for (const s of ['l', 'r']) {
    const { q: now, was, k: into } = key(S.HANDS[s], t);
    if (q.pump > 0.01) pump(s, q.pump);
    const wrist = m.J(`${s}_wrist`);
    const side = s === 'l' ? 1 : -1;
    const own = {
      pos: m.toWorld(wrist),
      fwd: dirWorld(
        m,
        m.J(`${s}_middle1`).map((v, i) => v - wrist[i]),
      ),
      palm: dirWorld(m, palmOf(wrist, m.J(`${s}_index1`), m.J(`${s}_pinky1`), s)),
      hand: 'relaxed',
    };
    const [a, b] = [was.at ?? own, now.at ?? own];
    const goal = Object.fromEntries(['pos', 'fwd', 'palm'].map((n) => [n, mix(a[n], b[n], into)]));
    const shoulder = m.toWorld(m.J(`${s}_uparm`));
    // On his way to the door or from it he holds his hands out in front, palms down, never round by the back. Only when
    // they are near enough to the door do his fingers go up: a stretched arm cannot do that.
    if (!was.at !== !now.at) {
      const door = now.at ? b : a;
      const far = Math.hypot(...door.pos.map((v, i) => v - shoulder[i])) / TUNING.reach;
      const near = smooth((TUNING.fingers - far) / (TUNING.fingers - 1));
      const out = now.at ? smooth(into * 1.6) : 1 - into;
      const ahead = [Math.sin(m.yaw), 0, Math.cos(m.yaw)];
      const held = { fwd: [0.85 * ahead[0], 0.5, 0.85 * ahead[2]] };
      held.palm = [0.5 * ahead[0], -0.85, 0.5 * ahead[2]];
      const free = now.at ? a : b;
      for (const n of ['fwd', 'palm'])
        goal[n] = unit(mix(free[n], unit(mix(held[n], door[n], near)), out));
    }
    // Between two places on the door the hand comes off it a little.
    if (was.at && now.at && was !== now) goal.pos[2] -= 5 * Math.sin(Math.PI * into);
    const [up, back] = swing(s, t);
    goal.pos[1] += up;
    goal.pos[2] -= back;
    if (up) goal.fwd = [goal.fwd[0], goal.fwd[1], goal.fwd[2] - (back / S.SWING.back) * 0.75];
    const away = goal.pos.map((v, i) => v - shoulder[i]);
    const over = Math.hypot(...away) / TUNING.reach;
    if (over > 1 && (t < S.HELD[0] || t > S.HELD[1]))
      goal.pos = goal.pos.map((_, i) => shoulder[i] + away[i] / over);
    const limit = S.TUNING.door - 3;
    const near = t > 5.5 && t < 41;
    const passes = near && goal.pos[2] > limit;
    if (passes) goal.pos[2] = limit;
    const wanted = blendHand(HANDS[a.hand], HANDS[b.hand], into);
    memory[s] = memory[s] ? blendHand(memory[s], wanted, 0.45) : wanted;
    const weight = now.at ? (was.at ? 1 : into) : was.at ? 1 - into : 0;
    const arm = ARM(s)[0].map((n) => P[n]);
    if (!weight) kept[s] = null;
    if (kept[s]) {
      arm.forEach((i, n) => {
        p[i] += (kept[s][n] - p[i]) * TUNING.steady * weight;
      });
      rig.fk(p);
    }
    if (weight > 0 || passes) {
      const local = m.toLocal(goal.pos);
      const [c, si] = [Math.cos(m.yaw), Math.sin(m.yaw)];
      const turned = (v) => unit([v[0] * c - v[2] * si, v[1], v[0] * si + v[2] * c]);
      const [fwd, palm] = [turned(goal.fwd), turned(goal.palm)];
      const { elbow } = TUNING;
      const pole = (R) => {
        const [A, B, C] = ['uparm', 'lowarm', 'wrist'].map((n) => m.J(`${s}_${n}`));
        const mid = mix(A, C, 0.5);
        const raise = up / S.SWING.up;
        const hang = unit([
          side * (elbow.out + 12 * raise),
          -elbow.down * (1 - 0.75 * raise),
          4 * raise,
        ]);
        const l = unit(B.map((v, i) => v - mid[i]));
        for (let i = 0; i < 3; i++) R[9 + i] = (hang[i] - l[i]) * 0.35 * weight;
      };
      fits[s].run(
        p,
        (R) => {
          const w = m.J(`${s}_wrist`);
          const f = unit(m.J(`${s}_middle1`).map((v, i) => v - w[i]));
          const n = palmOf(w, m.J(`${s}_index1`), m.J(`${s}_pinky1`), s);
          for (let i = 0; i < 3; i++) {
            R[i] = (local[i] - w[i]) * 0.25;
            R[3 + i] = (fwd[i] - f[i]) * 0.7 * weight;
            R[6 + i] = (palm[i] - n[i]) * 0.7 * weight;
          }
          pole(R);
          return 12;
        },
        TUNING.iterations,
      );
      rig.fk(p);
      if (weight) kept[s] = arm.map((i) => p[i]);
      if (weight === 1 && k % 6 === 0)
        reached.push([t, s, Math.hypot(...m.J(`${s}_wrist`).map((v, i) => v - local[i]))]);
    }
    applyHand(p, P, s, memory[s]);
  }
  return {
    p: Array.from(p.slice(0, 136)),
    pos: [m.pos.x, m.pos.y, m.pos.z],
    yaw: m.yaw,
    con: q.con,
  };
});
function dirWorld(b, v) {
  const [c, s] = [Math.cos(b.yaw), Math.sin(b.yaw)];
  return unit([v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c]);
}
const far = reached.filter((r) => r[2] > 2);
console.log(
  'hands off their place by over 2 cm:',
  far.length,
  'of',
  reached.length,
  far
    .slice(0, 12)
    .map((r) => `${r[0].toFixed(1)}${r[1]} ${r[2].toFixed(1)}`)
    .join(', '),
);

if (frames.some((f) => [...f.p, ...f.pos].some(Number.isNaN)))
  throw new Error('A pose is not a number.');
const poses = gauss(
  frames.map((f) => f.p),
  TUNING.smooth,
);
frames.forEach((f, i) => {
  f.p = poses[i];
});
// How far the joints jump from one frame to the next, the worst first.
const joints = ['l_wrist', 'r_wrist', 'l_lowarm', 'r_lowarm', 'l_foot', 'r_foot', 'c_head'];
const seen = frames.map((f) => {
  const p = Float32Array.from(him.p);
  p.set(f.p);
  rig.fk(p);
  return joints.map((j) => m.J(j));
});
const jumps = [];
for (let i = 2; i < seen.length; i++)
  joints.forEach((j, n) => {
    const e = Math.hypot(
      ...seen[i][n].map((v, c) => v - 2 * seen[i - 1][n][c] + seen[i - 2][n][c]),
    );
    jumps.push([e, j, i / FPS]);
  });
jumps.sort((a, b) => b[0] - a[0]);
console.log(
  'sharpest:',
  jumps
    .slice(0, 14)
    .map(([e, j, t]) => `${j} ${t.toFixed(2)}s ${e.toFixed(1)}`)
    .join(', '),
);
const round = (v, n) => Math.round(v * n) / n;
writeFileSync(
  out,
  JSON.stringify({
    fps: FPS,
    door: S.TUNING.door,
    p: frames.map((f) => f.p.map((v) => round(v, 1e4))),
    pos: frames.map((f) => [...f.pos, f.yaw].map((v) => round(v, 1e3))),
    con: frames.map((f) => f.con),
  }),
);
