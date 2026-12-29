/**
 * Molten steel for every cut edge of the ship, inside and on the hull: the look PG approved on 29 Dec, 01:49 UTC
 * (movies/joined/review-live/for-pg/melting/melting-beam.mp4). Everything follows from the second, nothing is simulated.
 * Centimetres and seconds. See MOLTEN.md for how to use it.
 */
const TUNING = {
  /** The pattern repeats after this many cm. Its large and small cracks: how many across, how wide their lines are (share of a cell). */
  pattern: { cm: 48, dots: 512, large: 8, small: 22, wide: [0.085, 0.07] },
  /** Heat creeps this far into the steel (cm), at first and how much more later. */
  creeps: [3, 12],
  /** A drip: how large (cm), how long until it tears off (s), one after the other (s). */
  drip: { size: [0.62, 1.15, 0.4], slow: [0.3, 0.2], every: [0.7, 0.6] },
  /** How many corners a drip and a lip have: along, round. */
  mesh: { drip: [38, 10], lip: 14, every: 2.2 },
  /** Without weight: how fast a bead drifts off (cm/s), and how much later it lets go. */
  drift: { speed: [6, 26], later: 2.4 },
};

const chance = (i, k) => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Cracks (large, small) and two even noises, once while loading. It repeats without a seam. */
export function pattern(THREE) {
  const { dots: n, large, small, wide } = TUNING.pattern;
  const out = new Uint8Array(n * n * 4);
  const cells = (k, seed) => Array.from({ length: k * k * 2 }, (_, i) => chance(i, seed));
  const step = (a, b, x) => {
    const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
    return t * t * (3 - 2 * t);
  };
  const grid = (k, seed) => cells(k, seed);
  const soft = (g, k, x, y) => {
    const [ix, iy] = [Math.floor(x), Math.floor(y)];
    const [fx, fy] = [x - ix, y - iy].map((a) => a * a * (3 - 2 * a));
    const h = (a, b) => g[((b + k) % k) * k + ((a + k) % k)];
    return (
      (h(ix, iy) * (1 - fx) + h(ix + 1, iy) * fx) * (1 - fy) +
      (h(ix, iy + 1) * (1 - fx) + h(ix + 1, iy + 1) * fx) * fy
    );
  };
  const layers = (list) => {
    const g = list.map(([k], i) => grid(k, 40 + i + k));
    return (u, v) => list.reduce((s, [k, w], i) => s + w * soft(g[i], k, u * k, v * k), 0);
  };
  const [bend1, bend2] = [
    layers([
      [5, 0.6],
      [11, 0.4],
    ]),
    layers([
      [6, 0.6],
      [13, 0.4],
    ]),
  ];
  const [spots, wear] = [
    layers([
      [28, 0.55],
      [59, 0.28],
      [120, 0.17],
    ]),
    layers([
      [7, 0.55],
      [15, 0.28],
      [31, 0.17],
    ]),
  ];
  /** How much farther the second cell point is than the first: 0 on a crack. */
  const crack = (points, k, u, v) => {
    const [x, y] = [u * k, v * k];
    const [ix, iy] = [Math.floor(x), Math.floor(y)];
    let [a, b] = [9, 9];
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const at = ((((iy + j) % k) + k) % k) * k + ((((ix + i) % k) + k) % k);
        const [dx, dy] = [ix + i + points[at * 2] - x, iy + j + points[at * 2 + 1] - y];
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < a) [a, b] = [d, a];
        else if (d < b) b = d;
      }
    return b - a;
  };
  const [p1, p2] = [cells(large, 1), cells(small, 2)];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const [u, v] = [x / n, y / n];
      const [bx, by] = [
        (bend1(u, v) - 0.5) * 0.17 + (spots(u, v) - 0.5) * 0.012,
        (bend2(u, v) - 0.5) * 0.17 + (spots(v, u) - 0.5) * 0.012,
      ];
      const w = wear(u, v);
      out[(y * n + x) * 4] =
        255 *
        step(wide[0], 0, crack(p1, large, u + bx, v + by)) *
        (0.25 + 0.75 * step(0.32, 0.55, bend2(v, u)));
      out[(y * n + x) * 4 + 1] =
        255 * step(wide[1], 0, crack(p2, small, u + bx, v + by)) * step(0.35, 0.6, w);
      out[(y * n + x) * 4 + 2] = 255 * spots(u, v);
      out[(y * n + x) * 4 + 3] = 255 * w;
    }
  const t = new THREE.DataTexture(out, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

export function molten({ THREE, T }) {
  const {
    vec2,
    vec3,
    float,
    texture,
    mix,
    smoothstep,
    max,
    abs,
    dot,
    normalize,
    exp,
    pow,
    sin,
    cos,
    fract,
    attribute,
    sqrt,
  } = T;
  const marks = pattern(THREE);
  const unit = 1 / TUNING.pattern.cm;
  /** 1 at `low` and below, 0 at `high` and above. */
  const falls = (high, low, x) => smoothstep(low, high, x).oneMinus();

  /** What metal gives off at a heat of 0 to 1 (about 600 to 1700 °C); a little above 1 its middle is white. */
  const glow = (heat) => {
    const h = max(heat, 0);
    return vec3(1, pow(h, 3.4).mul(0.43), pow(h, 11).mul(0.17)).mul(pow(h, 4.8).mul(4.8));
  };

  /** Heat at `edge` cm from the cut, which the laser worked on for `work` s and left `rest` s ago. */
  const heatAt = (edge, work, rest) => {
    const deep = exp(work.div(-1.1))
      .oneMinus()
      .mul(TUNING.creeps[1])
      .add(TUNING.creeps[0])
      .add(rest.clamp(0, 1).mul(5));
    return exp(max(edge, 0).negate().div(deep))
      .mul(1.06)
      .mul(smoothstep(0, 0.25, work))
      .mul(exp(rest.mul(-0.62)));
  };

  /** The pattern on any shape: three looks along the axes, or one if the shape brings its own `uv` (in cm). */
  const marksAt = ({ place, normal, uv, scale = 1 }) => {
    const k = unit / scale;
    if (uv) return texture(marks, uv.mul(k));
    const w = pow(abs(normal), vec3(6)).toVar();
    w.divAssign(w.x.add(w.y).add(w.z));
    const p = place.mul(k).toVar();
    return texture(marks, p.zy)
      .mul(w.x)
      .add(texture(marks, p.xz.add(0.37)).mul(w.y))
      .add(texture(marks, p.xy.add(0.71)).mul(w.z));
  };

  /**
   * (1) The colour, for any mesh. Give it
   *   heat    0 to 1 (heatAt, or your own),
   *   place   where on the piece, in cm, before the piece moves, so that the pattern rides along,
   *   normal  the same way: of the piece at rest (only for the pattern), or `uv` in cm instead of both,
   *   facing  how much the surface looks at the camera: dot(n, see), 0 to 1,
   *   steel   the colour of the plate where it is cold,
   *   liquid  0 to 1: 1 on drops and drips, which are smooth and have no crust,
   *   creep   seconds, if the melt should flow; leave it out for a thing that has gone cold,
   *   scale   how large the pattern is: 1 as on the thick beam, about 0.35 on plates of 1 cm.
   *   cracks  1: its dark skin cracks and glows through, 0: it is smooth and only darkens (PG, 29 Dec 02:27: no lava print).
   * It gives { ink, rough, light, skin }: colour and roughness for your own light, and what the metal gives off itself.
   */
  const metal = ({
    heat,
    place,
    normal,
    uv,
    facing,
    steel = vec3(0.27, 0.275, 0.28),
    liquid = float(0),
    creep,
    scale = 1,
    cracks = 1,
  }) => {
    const even = 0.3 + 0.7 * cracks;
    const m = marksAt({ place, normal, uv, scale }).toVar();
    const [spots, wear] = [m.b, m.a];
    const t = float(heat).toVar();
    // A drop that has gone dark is steel like any other.
    const wet = float(liquid).mul(smoothstep(0.42, 0.7, t));
    // Steel keeps the colours that heat has left on it: straw, then blue, then scale.
    const ink = vec3(steel).toVar();
    ink.assign(
      mix(
        ink,
        vec3(0.3, 0.225, 0.12),
        smoothstep(0.08, 0.14, t)
          .mul(falls(0.2, 0.14, t))
          .mul(0.6),
      ),
    );
    ink.assign(
      mix(
        ink,
        vec3(0.085, 0.1, 0.165),
        smoothstep(0.14, 0.2, t)
          .mul(falls(0.32, 0.22, t))
          .mul(0.7),
      ),
    );
    ink.assign(
      mix(
        ink,
        mix(vec3(0.045, 0.04, 0.04), vec3(0.085, 0.08, 0.078), smoothstep(0.45, 0.7, spots)),
        smoothstep(0.22, 0.38, t).mul(wet.oneMinus()),
      ),
    );
    const rough = mix(
      mix(float(0.45), float(0.72), smoothstep(0.2, 0.4, t).mul(falls(0.95, 0.75, t))),
      float(0.12),
      smoothstep(0.8, 0.97, t).max(wet),
    );
    const flows =
      creep === undefined
        ? spots
        : texture(
            marks,
            (uv ?? place.xy)
              .mul(unit / scale)
              .mul(vec2(1.7, 0.6))
              .add(vec2(0, float(creep).mul(0.05))),
          )
            .b.mul(0.6)
            .add(wear.mul(0.4));
    const alive = mix(flows, float(0.62), wet);
    // Below about 1100 °C a dark skin closes over it and cracks. Where it is thin, at its outline, it is cooler.
    const rim = pow(float(facing).clamp(0, 1).oneMinus(), 1.6)
      .mul(0.2)
      .mul(smoothstep(0.55, 0.9, t));

    const h = t
      .sub(rim)
      .sub(
        float(0.6)
          .sub(alive)
          .mul(0.5 * even)
          .mul(smoothstep(0.6, 0.95, t)),
      )
      .toVar();
    const skin = falls(
      0.86,
      0.6,
      h.add(spots.sub(0.5).mul(0.22 * even)).add(wear.sub(0.5).mul(0.2 * even)),
    )
      .mul(wet.oneMinus())
      .toVar();
    const crack = max(m.r, m.g.mul(0.55)).mul(cracks).toVar();
    const open = mix(float(1), crack, skin);
    const inner = h
      .add(skin.mul(smoothstep(0.2, 0.28, t)).mul(0.12))
      .add(0.1)
      .min(1.06);
    const light = glow(h)
      .mul(mix(float(1), float(0.22 * cracks + 0.6 * (1 - cracks)), skin))
      .add(glow(inner).mul(open).mul(skin).mul(1.3));
    const seen = mix(float(0.42), float(1.05), pow(float(facing).clamp(0.001, 1), 0.8)).mul(
      alive.mul(0.72).add(0.62),
    );
    // The plates of the skin stand up a little between their cracks.
    const relief = mix(
      float(1),
      crack.oneMinus().mul(0.45).add(0.6),
      skin.mul(smoothstep(0.3, 0.5, t)),
    );
    return {
      ink: ink.mul(relief),
      rough,
      light: light.mul(seen).mul(smoothstep(0.12, 0.3, t)),
      skin,
      marks: m,
    };
  };

  /** A plain light for whoever has none of his own: `lamp` from above, `red` from the laser's side. */
  const plainly = (
    { ink, rough, light },
    n,
    see,
    lamp = vec3(0.3, 0.33, 0.38),
    red = vec3(0.12, 0.02, 0.012),
  ) => {
    const f = ink.add(
      ink
        .oneMinus()
        .mul(pow(dot(n, see).clamp(0, 1).oneMinus(), 5))
        .mul(float(rough).oneMinus()),
    );
    const r = T.reflect(see.negate(), n);
    return ink
      .mul(lamp.mul(n.y.mul(0.4).add(0.6)).add(red.mul(n.x.abs())))
      .add(
        f
          .mul(lamp)
          .mul(smoothstep(-0.2, 0.9, r.y))
          .mul(0.8),
      )
      .add(light);
  };

  const hash = (v, k) => fract(sin(v.mul(12.9898).add(k * 78.233)).mul(43758.5453));
  /** A tube of `along` rings: position.x goes round (0 to 1), position.y along (0 to 1). */
  const tube = (along, round) => {
    const [at, order] = [[], []];
    for (let i = 0; i <= along; i++)
      for (let k = 0; k <= round; k++) at.push(k / round, i / along, 0);
    for (let i = 0; i < along; i++)
      for (let k = 0; k < round; k++) {
        const a = i * (round + 1) + k;
        order.push(a, a + round + 2, a + 1, a, a + round + 1, a + round + 2);
      }
    return { at, order };
  };

  /**
   * (2) The near version for lines of points: a thick swollen lip that sags, and drips that hang, are drawn thin, tear and fall.
   *   lines   [{ at: [[x,y,z],…], out: [[x,y,z],…], thick }] as lips.js gives them,
   *   since   (place) => seconds since the laser went through there (below 0: nothing is seen yet),
   *   heat    (seconds) => 0 to 1. Left out, it cools as in the clip,
   *   weight  cm/s2: 981 inside with gravity. 0: nothing hangs, beads swell off the edge and drift away,
   *   size    how thick the lip is (cm), drips how many a metre,
   *   moves   (place) => place, if the piece itself is moving. It must be the one the plate uses,
   *   dress   ({ ink, rough, light, skin }, n, see) => colour, your own light. Left out: a plain one.
   * It gives a group of two meshes: two draws, whatever the number of lines.
   */
  const near = ({
    lines,
    since,
    heat,
    weight = 981,
    size = 3,
    drips = 9,
    scale = 1,
    moves = (p) => p,
    dress = plainly,
    stops = 2.2,
  }) => {
    const group = new THREE.Group();
    const cool =
      heat ??
      ((s) =>
        exp(max(s.sub(1.6), 0).mul(-0.62))
          .mul(0.98)
          .mul(smoothstep(0, 0.2, s)));
    const down = weight > 0 ? 1 : 0;
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const len = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
    const one = (a) => a.map((v) => v / (len(a) || 1));
    // Even steps along every line.
    const rows = lines.map((line, no) => {
      const row = [];
      let along = 0;
      const step = Math.max(size * 0.42, 0.25);
      for (let i = 0; i + 1 < line.at.length; i++) {
        const [a, b] = [line.at[i], line.at[i + 1]];
        const d = len(sub(b, a));
        const n = Math.max(1, Math.round(d / step));
        for (let k = 0; k < n + (i + 2 === line.at.length ? 1 : 0); k++) {
          const f = k / n;
          const mixed = (p, q) => p.map((v, j) => v + (q[j] - v) * f);
          row.push({
            at: mixed(a, b),
            out: one(mixed(line.out[i], line.out[i + 1])),
            along: along + d * f,
            no,
          });
        }
        along += d;
      }
      // A cut has no corners once it is liquid.
      for (let turn = 0; turn < 3; turn++) {
        const old = row.map((r) => r.at);
        for (let i = 1; i + 1 < row.length; i++)
          row[i].at = old[i].map((v, j) => v * 0.5 + (old[i - 1][j] + old[i + 1][j]) * 0.25);
      }
      row.lobes = [];
      row.long = along;
      row.thick = line.thick ?? size * 0.5;
      return row;
    });

    // --- What drips off it.
    const [rings, sides] = TUNING.mesh.drip;
    const drip = tube(rings, sides);
    const many = { root: [], gone: [], luck: [] };
    for (const [no, row] of rows.entries()) {
      const count = Math.round((row.long / 100) * drips + chance(no, 9) * 0.8);
      for (let i = 0; i < count; i++) {
        // Drops gather where the edge hangs lowest: of four places the lowest one.
        let best = null;
        for (let k = 0; k < (down ? 4 : 1); k++) {
          const r = row[Math.floor(chance(i * 5.3 + no * 17 + k, 11) * row.length)];
          if (!best || r.at[1] - r.out[1] * -2 < best.at[1] - best.out[1] * -2) best = r;
        }
        many.root.push(...best.at);
        many.gone.push(...best.out);
        row.lobes.push([best.along, chance(i + no * 31, 14)]);
        many.luck.push(
          chance(i + no * 31, 12),
          chance(i + no * 31, 13),
          chance(i + no * 31, 14),
          chance(i + no * 31, 15),
        );
      }
    }
    // --- The lip.
    const round = TUNING.mesh.lip;
    const at = { position: [], away: [], way: [], ring: [], lobe: [] };
    const order = [];
    for (const [no, row] of rows.entries())
      for (const [i, r] of row.entries()) {
        const way = one(sub(row[Math.min(i + 1, row.length - 1)].at, row[Math.max(i - 1, 0)].at));
        const first = at.position.length / 3;
        // How much metal has gathered here, and how that changes along the edge.
        let [much, slope] = [0, 0];
        for (const [where, large] of row.lobes) {
          const wide = size * (0.75 + large * 0.9);
          const x = (r.along - where) / wide;
          const v = Math.exp(-x * x) * (0.55 + large * 0.75);
          much += v;
          slope += (v * -2 * x) / wide;
        }
        for (let k = 0; k <= round; k++) {
          at.position.push(...r.at);
          at.away.push(...r.out);
          at.way.push(...way);
          at.ring.push(
            r.along,
            k / round,
            Math.min(r.along, row.long - r.along),
            no * 7.31 + row.thick * 0.001,
          );
          at.lobe.push(Math.min(much, 1.7), much > 1.7 ? 0 : slope);
          if (i + 1 < row.length && k < round)
            order.push(
              first + k,
              first + k + 1,
              first + k + round + 2,
              first + k,
              first + k + round + 2,
              first + k + round + 1,
            );
        }
      }
    const g = new THREE.BufferGeometry();
    for (const [name, list] of Object.entries(at))
      g.setAttribute(name, new THREE.Float32BufferAttribute(list, { ring: 4, lobe: 2 }[name] ?? 3));
    g.setIndex(order);
    const material = (setup) => {
      const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
      m.fog = false;
      setup(m);
      return m;
    };
    const seeing = (n) => {
      const see = normalize(T.cameraPosition.sub(T.positionWorld)).toVar();
      const nn = normalize(n).toVar();
      nn.assign(dot(nn, see).lessThan(0).select(nn.negate(), nn));
      return [nn, see];
    };
    const swell = (along, no) =>
      texture(marks, vec2(along.div(size * 64), no.mul(0.137)), float(4)).a;
    const lumps = (along, no) =>
      texture(marks, vec2(along.div(size * 26), no.mul(0.219).add(0.4)), float(4.6)).a;
    const lip = material((m) => {
      const [p0, out, way, ring] = [
        T.positionGeometry,
        attribute('away', 'vec3'),
        attribute('way', 'vec3'),
        attribute('ring', 'vec4'),
      ];
      const lobe = attribute('lobe', 'vec2');
      const s = since(p0).toVar();
      const grown = smoothstep(0, 0.75, s).toVar();
      const side = way.cross(out);
      const gather = (along) => lobe.x.add(lobe.y.mul(along.sub(ring.x)));
      const shape = (along, turn) => {
        const a = turn.mul(Math.PI * 2);
        const ends = smoothstep(0, size * 1.6, ring.z);
        const big = smoothstep(0.3, 0.72, swell(along, ring.w))
          .mul(0.9)
          .add(smoothstep(0.35, 0.68, lumps(along, ring.w)).mul(0.75))
          .add(0.32)
          .add(gather(along).mul(0.4))
          .mul(size)
          .mul(grown.mul(0.75).add(0.25))
          .mul(ends.mul(0.85).add(0.15));
        const lean = out
          .mul(cos(a).mul(big).sub(big.mul(0.2)))
          .add(side.mul(sin(a).mul(big).mul(0.86)));
        // Its lower half sags, in places more than in others.
        const low = max(lean.y.negate().div(big), 0);
        const sag = low
          .mul(low)
          .mul(
            gather(along)
              .mul(1.5)
              .add(smoothstep(0.42, 0.68, lumps(along.add(size * 3), ring.w))),
          )
          .mul(size * down)
          .mul(smoothstep(0.1, 1.3, s))
          .mul(ends);
        return lean
          .sub(vec3(0, sag.add(grown.mul(size * 0.5 * down)), 0))
          .add(way.mul(along.sub(ring.x)));
      };
      const e = size * 0.35;
      const [du, dv] = [
        shape(ring.x.add(e), ring.y).sub(shape(ring.x.sub(e), ring.y)),
        shape(ring.x, ring.y.add(0.04)).sub(shape(ring.x, ring.y.sub(0.04))),
      ];
      const gone = s.greaterThan(0).select(1, 0);
      m.positionNode = moves(p0.add(shape(ring.x, ring.y)))
        .mul(gone)
        .add(vec3(0, -9e5, 0).mul(gone.oneMinus()));
      const n = T.varying(du.cross(dv));
      const v = T.varying(vec3(ring.x, ring.y.mul(size * 6), s));
      const back = T.varying(
        cos(ring.y.mul(Math.PI * 2))
          .mul(0.5)
          .add(0.5),
      );
      m.colorNode = T.Fn(() => {
        const [nn, see] = seeing(n);
        const own = v.xy.add(vec2(0, T.varying(ring.w).mul(5)));
        const h = cool(v.z).mul(back.mul(0.16).add(0.86));
        return dress(metal({ heat: h, uv: own, facing: dot(nn, see), creep: v.z, scale }), nn, see);
      })();
    });

    const d = new THREE.InstancedBufferGeometry();
    d.setAttribute('position', new THREE.Float32BufferAttribute(drip.at, 3));
    d.setIndex(drip.order);
    d.setAttribute('root', new THREE.InstancedBufferAttribute(new Float32Array(many.root), 3));
    d.setAttribute('gone', new THREE.InstancedBufferAttribute(new Float32Array(many.gone), 3));
    d.setAttribute('luck', new THREE.InstancedBufferAttribute(new Float32Array(many.luck), 4));
    d.instanceCount = many.root.length / 3;
    const dripping = material((m) => {
      const [root, out, luck] = [
        attribute('root', 'vec3'),
        attribute('gone', 'vec3'),
        attribute('luck', 'vec4'),
      ];
      const [turn, k] = [T.positionGeometry.x.mul(Math.PI * 2), T.positionGeometry.y];
      const l3 = luck.z;
      const slower = down ? 1 : TUNING.drift.later;
      const s = since(root).toVar();
      const period = luck.y.mul(TUNING.drip.every[1]).add(TUNING.drip.every[0]).mul(slower).toVar();
      const begin = luck.x.mul(luck.x).mul(0.55).add(0.3).toVar();
      const no = s.sub(begin).div(period).floor().toVar();
      const born = begin.add(no.mul(period)).toVar();
      const r = hash(luck.w.add(no.mul(0.317)), 1).toVar();
      // Once the edge has cooled, nothing more lets go of it.
      const age = s.sub(born).toVar();
      const alive = no
        .greaterThanEqual(0)
        .and(born.lessThan(stops * slower))
        .select(1, 0)
        .toVar();
      const unitOf = size / 3;
      const R = l3
        .mul(l3)
        .mul(TUNING.drip.size[1])
        .add(TUNING.drip.size[0])
        .add(r.mul(TUNING.drip.size[2]))
        .mul(unitOf * 1.25)
        .toVar();
      const slow = r.mul(TUNING.drip.slow[1]).add(TUNING.drip.slow[0]).mul(slower).toVar();
      const tear = slow.add(0.16 * slower).toVar();
      const g2 = max(age.sub(slow.mul(0.55)), 0).toVar();
      const after = max(age.sub(tear), 0).toVar();
      const speed = r.mul(TUNING.drift.speed[1] - TUNING.drift.speed[0]).add(TUNING.drift.speed[0]);
      const far = (
        down
          ? R.mul(1.1)
              .mul(smoothstep(0, slow, age))
              .add(g2.mul(26))
              .add(g2.mul(g2).mul(150))
              .add(after.mul(after).mul(weight / 2 - 150))
          : R.mul(1.3)
              .mul(smoothstep(0, slow, age))
              .add(g2.mul(speed))
      ).toVar();
      const torn = smoothstep(0, 0.05 * slower, after).toVar();
      const pull = (
        down
          ? g2.mul(5).clamp(0, 1).mul(1.7).mul(after.mul(2.5).clamp(0, 1).mul(0.55).oneMinus())
          : g2
              .mul(2)
              .clamp(0, 1)
              .mul(exp(after.mul(-5)))
      )
        .add(1)
        .add(
          sin(after.mul(38 / slower))
            .mul(exp(after.mul(-5 / slower)))
            .mul(0.12),
        )
        .toVar();
      const fat = R.mul(smoothstep(-0.05, slow, age))
        .div(pull.pow(0.33))
        .toVar();
      /** Half as wide as it is at `y` cm below its root. */
      const wide = (y) => {
        const foot = exp(y.negate().div(R.mul(1.1)))
          .mul(R)
          .mul(1.15)
          .mul(exp(after.mul(-3.2 / slower)));
        const waist = R.mul(0.5).mul(
          pow(
            age
              .sub(slow.mul(0.4))
              .div(tear.sub(slow.mul(0.4)))
              .clamp(0, 1)
              .oneMinus(),
            0.8,
          ),
        );
        const b = y.sub(far).div(fat.max(0.01));
        const lower = sqrt(b.mul(b).oneMinus().max(0));
        const s2 = b
          .negate()
          .div(down ? pull.mul(1.35) : pull)
          .clamp(0, 1);
        const blob = fat.mul(
          b
            .greaterThan(0)
            .select(
              lower,
              down
                ? pow(cos(s2.mul(Math.PI / 2)).max(0), 1.25)
                : sqrt(s2.mul(s2).oneMinus().max(0)),
            ),
        );
        const neck = max(foot, waist).mul(smoothstep(0, 0.6, far.sub(y).div(R)));
        const left = mix(neck, foot.sub(R.mul(0.07)).max(0), torn);
        return sqrt(left.mul(left).add(blob.mul(blob))).mul(1);
      };
      // The rings are where they are needed: at the foot, a few on the thread, the most on the drop.
      const top = far.sub(fat.mul(pull).mul(down ? 1.35 : 1)).toVar();
      const footEnd = R.mul(2.6).min(top.max(R.mul(0.3)));
      const [j1, j2] = [Math.round(rings * 0.3) / rings, Math.round(rings * 0.42) / rings];
      const y = T.select(
        k.lessThan(j1 + 1e-4),
        footEnd.mul(k.div(j1)),
        T.select(
          k.lessThan(j2 + 1e-4),
          mix(footEnd, top, k.sub(j1).div(j2 - j1)),
          mix(
            top,
            far.add(fat),
            cos(
              k
                .sub(j2)
                .div(1 - j2)
                .mul(Math.PI),
            )
              .oneMinus()
              .mul(0.5),
          ),
        ),
      ).toVar();
      const w = wide(y).toVar();
      const e = R.mul(0.06);
      const slope = wide(y.add(e))
        .sub(wide(y.sub(e)))
        .div(e.mul(2))
        .clamp(-4, 4);
      const axis = down
        ? vec3(0, -1, 0)
        : normalize(out.add(vec3(luck.x.sub(0.5), luck.y.sub(0.5), luck.z.sub(0.5)).mul(0.7)));
      const a1 = down ? vec3(1, 0, 0) : normalize(axis.cross(vec3(0.31, 0.77, 0.55)));
      const a2 = axis.cross(a1);
      const ray = a1.mul(cos(turn)).add(a2.mul(sin(turn)));
      const hidden = float(size * 0.35);
      const p = root
        .add(vec3(0, -size * 1.5 * down, 0))
        .add(out.mul(down ? size * 0.35 : size * 0.6))
        .add(axis.mul(y.sub(hidden)))
        .add(ray.mul(w));
      // The piece carries it only until it tears off: then it keeps to its own way.
      m.positionNode = moves(p)
        .mul(alive)
        .add(vec3(0, -9e5, 0).mul(alive.oneMinus()));
      const n = T.varying(ray.sub(axis.mul(slope)));
      const own = T.varying(vec3(T.positionGeometry.x.mul(9), y, luck.w.mul(48)));
      const h = T.varying(
        cool(s)
          .mul(0.35)
          .add(0.72)
          .mul(exp(max(y, 0).mul(-0.0035)))
          .min(cool(s).add(0.35)),
      );
      m.colorNode = T.Fn(() => {
        const [nn, see] = seeing(n);
        return dress(
          metal({
            heat: h,
            uv: own.xy.add(own.z),
            facing: dot(nn, see),
            liquid: float(0.9),
            scale,
          }),
          nn,
          see,
        );
      })();
    });
    for (const [shape, mat] of [
      [g, lip],
      [d, dripping],
    ]) {
      const o = new THREE.Mesh(shape, mat);
      o.frustumCulled = false;
      if (shape !== d || d.instanceCount) group.add(o);
    }
    return group;
  };

  return { glow, heatAt, metal, plainly, near, marks };
}
