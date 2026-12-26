/**
 * Lays recorded movements one after another, plants the feet, puts the hands on the door, and writes one movement for
 * the scene. See README.md for how to run it.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { clip, FPS, gauss } from './clip.mjs';
import * as S from './stage.mjs';

const TUNING = {
  /** The run is one of these many steps when it is laid out. */
  phases: 40,
  /** Two steps of a run take from, to this many frames. */
  cycle: [18, 27],
  /** and take him at least this far (cm). */
  far: 180,
  /** How much of the arm as it was a frame ago is kept while the hand holds its place. */
  steady: 0.5,
  /** Elbow: how far out from the body and down it hangs when a hand is on the door (cm). */
  elbow: { out: 9, down: 20 },
  /** How softly the door stops him (cm). */
  soft: 5,
  /** Of a lean, this share is taken back at the hips when he runs. */
  along: 0.7,
  /** An arm that reaches for something too far away points at it, this far stretched (cm). */
  reach: 47,
  /** He gets away from the door in this time (s of the recording). */
  pushes: 0.45,
  /** and the recording takes over from that in this time (s of the recording). */
  takes: 0.2,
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
  { ARM },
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
      const drive =
        LEGS.has(i) && i > index.root_rz ? S.DRIVE.legs : ARMS.has(i) ? S.DRIVE.arms : 1;
      return mean[i] + (v - mean[i]) * drive;
    });
}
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
  const way = runs.reduce((a, q, r) => a + q.way * w[r], 0) / sum;
  return { p, lean, pump: 1, con: at[0].con, speed: (way * S.DRIVE.legs) / S.TUNING.stride };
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
      // The left foot comes down shortly after it was furthest forward.
      const list = runs[0].list.findIndex(({ con }) => con[0] || con[1]);
      s.phase = list / TUNING.phases - S.TUNING.boot / S.TUNING.stride;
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
  if (s.still) {
    const at = f / FPS - s.from;
    const goes = smooth((f / FPS - s.still) / TUNING.takes);
    const push = (s.pushes / s.rate) * smooth(at / TUNING.pushes) * (1 - goes);
    // Back into the recording's own directions, which `turn` undoes below.
    const way = s.travels - s.turn;
    v.vx = v.vx * goes + Math.sin(way) * push;
    v.vz = v.vz * goes + Math.cos(way) * push;
  }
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
      return;
    }
    const q = sample(s, t);
    got = {
      p: mix(got.p, q.p, w),
      yaw: got.yaw + wrap(q.yaw - got.yaw) * w,
      con: w > 0.5 ? q.con : got.con,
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
const [come, leave] = S.CLEAR;
track.forEach((q, k) => {
  const t = k / FPS;
  const [near, far] = [
    S.STANDS.nearer + 5 * TUNING.soft,
    smooth((t - come.until + come.over) / come.over),
  ];
  let clear = null;
  if (t < come.until) clear = come.by - (come.by + near) * far;
  if (t > leave.from) clear = -near + (leave.by + near) * smooth((t - leave.from) / leave.over);
  if (clear !== null) q.z = -clear - TUNING.soft * soften((-q.z - clear) / TUNING.soft);
});

// His own body from here on.
const him = JSON.parse(readFileSync(body, 'utf8'));
d.offs.set(him.offs);
const rig = new Rig(d);
const { P } = rig;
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
    // Between two places on the door the hand comes off it a little.
    if (was.at && now.at && was !== now) goal.pos[2] -= 5 * Math.sin(Math.PI * into);
    const [up, back] = swing(s, t);
    goal.pos[1] += up;
    goal.pos[2] -= back;
    if (up) goal.fwd = [goal.fwd[0], goal.fwd[1], goal.fwd[2] - (back / S.SWING.back) * 0.75];
    const shoulder = m.toWorld(m.J(`${s}_uparm`));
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
    if (weight < 1) kept[s] = null;
    if (kept[s]) {
      arm.forEach((i, n) => {
        p[i] += (kept[s][n] - p[i]) * TUNING.steady;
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
      if (weight === 1) kept[s] = arm.map((i) => p[i]);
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
