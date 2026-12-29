import { molten } from './molten.js';

/**
 * A steel girder of her half of the ship that the laser went through, close to the camera. Its steel, the soft end that
 * bends and the thick lip are one skin: the outline of the girder, ring after ring up to the cut, where the rings close over it.
 * Centimetres and seconds. Everything follows from the seconds since the cut.
 */
const TUNING = {
  /** The middle of its cut end, which way it runs from there, and what is up on it. */
  ...{ at: [-690, 166, 1050], along: [0.36, -0.03, 0.93], up: [0.05, 1, 0.02] },
  /** Its section: half as wide and high, half as thick its plates are, and the rounding where they meet. */
  section: { wide: 15, high: 20, flange: 2.2, web: 1.7, fillet: 2.4 },
  /** Points round the section are this far apart; along it they grow from the first number to the second; rings that close the end. */
  mesh: { round: 0.95, along: [0.6, 5], long: 340, cap: 9 },
  /** The whole of it bends (cm at its end, over how many cm), its soft edge sags (cm, over how many cm), and how slowly (s). */
  bends: { far: 34, over: 100, sags: 13, soft: 13, slow: 2.6 },
  /** The cut: how far it wanders (cm, wide and small bays), and over how many cm that fades into the steel. */
  cut: { bays: [13, 2.5], fades: 13 },
  /** The lip: how thick at least and how much more where metal gathers, over how many cm, how far tongues are pulled out, and how far they run down. */
  lip: { thin: 1.1, more: 1.9, over: 5, tongue: 7, runs: 7 },
  /** The skin of the melt is uneven by so many cm. */
  rough: 0.9,
  /** Its heat follows the clip PG approved, from this second after the cut, this much slower: thick steel cools slowly. */
  cools: { from: 1.75, slower: 0.27, work: 1.1 },
  /** Threads and beads: how thick (cm), how many a metre, from which second, and how much cooler they are. */
  beads: { size: 2.6, many: 9, from: 1.1, cooler: 0.3 },
  /** Bolts: how far apart, how large, how far from the middle. */
  bolts: { every: 22, size: 1.8, high: 12.5 },
  /** The steel: dark and light of its rolled grain, how much wear changes that, and the lamps of his hall as they mirror in it: where, how sharp, how bright. */
  steel: { dark: 0.17, light: 0.33, wear: [0.45, 1.15] },
  mirrors: { way: [0.35, 0.3, -0.88], sharp: 5, much: 0.8 },
  /** What the melt gives off itself, how bright the lamps of the halls are here, and the melt on the steel beside it. */
  ...{ much: 0.64, lamps: [0.018, 0.02, 0.024], glow: [0.62, 0.17, 0.035] },
};

/** The outline of half the girder's plates: [middle y, middle z, outline y, outline z] for each point, once round, closed. */
export function outline() {
  const { wide, high, flange, web, fillet } = TUNING.section;
  const inner = high - flange * 2;
  const mid = high - flange;
  // A quarter of it: from the middle of the top, round the flange's edge, back to the web and down to the middle.
  const corners = [
    [high, 0],
    [high, wide],
    [inner, wide],
    [inner, web + fillet],
    [inner - fillet, web],
    [0, web],
  ];
  const quarter = [];
  for (let i = 0; i + 1 < corners.length; i++) {
    const [a, b] = [corners[i], corners[i + 1]];
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / TUNING.mesh.round));
    for (let k = 0; k < n; k++) quarter.push(a.map((v, j) => v + ((b[j] - v) * k) / n));
  }
  quarter.push(corners.at(-1));
  const core = ([y, z]) =>
    y > inner - fillet * 0.5 ? [mid, Math.min(z, wide - flange), y, z] : [y, 0, y, z];
  const right = quarter.map(core);
  const down = right.map(([a, b, c, d]) => [-a, b, -c, d]).reverse();
  const half = [...right, ...down.slice(1)];
  const other = half.map(([a, b, c, d]) => [a, -b, c, -d]).reverse();
  return [...half, ...other.slice(1)];
}

/** `k` is what look.js gives. Returns { group, gone }: `gone` are the seconds since the cut. */
export function girder({ THREE, T }, k) {
  const { Fn, vec2, vec3, float, uniform, attribute, varying } = T;
  const { mix, smoothstep, max, dot, normalize, exp, pow, sin, cos, floor, fract, cross } = T;
  const gone = uniform(0);
  const kit = molten({ THREE, T });
  const V = (p) => new THREE.Vector3(...p);
  const X = V(TUNING.along).normalize();
  const Y = V(TUNING.up).addScaledVector(X, -V(TUNING.up).dot(X)).normalize();
  const Z = X.clone().cross(Y);
  const [O, ax, ay, az] = [V(TUNING.at), X, Y, Z].map((v) => vec3(v.x, v.y, v.z));
  /** From the girder's own place (along it, up, across) to the ship's, and back. */
  const toShip = (p) => O.add(ax.mul(p.x)).add(ay.mul(p.y)).add(az.mul(p.z));
  const toOwn = (p) => vec3(dot(p.sub(O), ax), dot(p.sub(O), ay), dot(p.sub(O), az));
  const shipAt = ([x, y, z]) =>
    V(TUNING.at).addScaledVector(X, x).addScaledVector(Y, y).addScaledVector(Z, z).toArray();

  // Without a sine, which every graphics chip rounds in its own way: the metal must have the same shape everywhere.
  const chance = Fn(([p]) => {
    const q = fract(vec2(p).mul(vec2(0.3183099, 0.3678794)).add(vec2(0.1, 0.27)))
      .mul(17)
      .toVar();
    return fract(q.x.mul(q.y).mul(q.x.add(q.y)));
  });
  /** Smooth hills, 0 to 1, on a plane. */
  const hills = Fn(([p]) => {
    const i = floor(p).toVar();
    const f0 = fract(p);
    const f = f0.mul(f0).mul(f0.mul(-2).add(3)).toVar();
    return mix(
      mix(chance(i), chance(i.add(vec2(1, 0))), f.x),
      mix(chance(i.add(vec2(0, 1))), chance(i.add(vec2(1, 1))), f.x),
      f.y,
    );
  });
  /** One number for each place on the middle lines of the plates, so that noise runs on from web to flange. */
  const spot = (core) => vec2(core.x.add(core.y.mul(0.35)), core.y.sub(core.x.mul(0.2)));

  const { bends, cut, lip } = TUNING;
  const softer = exp(gone.div(-bends.slow)).oneMinus();
  /** The whole girder bends, and the soft end sags: from a place at rest to where it is now. */
  const bent = (p) => {
    const free = p.x.div(-bends.over).add(1).clamp(0, 1);
    const soft = exp(max(p.x, 0).div(-bends.soft)).mul(
      hills(vec2(p.z.mul(0.12), 3))
        .mul(0.8)
        .add(0.5),
    );
    const down = free.mul(free).mul(free).mul(bends.far).add(soft.mul(bends.sags)).mul(softer);
    return p.sub(vec3(0, down, 0));
  };
  const grown = exp(gone.div(-0.8)).oneMinus();
  /** The skin at `q` (a point of the outline), `v` cm from the cut; from 0 to -1 it closes over the end. */
  const place = (q, v) => {
    const s = max(v, 0);
    const turn = max(v.negate(), 0).mul(Math.PI / 2);
    const at = spot(q.xy);
    const near = exp(s.div(-lip.over)).mul(grown);
    const gathers = smoothstep(0.3, 0.8, hills(at.mul(0.1).add(gone.mul(0.04))));
    const pulled = smoothstep(0.52, 0.82, hills(at.mul(0.085).add(31)));
    const wanders = hills(at.mul(0.075).add(7)).sub(0.4).mul(cut.bays[0]);
    const small = hills(at.mul(0.3).add(17)).sub(0.5).mul(cut.bays[1]);
    const off = q.zw.sub(q.xy);
    const half = off.length().max(0.01);
    const uneven = hills(
      vec2(
        at.x.add(at.y).mul(0.42).add(off.x.add(off.y).mul(0.4)),
        v.mul(0.42).sub(gone.mul(0.22)),
      ),
    )
      .sub(0.5)
      .mul(TUNING.rough)
      .mul(exp(s.div(-9)));
    // Steel has corners. What was liquid is round.
    const thick = mix(half, float(TUNING.section.flange), near)
      .add(gathers.mul(lip.more).add(pulled.mul(1.6)).add(lip.thin).mul(near))
      .add(uneven.mul(grown));
    const yz = q.xy.add(off.div(half).mul(thick).mul(cos(turn)));
    const x = s
      .add(wanders.add(small).mul(exp(s.div(-cut.fades))))
      .sub(
        pulled
          .mul(lip.tongue)
          .mul(exp(s.div(-4)))
          .mul(softer),
      )
      .sub(thick.mul(sin(turn)));
    const runs = pulled.mul(lip.runs).mul(near).mul(softer);
    return bent(vec3(x, yz.x.sub(runs), yz.y));
  };

  const ring = outline();
  const { along, long, cap } = TUNING.mesh;
  const steps = Array.from({ length: cap }, (_, i) => -1 + i / cap);
  for (let s = 0; s < long; s += along[0] + (along[1] - along[0]) * Math.min(1, (s / 60) ** 1.5))
    steps.push(s);
  steps.push(long);
  const list = { position: [], here: [], before: [], after: [] };
  const index = [];
  for (const [i, v] of steps.entries())
    for (const [j, q] of ring.entries()) {
      list.position.push(v, 0, 0);
      list.here.push(...q);
      list.before.push(...ring[(j + ring.length - 2) % (ring.length - 1)]);
      list.after.push(...ring[(j + 1) % (ring.length - 1)]);
      if (i + 1 < steps.length && j + 1 < ring.length) {
        const a = i * ring.length + j;
        index.push(a, a + 1, a + ring.length, a + 1, a + ring.length + 1, a + ring.length);
      }
    }
  const shape = new THREE.BufferGeometry();
  for (const [name, l] of Object.entries(list))
    shape.setAttribute(name, new THREE.Float32BufferAttribute(l, name === 'position' ? 3 : 4));
  shape.setIndex(index);

  const { cools } = TUNING;
  const rest = max(gone.sub(cools.from), 0).mul(cools.slower);
  const S = vec3(...V(k.sun).normalize().toArray());
  const lamps = vec3(...TUNING.lamps);
  /** What light does on it at `p`, `s` cm from the cut. */
  const M = vec3(...V(TUNING.mirrors.way).normalize().toArray());
  const lit = ({ ink, rough, light }, n, see, p, s) => {
    const back = T.reflect(see.negate(), n);
    const hall = pow(dot(back, M).mul(0.5).add(0.5).clamp(0, 1), TUNING.mirrors.sharp)
      .mul(TUNING.mirrors.much)
      .mul(smoothstep(2, 24, s));
    const sun = k.u.sun.mul(k.rays.reaches(p.add(n.mul(2)).toVar(), n)).toVar();
    const shine = max(dot(n, normalize(S.add(see))), 0);
    const wide = rough.mul(rough).add(0.02);
    const glint = pow(shine, float(2).div(wide)).mul(float(0.25).div(wide)).min(6);
    const edge = pow(dot(n, see).clamp(0, 1).oneMinus(), 5);
    const f = ink.add(ink.oneMinus().mul(edge).mul(rough.oneMinus()));
    const above = n.y.mul(0.35).add(0.65);
    // The melt lights the steel that is next to it.
    const warm = vec3(...TUNING.glow)
      .mul(exp(s.max(0).div(-24)))
      .mul(exp(rest.mul(-0.9)));
    const day = ink.mul(max(dot(n, S), 0)).add(f.mul(glint).mul(max(dot(n, S), 0)));
    return day
      .mul(sun)
      .add(ink.mul(lamps.mul(above).mul(4).add(warm)))
      .add(f.mul(lamps.mul(2).add(vec3(1, 0.93, 0.82).mul(hall).mul(rough.oneMinus()))))
      .add(light.mul(TUNING.much));
  };
  const skin = (positionNode, normalNode, restNode, s) => {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    m.positionNode = toShip(positionNode);
    const [n1, at, far] = [varying(normalNode), varying(restNode), varying(s)];
    m.colorNode = Fn(() => {
      const p = T.positionWorld;
      const see = normalize(T.cameraPosition.sub(p)).toVar();
      const own = normalize(n1.add(1e-5)).toVar();
      const n = ax.mul(own.x).add(ay.mul(own.y)).add(az.mul(own.z)).toVar();
      n.assign(dot(n, see).lessThan(0).select(n.negate(), n));
      const uneven = hills(at.yz.mul(0.16).add(at.x.mul(0.1)))
        .mul(0.28)
        .add(0.86);
      const heat = kit.heatAt(max(far, 0), float(cools.work), rest).mul(uneven).clamp(0, 1.02);
      // Rolled steel: long fine grain, worn in places, darker toward the melt from the smoke.
      const { dark, light, wear } = TUNING.steel;
      const over = at.y.add(at.z).toVar();
      const grain = hills(vec2(at.x.mul(0.07), over.mul(1.3)))
        .mul(0.6)
        .add(hills(vec2(at.x.mul(0.16), over.mul(2.7).add(9))).mul(0.4));
      const worn = hills(vec2(at.x.mul(0.06), over.mul(0.11)))
        .mul(0.55)
        .add(hills(vec2(at.x.mul(0.23), over.mul(0.31))).mul(0.45));
      const steel = vec3(0.97, 0.985, 1)
        .mul(mix(float(dark), float(light), grain))
        .mul(mix(float(wear[0]), float(wear[1]), worn))
        .mul(mix(float(0.45), float(1), smoothstep(6, 34, far)));
      const metal = kit.metal({
        heat,
        place: at,
        normal: own,
        facing: dot(n, see).clamp(0, 1),
        creep: gone,
        steel,
        cracks: 0,
      });
      return lit(metal, n, see, p, far);
    })();
    m.fog = false;
    return m;
  };
  const [here, before, after] = ['here', 'before', 'after'].map((name) => attribute(name, 'vec4'));
  const v = T.positionGeometry.x;
  const e = v.lessThan(0).select(float(0.05), float(0.3));
  const alongIt = place(here, v.add(e)).sub(place(here, v.sub(e).max(-1)));
  const roundIt = place(after, v).sub(place(before, v));
  const beam = new THREE.Mesh(
    shape,
    skin(place(here, v), cross(alongIt, roundIt), vec3(v.max(0).add(v.min(0).mul(3)), here.zw), v),
  );

  // The bolts sit on the web and go with it.
  const { every, size, high } = TUNING.bolts;
  const head = new THREE.SphereGeometry(size, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  head.rotateX(Math.PI / 2);
  head.scale(1, 1, 0.55);
  const heads = { position: [], root: [], look: [], index: [] };
  for (let x = every * 0.8; x < long; x += every)
    for (const y of [-high, high])
      for (const side of [1, -1]) {
        const first = heads.position.length / 3;
        const [b, n] = [head.attributes.position, head.attributes.normal];
        for (let i = 0; i < b.count; i++) {
          heads.position.push(b.getX(i), b.getY(i), b.getZ(i) * side);
          heads.look.push(n.getX(i), n.getY(i), n.getZ(i) * side);
          heads.root.push(x, y, side * TUNING.section.web);
        }
        for (const i of head.index.array) heads.index.push(first + i);
      }
  const boltShape = new THREE.BufferGeometry();
  for (const name of ['position', 'root', 'look'])
    boltShape.setAttribute(name, new THREE.Float32BufferAttribute(heads[name], 3));
  boltShape.setIndex(heads.index);
  const root = attribute('root', 'vec3');
  const bolt = T.positionGeometry.add(root);
  const bolts = new THREE.Mesh(
    boltShape,
    skin(bent(root).add(T.positionGeometry), attribute('look', 'vec3'), bolt, bolt.x),
  );

  // Threads that are drawn out of the lip, tear and end as beads that drift away: nothing falls here.
  const { wide, high: top, flange } = TUNING.section;
  const row = (a, b, no) => ({
    at: Array.from({ length: 9 }, (_, i) =>
      shipAt([-1, ...a.map((q, j) => q + ((b[j] - q) * i) / 8)]),
    ),
    out: Array.from({ length: 9 }, () =>
      X.clone()
        .negate()
        .addScaledVector(Y, -0.35 + no * 0.1)
        .normalize()
        .toArray(),
    ),
    thick: flange * 2,
  });
  const middle = top - flange;
  const lines = [
    row([middle, -wide], [middle, wide], 1),
    row([-middle, -wide], [-middle, wide], 0),
    row([middle, 0], [-middle, 0], 0),
  ];
  const near = kit.near({
    lines,
    since: () => gone.sub(TUNING.beads.from),
    heat: () => kit.heatAt(float(0), float(cools.work), rest).sub(TUNING.beads.cooler),
    weight: 0,
    size: TUNING.beads.size,
    drips: TUNING.beads.many,
    stops: 9,
    moves: (p) => toShip(bent(toOwn(p))),
    dress: (m, n, see) => lit(m, n, see, T.positionWorld, float(0)),
  });
  const group = new THREE.Group();
  for (const m of [beam, bolts, near.children[1]]) {
    m.frustumCulled = false;
    group.add(m);
  }
  group.userData.points = [list.position.length / 3, heads.position.length / 3];
  return { group, gone };
}
