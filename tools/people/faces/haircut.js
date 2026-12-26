/**
 * His haircut: medium length, a little wavy, black. The strands are grown and styled in Blender (tools/people/hair) and
 * kept in haircut.bin. Here they are put on his head, drawn with Human Lab's ribbons, and moved with its hair physics.
 */
const TUNING = {
  /** cm, and how many hairs one ribbon shows. */
  width: 0.036,
  hairs: 2,
  /** Brightness from one strand to the next, and the light that still reaches the deepest ones. */
  bright: [0.75, 1.25],
  deep: 0.16,
  shine: 0.17,
  /** Black. Only light that goes through a strand comes out brown, so hard sun warms it. */
  colour: '#171210',
  tip: '#1f1713',
  grey: [0.55, 0.54, 0.52],
  /** What it mirrors of the room. */
  room: 0.014,
  /** Strands that are simulated. The rest follow the nearest three. Shorter ones stay put (cm). */
  guides: 180,
  short: [2.5, 5],
  /** How firmly a strand keeps its place, from the root to the tip. */
  firm: [0.7, 0.1],
  damp: 0.9,
};
const FROM = [0, 162, 0];

/** Unpacks haircut.bin. */
export function unpack(buffer) {
  const v = new DataView(buffer);
  if (v.getUint32(0) !== 0x48414952) throw new Error('haircut.bin is not a haircut');
  const [n, k] = [v.getUint32(4, true), v.getUint32(8, true)];
  const root = new Int16Array(buffer.slice(12, 12 + n * 6));
  const step = new Int8Array(buffer, 12 + n * 6, n * (k - 1) * 3);
  const light = new Uint8Array(buffer, step.byteOffset + step.length, n * k);
  const wide = new Uint8Array(buffer, light.byteOffset + light.length, n);
  const at = (i) => {
    const p = FROM.map((f, c) => f + root[i * 3 + c] / 256);
    const out = [p.slice()];
    for (let s = 0; s < k - 1; s++) {
      for (let c = 0; c < 3; c++) p[c] += step[(i * (k - 1) + s) * 3 + c] / 80;
      out.push(p.slice());
    }
    return out;
  };
  return { n, k, at, light, wide };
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
    const near = picked
      .map((g, i) => [far(g.p[0], s.p[0]) + 0.5 * far(tip(g), tip(s)), i, g.L])
      .sort((x, y) => x[0] - y[0])
      .slice(0, 3);
    const w = near.map(([d]) => 1 / (d * d + 0.3));
    const sum = w.reduce((x, y) => x + y) / ramp(...TUNING.short, s.L);
    const id = near.map((q) => q[1]);
    return { id, w: w.map((x) => x / sum), per: Math.min(1, s.L / near[0][2]) };
  };
  return sim;
}

/** Builds the hair. Same shape as Human Lab's own: { mesh, geo, sim }. */
export function locks(human, { THREE, T, HairLighting }, { Ribbons, rng }) {
  const { stage, bones, hu } = human;
  const { n, k, at, light, wide } = cut;
  const R = rng(3);
  const head = human.rig.J.c_head;
  const count = Math.round(n * Math.min(1, human.hairCfg.quality ?? 1));
  const thick = TUNING.width * Math.sqrt(n / count);
  const all = Array.from({ length: count }, (_, i) => {
    const p = at(i);
    return { p, L: lengthOf(p) };
  });
  const sim = moving(all, k, head);
  const rb = new Ribbons(stage, bones, hu, count, k - 1, {
    ...{ strands: TUNING.hairs, taper: 0.55, minPx: 0.5, sim, headBone: head },
  });
  all.forEach((s, i) => {
    const m = s.p[k >> 1];
    const out = unit([m[0], (m[1] - 163) * 0.9, m[2] - 2.6]);
    const shade = (t) =>
      TUNING.deep + (1 - TUNING.deep) * (light[i * k + Math.round(t * (k - 1))] / 255);
    rb.put(i, s.p, out, ((thick * wide[i]) / 255) * (0.75 + 0.5 * R()), shade, R());
    const f = sim.follow(s);
    rb.follow(i, f.id, f.w, f.per, s.L / (k - 1));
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
