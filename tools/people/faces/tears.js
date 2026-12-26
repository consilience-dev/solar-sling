/**
 * Tears. Eyes that fill: water stands along the lower lid, the whites and the lids redden. A tear then runs down the
 * cheek and leaves a wet track. The track is painted into the skin's own relief and shine, so it moves with the face.
 */
const TUNING = {
  /** Water on the lower lid: how high it climbs the eye (radians), how far it bulges (eyeball radii), how clear. */
  rise: [0.042, 0.15],
  bulge: [0.004, 0.035],
  clear: [0.3, 0.1],
  red: 0.65,
  lids: [1.05, 0.7, 0.66],
  /** The tear's way down, on the resting face: from the lid outwards round the cheek (cm). */
  top: 161.85,
  way: 10.7,
  /** How the two sides differ: how often and how far (cm) the way winds, and how much further out the left one is. */
  apart: [0.55, 0.09, 0.14],
  start: 2.75,
  track: { wide: 0.12, high: 0.017 },
  drop: { wide: 0.17, tall: 0.26, high: 0.085 },
  rough: 0.12,
  shine: 3,
  deep: 0.93,
  /** Above `more` 1: a glint of its own on the lid's water, the track and the drop, and a way down nearer his nose (cm). */
  glint: { lid: 1.1, line: 0.13, bead: 0.4, in: 0.5 },
};

/** Call after skin(). `more` above 1 makes everything about them plainer to see. Returns { set(well, right, left) }: how full the eyes are, and where each tear is. */
export function tears(human, { THREE, T }, more = 1) {
  const scaled = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v * more]));
  const well = T.uniform(0);
  // The running drop's place, how wet its trail is, and the same of the trail before it: right and left cheek.
  const cheeks = [0, 1].map(() => T.uniform(new THREE.Vector4()));
  const extra = Math.max(0, more - 1) * 2;
  const { eu } = human;
  const mat = human.headPart.mesh.material;
  const p = T.attribute('rp', 'vec3').toVarying();
  const front = T.smoothstep(4, 6, p.z);

  // Height of the water over the skin as slopes across and down, and how much water there is.
  const water = T.Fn(() => {
    const [track, drop] = [scaled(TUNING.track), TUNING.drop];
    const x = T.abs(p.x);
    const side = T.sign(p.x);
    const cheek = T.mix(cheeks[0], cheeks[1], T.step(0, p.x)).toVar();
    const run = cheek.x;
    const down = (k) => T.float(TUNING.top).sub(k.mul(TUNING.way));
    const end = down(run);
    const way = T.float(TUNING.start)
      .add(T.smoothstep(161, 156.5, p.y).mul(1.05 - TUNING.glint.in * Math.min(1, extra)))
      .sub(T.smoothstep(155.5, 151.5, p.y).mul(0.6))
      .add(
        T.sin(p.y.mul(side.mul(TUNING.apart[0]).add(1.9)).add(side.mul(1.4))).mul(TUNING.apart[1]),
      )
      .add(side.mul(TUNING.apart[2]));
    const trail = (to) => T.smoothstep(to.sub(0.05), to.add(0.1), p.y);
    // It swells on the lid, and is gone when it drops from his chin.
    const on = T.smoothstep(0, 0.03, run)
      .mul(T.smoothstep(1, 0.94, run))
      .mul(front);
    const u = x.sub(way);
    const wide = T.float(track.wide).mul(T.sin(p.y.mul(5.1)).mul(0.2).add(0.8));
    const a = u.div(wide);
    const line = a
      .mul(a)
      .negate()
      .exp()
      .mul(
        trail(end)
          .mul(cheek.y)
          .max(trail(down(cheek.z)).mul(cheek.w)),
      )
      .mul(T.smoothstep(TUNING.top + 0.15, TUNING.top - 0.1, p.y))
      .mul(front)
      .toVar();
    const v = p.y.sub(end);
    const [b, c] = [u.div(drop.wide), v.div(drop.tall)];
    const bead = b.mul(b).add(c.mul(c)).negate().exp().mul(on).toVar();
    // Minus the derivative of the height.
    const sx = line
      .mul(a)
      .div(wide)
      .mul(2 * track.high)
      .add(
        bead
          .mul(b)
          .div(drop.wide)
          .mul(2 * drop.high),
      );
    const sy = bead
      .mul(c)
      .div(drop.tall)
      .mul(2 * drop.high);
    return T.vec4(sx.mul(side), sy, line.max(bead).min(1), bead);
  })().toVar();

  const own = mat.colorNode;
  mat.colorNode = T.Fn(() => {
    const c = own.toVar();
    const x = T.abs(p.x);
    const spot = (cx, cy, w, h) => {
      const [i, j] = [x.sub(cx).div(w), p.y.sub(cy).div(h)];
      return i.mul(i).add(j.mul(j)).negate().exp();
    };
    const sore = spot(3.1, 162.2, 1.9, 0.75)
      .add(spot(0, 158.6, 1.4, 1).mul(0.6))
      .mul(front)
      .mul(well);
    const q = c.rgb.mul(T.mix(T.vec3(1), T.vec3(...TUNING.lids), sore.min(more)));
    return T.vec4(q.mul(T.mix(1, TUNING.deep, water.z)), 1);
  })();
  mat.roughnessNode = T.mix(T.float(mat.roughnessNode), TUNING.rough, water.z.pow(0.5));
  mat.hl.spec = mat.hl.spec.mul(T.mix(1, TUNING.shine, water.z));
  const smooth = mat.normalNode;
  mat.normalNode = T.Fn(() => {
    const n = T.vec3(smooth).toVar();
    // The directions in which the resting face runs across the screen.
    const [dx, dy] = [T.dFdx(T.positionView), T.dFdy(T.positionView)];
    const [px, py] = [T.dFdx(p.xy), T.dFdy(p.xy)];
    const [a, b] = [T.cross(dy, n), T.cross(n, dx)];
    const [tu, tv] = [a.mul(px.x).add(b.mul(py.x)), a.mul(px.y).add(b.mul(py.y))];
    const size = T.max(T.dot(tu, tu), T.dot(tv, tv)).max(1e-12).inverseSqrt();
    return T.normalize(n.add(tu.mul(size).mul(water.x)).add(tv.mul(size).mul(water.y)));
  })();
  if (extra) {
    const { line, bead } = TUNING.glint;
    // Only where the drop leans to the light above.
    const lit = T.smoothstep(0.1, 0.9, water.y).mul(bead);
    // The track catches the light here and there.
    const some = T.sin(p.y.mul(3.1))
      .add(T.sin(p.y.mul(7.3).add(p.x)))
      .mul(0.3)
      .add(0.4)
      .max(0);
    mat.emissiveNode = T.vec3(1, 0.76, 0.56).mul(
      water.z.pow(6).mul(some).mul(line).add(lit).mul(extra),
    );
  }
  mat.needsUpdate = true;

  const mix = (a, b, t) => a + (b - a) * t;
  const clear = T.uniform(TUNING.clear[0]);
  let full = 0;
  for (const w of human.wet) {
    w.mesh.material.colorNode = T.vec4(T.vec3(0.3, 0.17, 0.15), clear);
    if (extra)
      w.mesh.material.emissiveNode = T.vec3(1, 0.88, 0.8).mul(
        clear
          .oneMinus()
          .sub(1 - TUNING.clear[0])
          .max(0)
          .mul(TUNING.glint.lid * extra),
      );
    w.mesh.material.needsUpdate = true;
    const base = w.update.bind(w);
    w.update = (headM) => {
      base(headM);
      if (!full) return;
      // Three rows: on the lid, the bulge, and where the water meets the eye.
      const C = w.head.cur;
      const { c, R } = w.eye;
      const m = [c.x, c.y, c.z];
      const n = w.v.length;
      w.v.forEach((v, k) => {
        const d = m.map((q, j) => C[v * 3 + j] - q);
        const l = Math.hypot(...d);
        const o = d.map((q) => q / l);
        // Water runs together in the middle of the lid.
        const t = k / (n - 1);
        const much = Math.min(1.1, full) * (0.35 + 0.65 * Math.sin(Math.PI * t));
        const up = Math.asin(o[1]) + mix(TUNING.rise[0], TUNING.rise[1], much);
        const h = Math.hypot(o[0], o[2]) || 1;
        const top = [(o[0] / h) * Math.cos(up), Math.sin(up), (o[2] / h) * Math.cos(up)];
        const r = R * (1 + mix(TUNING.bulge[0], TUNING.bulge[1], much));
        for (let j = 0; j < 3; j++) {
          const mid = o[j] * 0.5 + top[j] * 0.5;
          w.p[k * 9 + 3 + j] = m[j] + mid * Math.max(r, l * 0.995);
          w.p[k * 9 + 6 + j] = m[j] + top[j] * (R + 0.004);
          const y = j === 1 ? 1 : 0;
          w.nn[k * 9 + j] = o[j] * 0.8 - y * 0.6;
          w.nn[k * 9 + 3 + j] = o[j];
          w.nn[k * 9 + 6 + j] = o[j] * 0.8 + y * 0.6;
        }
      });
      const g = w.mesh.geometry.attributes;
      g.position.needsUpdate = g.normal.needsUpdate = true;
    };
  }
  let red = 0;
  const cheekOf = (q) => (typeof q === 'number' ? [q, q > 0 ? 1 : 0, 0, 0] : q);
  return {
    /** `right` and `left` are a place from 0 to 1, or what `Line.crying` returns. */
    set(amount, right = 0, left = 0) {
      full = Math.min(1, Math.max(0, amount)) * more;
      well.value = full;
      cheeks[0].value.set(...cheekOf(right));
      cheeks[1].value.set(...cheekOf(left));
      clear.value = mix(...TUNING.clear, Math.min(1, full));
      // Whatever redness he has of his own stays.
      eu.red.value += Math.min(1.2, full) * TUNING.red - red;
      red = Math.min(1.2, full) * TUNING.red;
    },
    /** His own redness was set again. */
    fresh() {
      red = 0;
    },
  };
}
