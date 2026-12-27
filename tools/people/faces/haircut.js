/**
 * His haircut: medium length, a little wavy, black. The strands are grown and styled in Blender (tools/people/hair) and
 * kept in haircut.bin. Here they are put on his head, drawn with Human Lab's ribbons, and moved with its hair physics.
 */
const TUNING = {
  /** At the hairline: how far it looks for the edge (cm), when a root counts as there, how many hairs are left out, how fine the rest. Where very many begin at one place, `crowd` of them are enough to look at. */
  edge: 0.9,
  crowd: 1e9,
  border: [0.12, 0.34],
  sparse: 0.6,
  fine: 0.85,
  /** cm, and how many hairs one ribbon shows. */
  width: 0.036,
  hairs: 2,
  /** Brightness from one strand to the next, and the light that still reaches the deepest ones. */
  bright: [0.75, 1.25],
  deep: 0.16,
  shine: 0.17,
  /** Black. Only light that goes through a strand comes out brown, so hard sun warms it. */
  colour: '#18100c',
  tip: '#241711',
  grey: [0.55, 0.54, 0.52],
  /** What it mirrors of the room. */
  room: 0.014,
  /** Strands that are simulated. The rest follow the nearest three. Shorter ones stay put (cm). */
  guides: 180,
  short: [2.5, 5],
  /** How firmly a strand keeps its place, from the root to the tip. */
  firm: [0.7, 0.1],
  damp: 0.9,
  scalp: 0.07,
  /** cm, squared: how smoothly the hair follows a head of another shape. */
  fit: 0.5,
};
const FROM = [0, 162, 0];

/** Unpacks haircut.bin. */
export function unpack(buffer) {
  const v = new DataView(buffer);
  if (v.getUint32(0) !== 0x48414952) throw new Error('haircut.bin is not a haircut');
  const [n, k, m] = [4, 8, 12].map((o) => v.getUint32(o, true));
  if (buffer.byteLength !== 16 + m * 8 + n * (6 + (k - 1) * 3 + k + 1))
    throw new Error('haircut.bin is cut short, or of another version');
  let from = 16;
  const next = (Type, count) => {
    const size = count * Type.BYTES_PER_ELEMENT;
    from += size;
    return new Type(buffer.slice(from - size, from));
  };
  const vertex = next(Uint16Array, m);
  const place = next(Int16Array, m * 3);
  const root = next(Int16Array, n * 3);
  const step = next(Int8Array, n * (k - 1) * 3);
  const light = next(Uint8Array, n * k);
  const wide = next(Uint8Array, n);
  const pins = Array.from(vertex, (i, j) => ({
    i,
    p: FROM.map((f, c) => f + place[j * 3 + c] / 256),
  }));
  const at = (i) => {
    const p = FROM.map((f, c) => f + root[i * 3 + c] / 256);
    const out = [p.slice()];
    for (let s = 0; s < k - 1; s++) {
      for (let c = 0; c < 3; c++) p[c] += step[(i * (k - 1) + s) * 3 + c] / 80;
      out.push(p.slice());
    }
    return out;
  };
  return { n, k, at, light, wide, pins };
}
let cut = null;
let Sim = null;
/** Call it once before the first locks(). */
export async function prepare(base) {
  const r = await fetch(`${base}haircut.bin`);
  if (!r.ok) throw new Error(`haircut.bin: ${r.status}`);
  cut = unpack(await r.arrayBuffer());
  Sim = (await import('./js/hairsim.js')).HairSim;
}
const unit = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((x) => x / l);
};

const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const lengthOf = (p) => p.reduce((l, q, i) => (i ? l + far(q, p[i - 1]) : 0), 0);
const ramp = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a)));

/** The haircut was made on one head. On another, each strand moves with the skin around its root. */
function fitted(pins, base) {
  const now = pins.map(({ i, p }) => p.map((x, c) => base[i * 3 + c] - x));
  return (p) => {
    const sum = [0, 0, 0];
    let all = 0;
    for (let j = 0; j < pins.length; j++) {
      const w = 1 / (far(pins[j].p, p[0]) ** 2 + TUNING.fit) ** 2;
      all += w;
      for (let c = 0; c < 3; c++) sum[c] += w * now[j][c];
    }
    for (const q of p) for (let c = 0; c < 3; c++) q[c] += sum[c] / all;
    return p;
  };
}

/** How near each root is to where the hair ends: 0 inside, 1 at the very edge. Hair thins out there. */
function border(roots, crowd) {
  const r = TUNING.edge;
  const cells = new Map();
  const key = (p, d = [0, 0, 0]) => p.map((x, c) => Math.floor(x / r) + d[c]).join();
  for (const p of roots) {
    const k = key(p);
    if (!cells.has(k)) cells.set(k, []);
    if (cells.get(k).length < crowd) cells.get(k).push(p);
  }
  return roots.map((p) => {
    // The middle of the roots round this one lies off to the side when there are none beyond.
    const mid = [0, 0, 0];
    let n = 0;
    for (let i = 0; i < 27; i++) {
      const near = cells.get(
        key(p, [(i % 3) - 1, (Math.floor(i / 3) % 3) - 1, Math.floor(i / 9) - 1]),
      );
      for (const q of near ?? []) {
        if (far(p, q) > r) continue;
        n++;
        for (let c = 0; c < 3; c++) mid[c] += q[c] - p[c];
      }
    }
    return ramp(...TUNING.border, Math.hypot(...mid) / n / r);
  });
}

/** Human Lab's hair physics, for the longer strands. */
function moving(all, k, head) {
  const long = all.filter((s) => s.L > TUNING.short[1]);
  const tip = (s) => s.p[k - 1];
  // Spread evenly, by root and by tip.
  const picked = [long[0]];
  const gap = long.map((s) => far(s.p[0], long[0].p[0]) + far(tip(s), tip(long[0])));
  while (picked.length < TUNING.guides) {
    let m = 0;
    for (let i = 1; i < gap.length; i++) if (gap[i] > gap[m]) m = i;
    picked.push(long[m]);
    for (let i = 0; i < gap.length; i++)
      gap[i] = Math.min(gap[i], far(long[i].p[0], long[m].p[0]) + far(tip(long[i]), tip(long[m])));
  }
  const [a, b] = TUNING.firm;
  const goal = Array.from({ length: k }, (_, i) =>
    i < 2 ? 1 : a + (b - a) * Math.sqrt((i - 2) / (k - 3)),
  );
  const guides = picked.map((s) => ({ p: s.p[0], pts: s.p, goal, side: 1 }));
  const sim = new Sim(guides, k, { head, damp: TUNING.damp });
  // The haircut already hangs as it should. What gravity adds while he stands still is taken off again.
  const step = sim.step.bind(sim);
  let rest = null;
  sim.step = (...now) => {
    step(...now);
    rest ??= sim.data.slice();
    for (let i = 0; i < rest.length; i++) sim.data[i] -= rest[i];
  };
  sim.follow = (s) => {
    // The nearest three.
    const near = [];
    picked.forEach((g, i) => {
      const d = far(g.p[0], s.p[0]) + 0.5 * far(tip(g), tip(s));
      if (near.length === 3 && d >= near[2][0]) return;
      near.push([d, i, g.L]);
      near.sort((x, y) => x[0] - y[0]);
      near.length = Math.min(3, near.length);
    });
    const w = near.map(([d]) => 1 / (d * d + 0.3));
    const sum = w.reduce((x, y) => x + y) / ramp(...TUNING.short, s.L);
    const id = near.map((q) => q[1]);
    return { id, w: w.map((x) => x / sum), per: Math.min(1, s.L / near[0][2]) };
  };
  return sim;
}

/**
 * Builds the hair. Same shape as Human Lab's own: { mesh, geo, sim }. `still` says for a strand's points how much of the
 * physics it leaves out, 0 to 1: hair that is pinned up hardly moves. `crowd` as in TUNING.
 */
export function locks(
  human,
  { THREE, T, HairLighting },
  { Ribbons, rng },
  still = () => 0,
  crowd = TUNING.crowd,
) {
  const { stage, bones, hu } = human;
  const { n, k, at, light, wide, pins } = cut;
  // Skin that shows between moving strands is as dark as under Human Lab's own long hair.
  human.u.scalpDark.value = TUNING.scalp;
  const fit = fitted(pins, human.head.base);
  const R = rng(3);
  const head = human.rig.J.c_head;
  const count = Math.round(n * Math.min(1, human.hairCfg.quality ?? 1));
  const thick = TUNING.width * Math.sqrt(n / count);
  let all = Array.from({ length: count }, (_, i) => {
    const p = fit(at(i));
    return { p, L: lengthOf(p) };
  });
  // Fewer and finer hairs where the forehead begins.
  const near = border(
    all.map((s) => s.p[0]),
    crowd,
  );
  all.forEach((s, i) => {
    s.edge = near[i];
    s.wide = wide[i];
    s.light = i * k;
  });
  all = all.filter((s) => R() > s.edge * TUNING.sparse);
  const sim = moving(all, k, head);
  const rb = new Ribbons(stage, bones, hu, all.length, k - 1, {
    ...{ strands: TUNING.hairs, taper: 0.55, minPx: 0.5, sim, headBone: head },
  });
  all.forEach((s, i) => {
    const m = s.p[k >> 1];
    const out = unit([m[0], (m[1] - 163) * 0.9, m[2] - 2.6]);
    const shade = (t) =>
      TUNING.deep + (1 - TUNING.deep) * (light[s.light + Math.round(t * (k - 1))] / 255);
    const thin = 1 - s.edge * TUNING.fine * R();
    rb.put(i, s.p, out, ((thick * s.wide) / 255) * (0.75 + 0.5 * R()) * thin, shade, R());
    const f = sim.follow(s);
    const free = 1 - still(s.p);
    rb.follow(
      i,
      f.id,
      f.w.map((x) => x * free),
      f.per,
      s.L / (k - 1),
    );
  });
  rb.done();
  rb.sim = sim;

  const m = rb.mesh.material;
  const { hl } = m;
  const aux = T.attribute('aux', 'vec4');
  const [along, chance] = [aux.y.toVarying(), aux.z.toVarying()];
  const one = T.fract(T.sin(chance.mul(917.3)).mul(43758.5453));
  const [dark, bright] = TUNING.bright;
  const [col, tip] = [TUNING.colour, TUNING.tip].map((c) => T.uniform(new THREE.Color(c)));
  const grey = T.step(one, hu.grey).mul(T.step(0.002, hu.grey));
  hl.color = T.mix(
    T.mix(col, tip, along.mul(along)).mul(T.mix(dark, bright, chance)),
    T.vec3(...TUNING.grey),
    grey,
  ).toVar();
  hl.rough = T.float(TUNING.shine);
  hl.shift = one.sub(0.5).mul(0.12).add(0.05);
  class Lit extends HairLighting {
    indirect(builder) {
      super.indirect(builder);
      const { radiance, reflectedLight } = builder.context;
      reflectedLight.indirectSpecular.addAssign(radiance.mul(hl.ao).mul(TUNING.room));
    }
  }
  m.setupLightingModel = () => new Lit(hl);
  m.needsUpdate = true;
  return rb;
}
