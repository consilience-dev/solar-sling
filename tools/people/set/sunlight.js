/**
 * Where the sun reaches into the open hall. The wreck doesn't move, so what the sun sees of it is drawn once, into two
 * pictures of distances: a sharp one around the two doors and a coarse one for the rest. Every dot of the film then asks
 * them whether something stands between it and the sun. The edge of a shadow is sharp near what throws it and soft far
 * from it.
 */
const TUNING = {
  dots: 4096,
  /** What each picture covers, seen from the sun: half its width (cm), and the place in its middle. */
  covers: [
    { half: 1150, at: [0, 260, 200] },
    { half: 5200, at: [-500, 0, 400] },
  ],
  /** Half the depth that is looked at (cm). */
  deep: 9000,
  /** How far a dot is moved off its surface before it asks (cm), as a share of a dot of the picture and at least. */
  off: [1.6, 0.6],
  /** The sun's width as an angle, and the least softness of an edge (cm). */
  sun: 0.02,
  soft: 0.9,
  /** How far around the dot the search for what throws the shadow goes (cm), and how many places are asked. */
  search: 14,
  taps: 14,
};

/** `towards` points to the sun. Returns { cast, draw, reaches }. */
export function sunlight({ THREE, T }, towards) {
  const { Fn, vec2, vec3, float, dot, select } = T;
  const S = new THREE.Vector3(...towards).normalize();
  const right = new THREE.Vector3(0, 1, 0).cross(S).normalize();
  const up = S.clone().cross(right);
  const things = new THREE.Scene();
  const far = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  const s = vec3(...S.toArray());
  // Distances count towards the sun, so the nearest to it is the largest.
  far.colorNode = vec3(dot(T.positionWorld, s), 0, 0);
  far.fog = false;
  far.toneMapped = false;
  const maps = TUNING.covers.map(({ half, at }) => {
    const target = new THREE.RenderTarget(TUNING.dots, TUNING.dots, {
      type: THREE.FloatType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
    const middle = new THREE.Vector3(...at);
    const camera = new THREE.OrthographicCamera(-half, half, half, -half, 1, TUNING.deep * 2);
    camera.position.copy(middle).addScaledVector(S, TUNING.deep);
    camera.up.copy(up);
    camera.lookAt(middle);
    camera.updateMatrixWorld();
    return { target, half, middle, camera, map: T.texture(target.texture) };
  });

  /** Adds a shape that throws shadows. */
  const cast = (g) => {
    const m = new THREE.Mesh(g, far);
    m.frustumCulled = false;
    things.add(m);
  };
  let drawn = false;
  function draw(renderer) {
    if (drawn) return;
    drawn = true;
    const [old, colour, alpha] = [
      renderer.getRenderTarget(),
      renderer.getClearColor(new THREE.Color()),
      renderer.getClearAlpha(),
    ];
    renderer.setClearColor(new THREE.Color(0, 0, 0), 1);
    for (const { target, camera } of maps) {
      renderer.setRenderTarget(target);
      renderer.render(things, camera);
    }
    renderer.setRenderTarget(old);
    renderer.setClearColor(colour, alpha);
  }

  const { taps } = TUNING;
  const disc = Array.from({ length: taps }, (_, i) => {
    const [r, a] = [Math.sqrt((i + 0.5) / taps), i * 2.39996];
    return [r * Math.cos(a), r * Math.sin(a)];
  });
  /** The share of the sun that reaches place `p` of a surface that looks along `n`: 0 to 1. */
  const reaches = Fn(([p, n]) => {
    const [a, b] = maps;
    const seen = (m, q) => {
      const o = q.sub(vec3(...m.middle.toArray()));
      return vec2(dot(o, vec3(...right.toArray())), dot(o, vec3(...up.toArray())));
    };
    const close = seen(a, p).toVar();
    const sharp = T.max(T.abs(close.x), T.abs(close.y))
      .lessThan(a.half - TUNING.search * 2)
      .toVar();
    const dotSize = select(
      sharp,
      float((2 * a.half) / TUNING.dots),
      float((2 * b.half) / TUNING.dots),
    ).toVar();
    const q = p.add(n.mul(dotSize.mul(TUNING.off[0]).add(TUNING.off[1]))).toVar();
    const [qa, qb] = [seen(a, q).toVar(), seen(b, q).toVar()];
    const d = dot(q, s).toVar();
    // Drawing into a picture turns it upside down in one of the two engines; three's texture() of a target sees to that.
    const place = (m, w) => vec2(w.x.div(2 * m.half).add(0.5), w.y.div(-2 * m.half).add(0.5));
    // Only the picture that counts is asked.
    const ask = (off) => {
      const v = float(0).toVar();
      T.If(sharp, () => {
        v.assign(a.map.sample(place(a, qa.add(off))).level(0).r);
      }).Else(() => {
        v.assign(b.map.sample(place(b, qb.add(off))).level(0).r);
      });
      return v;
    };
    // Each dot of the film turns the pattern another way, or the edges would show steps.
    const turn = T.fract(
      T.fract(dot(T.screenCoordinate.xy.floor(), vec2(0.06711056, 0.00583715))).mul(52.9829189),
    )
      .mul(6.28318)
      .toVar();
    const [c, e] = [T.cos(turn).toVar(), T.sin(turn).toVar()];
    const spin = ([x, y]) => vec2(c.mul(x).sub(e.mul(y)), e.mul(x).add(c.mul(y)));
    const [sum, many] = [float(0).toVar(), float(0).toVar()];
    for (let i = 0; i < taps; i += 2) {
      const h = ask(spin(disc[i]).mul(TUNING.search)).sub(d).toVar();
      const hit = h.greaterThan(1).select(1, 0).toVar();
      sum.addAssign(h.mul(hit));
      many.addAssign(hit);
    }
    // In the open, or deep in a shadow, the search has said it all. Only an edge asks the rest.
    const middle = ask(vec2(0, 0)).sub(d).greaterThan(1).select(1, 0);
    const all = many.add(middle).toVar();
    const free = float(taps).toVar();
    T.If(all.greaterThan(taps / 2 + 0.5), () => {
      free.assign(0);
    }).ElseIf(all.greaterThan(0.5), () => {
      free.assign(0);
      const away = sum.div(many.max(1)).toVar();
      const wide = away
        .mul(TUNING.sun / 2)
        .clamp(TUNING.soft, TUNING.search)
        .max(dotSize)
        .toVar();
      for (const w of disc)
        free.addAssign(ask(spin(w).mul(wide)).sub(d).lessThan(wide.mul(0.6).add(0.4)).select(1, 0));
    });
    return free.div(taps);
  });
  /** Whether the sun reaches place `p` in the open, 0 or 1: one look into one of the pictures, for the dust of haze.js. */
  const open = (p) => {
    const [a, b] = maps;
    const seen = (m) => {
      const o = p.sub(vec3(...m.middle.toArray()));
      return vec2(dot(o, vec3(...right.toArray())), dot(o, vec3(...up.toArray()))).toVar();
    };
    const [qa, qb] = [seen(a), seen(b)];
    const place = (m, w) => vec2(w.x.div(2 * m.half).add(0.5), w.y.div(-2 * m.half).add(0.5));
    const v = float(0).toVar();
    T.If(T.max(T.abs(qa.x), T.abs(qa.y)).lessThan(a.half), () => {
      v.assign(a.map.sample(place(a, qa)).level(0).r);
    }).Else(() => {
      v.assign(b.map.sample(place(b, qb)).level(0).r);
    });
    return v.sub(dot(p, s)).greaterThan(1).select(0, 1);
  };
  return { cast, draw, reaches, open };
}
