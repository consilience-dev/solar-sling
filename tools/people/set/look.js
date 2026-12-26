/** What the set is painted with: light traced beforehand, mirrored lamps, frost, stars and the planet. */
export const TUNING = {
  door: 47,
  bay: 240,
  /** Towards the sun, as in bake.py. */
  sun: [-0.62, 0.64, 0.46],
  /** The planet: its middle and size (cm), as seen from the open hall. */
  planet: { at: [-23000, -11500, 5200], size: 13800 },
  /** How bright melted metal is at its hottest. */
  melted: 7,
  far: 40000,
  haze: 3000,
  mirrors: 5,
};

export function look({ THREE, T }) {
  const {
    Fn,
    vec2,
    vec3,
    vec4,
    float,
    uniform,
    attribute,
    texture,
    positionWorld,
    positionLocal,
    cameraPosition,
  } = T;
  const {
    mix,
    smoothstep,
    max,
    min,
    abs,
    dot,
    normalize,
    reflect,
    exp,
    pow,
    sin,
    cos,
    floor,
    fract,
    length,
  } = T;
  const D = TUNING.door;
  const colour = () => uniform(new THREE.Color(0, 0, 0));
  const spot = () => uniform(new THREE.Vector3(0, -9999, 0));
  /** Everything that changes from moment to moment. */
  const u = {
    ...{ strip: colour(), lamp: colour(), beacon: colour() },
    ...{ sign: colour(), glass: colour(), open: colour() },
    ...{ roomLamp: colour(), sun: colour(), red: colour(), her: colour() },
    ...{ haze: colour(), burst: colour(), burstAt: spot(), him: spot() },
    ...{
      spin: uniform(0),
      frost: uniform(0),
      breath: uniform(0),
      scorch: uniform(0),
      heat: uniform(0),
      time: uniform(0),
    },
  };
  const S = vec3(...new THREE.Vector3(...TUNING.sun).normalize().toArray());

  // One small tile of noise for wear, frost and clouds: r is soft, g is fine, b is scratches.
  const size = 256;
  const tile = new Uint8Array(size * size * 4);
  {
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const layer = (cells) => {
      const v = Float32Array.from({ length: cells * cells }, rnd);
      return (x, y) => {
        const [fx, fy] = [(x / size) * cells, (y / size) * cells];
        const [i, j] = [Math.floor(fx), Math.floor(fy)];
        const e = (q) => q * q * (3 - 2 * q);
        const [a, b] = [e(fx - i), e(fy - j)];
        const at = (p, q) => v[(q % cells) * cells + (p % cells)];
        return (
          (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) +
          (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
        );
      };
    };
    const soft = [4, 8, 16, 32].map(layer);
    const fine = [32, 64, 128].map(layer);
    const marks = new Float32Array(size * size);
    for (let k = 0; k < 90; k++) {
      let [x, y] = [rnd() * size, rnd() * size];
      const way = rnd() * Math.PI;
      const long = 10 + rnd() * 50;
      for (let q = 0; q < long; q++) {
        x += Math.cos(way);
        y += Math.sin(way);
        marks[((Math.floor(y) + size) % size) * size + ((Math.floor(x) + size) % size)] =
          0.4 + 0.6 * rnd();
      }
    }
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        const s = soft.reduce((a, f, k) => a + f(x, y) * 0.5 ** (k + 1), 0) / 0.9375;
        const f = fine.reduce((a, g, k) => a + g(x, y) * 0.5 ** (k + 1), 0) / 0.875;
        tile.set([s * 255, f * 255, marks[i] * 255, 255], i * 4);
      }
  }
  const noise = new THREE.DataTexture(tile, size, size);
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  noise.minFilter = THREE.LinearMipmapLinearFilter;
  noise.magFilter = THREE.LinearFilter;
  noise.generateMipmaps = true;
  noise.anisotropy = 4;
  noise.needsUpdate = true;
  /** The noise on whichever plane a face looks at, once every `every` centimetres. */
  const wear = (p, n, every) => {
    const a = abs(n);
    const q = T.select(a.y.greaterThan(0.6), p.xz, T.select(a.z.greaterThan(0.6), p.xy, p.zy));
    return texture(noise, q.div(every));
  };

  /** How bright a soft-edged box on a wall looks: `w` is how far it is blurred. */
  const box = (q, lo, hi, w) => {
    const e = (x, a, b) => smoothstep(a.sub(w), a.add(w), x).mul(smoothstep(b.add(w), b.sub(w), x));
    return e(q.x, float(lo[0]), float(hi[0])).mul(e(q.y, float(lo[1]), float(hi[1])));
  };
  const segment = (q, a, b) => {
    const pa = q.sub(a);
    const ba = b.sub(a);
    return length(pa.sub(ba.mul(dot(pa, ba).div(dot(ba, ba)).clamp(0, 1))));
  };
  /** The hallway's lamps as a surface at `p` mirrors them towards `r`. */
  const mirrored = Fn(([p, r, rough]) => {
    const sum = vec3(0).toVar();
    const way = T.select(r.z.greaterThan(0), float(1), float(-1)).toVar();
    const rz = max(abs(r.z), 0.012).mul(way).toVar();
    const cell = p.z.sub(D).div(TUNING.bay).toVar();
    const spread = rough.mul(rough).mul(1.5).add(0.01).toVar();
    for (let i = 0; i < TUNING.mirrors; i++) {
      const k = T.select(way.greaterThan(0), floor(cell).add(1 + i), T.ceil(cell).sub(1 + i));
      const t = k.mul(TUNING.bay).add(D).sub(p.z).div(rz).toVar();
      const q = p.xy.add(r.xy.mul(t)).toVar();
      const s = vec2(abs(q.x), q.y);
      const d = min(
        segment(s, vec2(262, 166), vec2(182, 388)),
        segment(s, vec2(32, 388), vec2(178, 388)),
      );
      const w = t.mul(spread).add(2).toVar();
      // No frame stands in the door's own wall.
      const there = k.lessThan(-0.5).select(1, 0);
      const line = float(3)
        .div(w)
        .mul(exp(d.mul(d).div(w.mul(w)).negate()));
      sum.addAssign(u.strip.mul(line).mul(there));
    }
    // The wall with the door: the displays, the window, or the open doorway.
    const t = float(D).sub(p.z).div(rz);
    const q = p.xy.add(r.xy.mul(t));
    const w = max(t, 0).mul(spread).add(1);
    const on = r.z.greaterThan(0).select(1, 0);
    sum.addAssign(
      u.sign
        .mul(0.5)
        .mul(box(vec2(abs(q.x), q.y), [219, 118], [252, 184], w))
        .mul(on),
    );
    sum.addAssign(
      u.glass
        .mul(0.35)
        .mul(box(q, [-92, 100], [92, 210], w))
        .mul(on),
    );
    sum.addAssign(u.open.mul(box(q, [-190, 0], [190, 300], w)).mul(on));
    return sum;
  });

  /** Paint and the four groups of light of a baked piece. */
  const baked = (most) => {
    const n = attribute('facing', 'vec4');
    const paint = attribute('paint', 'vec4');
    const g = attribute('glow', 'vec4');
    return {
      facing: T.varying(n.xyz),
      metal: T.varying(n.w),
      ink: T.varying(paint.rgb.mul(paint.rgb)),
      rough: T.varying(paint.w),
      light: T.varying(g.mul(g).mul(most)),
    };
  };
  const plain = (node, more = {}) => {
    const m = new THREE.MeshBasicNodeMaterial({ ...more });
    m.colorNode = node;
    m.fog = false;
    return m;
  };
  const burst = (p, n) => {
    const to = u.burstAt.sub(p);
    const d2 = dot(to, to).add(900);
    return u.burst
      .mul(dot(n, to.div(d2.sqrt())).max(0).mul(0.85).add(0.15))
      .mul(float(40000).div(d2));
  };
  const hazed = (c) => {
    const far = length(positionWorld.sub(cameraPosition));
    return mix(c, u.haze, exp(far.div(-TUNING.haze)).oneMinus());
  };

  /** Everything on his side. `deck` mirrors more and carries his shadow; `end` is what is lit by the displays. */
  const hall = (most, { deck = false, end = false } = {}) =>
    plain(
      Fn(() => {
        const b = baked(most);
        const n = normalize(b.facing).toVar();
        const p = positionWorld.toVar();
        const l = b.light.toVar();
        const third = end ? u.sign.mul(l.z) : u.beacon.mul(l.z).mul(sweep(p));
        const fourth = end ? u.glass.add(u.open.mul(2)).mul(l.w) : u.strip.mul(l.w).mul(0.6);
        const light = u.strip
          .mul(l.x)
          .add(u.lamp.mul(l.y))
          .add(third)
          .add(fourth)
          .add(burst(p, n))
          .toVar();
        const grain = wear(p, n, 170);
        const small = wear(p, n, 41);
        const rough = b.rough
          .mul(grain.r.mul(0.55).add(0.72))
          .add(small.b.mul(0.1))
          .mul(deck ? 0.62 : 1)
          .toVar();
        const ink = b.ink.mul(grain.r.mul(0.3).add(0.85)).mul(small.g.mul(0.16).add(0.92)).toVar();
        const v = normalize(cameraPosition.sub(p)).toVar();
        const r = reflect(v.negate(), n).toVar();
        const f0 = mix(vec3(deck ? 0.13 : 0.045), ink, b.metal).toVar();
        const edge = pow(dot(n, v).clamp(0, 1).oneMinus(), 5);
        const f = f0.add(vec3(1).sub(f0).mul(edge).mul(rough.oneMinus())).toVar();
        const shine = mirrored(p, r, rough).toVar();
        // What is rough mirrors the light that is about.
        shine.addAssign(light.mul(deck ? 0.25 : 0.55));
        // Light comes into a corner less, and so does its mirror image.
        const lit = dot(l, vec4(1)).mul(6).clamp(0, 1);
        const dim = float(1).toVar();
        if (deck) {
          const near = p.xz.sub(u.him.xz);
          const foot = exp(dot(near, near).div(-900));
          light.mulAssign(foot.mul(0.72).oneMinus());
          // He stands in the way of what the floor mirrors.
          const flat = max(dot(r.xz, r.xz), 1e-4);
          const t = dot(near, r.xz).negate().div(flat).max(0);
          const off = length(near.add(r.xz.mul(t)));
          const up = t.mul(r.y);
          dim.assign(
            smoothstep(34, 14, off)
              .mul(smoothstep(200, 165, up))
              .mul(0.85)
              .oneMinus(),
          );
        }
        const c = ink
          .mul(light)
          .mul(b.metal.mul(0.7).oneMinus())
          .add(shine.mul(f).mul(lit).mul(dim));
        return hazed(c);
      })(),
    );
  /** The turning lamps throw two beams round. */
  const sweep = (p) => {
    const every = TUNING.bay * 3;
    const local = fract(
      p.z
        .add(TUNING.bay * 1.5 - D + TUNING.bay)
        .div(every)
        .add(0.5),
    )
      .sub(0.5)
      .mul(every);
    const way = vec2(p.x, local);
    const c = dot(way.div(length(way).add(8)), vec2(cos(u.spin), sin(u.spin)));
    return pow(abs(c), 6).mul(1.9).add(0.22);
  };

  /** Sunlight is warm; what has only been thrown back, or comes from the sky, is blue. */
  const day = (l) =>
    u.sun
      .mul(l)
      .mul(mix(vec3(1.25, 1.7, 2.6), vec3(1.05, 0.98, 0.88), smoothstep(0.02, 1.1, l).sqrt()));
  /** The colour of metal by its heat, 0 to 1: dull red, orange, nearly white. */
  const glowing = (h) =>
    vec3(1, 0.13, 0.015)
      .mul(smoothstep(0.02, 0.45, h))
      .add(vec3(0.5, 0.42, 0.06).mul(smoothstep(0.3, 0.8, h)))
      .add(vec3(0.3, 0.5, 0.45).mul(smoothstep(0.65, 1, h)))
      .mul(h.mul(h));
  /** Plates, scratches and dents on whatever is large and flat. Returns how dark the joints are, and the plate's shade. */
  const plates = (p, n) => {
    const a = abs(n);
    const q = T.select(a.y.greaterThan(0.6), p.xz, T.select(a.z.greaterThan(0.6), p.xy, p.zy));
    const row = floor(q.y.div(107));
    const g = vec2(q.x.div(143).add(row.mul(0.37)), q.y.div(107)).toVar();
    const e = min(fract(g), fract(g).oneMinus()).mul(vec2(143, 107));
    const shade = texture(noise, floor(g).mul(vec2(0.171, 0.137))).g;
    const away = length(positionWorld.sub(cameraPosition));
    // Far off, a joint is thinner than a dot of the picture.
    const line = mix(smoothstep(0.25, 0.9, min(e.x, e.y)), float(1), smoothstep(900, 3000, away));
    return { line, shade };
  };
  /** The hall that was sliced open, and what is behind her window. Its light: melted metal, sun, red, lamps. */
  const room = (most, { was = false, home = false } = {}) =>
    plain(
      Fn(() => {
        const b = baked(most);
        const p = positionWorld.toVar();
        const l = b.light.toVar();
        const small = wear(p, b.facing, 47).toVar();
        const grain = wear(p, b.facing, 233).toVar();
        const n = normalize(
          b.facing.add(vec3(small.g, small.r, grain.g).sub(0.5).mul(0.22)),
        ).toVar();
        const { line, shade } = plates(p, b.facing);
        // Before the laser the whole hall was bright.
        const light = (
          was
            ? u.roomLamp.mul(l.x)
            : u.roomLamp
                .mul(l.y.mul(0.9).add(l.w.mul(0.8)).add(0.25))
                .add(glowing(u.heat).mul(l.x).mul(1.6))
                .add(day(l.y))
                .add(u.red.mul(l.z))
                .add(u.her.mul(l.w).mul(home ? 2.4 : 1))
        )
          .add(burst(p, n))
          .toVar();
        const rough = b.rough.mul(grain.r.mul(0.7).add(0.62)).add(small.b.mul(0.12)).toVar();
        // Soot in tongues, more of it the nearer to the cut.
        const out = min(abs(p.z.sub(81)), abs(p.z.sub(1320)));
        const burnt = smoothstep(
          0.25,
          1.05,
          grain.r.mul(0.6).add(small.r.mul(0.3)).add(small.g.mul(0.15)),
        )
          .mul(smoothstep(260, 0, out).mul(0.8).add(0.2))
          .mul(u.scorch)
          .mul(was ? 0 : 1.1)
          .clamp(0, 0.85);
        const solid = b.metal.max(0).toVar();
        const ink = b.ink
          .mul(grain.r.mul(0.42).add(0.76))
          .mul(small.g.mul(0.34).add(0.83))
          .mul(shade.mul(0.3).add(0.85))
          .mul(line.mul(0.65).add(0.35))
          .mul(small.b.mul(0.35).add(1))
          .mul(burnt.oneMinus())
          .toVar();
        const v = normalize(cameraPosition.sub(p)).toVar();
        const r = reflect(v.negate(), n).toVar();
        const f0 = mix(vec3(0.045), ink, solid);
        const f = f0.add(
          vec3(1)
            .sub(f0)
            .mul(pow(dot(n, v).clamp(0, 1).oneMinus(), 5))
            .mul(rough.oneMinus().max(0)),
        );
        const shine = light.mul(0.6).toVar();
        const glint = pow(
          dot(r, S).clamp(0, 1),
          float(2).div(rough.mul(rough).mul(rough).add(0.002)),
        ).mul(3);
        shine.addAssign(u.sun.mul(l.y).mul(glint).mul(3));
        const c = ink.mul(light).mul(solid.mul(0.7).oneMinus()).add(shine.mul(f)).toVar();
        // Metal that is still melted. Each place cools in its own time.
        const melt = b.metal.lessThan(-0.7).select(1, 0);
        const h = u.heat.mul(small.r.mul(0.7).add(grain.g.mul(0.8)).add(0.2)).clamp(0, 1);
        return c.add(glowing(h).mul(melt).mul(TUNING.melted));
      })(),
    );

  /** Things that fly: `glow.x` is how open to the sky a point is. */
  const lit = uniform(new THREE.Color(1, 1, 1));
  const loose = (most, { many = false } = {}) =>
    plain(
      Fn(() => {
        const b = baked(most);
        const p = positionWorld;
        // Of the many small scraps each turns by itself, so their direction is read off the picture.
        const own = many
          ? normalize(T.cross(T.dFdx(p), T.dFdy(p)))
          : normalize(T.modelWorldMatrix.mul(vec4(b.facing, 0)).xyz);
        const q = T.positionGeometry;
        const mark = texture(noise, q.xy.add(q.z.mul(vec2(0.7, 0.4))).div(37)).toVar();
        const n = normalize(own.add(vec3(mark.g, mark.r, mark.g).sub(0.5).mul(0.25))).toVar();
        const open = b.light.x.toVar();
        const sunny = dot(n, S).max(0);
        const light = lit
          .mul(open)
          .mul(n.y.mul(0.35).add(0.75))
          .add(
            u.sun
              .mul(sunny)
              .mul(smoothstep(0.05, 0.45, open))
              .mul(1.9),
          )
          .add(u.red.mul(open).mul(0.12))
          .add(burst(p, n));
        const ink = b.ink.mul(mark.r.mul(0.35).add(0.8)).mul(mark.g.mul(0.3).add(0.85));
        const melt = b.metal.lessThan(-0.7).select(1, 0);
        const bright = b.metal.lessThan(-0.3).select(1, 0).sub(melt);
        const hot = u.heat.mul(mark.r.add(0.4)).clamp(0, 1);
        const v = normalize(cameraPosition.sub(p));
        const h = normalize(v.add(S));
        const glint = pow(dot(n, h).clamp(0, 1), float(3).div(b.rough.mul(b.rough))).mul(
          b.rough.oneMinus(),
        );
        return ink
          .mul(light)
          .add(u.sun.mul(glint).mul(open).mul(0.7))
          .add(glowing(hot).mul(melt).mul(TUNING.melted))
          .add(vec3(0.5, 0.75, 1).mul(bright).mul(0.5));
      })(),
      { side: THREE.DoubleSide },
    );

  /** Glass with ice that grows in from its frame. `side` 1 has his breath on it. */
  const glass = (w, y0, y1, breathes) => {
    const m = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const parts = Fn(() => {
      const p = positionLocal.toVar();
      const ax = float(w).sub(abs(p.x));
      const ay = min(p.y.sub(y0), float(y1).sub(p.y));
      const corner = ax.add(ay).sub(18).mul(Math.SQRT1_2);
      const edge = min(min(ax, ay), corner).toVar();
      const a = texture(noise, p.xy.div(61)).toVar();
      const b = texture(noise, p.xy.div(17).add(a.rg.mul(0.35))).toVar();
      const c = texture(noise, vec2(p.x.add(p.y), p.y.sub(p.x)).div(9).add(a.g.mul(0.5))).toVar();
      const reach = u.frost.mul(9).mul(a.r.mul(1.7).add(0.1));
      const ice = smoothstep(reach.add(0.01), reach.mul(0.25), edge).mul(u.frost.min(1)).toVar();
      const crystal = pow(b.g.mul(0.6).add(c.g.mul(0.6)), 2.2)
        .mul(1.9)
        .add(b.b.mul(0.35))
        .clamp(0, 1);
      const solid = ice.mul(mix(crystal, float(1), ice.mul(0.25))).toVar();
      const v = normalize(cameraPosition.sub(positionWorld));
      const edgeOn = pow(abs(v.z).oneMinus(), 5);
      // His breath: a soft patch before his mouth.
      const mist = breathes
        ? smoothstep(15, 0, length(p.xy.sub(vec2(0, 153)).mul(vec2(1, 1.25))))
            .mul(u.breath)
            .mul(b.r.mul(0.4).add(0.6))
            .mul(0.3)
        : float(0);
      const shown = solid.mul(0.7).add(mist).add(edgeOn.mul(0.2)).add(0.004).clamp(0, 0.94);
      const light = u.sun
        .mul(0.13)
        .add(u.red.mul(0.05))
        .add(u.strip.mul(0.03))
        .add(u.her.mul(0.05))
        .add(vec3(0.03, 0.035, 0.045));
      return vec4(light.mul(mix(float(0.6), crystal.mul(0.8).add(0.45), ice)), shown);
    })();
    m.colorNode = parts.rgb;
    m.opacityNode = parts.a;
    return m;
  };

  /** A picture that shines. `on` is its colour. */
  const screen = (map, on, more) => {
    const q = texture(map, T.uv());
    const m = plain(q.rgb.mul(on), more);
    if (more?.transparent) m.opacityNode = q.a;
    return m;
  };

  /** Stars, and the planet with its thin air. All of it moves along with the camera. */
  function heavens() {
    const g = new THREE.Group();
    const dark = plain(vec3(0.0011, 0.0014, 0.0026), { side: THREE.BackSide, depthWrite: false });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(TUNING.far * 0.9, 24, 16), dark);
    dome.renderOrder = -10;
    const count = 2600;
    const stars = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
      count,
    );
    const r = length(T.uv().sub(0.5)).mul(2);
    stars.material.colorNode = T.vec3(1)
      .mul(exp(r.mul(r).mul(-5)))
      .mul(smoothstep(1, 0.7, r));
    let seed = 99;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const y = rnd() * 2 - 1;
      const a = rnd() * Math.PI * 2;
      const s = Math.sqrt(1 - y * y);
      o.position.set(s * Math.cos(a), y, s * Math.sin(a)).multiplyScalar(TUNING.far * 0.85);
      o.lookAt(0, 0, 0);
      const big = rnd() ** 9;
      o.scale.setScalar(TUNING.far * (0.002 + 0.004 * big));
      o.updateMatrix();
      stars.setMatrixAt(i, o.matrix);
      c.setHSL(rnd() < 0.7 ? 0.6 : 0.09, 0.5 * rnd(), 0.75).multiplyScalar(
        0.7 + 2 * rnd() ** 3 + 9 * big,
      );
      stars.setColorAt(i, c);
    }
    stars.frustumCulled = false;
    stars.renderOrder = -9;
    const { at, size } = TUNING.planet;
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(size, 128, 96),
      plain(
        Fn(() => {
          const n = normalize(positionLocal).toVar();
          const q = n.mul(3.1);
          const a = texture(noise, q.xz.mul(0.31).add(q.y.mul(0.13)));
          const b = texture(noise, q.zy.mul(0.52).add(a.rg.mul(0.35)));
          const e = texture(noise, q.xy.mul(1.7).add(b.rg.mul(0.2)));
          const land = smoothstep(0.5, 0.58, a.r.mul(0.7).add(b.r.mul(0.35)));
          const cloud = smoothstep(0.47, 0.75, b.r.mul(0.6).add(e.r.mul(0.45)));
          const ground = mix(vec3(0.012, 0.045, 0.11), vec3(0.16, 0.11, 0.06), land);
          const s = dot(n, S);
          const day = smoothstep(-0.06, 0.5, s);
          const v = normalize(cameraPosition.sub(positionWorld));
          const rim = pow(dot(n, v).clamp(0, 1).oneMinus(), 3.2);
          const c = mix(ground, vec3(0.62, 0.66, 0.7), cloud.mul(0.85))
            .mul(day)
            .mul(2.1);
          return c.add(
            vec3(0.12, 0.34, 0.9)
              .mul(rim)
              .mul(smoothstep(-0.28, 0.3, s))
              .mul(2.6),
          );
        })(),
      ),
    );
    ball.position.set(...at);
    const air = new THREE.Mesh(
      new THREE.SphereGeometry(size * 1.022, 128, 96),
      new THREE.MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    air.material.colorNode = Fn(() => {
      const n = normalize(positionLocal);
      const v = normalize(cameraPosition.sub(positionWorld));
      const thin = smoothstep(0, 0.2, dot(n, v).negate());
      return vec3(0.1, 0.32, 1)
        .mul(pow(thin, 2.2))
        .mul(smoothstep(-0.25, 0.35, dot(n, S)))
        .mul(1.5);
    })();
    air.position.copy(ball.position);
    g.add(dome, stars, ball, air);
    return g;
  }

  /** Soft puffs and thin streaks: one mesh of many squares that turn to the camera. */
  function puffs(count, streak) {
    const m = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, count);
    const tint = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    tint.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.geometry.setAttribute('tint', tint);
    const c = T.varying(attribute('tint', 'vec4'));
    const q = T.uv().sub(0.5).mul(2);
    const r = length(q);
    const cloud = texture(
      noise,
      T.uv()
        .mul(0.45)
        .add(vec2(c.r.mul(3.7).add(c.a), c.b.mul(5.1))),
    ).r;
    const shape = streak
      ? smoothstep(1, 0, abs(q.y)).mul(smoothstep(1, 0.2, abs(q.x)))
      : smoothstep(1, 0.1, r.add(cloud.sub(0.5).mul(0.9)));
    m.colorNode = c.rgb;
    m.opacityNode = shape.mul(c.a);
    if (streak) m.blending = THREE.AdditiveBlending;
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    return { mesh, tint };
  }
  /** Instruments on a wall: a grid with a line that runs, and bars. `s` runs along the wall. */
  const readouts = (on) =>
    plain(
      Fn(() => {
        const p = positionLocal;
        // Three screens to a bay.
        const q = fract(p.z.div(TUNING.bay)).mul(TUNING.bay).sub(29).div(60.67).toVar();
        const s = fract(q).toVar();
        const y = p.y.sub(175).div(52).toVar();
        const id = floor(p.z.div(TUNING.bay)).mul(3).add(floor(q));
        const line = (x, w) => smoothstep(w, w * 0.4, abs(x));
        const grid = max(
          line(fract(s.mul(9)).sub(0.5), 0.05),
          line(fract(y.mul(9)).sub(0.5), 0.05),
        ).mul(0.16);
        const wave = texture(
          noise,
          vec2(
            s
              .mul(0.4)
              .add(id.mul(0.37))
              .add(floor(u.time.mul(2)).mul(0.03)),
            id.mul(0.21),
          ),
        ).g;
        const trace = line(y.sub(wave.mul(0.8).add(0.15)), 0.035).mul(smoothstep(0.62, 0.6, s));
        const row = floor(y.mul(11));
        const long = texture(
          noise,
          vec2(row.mul(0.137), id.mul(0.31).add(floor(u.time.mul(3)).mul(0.017))),
        ).r;
        const bars = smoothstep(0.66, 0.67, s)
          .mul(smoothstep(long.mul(0.42).add(0.6), long.mul(0.42).add(0.59), s))
          .mul(smoothstep(0.28, 0.32, fract(y.mul(11))));
        const inside = smoothstep(0, 0.03, s).mul(smoothstep(1, 0.97, s));
        return on.mul(
          grid
            .mul(s.lessThan(0.62).select(1, 0))
            .add(trace)
            .add(bars.mul(0.8))
            .mul(inside)
            .mul(2.6)
            .add(0.05),
        );
      })(),
      { side: THREE.DoubleSide },
    );
  /** Cloth: it takes the sun on whichever side looks to it, and lets a little through. */
  const fabric = (ink) =>
    plain(
      Fn(() => {
        const p = positionWorld;
        const n = normalize(T.cross(T.dFdx(p), T.dFdy(p))).toVar();
        const v = cameraPosition.sub(p);
        const face = n.mul(dot(n, v).greaterThan(0).select(1, -1)).toVar();
        const s = dot(face, S);
        const thread = texture(noise, T.uv().mul(vec2(3, 9)))
          .g.mul(0.3)
          .add(0.85);
        return vec3(...ink)
          .mul(thread)
          .mul(
            u.sun
              .mul(max(s, 0).mul(2).add(max(s.negate(), 0).mul(0.5)))
              .add(vec3(0.05, 0.07, 0.11).mul(u.scorch))
              .add(u.roomLamp.mul(0.8))
              .add(u.red.mul(0.1))
              .add(burst(p, face)),
          );
      })(),
      { side: THREE.DoubleSide },
    );
  /** The laser: a white-hot shaft in a deep red glow. Its quad is one wide, and `reach` times its core. */
  const beam = (on, reach) => {
    const m = new THREE.MeshBasicNodeMaterial({
      ...{ transparent: true, depthWrite: false, side: THREE.DoubleSide },
      blending: THREE.AdditiveBlending,
    });
    const x = abs(T.uv().x.sub(0.5)).mul(2 * reach);
    const ripple = texture(noise, vec2(T.uv().x, T.uv().y.mul(6).sub(u.time.mul(9)))).g;
    m.colorNode = vec3(26, 17, 12)
      .mul(smoothstep(1.05, 0.75, x.add(ripple.mul(0.25))))
      .add(
        vec3(2.2, 0.22, 0.08)
          .mul(exp(x.mul(-0.75)))
          .mul(4),
      )
      .mul(smoothstep(reach, reach * 0.6, x))
      .mul(on);
    return m;
  };
  return {
    ...{
      T,
      u,
      lit,
      readouts,
      hall,
      room,
      loose,
      glass,
      screen,
      plain,
      heavens,
      puffs,
      fabric,
      beam,
    },
  };
}
