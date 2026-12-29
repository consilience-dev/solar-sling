import { lips } from './lips.js';
import { molten } from './molten.js';

/**
 * Metal that the laser melted, along every rim that lips.js finds: surface tension pulls it into a thick, lumpy lip, a dark
 * crust closes over it as it cools and cracks, and drops that came loose drift away, because nothing falls here.
 * Everything is worked out from the seconds since the cut.
 */
const TUNING = {
  /** The camera it is built for (cm); points along a rim are as far apart as this share of their distance from it, within limits (cm). */
  ...{ eye: [-980, 250, 1090], share: 0.004, step: [1, 4.5] },
  /** Rims shorter than this stay thin (cm), and over this much both ends of a lip taper, down to this share. */
  ...{ least: 9, taper: 9, ends: 0.5, around: 16 },
  /**
   * The lip (cm): how thick it is everywhere, how much more in its lumps, how long the lumps are, how high the small ones on them are, how fast it gathers (s), and
   * how much larger all of it is at the camera, which ends this far away from it (cm).
   */
  lip: { thin: 2.4, lumps: 1.7, every: 19, small: 2, gathers: 0.9, close: 1.55, until: 700 },
  /** Only some stretches of a rim are molten: one in every so many cm, from this share on. The rest is red, thin and soon dark. */
  some: { every: 85, from: 0.42, to: 0.68, rest: 0.4, cold: 0.62 },
  /** Tongues that hang out of it: how far (cm), one in every so many (cm), how round their ends are, and how much they go down. */
  tongue: { far: 6, every: 23, from: 0.5, to: 0.86, thick: 2.2, down: 0.45 },
  /** The plate behind it, under the crust: how far (cm), and over how many cm the heat fades there. */
  crust: { wide: 13, fades: 6.5 },
  /** Drops: how many, how large (cm), which share of them comes off the rims at the camera, how fast they leave (cm/s) and when (s after the cut). */
  drops: { count: 150, size: [0.5, 3], close: 0.35, speed: [9, 62], born: [0.2, 4.2] },
  /** How hot against `heat`: thin places and thick ones. How large the cracks are drawn, and how bright it all is. */
  ...{ hot: { thin: 0.9, thick: 1.06 }, scale: 0.8, much: 0.72 },
};

const chance = (i, k) => {
  const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const between = ([a, b], k) => a + (b - a) * k;

/** `sides` are the geometries of the torn hall, `k` is what look.js gives. Returns { group, gone }: `gone` are the seconds since the cut. */
export function melt({ THREE, T }, k, sides, drop = null) {
  const { Fn, vec3, float, uniform, attribute } = T;
  const { mix, smoothstep, max, dot, normalize, exp, pow, sin, cos, floor, fract, cross } = T;
  const gone = uniform(0);
  const { u, rays } = k;
  const kit = molten({ THREE, T });
  const S = vec3(...new THREE.Vector3(...k.sun).normalize().toArray());
  const V = (p) => new THREE.Vector3(...p);
  const eye = V(TUNING.eye);

  // Each rim in even steps, as rings of points. A ring is one place, and the shader moves its points out.
  const at = [];
  const outs = [];
  const across = [];
  const own = [];
  const large = [];
  const index = [];
  const roots = [];
  const { around, least, taper } = TUNING;
  let seed = 0;
  for (const line of sides.flatMap(lips)) {
    if (drop?.(...line.at[0])) continue;
    seed++;
    const curve = line.at.map(V);
    const near = Math.min(...curve.map((p) => p.distanceTo(eye)));
    const big = Math.max(1, TUNING.lip.close - ((TUNING.lip.close - 1) * near) / TUNING.lip.until);
    const step = Math.min(TUNING.step[1], Math.max(TUNING.step[0], near * TUNING.share));
    const n = Math.max(3, Math.ceil(line.long / step));
    let [j, from] = [0, 0];
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * line.long;
      let piece = curve[j + 1].distanceTo(curve[j]);
      while (s > from + piece && j + 2 < curve.length) {
        from += piece;
        j++;
        piece = curve[j + 1].distanceTo(curve[j]);
      }
      const part = Math.min(1, (s - from) / (piece || 1));
      const p = curve[j].clone().lerp(curve[j + 1], part);
      const way = curve[j + 1].clone().sub(curve[j]).normalize();
      const o = V(line.out[j]).lerp(V(line.out[j + 1]), part);
      o.addScaledVector(way, -o.dot(way)).normalize();
      const a = way.clone().cross(o);
      // Its ends are closed, and thinner than the rest: often the next plate's lip goes on from there.
      const ramp = Math.min(1, Math.min(s, line.long - s) / taper) * Math.min(1, line.long / least);
      const end = i === 0 || i === n ? 0 : TUNING.ends + (1 - TUNING.ends) * ramp;
      if (i % 3 === 1) roots.push({ p, o, near });
      const first = at.length / 3;
      for (let q = 0; q <= around; q++) {
        at.push(p.x, p.y, p.z);
        outs.push(o.x, o.y, o.z);
        across.push(a.x, a.y, a.z);
        own.push(s + seed * 97, (q / around) * Math.PI * 2, end, line.thick);
        large.push(big);
        if (i < n && q < around) {
          const [b, c] = [first + q, first + q + around + 1];
          index.push(b, b + 1, c, c, b + 1, c + 1);
        }
      }
    }
  }
  const lipShape = new THREE.BufferGeometry();
  const put = (g, name, list, size) =>
    g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), size));
  put(lipShape, 'position', at, 3);
  put(lipShape, 'away', outs, 3);
  put(lipShape, 'across', across, 3);
  put(lipShape, 'own', own, 4);
  put(lipShape, 'large', large, 1);
  lipShape.setIndex(index);

  // Without a sine, which every graphics chip rounds in its own way.
  const rough = (x) => {
    const q = fract(x.mul(0.3183099).add(0.1)).mul(17);
    return fract(q.mul(q.add(3.7)).mul(q.mul(0.61).add(1.3)));
  };
  /** Smooth hills along a line, 0 to 1, one for each whole number. */
  const hills = (x) => {
    const i = floor(x);
    const f = fract(x);
    return mix(rough(i), rough(i.add(1)), f.mul(f).mul(f.mul(-2).add(3)));
  };
  /** How hot metal is, 0 to 1, where it is `thick` (0 to 1) thick. */
  const warm = (thick) =>
    u.heat.mul(mix(float(TUNING.hot.thin), float(TUNING.hot.thick), thick)).clamp(0, 1);

  /** The colour of the skin at `p`, which looks to `n`, at a heat of 0 to 1. `rest` is the same place before it moved. */
  const skin = Fn(([p, n0, t0, rest]) => {
    // What is passed on runs past its limits at the edge of a thin triangle, and white heat to its eleventh power is a flare.
    const t = t0.clamp(0, 1).toVar();
    const v = normalize(T.cameraPosition.sub(p)).toVar();
    // Where a lip ends in a point it looks nowhere: then it looks at us.
    const n = normalize(n0.add(v.mul(1e-3))).toVar();
    const facing = dot(n, v).clamp(0, 1).toVar();
    const { ink, light } = kit.metal({
      heat: t,
      place: rest,
      normal: n,
      facing,
      scale: TUNING.scale,
      cracks: 0,
    });
    // What the sun and the lamps show of the crust itself.
    const sun = u.sun.mul(max(dot(n, S), 0)).mul(rays.reaches(p.add(S.mul(2)).toVar(), n));
    return ink.mul(sun.add(0.12)).add(light.mul(TUNING.much));
  });

  const { lip, tongue, crust, some } = TUNING;
  const grown = exp(gone.div(-lip.gathers)).oneMinus();
  const frame = {
    at: T.positionGeometry,
    out: attribute('away', 'vec3'),
    across: attribute('across', 'vec3'),
    own: attribute('own', 'vec4'),
  };
  /** How thick the lip is at `s` along it (0 to 1), and how far a tongue hangs out there (0 to 1). */
  const lumps = (s) => pow(hills(s.div(lip.every)), 1.1);
  /** Whether the rim is molten at `s` along it, 0 to 1. */
  const melts = (s) => smoothstep(some.from, some.to, hills(s.div(some.every).add(70)));
  const tongues = (s) => smoothstep(tongue.from, tongue.to, hills(s.div(tongue.every).add(40)));
  const place = (ds, da) => {
    const s = frame.own.x.add(ds);
    const a = frame.own.y.add(da);
    const end = frame.own.z
      .mul(grown)
      .mul(attribute('large', 'float'))
      .mul(mix(float(some.rest), float(1), melts(s)));
    const creep = gone.mul(0.18);
    const small = hills(
      s
        .div(5)
        .add(sin(a.add(creep)).mul(1.1))
        .add(creep),
    ).sub(0.5);
    const t = tongues(s);
    const [c, across] = [cos(a), sin(a)];
    const front = c.max(0);
    const behind = c.negate().max(0);
    const r = end.mul(
      lumps(s).mul(lip.lumps).add(lip.thin).add(t.mul(tongue.thick)).add(small.mul(lip.small)),
    );
    const far = end.mul(t).mul(tongue.far).mul(front.pow(0.7));
    // Behind the lip only a crust lies on the plate, as thick as a finger nail.
    const flat = mix(
      r.add(frame.own.w.mul(0.5)),
      frame.own.w.mul(0.62).add(0.35),
      smoothstep(0, 0.55, behind),
    );
    const back = behind
      .mul(crust.wide)
      .mul(hills(s.div(7).add(9)).mul(0.7).add(0.5))
      .mul(frame.own.z);
    return frame.at
      .add(cross(frame.out, frame.across).mul(ds))
      .add(frame.out.mul(front.mul(r).add(far).sub(back)))
      .add(frame.across.mul(across.mul(flat)))
      .sub(vec3(0, far.mul(tongue.down), 0));
  };
  const skinOf = (positionNode, n, thick, cools, rest) => {
    const m = new THREE.MeshBasicNodeMaterial();
    m.positionNode = positionNode;
    m.colorNode = skin(
      T.positionWorld,
      T.varying(n),
      warm(T.varying(thick)).mul(T.varying(cools)),
      T.varying(rest),
    );
    m.fog = false;
    return m;
  };
  const alongIt = place(float(0.8), float(0)).sub(place(float(-0.8), float(0)));
  const roundIt = place(float(0), float(0.25)).sub(place(float(0), float(-0.25)));
  const lipMesh = new THREE.Mesh(
    lipShape,
    skinOf(
      place(float(0), float(0)),
      cross(roundIt, alongIt),
      lumps(frame.own.x).mul(0.6).add(tongues(frame.own.x).mul(0.6)).clamp(0, 1).mul(frame.own.z),
      mix(float(some.cold), float(1), melts(frame.own.x)).mul(
        exp(
          cos(frame.own.y)
            .negate()
            .max(0)
            .mul(crust.wide / -crust.fades),
        ),
      ),
      place(float(0), float(0)),
    ),
  );

  // The drops. Each comes off a rim that is not too far to be seen.
  const ball = new THREE.IcosahedronGeometry(1, 3);
  const { count, size, speed, born } = TUNING.drops;
  const list = { position: [], out: [], own: [], root: [] };
  const seenRoots = roots.filter((r) => r.near < 2600).sort((a, b) => a.near - b.near);
  const nearRoots =
    seenRoots.filter((r) => r.near < TUNING.lip.until * 1.5).length || seenRoots.length;
  for (let i = 0; i < count && seenRoots.length; i++) {
    // Many of them come off the rims at the camera, which are the first in this list.
    const few = chance(i, 5) < TUNING.drops.close ? nearRoots : seenRoots.length;
    const { p, o } = seenRoots[Math.floor(chance(i, 1) * few)];
    const way = o
      .clone()
      .add(V([0, 1, 2].map((q) => (chance(i, q + 2) - 0.5) * 0.9)))
      .normalize();
    way.multiplyScalar(between(speed, chance(i, 6) ** 2));
    const big = between(size, chance(i, 7) ** 2.4);
    const b = ball.attributes.position;
    for (let q = 0; q < b.count; q++) {
      list.position.push(b.getX(q), b.getY(q), b.getZ(q));
      list.out.push(way.x, way.y, way.z);
      list.root.push(p.x, p.y, p.z);
      list.own.push(big, between(born, chance(i, 8)), chance(i, 9) * 6.28, 0);
    }
  }
  const dropShape = new THREE.BufferGeometry();
  put(dropShape, 'position', list.position, 3);
  put(dropShape, 'away', list.out, 3);
  put(dropShape, 'root', list.root, 3);
  put(dropShape, 'own', list.own, 4);
  const root = attribute('root', 'vec3');
  const age = gone.sub(frame.own.y);
  const flies = age.max(0);
  const axis = normalize(frame.out);
  // It is drawn long as it comes loose, and then trembles until it is round.
  const long = exp(flies.mul(-1.3))
    .mul(cos(flies.mul(11).div(frame.own.x.sqrt()).add(frame.own.z)))
    .mul(0.55)
    .add(1);
  const stretched = (p) => {
    const l = dot(p, axis);
    return p
      .sub(axis.mul(l))
      .div(long.sqrt())
      .add(axis.mul(l.mul(long)));
  };
  const b = frame.at;
  const uneven = sin(b.x.mul(2.3).add(frame.own.z))
    .mul(sin(b.y.mul(2.9).add(frame.own.z.mul(2))))
    .mul(0.16)
    .add(1);
  const body = stretched(b.mul(uneven))
    .mul(frame.own.x)
    .mul(smoothstep(-0.25, 0.05, age));
  const dropMesh = new THREE.Mesh(
    dropShape,
    skinOf(
      root.add(frame.out.mul(flies)).add(body),
      normalize(b.sub(axis.mul(dot(b, axis)).mul(long.sub(1).mul(0.6)))),
      frame.own.x.div(size[1]).sub(flies.mul(0.22)).clamp(-0.8, 0.6),
      float(1),
      root.add(body),
    ),
  );
  const group = new THREE.Group();
  for (const m of [lipMesh, dropMesh]) {
    m.frustumCulled = false;
    group.add(m);
  }
  group.userData.points = [at.length / 3, list.position.length / 3];
  return { group, gone };
}
