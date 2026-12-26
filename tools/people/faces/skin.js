import { inBrow } from './brows.js';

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
  hairs: 150,
  /**
   * Kinds of skin: pores in a square cm, how wide (cm) and how deep they are, how many furrows cross the tile and how deep
   * those are, and how many small marks the face has.
   */
  kinds: {
    fine: { pores: 95, wide: [0.012, 0.02], deep: 0.011, cells: 60, net: 0.0035, marks: 30 },
    clear: { pores: 70, wide: [0.009, 0.01], deep: 0.007, cells: 84, net: 0.002, marks: 8 },
    open: { pores: 60, wide: [0.016, 0.034], deep: 0.017, cells: 46, net: 0.003, marks: 45 },
    leather: { pores: 45, wide: [0.014, 0.022], deep: 0.01, cells: 48, net: 0.0048, marks: 70 },
    grainy: { pores: 190, wide: [0.008, 0.012], deep: 0.012, cells: 100, net: 0.0045, marks: 20 },
    marked: { pores: 80, wide: [0.012, 0.026], deep: 0.013, cells: 56, net: 0.004, marks: 170 },
  },
  /** What the light keeps of its red, green and blue: the colour under the brown. */
  under: {
    neutral: [1, 1, 1],
    golden: [1.02, 0.97, 0.84],
    olive: [0.93, 0.98, 0.84],
    rosy: [1.05, 0.93, 0.95],
    cool: [0.95, 0.95, 1.04],
    red: [1.07, 0.92, 0.84],
  },
  /** The map: pixels, half its width in cm round the head, and the heights it covers. */
  map: 768,
  round: 13,
  low: 146,
  high: 178,
  /** The face is unrolled from a cylinder: its middle, and how wide a turn of one radian is (cm). */
  axis: 2.6,
  turn: 8,
  relief: 0.6,
  /** The slow unevenness of a real face, that light catches (cm). */
  uneven: 0.011,
  red: [1.01, 0.77, 0.75],
  brown: [0.6, 0.5, 0.43],
  pale: [1.1, 1.12, 1.08],
  beard: [0.5, 0.54, 0.6],
  brow: [0.4, 0.36, 0.34],
  hair: [0.02, 0.017, 0.016],
  hollow: 0.3,
  /** Added to the roughness: everywhere, in a pore, on a beard, and taken off where skin is oily. */
  rough: { base: 0.13, dull: 0.2, pore: 0.2, beard: 0.05, oil: 0.2 },
  /** How strong the shine is on dry and on oily skin. */
  shine: [0.55, 1.25],
};
export const KINDS = Object.keys(TUNING.kinds);
export const UNDERTONES = Object.keys(TUNING.under);
export const tintOf = (under = 'neutral') => TUNING.under[under];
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
function tile(R, kind) {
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
  const m = kind.cells;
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
      h[y * n + x] = kind.net * ramp(0, 0.4, b - a);
    }
  const area = size * size;
  for (let i = 0; i < kind.pores * area; i++) {
    const big = R() ** 2.2;
    const r = (kind.wide[0] + kind.wide[1] * big) * px;
    const deep = 0.45 + 0.55 * big;
    const [tall, lean] = [1 + 0.5 * R(), R() * 3.14];
    const [c, s] = [Math.cos(lean), Math.sin(lean)];
    each(R() * n, R() * n, r * 3, (k, x, y) => {
      const q = Math.exp(-(((x * c + y * s) / r) ** 2) - ((y * c - x * s) / (r * tall)) ** 2);
      h[k] -= kind.deep * deep * q;
      pit[k] = Math.max(pit[k], deep * q);
    });
  }
  // Short hairs, mostly pointing down.
  for (let i = 0; i < TUNING.hairs * area; i++) {
    const [x0, y0] = [R() * n, R() * n];
    const lean = (R() - 0.5) * 1.3;
    const long = (0.006 + 0.02 * R()) * px;
    const wide = (0.0058 + 0.003 * R()) * px;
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

/**
 * Two pictures of the face. The first: red, brown or pale (0.5 is neither), open pores, beard. The second: slopes of the
 * slow unevenness, oily shine, brows. The zones follow scans of real faces: colour changes slowly, and only a little.
 */
function maps(R, count) {
  const n = TUNING.map;
  const [one, two] = [new Uint8Array(n * n * 4), new Uint8Array(n * n * 4)];
  const f = noise(R);
  const cloud = (x, y, s, o) =>
    (f(x / s + o, y / s) * 0.55 +
      f((x / s) * 2.1 + o, (y / s) * 2.1 + 7) * 0.3 +
      f((x / s) * 4.7, (y / s) * 4.7 + o) * 0.15 -
      0.5) *
    2;
  const lumps = (x, y) => TUNING.uneven * (cloud(x, y, 1.3, 11) + 0.35 * cloud(x, y, 0.42, 31));
  // Small marks: moles, old spots.
  const spots = [new Float32Array(n * n), new Float32Array(n * n)];
  const [across, down] = [n / (2 * TUNING.round), n / (TUNING.high - TUNING.low)];
  for (let m = 0; m < count; m++) {
    const [x, y] = [(R() - 0.5) * 17, 150.5 + R() * 19];
    const [r, k] = [0.035 + 0.07 * R() ** 2, 0.25 + 0.5 * R()];
    const to = spots[R() < 0.35 ? 0 : 1];
    const [i, j] = [(x + TUNING.round) * across - 0.5, (y - TUNING.low) * down - 0.5];
    const far = Math.ceil(r * 2.5 * Math.max(across, down));
    for (let v = Math.round(j) - far; v <= j + far; v++)
      for (let u = Math.round(i) - far; u <= i + far; u++)
        to[v * n + u] += 0.6 * k * spot((u - i) / across, (v - j) / down, 0, 0, r);
  }
  const byte = (v) => 255 * Math.min(1, Math.max(0, v));
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) / n) * 2 * TUNING.round - TUNING.round;
      const y = TUNING.low + ((j + 0.5) / n) * (TUNING.high - TUNING.low);
      const x = Math.abs(u);
      const tip = spot(x, y, 0, 158.6, 1.5, 1.3);
      const ridge = spot(x, y, 0, 161.2, 0.6, 2.4);
      const wing = spot(x, y, 1.75, 157.7, 0.65, 0.8);
      const cheek = spot(x, y, 4.8, 158.3, 2.6, 2);
      const apple = spot(x, y, 3.5, 159, 1.6, 1.2);
      const chin = spot(x, y, 0, 152, 1.5, 1);
      const eye = spot(x, y, 2.8, 160.9, 1.7, 0.7) + 0.7 * spot(x, y, 1.6, 161.6, 0.6, 0.9);
      const lid = spot(x, y, 3.2, 163, 1.9, 0.9);
      const mouth = spot(x, y, 0, 155.3, 3.6, 1.7);
      const lips = spot(x, y, 0, 155.3, 3, 1.1);
      const front = ramp(165, 167.5, y);
      const temple = ramp(5.2, 8, x) * ramp(160, 163, y);
      const [a, b, c] = [cloud(u, y, 3.1, 3), cloud(u, y, 1, 21), cloud(u, y, 0.36, 40)];
      let red = 0.45 * tip + 0.5 * wing + 0.3 * cheek + 0.2 * chin + 0.12 * lid;
      red += 0.06 * a + 0.07 * b + 0.06 * c;
      let tone = 0.5 + 0.045 * a + 0.045 * b + 0.045 * c;
      tone += 0.2 * eye + 0.13 * lid + 0.11 * mouth + 0.06 * front + 0.1 * temple - 0.06 * apple;
      red += spots[0][j * n + i] * (1 - lips);
      tone += spots[1][j * n + i] * (1 - lips);
      let pores = 0.35 + 0.8 * tip + 0.6 * wing + 0.6 * spot(x, y, 2.8, 158.3, 1.6, 1.8);
      pores += 0.25 * chin + 0.25 * front;
      pores *= (1 - 0.9 * Math.min(1, eye + lid)) * (1 + 0.4 * b);
      // The beard: high in front of the ear, clear beside the nose and the corners of the mouth, dense on the chin.
      const top = 155.3 + 0.95 * Math.max(0, x - 4.2) + 0.5 * b + 0.3 * c;
      const jaw = ramp(1.1, -2.4, y - top) * ramp(2.6, 4.6, x);
      const lip =
        ramp(157.7, 156.6, y) * ramp(3.3, 2, x) * ramp(0.05, 0.6, x) * ramp(154.8, 155.6, y);
      const under = ramp(154, 152.2, y);
      const soul = spot(x, y, 0, 153.9, 0.55, 0.55);
      let beard = Math.max(jaw, lip, under, 0.8 * soul);
      beard *= ramp(10.4, 8, x) * ramp(146, 149.5, y);
      beard *= (1 + 0.22 * b) * (1 - 0.35 * spot(x, y, 2.6, 153.4, 0.8, 0.9));
      let shine = 0.35 + 0.65 * ridge + 0.5 * tip + 0.45 * apple + 0.35 * front * ramp(6, 2, x);
      shine += 0.2 * chin - 0.35 * temple - 0.3 * beard + 0.12 * b + 0.12 * c;
      const k = (j * n + i) * 4;
      one[k] = byte(red);
      one[k + 1] = byte(tone);
      one[k + 2] = byte(pores * 0.6);
      one[k + 3] = byte(beard);
      const e = 0.04;
      const slope = (v) => 128 + Math.max(-127, Math.min(127, (v / (2 * e)) * 4 * 127));
      two[k] = slope(lumps(u - e, y) - lumps(u + e, y));
      two[k + 1] = slope(lumps(u, y - e) - lumps(u, y + e));
      two[k + 2] = byte(shine);
      // The shade ends before the thin tail of hairs does.
      const brow = inBrow(u * 0.93, y);
      two[k + 3] = byte(brow.full * ramp(0.88, 0.6, brow.along));
    }
  return [one, two];
}

/**
 * Call once. Returns set(look). `kind` and `under` are names from TUNING. The rest are numbers, 1 is usual: `colour` (how
 * uneven), `stubble`, `pores` (relief), `grain` (size of the pattern), `lumps`, `shine`, `dull`, `soft` (light under the skin).
 */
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
  // Each kind of skin is made the first time somebody has it.
  const made = {};
  const kindOf = (name) => {
    made[name] ??= (() => {
      const R = rng(TUNING.seed + KINDS.indexOf(name));
      const kind = TUNING.kinds[name];
      const fine = texture(tile(R, kind), TUNING.tile, true);
      return [fine, ...maps(R, kind.marks).map((m) => texture(m, TUNING.map, false))];
    })();
    return made[name];
  };
  const [fine, one, two] = kindOf(KINDS[0]);
  const [colour, stubble, pores, grain, lumps, shine, dull, brow] = Array.from({ length: 8 }, () =>
    T.uniform(1),
  );
  const under = T.uniform(new THREE.Vector3(1, 1, 1));
  const c3 = (c) => T.vec3(...c);
  const mat = human.headPart.mesh.material;
  const p = T.attribute('rp', 'vec3').toVarying();
  const at = T.vec2(T.atan(p.x, p.z.sub(TUNING.axis)).mul(TUNING.turn), p.y);
  const where = T.vec2(
    at.x.div(2 * TUNING.round).add(0.5),
    at.y.sub(TUNING.low).div(TUNING.high - TUNING.low),
  );
  const F = T.texture(fine, at.div(grain.mul(TUNING.size)));
  const M = T.texture(one, where);
  const S = T.texture(two, where);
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
    const q = c.rgb.mul(under).toVar();
    const k = bare.mul(colour);
    q.mulAssign(T.mix(T.vec3(1), c3(TUNING.red), M.r.mul(k)));
    q.mulAssign(T.mix(T.vec3(1), c3(TUNING.brown), M.g.sub(0.5).max(0).mul(2).mul(k)));
    q.mulAssign(T.mix(T.vec3(1), c3(TUNING.pale), M.g.sub(0.5).min(0).mul(-2).mul(k)));
    q.mulAssign(pit.mul(TUNING.hollow).oneMinus());
    q.mulAssign(T.mix(T.vec3(1), c3(TUNING.beard), beard.mul(0.62).min(1)));
    q.mulAssign(
      T.mix(
        T.vec3(1),
        c3(TUNING.brow),
        T.smoothstep(brow.oneMinus().clamp(0, 0.6), 1, S.a).mul(bare),
      ),
    );
    // Close up each hair is there or not. From further away hairs blur together, and they darken the skin instead.
    const blur = T.smoothstep(
      1,
      5,
      T.fwidth(at)
        .length()
        .mul(TUNING.tile / TUNING.size)
        .div(grain),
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
        .add(dull.sub(1).mul(rough.dull))
        .add(pit.mul(rough.pore))
        .sub(S.b.mul(rough.oil))
        .add(beard.mul(rough.beard))
        .mul(bare),
    )
    .clamp(0.2, 1);
  const [dry, oily] = TUNING.shine;
  mat.hl.spec = mat.hl.spec.mul(
    T.mix(1, T.mix(dry, oily, S.b).mul(shine).mul(pit.mul(0.6).oneMinus()), bare),
  );
  const smooth = mat.normalNode;
  mat.normalNode = T.Fn(() => {
    const n = T.vec3(smooth).toVar();
    const slope = F.xy
      .mul(255)
      .sub(128)
      .div(127)
      .mul(open.mul(0.75).add(bare.mul(0.35)))
      .mul(pores.mul(TUNING.relief))
      .add(
        S.xy
          .mul(255)
          .sub(128)
          .div(127 * 4)
          .mul(lumps)
          .mul(bare),
      );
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
    pores.value = look.pores ?? 1;
    shine.value = look.shine ?? 1;
    brow.value = look.brows ?? 1;
    grain.value = look.grain ?? 1;
    lumps.value = look.lumps ?? 1;
    dull.value = look.dull ?? 1;
    under.value.set(...TUNING.under[look.under ?? 'neutral']);
    [F.value, M.value, S.value] = kindOf(look.kind ?? KINDS[0]);
    human.stage.sss.value = look.soft ?? 1;
    // The painted stubble is replaced by the fine one.
    human.u.stubble.value = 0;
    human.u.browShade.value = 0;
  };
}
