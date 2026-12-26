/**
 * His skin up close. Human Lab's skin is one picture for the whole head, too coarse for pores, and nearly one colour.
 * This lays two pictures over it, both made here when the page opens: a map of the face (redness, darkness, how open the
 * pores are, beard) and a small fine tile that repeats (pores, the lines between them, and stubble).
 */
const TUNING = {
  seed: 5,
  /** The tile: pixels, and cm across. */
  tile: 1024,
  size: 3.6,
  pores: 95,
  cells: 60,
  hairs: 210,
  /** The map: pixels, half its width in cm round the head, and the heights it covers. */
  map: 768,
  round: 13,
  low: 146,
  high: 178,
  /** The face is unrolled from a cylinder: its middle, and how wide a turn of one radian is (cm). */
  axis: 2.6,
  turn: 8,
  relief: 0.85,
  red: [1.05, 0.66, 0.62],
  brown: [0.66, 0.54, 0.46],
  pale: [1.05, 1.06, 1.02],
  beard: [0.6, 0.62, 0.66],
  hair: [0.045, 0.032, 0.026],
  hollow: 0.42,
  rough: { base: 0.05, pore: 0.22, uneven: 0.14, beard: 0.06 },
};
const ramp = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const spot = (x, y, cx, cy, sx, sy = sx) =>
  Math.exp(-(((x - cx) / sx) ** 2) - ((y - cy) / sy) ** 2);
function noise(R) {
  const N = 64;
  const g = Float32Array.from({ length: N * N }, () => R());
  const at = (x, y) => g[(((y % N) + N) % N) * N + (((x % N) + N) % N)];
  return (x, y) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [a, b] = [ramp(0, 1, x - i), ramp(0, 1, y - j)];
    return (
      (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) +
      (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
    );
  };
}

/** Pores and the fine net between them as slopes, how deep each pore is, and stubble by how early it shows. */
function tile(R) {
  const { tile: n, size } = TUNING;
  const px = n / size;
  const h = new Float32Array(n * n);
  const pit = new Float32Array(n * n);
  const beard = new Float32Array(n * n);
  const wrap = (v) => ((v % n) + n) % n;
  const each = (cx, cy, reach, f) => {
    const r = Math.ceil(reach);
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++)
        f(wrap(Math.round(cy) + y) * n + wrap(Math.round(cx) + x), x, y);
  };
  // The net: skin is little plates with furrows between them.
  const m = TUNING.cells;
  const cell = n / m;
  const seeds = Array.from({ length: m * m }, () => [R(), R(), R()]);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const [i, j] = [Math.floor(x / cell), Math.floor(y / cell)];
      let [a, b] = [9, 9];
      for (let v = -1; v < 2; v++)
        for (let u = -1; u < 2; u++) {
          const s = seeds[((j + v + m) % m) * m + ((i + u + m) % m)];
          const d = Math.hypot(i + u + s[0] - x / cell, j + v + s[1] - y / cell);
          if (d < a) [a, b] = [d, a];
          else if (d < b) b = d;
        }
      h[y * n + x] = 0.0035 * ramp(0, 0.4, b - a);
    }
  const area = size * size;
  for (let i = 0; i < TUNING.pores * area; i++) {
    const big = R() ** 2.2;
    const r = (0.012 + 0.02 * big) * px;
    const deep = 0.45 + 0.55 * big;
    const [tall, lean] = [1 + 0.5 * R(), R() * 3.14];
    const [c, s] = [Math.cos(lean), Math.sin(lean)];
    each(R() * n, R() * n, r * 3, (k, x, y) => {
      const q = Math.exp(-(((x * c + y * s) / r) ** 2) - ((y * c - x * s) / (r * tall)) ** 2);
      h[k] -= 0.011 * deep * q;
      pit[k] = Math.max(pit[k], deep * q);
    });
  }
  // Short hairs, mostly pointing down.
  for (let i = 0; i < TUNING.hairs * area; i++) {
    const [x0, y0] = [R() * n, R() * n];
    const lean = (R() - 0.5) * 1.3;
    const long = (0.035 + 0.075 * R()) * px;
    const wide = (0.0055 + 0.0035 * R()) * px;
    const rank = 0.12 + 0.88 * R();
    for (let q = 0; q <= long; q += 0.5) {
      const w = wide * (1 - 0.5 * (q / long));
      each(x0 + Math.sin(lean) * q, y0 - Math.cos(lean) * q, w + 1, (k, x, y) => {
        beard[k] = Math.max(beard[k], rank * Math.min(1, Math.max(0, w + 0.7 - Math.hypot(x, y))));
      });
    }
  }
  const out = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const k = y * n + x;
      const slope = (a, b) => 128 + Math.max(-127, Math.min(127, (a - b) * px * 0.5 * 127));
      out[k * 4] = slope(h[y * n + wrap(x - 1)], h[y * n + wrap(x + 1)]);
      out[k * 4 + 1] = slope(h[wrap(y - 1) * n + x], h[wrap(y + 1) * n + x]);
      out[k * 4 + 2] = pit[k] * 255;
      out[k * 4 + 3] = beard[k] * 255;
    }
  return out;
}

/** The face: red, brown or pale (0.5 is neither), open pores, beard. */
function map(R) {
  const n = TUNING.map;
  const out = new Uint8Array(n * n * 4);
  const f = noise(R);
  const cloud = (x, y, s, o) =>
    (f(x / s + o, y / s) * 0.55 +
      f((x / s) * 2.1 + o, (y / s) * 2.1 + 7) * 0.3 +
      f((x / s) * 4.7, (y / s) * 4.7 + o) * 0.15 -
      0.5) *
    2;
  // Small marks: old spots, red or brown, and a pale scar or two.
  const marks = Array.from({ length: 46 }, () => {
    const x = (R() - 0.5) * 17;
    return {
      x,
      y: 150.5 + R() * 19,
      r: 0.045 + 0.11 * R() ** 2,
      k: 0.3 + 0.6 * R(),
      red: R() < 0.6,
    };
  });
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) / n) * 2 * TUNING.round - TUNING.round;
      const y = TUNING.low + ((j + 0.5) / n) * (TUNING.high - TUNING.low);
      const x = Math.abs(u);
      const nose = Math.max(spot(x, y, 0, 158.6, 1.5, 1.3), 0.7 * spot(x, y, 0, 161, 0.9, 2));
      const wing = spot(x, y, 1.75, 157.7, 0.65, 0.8);
      const cheek = spot(x, y, 4, 158.4, 2.6, 2);
      const chin = spot(x, y, 0, 152.2, 1.8, 1.2);
      const brow = spot(x, y, 0, 164.6, 1.4, 1.2);
      const eye = spot(x, y, 2.7, 160.8, 1.6, 0.7) + 0.7 * spot(x, y, 1.6, 161.6, 0.6, 0.8);
      const lid = spot(x, y, 3.2, 162.9, 1.9, 1.1);
      const mouth = spot(x, y, 0, 155.3, 3, 1.1);
      const front = ramp(165.5, 167.5, y);
      const [a, b, c] = [cloud(u, y, 2.6, 3), cloud(u, y, 0.9, 21), cloud(u, y, 0.33, 40)];
      let red =
        0.55 * nose +
        0.75 * wing +
        0.24 * cheek * (0.8 + 1.1 * b + 0.8 * c) +
        0.35 * chin +
        0.25 * brow;
      red += 0.12 * lid + 0.16 * Math.max(0, a) + 0.2 * Math.max(0, b) + 0.2 * Math.max(0, c);
      let tone = 0.5 + 0.1 * a + 0.09 * b + 0.07 * c + 0.2 * eye + 0.07 * front - 0.07 * cheek;
      for (const m of marks) {
        const q = m.k * spot(u, y, m.x, m.y, m.r) * (1 - mouth);
        if (q < 0.004) continue;
        if (m.red) red += 0.7 * q;
        else tone += 0.55 * q;
      }
      const pores =
        (0.45 +
          0.75 * nose +
          0.6 * wing +
          0.5 * spot(x, y, 2.8, 158.3, 1.6, 1.8) +
          0.25 * chin +
          0.3 * front) *
        (1 - 0.85 * Math.min(1, eye + lid)) *
        (1 + 0.35 * b);
      // The beard's edge: low on the cheek, up to the ear, thin beside the mouth.
      const top =
        155.4 + 0.42 * Math.max(0, x - 3.4) + 0.22 * Math.max(0, x - 6) + 0.7 * b + 0.5 * c;
      const jaw = ramp(1.5, -1.3, y - top) * ramp(2.1, 3.6, x);
      const lip = ramp(158, 157, y + 0.25 * c) * ramp(3.4, 2.5, x) * ramp(0.05, 0.5, x);
      const under = ramp(154.6, 153.4, y);
      const ear = ramp(10.2, 7.4, x);
      let beard = Math.max(jaw, lip * 0.85, under) * ear * ramp(146, 149.5, y) * (1 + 0.3 * b);
      beard *= 1 - 0.55 * spot(x, y, 2.9, 153.6, 0.7, 0.8);
      const k = (j * n + i) * 4;
      out[k] = 255 * Math.min(1, Math.max(0, red));
      out[k + 1] = 255 * Math.min(1, Math.max(0, tone));
      out[k + 2] = 255 * Math.min(1, Math.max(0, pores * 0.6));
      out[k + 3] = 255 * Math.min(1, Math.max(0, beard));
    }
  return out;
}

/** Call once. Returns set({ colour, stubble }), each 0 to 1 and a little over. */
export function skin(human, { THREE, T }, { rng }) {
  const texture = (data, n, repeat) => {
    const t = new THREE.DataTexture(data, n, n);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.needsUpdate = true;
    return t;
  };
  const R = rng(TUNING.seed);
  const fine = texture(tile(R), TUNING.tile, true);
  const wide = texture(map(R), TUNING.map, false);
  const [colour, stubble] = [T.uniform(1), T.uniform(1)];
  const c3 = (c) => T.vec3(...c);
  const mat = human.headPart.mesh.material;
  const p = T.attribute('rp', 'vec3').toVarying();
  const at = T.vec2(T.atan(p.x, p.z.sub(TUNING.axis)).mul(TUNING.turn), p.y);
  const where = T.vec2(
    at.x.div(2 * TUNING.round).add(0.5),
    at.y.sub(TUNING.low).div(TUNING.high - TUNING.low),
  );
  const F = T.texture(fine, at.div(TUNING.size));
  const M = T.texture(wide, where);
  const lip = T.smoothstep(0.1, 0.6, T.attribute('fld', 'vec4').z.toVarying());
  // Off the map (under the jaw, behind the ears, the neck) it fades out.
  const on = T.smoothstep(-1.5, 1.5, p.z).mul(T.smoothstep(TUNING.low, TUNING.low + 3, p.y));
  const bare = on.mul(lip.oneMinus());
  const open = M.b.div(0.6).mul(bare);
  const pit = F.b.mul(open).clamp(0, 1);
  const beard = M.a.mul(bare).mul(stubble);

  const own = mat.colorNode;
  mat.colorNode = T.Fn(() => {
    const c = own.toVar();
    const q = c.rgb.toVar();
    const k = bare.mul(colour);
    q.mulAssign(T.mix(T.vec3(1), c3(TUNING.red), M.r.mul(k)));
    q.mulAssign(T.mix(T.vec3(1), c3(TUNING.brown), M.g.sub(0.5).max(0).mul(2).mul(k)));
    q.mulAssign(T.mix(T.vec3(1), c3(TUNING.pale), M.g.sub(0.5).min(0).mul(-2).mul(k)));
    q.mulAssign(pit.mul(TUNING.hollow).oneMinus());
    q.mulAssign(T.mix(T.vec3(1), c3(TUNING.beard), beard.min(1)));
    // Close up each hair is there or not. From further away hairs blur together, and they darken the skin instead.
    const blur = T.smoothstep(
      1,
      5,
      T.fwidth(at)
        .length()
        .mul(TUNING.tile / TUNING.size),
    );
    const crisp = T.smoothstep(0, 0.22, F.a.sub(beard.oneMinus().clamp(0.02, 1)));
    const hair = T.mix(crisp, F.a.mul(1.7).min(1).mul(beard), blur);
    q.assign(T.mix(q, c3(TUNING.hair), hair.mul(0.85)));
    return T.vec4(q, 1);
  })();
  const { rough } = TUNING;
  mat.roughnessNode = T.float(mat.roughnessNode)
    .add(
      T.float(rough.base)
        .add(pit.mul(rough.pore))
        .add(M.g.sub(0.5).mul(rough.uneven))
        .add(beard.mul(rough.beard))
        .mul(bare),
    )
    .clamp(0.2, 1);
  const smooth = mat.normalNode;
  mat.normalNode = T.Fn(() => {
    const n = T.vec3(smooth).toVar();
    const slope = F.xy
      .mul(255)
      .sub(128)
      .div(127)
      .mul(open.mul(0.75).add(bare.mul(0.35)))
      .mul(TUNING.relief);
    // The directions in which the tile runs across the screen.
    const [dx, dy] = [T.dFdx(T.positionView), T.dFdy(T.positionView)];
    const [sx, sy] = [T.dFdx(at), T.dFdy(at)];
    const [a, b] = [T.cross(dy, n), T.cross(n, dx)];
    const [tu, tv] = [a.mul(sx.x).add(b.mul(sy.x)), a.mul(sx.y).add(b.mul(sy.y))];
    const size = T.max(T.dot(tu, tu), T.dot(tv, tv)).max(1e-12).inverseSqrt();
    return T.normalize(n.add(tu.mul(size).mul(slope.x)).add(tv.mul(size).mul(slope.y)));
  })();
  mat.needsUpdate = true;
  return (look = {}) => {
    colour.value = look.colour ?? 0.6;
    stubble.value = look.stubble ?? 0.6;
    // The painted stubble is replaced by the fine one.
    human.u.stubble.value = 0;
  };
}
