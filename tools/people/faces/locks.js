/**
 * His hair: medium length, a little wavy, parted on one side and pushed back. Human Lab's own short styles are one
 * strand next to another, each with its own wave and its own brightness, which reads as straw. Here strands belong to
 * locks: every strand of a lock bends in the same places, and only the last stretch comes loose.
 */
const TUNING = {
  seed: 7,
  locks: 420,
  strands: 25000,
  steps: 15,
  /** cm. */
  width: 0.034,
  length: { top: 10.5, front: 11.5, side: 6, back: 7 },
  /** Where the hair parts, on his left (cm from the middle). */
  part: 2.6,
  /** How far the hair stands off the head, at the front, on top, at the sides (cm). */
  height: { front: 2.6, top: 1.9, side: 0.85 },
  wave: { every: 5.6, size: 0.42 },
  /** Strands that go their own way, and the short fine ones along the hairline. */
  loose: 0.075,
  /** Locks that have come loose at the front. */
  fallen: 5,
  baby: 2600,
  /** Depth of the soft edge at the hairline (cm). */
  edge: 0.9,
  /** Nothing hangs below this height, where the collar is (cm). */
  cut: 153.4,
  bright: [0.8, 1.2],
  shine: 0.2,
};
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a) => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const ramp = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const CENTRE = [0, 163, 2.6];

/** How far the head reaches in a direction, from the middle of the skull. */
function skull(P, ears) {
  const [W, H] = [72, 48];
  let g = new Float32Array(W * H);
  const place = (d, l) => [
    (Math.atan2(d[0], d[2]) / (2 * Math.PI) + 0.5) * W,
    (Math.acos(Math.max(-1, Math.min(1, d[1] / l))) / Math.PI) * H,
  ];
  for (let i = 0; i < P.length; i += 3) {
    const d = [P[i] - CENTRE[0], P[i + 1] - CENTRE[1], P[i + 2] - CENTRE[2]];
    const l = Math.hypot(...d);
    if (l > 17 || P[i + 1] < 148 || ears[(i / 3) * 4 + 1] > 25) continue;
    const [u, v] = place(d, l);
    const k = Math.min(H - 1, Math.floor(v)) * W + (Math.floor(u) % W);
    g[k] = Math.max(g[k], l);
  }
  const at = (x, y) => Math.min(H - 1, Math.max(0, y)) * W + ((x + W) % W);
  for (let pass = 0; pass < 8; pass++) {
    const next = g.slice();
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        if (g[at(x, y)]) continue;
        const near = [g[at(x + 1, y)], g[at(x - 1, y)], g[at(x, y + 1)], g[at(x, y - 1)]];
        const got = near.filter((v) => v);
        if (got.length) next[at(x, y)] = got.reduce((a, b) => a + b) / got.length;
      }
    g = next;
  }
  return (p) => {
    const d = add(p, CENTRE, -1);
    const l = Math.hypot(...d) || 1;
    const [u, v] = place(d, l);
    const [x, y] = [Math.floor(u - 0.5), Math.floor(v - 0.5)];
    const [a, b] = [u - 0.5 - x, v - 0.5 - y];
    const r =
      (g[at(x, y)] * (1 - a) + g[at(x + 1, y)] * a) * (1 - b) +
      (g[at(x, y + 1)] * (1 - a) + g[at(x + 1, y + 1)] * a) * b;
    return { out: d.map((q) => q / l), h: l - r, r };
  };
}

/** Builds the hair for the head as it is now. Same shape as Human Lab's own hair: { mesh, geo }. */
export function locks(human, { THREE, T }, { Ribbons, Roots, rng }) {
  const { head, stage, bones, hu } = human;
  const R = rng(TUNING.seed);
  const J = human.rig.J.c_head;
  const [B, N, d] = [head.base, head.nrm, head.d];
  const roots = new Roots(d, 0);
  const over = skull(B, d.fld);
  const lift = (p, h) => {
    const q = over(p);
    return q.h < h ? add(p, q.out, h - q.h) : p;
  };
  const slow = (p, a, b, c) =>
    Math.sin(p[0] * a + c) + Math.sin(p[2] * b + c * 2.1) + Math.sin(p[1] * a * 0.8 + c * 3.7);
  const { part, length, height, wave } = TUNING;

  /** Everything the place of a root decides. */
  const place = (r) => {
    const p = roots.at(r, B);
    const n = unit(roots.at(r, N));
    const hr = roots.at(r, d.hr, 4);
    // Above the hairline (cm). The line wanders, and is higher at the temples.
    const temple = Math.exp(-(((Math.abs(p[0]) - 5.6) / 1.5) ** 2)) * ramp(166, 168.5, p[1]);
    const line = (hr[3] / 255 - 0.5) * 8 - 0.25 * slow(p, 2.3, 1.9, 0.4) - 0.9 * temple;
    // Nothing grows under the collar.
    return { p, n, line, mask: p[1] < TUNING.cut + 0.6 ? 0 : hr[0] / 255 };
  };
  /** Which way the hair is combed. */
  const comb = (p, n) => {
    const top = ramp(0.35, 0.8, n[1]);
    const back = ramp(1, -5, p[2]);
    const s = p[0] > part ? 1 : -1;
    const far = Math.min(1, Math.abs(p[0] - part) / 3);
    const over = s < 0 ? [-0.8, 0.1, -0.62] : [0.75, -0.35, -0.6];
    const crown = [p[0] * 0.12, -0.5, -0.9];
    const side = mix([0, -0.62, -0.8], [-Math.sign(p[0]) * 0.12, -1, -0.12], back);
    const a = mix(mix(side, crown, top), over, top * (1 - back) * (0.5 + 0.5 * far));
    return unit(add(a, n, -dot(a, n)));
  };
  const guide = (q, long = 1, fallen = false) => {
    const { p, n, line } = q;
    const top = ramp(0.3, 0.78, n[1]);
    const front = ramp(4, 9.5, p[2]) * top;
    const back = ramp(1, -4, p[2]);
    const low = ramp(157, 163, p[1]);
    let L = length.side + (length.back - length.side) * back;
    L += (length.top + (length.front - length.top) * front - L) * top;
    L *= (0.4 + 0.6 * ramp(-0.2, 2.2, line)) * (0.45 + 0.55 * low) * long;
    // Short before and above the ear, and cut at the collar.
    const ear = ramp(-2.5, 0, p[2]) * ramp(168, 165, p[1]) * (1 - top);
    L += (1.5 + 0.35 * Math.max(0, p[1] - 161) - L) * ear * ramp(-0.5, 2, p[2]);
    L *= 1 - 0.25 * ear;
    L = Math.min(L, 0.7 + Math.max(0, p[1] - 153.6) * 0.95);
    const stand =
      (height.side + (height.top + (height.front - height.top) * front - height.side) * top) *
      (0.5 + 0.5 * low);
    const steps = TUNING.steps;
    const ds = L / steps;
    const pts = [p];
    let at = p;
    let v = unit(add(comb(p, n), n, 0.35 + 1.1 * top + 0.5 * front));
    let walked = 0;
    const turn = slow(p, 0.55, 0.5, 1.3) * 1.1 + (R() - 0.5) * 2.2;
    const every = wave.every * (0.75 + 0.6 * R());
    const size = wave.size * (0.6 + 0.8 * R()) * (0.55 + 0.45 * top);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const { out, h } = over(at);
      // A few locks at the front have come loose and hang towards the brow.
      const flow = fallen ? unit([-0.75, -0.3 - 0.8 * t, 0.75 - 0.9 * t]) : comb(at, out);
      const want = stand * Math.sin(Math.min(1, t * 1.9 + 0.12) * 1.57) * (1 - 0.55 * t * t);
      let w = add(
        v.map((x) => x * 0.62),
        flow,
        0.42,
      );
      w = add(w, out, Math.max(-0.5, Math.min(0.5, (want - h) * 0.42)));
      w = add(w, [0, -1, 0], 0.05 + 0.2 * t * (1 - top * 0.5));
      v = unit(w);
      walked += ds;
      at = lift(add(at, v, ds), 0.12 + 0.12 * t);
      // The wave runs from side to side along the head, the same for the whole lock.
      const across = unit(cross(v, out));
      const k = size * ramp(0.8, 4.5, walked);
      const a = (walked / every) * 2 * Math.PI + turn;
      pts.push(lift(add(add(at, across, Math.sin(a) * k), out, Math.cos(a) * k * 0.45), 0.1));
    }
    return { p, n, L, pts, top };
  };

  const pick = (keep) => {
    for (let i = 0; i < 60; i++) {
      const q = place(roots.pick(R));
      if (keep(q)) return q;
    }
    return null;
  };
  const G = [];
  let loosened = 0;
  while (G.length < TUNING.locks) {
    const q = pick((o) => o.mask > 0.3 && o.line > -0.4);
    // Locks lie evenly: too near another one, half of them are thrown away.
    if (!q || (G.some((g) => Math.hypot(...add(g.p, q.p, -1)) < 0.62) && R() < 0.85)) continue;
    const front = q.p[2] > 7.5 && q.p[0] < part - 0.4 && q.p[0] > -3.4 && q.line < 2.2;
    const fallen = front && loosened < TUNING.fallen && R() < 0.5;
    if (fallen) loosened++;
    G.push(guide(q, (0.82 + 0.36 * R()) * (fallen ? 0.62 : 1), fallen));
  }
  const near = (p) => {
    const best = [
      [99, null],
      [99, null],
      [99, null],
    ];
    const s = p[2] > 0 && p[1] > 167 ? Math.sign(p[0] - part) : 0;
    for (const g of G) {
      if (s && g.p[2] > 0 && Math.sign(g.p[0] - part) !== s) continue;
      const far = Math.hypot(g.p[0] - p[0], g.p[1] - p[1], g.p[2] - p[2]);
      if (far < best[2][0]) {
        best[2] = [far, g];
        best.sort((a, b) => a[0] - b[0]);
      }
    }
    return best.filter((b) => b[1]);
  };

  const quality = human.hairCfg.quality ?? 1;
  const all = Math.round(TUNING.strands * quality);
  const total = all + Math.round(TUNING.baby * quality);
  const { steps } = TUNING;
  const rb = new Ribbons(stage, bones, hu, total, steps, { strands: 2, taper: 0.6, minPx: 0.5 });
  const [si, sw] = [
    [J, 0, 0, 0],
    [65535, 0, 0, 0],
  ];
  for (let i = 0; i < total; i++) {
    const baby = i >= all;
    const q = pick((o) =>
      baby
        ? o.line > -0.7 && o.line < 0.7 && o.mask > 0.1
        : o.mask > R() * 0.8 &&
          ramp(-0.5, TUNING.edge, o.line) * (o.line < 2.6 && o.p[2] > 3 ? 1 : 0.55) > R(),
    );
    if (!q) continue;
    const g3 = near(q.p);
    const g = g3[0][1];
    const loose = R() < TUNING.loose;
    const fine = 1 - ramp(-0.3, 1.6, q.line);
    const w = g3.map(([far]) => 1 / (far * far + 0.05));
    const sum = w.reduce((a, b) => a + b);
    const len = baby
      ? 0.14 + 0.24 * R()
      : (loose ? 0.6 + 0.5 * R() : 0.78 + 0.26 * R()) * (1 - 0.35 * fine * R());
    const off = add(q.p, g.p, -1);
    // Its own place in the lock, across it. It comes back out a little at the tip.
    const own = [R() - 0.5, R() - 0.5, R() - 0.5];
    const ph = R() * 6.28;
    const pts = [];
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const x = Math.min(steps, t * len * steps);
      const a = Math.min(steps - 1, Math.floor(x));
      const f = x - a;
      const hold = 0.88 * ramp(0.05, 0.5, t) * (loose ? 0.25 : 1);
      let to = [0, 0, 0];
      g3.forEach(([, o], m) => {
        const c = add(mix(o.pts[a], o.pts[a + 1], f), o.p, -1);
        to = add(to, c, (w[m] / sum) * (1 - hold) + (m ? 0 : hold));
      });
      let at = add(add(q.p, to), off, -hold * 0.8);
      const free = 0.16 * ramp(0.1, 0.5, t) + 0.34 * ramp(0.55, 1, t) + (loose ? 0.7 * t : 0);
      at = add(at, own, free);
      const L = g.L * len * t;
      at = add(
        at,
        [Math.sin(L * 1.3 + ph), Math.cos(L * 1.1 + ph), Math.sin(L * 1.6 + ph * 2)],
        0.035 * t * (loose ? 3 : 1),
      );
      at = k ? lift(at, 0.02 + 0.05 * t) : add(q.p, q.n, -0.05);
      // Cut off at the collar.
      pts.push(k && at[1] < TUNING.cut ? add(pts[k - 1], [0, -0.003, 0]) : at);
    }
    const deep = Math.max(0.5, height.side + (height.top - height.side) * g.top);
    const dim = 0.24 + 0.4 * fine;
    const shade = (t, p) =>
      dim + (1 - dim) * ramp(0, deep * 0.9, over(p).h) * (0.6 + 0.4 * ramp(0, 0.3, t));
    const thick = TUNING.width * (0.7 + 0.6 * R()) * (1 - 0.55 * fine) * (baby ? 0.55 : 1);
    const mid = over(pts[4]).out;
    rb.put(i, pts, unit(add(q.n, mid, 1.2)), thick, shade, R(), si, sw);
  }
  rb.done();

  // Strands of nearly one brightness, warmer and lighter to the tips, and a softer, broader shine.
  const { hl } = rb.mesh.material;
  const aux = T.attribute('aux', 'vec4');
  const [along, chance] = [aux.y.toVarying(), aux.z.toVarying()];
  const one = T.fract(T.sin(chance.mul(917.3)).mul(43758.5453));
  const [dark, light] = TUNING.bright;
  hl.color = T.mix(hu.col, hu.tip, along.mul(along).mul(0.6).add(one.mul(0.2)))
    .mul(T.mix(dark, light, chance))
    .toVar();
  hl.color = T.mix(
    hl.color,
    T.vec3(0.55, 0.54, 0.52),
    T.step(one, hu.grey).mul(T.step(0.002, hu.grey)),
  );
  hl.rough = T.float(TUNING.shine);
  hl.shift = one.sub(0.5).mul(0.1).add(0.05);
  rb.mesh.material.needsUpdate = true;
  return rb;
}
