/** What the set is painted with: light traced beforehand, mirrored lamps, frost, stars and the planet. */
import { BROKEN, CHANCE, DARK, dark, RIBS } from './lit.js';
import { sunlight } from './sunlight.js';

export const TUNING = {
  /** How bright the screens in the walls are on a normal evening. */
  evening: 0.6,
  /** The front edges of the bridges: one deck to the next, from how far below a deck, how high (cm), how bright. */
  edges: { pitch: 430, down: 46, high: 49, dull: 0.32 },
  door: 47,
  bay: 240,
  /** Towards the sun, as in bake.py. */
  sun: [-0.62, 0.64, 0.46],
  /** The planet: its middle and size (cm), as seen from the open hall. */
  planet: { at: [-23000, -11500, 5200], size: 13800 },
  /** How bright the sun makes a surface that looks straight at it: 9 / pi, as in bake.py. */
  sunny: 2.865,
  /** How bright melted metal is at its hottest. */
  melted: 7,
  /** How much of that is left under a thick lip. */
  underLip: 0.03,
  /**
   * A thick edge stays yellow for longer than a thin one: how large such stretches are (cm), from which shade of the noise on
   * an edge is thick, and how hot a thin one is against it.
   */
  patch: { size: 210, from: 0.36, to: 0.6, thin: 0.5 },
  /** The plate behind a melted edge: how hot it is right at the edge, how uneven, and how bright. */
  behind: { from: 1, spots: 0.35, much: 5 },
  far: 40000,
  haze: 3000,
  /** Printed paper: how pale it is, and how much of its print shows on the back. */
  sheet: 1.25,
  through: 0.14,
  /** How bright steam and smoke are in their hollows and on their backs. */
  puff: [0.55, 1.3],
  mirrors: 5,
  /** Her small battery lamp, on the frame over her window on her side (cm). It is all that lights her, here and in her own shots. */
  battery: [95, 219, 1362],
  /** The roof of the Main Hall and its lamps, as the polished floors mirror them (cm): height, how often, half their size. */
  roof: { y: 1262, every: 340, from: -3390, x: 94, z: 78, rows: [297, 1104] },
  glass: {
    /** How much it mirrors straight on (a share of 1), and how far its second image stands from the first. */
    mirrors: 0.5,
    /** This share of it is left over his face. */
    face: 0.25,
    double: [0.0055, 0.0035],
    /** No lamp and no melted edge in it is brighter than this. */
    most: 0.45,
    /** Its thickness (cm), and the colour that shows where one looks into its edge. */
    thick: 4.5,
    edge: [0.022, 0.07, 0.062],
    /** Dust and wiping marks catch this share of the light. */
    dust: 0.05,
    /** What the skin leaves on it, and the breath. */
    print: 0.08,
    fog: 0.15,
    /** How much paler breath is than plain dust. */
    pale: 0.7,
  },
  /**
   * The print of a hand: pads of a finger and of the palm. Where on the line of the finger or the palm (0 to 1), how far to
   * the side, half as wide, half as long (cm), how strong. `smear`: how many times longer a pad is below where the hand slid
   * off, and `slid` how strong that is.
   */
  print: {
    finger: [
      [0.02, 0, 1.02, 1.6, 0.8],
      [0.33, 0, 1.12, 1.55, 0.78],
      [0.64, 0, 1.08, 1.45, 0.78],
      [0.95, 0, 1.2, 1.45, 1.15],
    ],
    palm: [
      [0.92, 0, 4.1, 1.7, 1],
      [0.2, -2.3, 2.3, 3.3, 0.95],
      [0.1, 2.2, 2.3, 3.2, 0.95],
    ],
    smear: 1.7,
    slid: 0.3,
  },
};

export function look(gfx) {
  const { THREE, T } = gfx;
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
    ...{ roomWarm: colour(), roomSky: colour(), battery: colour(), exit: colour() },
    ...{ haze: colour(), burst: colour(), burstAt: spot(), him: spot() },
    ...{
      spin: uniform(0),
      frost: uniform(0),
      scorch: uniform(0),
      heat: uniform(0),
      // 1 where a thick lip (melt.js) lies over the thin melted rims, which must not shine through it as wires then.
      lipped: uniform(0),
      time: uniform(0),
      /** This share of the hallway's lamps has gone out, and where its bright doorway stands, looking away from the door. */
      /** 1 while her side still has power. */
      power: uniform(1),
      calm: uniform(0),
      /** How strong the prints of hands on the glass are, 1 as usual. */
      prints: uniform(1),
      /** How strongly the glass mirrors, as a share of TUNING.glass.mirrors. */
      mirror: uniform(1),
      /** How bright the lamps of his hallway look from outside, as a share of what they are. */
      inside: uniform(1),
      /** Where his face is: the glass mirrors less over skin. */
      face: uniform(new THREE.Vector3(0, -9999, 0)),
      dead: uniform(0),
      /** No lamp burns before this z (cm): the power fails from here towards the door. */
      black: uniform(-1e6),
      /** Seconds since the first hit, which puts the lamps out bay by bay. */
      hit: uniform(-9),
      /** What is left of the broken lamp of lit.js, 0 to 1. */
      flicker: uniform(1),
      exitAt: uniform(-1e6),
    },
  };
  const S = vec3(...new THREE.Vector3(...TUNING.sun).normalize().toArray());
  const rays = sunlight(gfx, TUNING.sun);

  const some = (c) => max(max(c.r, c.g), c.b).greaterThan(0);
  /** What `light` gives where `on` is true, and nothing elsewhere: then the graphics chip doesn't work it out. */
  const only = (on, light) => {
    const sum = vec3(0).toVar();
    T.If(on, () => {
      sum.assign(light());
    });
    return sum;
  };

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
  /** The number of lit.js for bay `k`. */
  const chance = (k, [a, b, c]) => fract(k.mul(k).mul(a).sub(k.mul(b)).add(c));
  /**
   * The red tubes of the ribs are on emergency power: some burn, some only glow, most are out, each the same every time.
   * On a normal evening (u.calm) all are alike. For a place `z` between two ribs it is the mean of both.
   */
  const ribs = (z) => {
    const cell = z.sub(D).div(TUNING.bay).toVar();
    const of = (k) => {
      const h = chance(k, CHANCE.tube);
      const [[few, full], [several, half], [, out]] = RIBS;
      const much = T.select(
        h.lessThan(few),
        float(full),
        T.select(h.lessThan(several), float(half), float(out)),
      );
      return mix(much, float(1), u.calm);
    };
    const k = floor(cell);
    return mix(of(k), of(k.add(1)), smoothstep(0.02, 0.98, fract(cell)));
  };
  /** `dark` of lit.js for bay `k`. */
  const burning = (k) => {
    const s = u.hit.sub(max(k.sub(DARK.from), 0).mul(DARK.each)).toVar();
    let on = float(1);
    for (const [from, to, much] of DARK.falls)
      on = on.sub(T.step(from, s).mul(T.step(s, to)).mul(much));
    // One lamp near the door has had enough.
    return on.mul(T.select(abs(k.sub(BROKEN)).lessThan(0.5), u.flicker, float(1)));
  };
  /** 1 where the hallway's lamps burn, near 0 where they went out: bay by bay, each the same every time. */
  const alive = (z) => {
    const cell = z.sub(D).div(TUNING.bay).toVar();
    const of = (k) =>
      T.step(u.dead, chance(k, CHANCE.lamp))
        .mul(T.step(u.black, k.mul(TUNING.bay)))
        .mul(0.93)
        .add(0.07)
        .mul(burning(k));
    const k = floor(cell);
    const f = fract(cell);
    const own = of(k).toVar();
    // The light of a bay reaches into the next.
    return mix(of(k.sub(1)), own, smoothstep(-0.25, 0.25, f))
      .add(mix(own, of(k.add(1)), smoothstep(0.75, 1.25, f)))
      .sub(own);
  };

  /** The hallway's lamps as a surface at `p` mirrors them towards `r`. */
  const mirrored = Fn(([p, r, rough]) => {
    const sum = vec3(0).toVar();
    const way = T.select(r.z.greaterThan(0), float(1), float(-1)).toVar();
    const rz = max(abs(r.z), 0.012).mul(way).toVar();
    const cell = p.z.sub(D).div(TUNING.bay).toVar();
    const spread = rough.mul(rough).mul(1.5).add(0.01).toVar();
    for (let i = 0; i < TUNING.mirrors; i++) {
      const k = T.select(
        way.greaterThan(0),
        floor(cell).add(1 + i),
        T.ceil(cell).sub(1 + i),
      ).toVar();
      // No frame stands in the door's own wall.
      T.If(k.lessThan(-0.5).and(some(u.strip)), () => {
        const t = k.mul(TUNING.bay).add(D).sub(p.z).div(rz).toVar();
        const q = p.xy.add(r.xy.mul(t)).toVar();
        const s = vec2(abs(q.x), q.y).toVar();
        const d = min(
          segment(s, vec2(262, 166), vec2(182, 388)),
          segment(s, vec2(32, 388), vec2(178, 388)),
        ).toVar();
        const w = t.mul(spread).add(2).toVar();
        // Far from its line it adds less than a thousandth.
        T.If(d.lessThan(w.mul(2.7)), () => {
          const line = float(3)
            .div(w)
            .mul(exp(d.mul(d).div(w.mul(w)).negate()));
          sum.addAssign(u.strip.mul(line).mul(alive(k.mul(TUNING.bay).add(D - 1))));
        });
      });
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
    // The bright doorway at the other end.
    const t2 = u.exitAt.sub(p.z).div(min(r.z, -0.012));
    const q2 = p.xy.add(r.xy.mul(t2));
    sum.addAssign(
      u.exit
        .mul(1.6)
        .mul(box(q2, [-190, 0], [190, 300], t2.max(0).mul(spread).add(1)))
        .mul(on.oneMinus()),
    );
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
  /** What is left of a light at `at` for a place `p` that he stands before: he is a post with a head, 178 cm high. */
  const past = (p, at) => {
    const way = at.xz.sub(p.xz).toVar();
    const t = dot(u.him.xz.sub(p.xz), way).div(dot(way, way).max(1)).clamp(0, 1).toVar();
    const off = length(p.xz.add(way.mul(t)).sub(u.him.xz));
    const y = mix(p.y, at.y, t).toVar();
    const wide = mix(float(23), float(9.5), smoothstep(138, 152, y)).toVar();
    // The farther he is from what he shades, the softer the edge.
    const soft = length(way).mul(t).mul(0.03).add(1.5);
    const on = smoothstep(wide.add(soft), wide.sub(soft), off).mul(smoothstep(180, 175, y));
    return on.mul(t.greaterThan(0.001).select(1, 0)).mul(t.lessThan(0.999).select(1, 0)).oneMinus();
  };
  const burst = (p, n) =>
    only(some(u.burst), () => {
      const to = u.burstAt.sub(p).toVar();
      const d2 = dot(to, to).add(900).toVar();
      return u.burst
        .mul(dot(n, to.div(d2.sqrt())).max(0).mul(0.85).add(0.15))
        .mul(float(40000).div(d2))
        .mul(past(p, u.burstAt).mul(0.9).add(0.1));
    });
  /** Gives a plain shape what bake.py gives its pieces: one paint, and an even light of each group. */
  const PAINTS = {
    steel: [0.4, 0.43, 0.46, 0.28, 0.9],
    frame: [0.085, 0.098, 0.118, 0.33, 0.7],
    orange: [0.5, 0.115, 0.018, 0.45, 0.1],
    plate: [0.17, 0.18, 0.195, 0.45, 0.45],
    foam: [0.05, 0.03, 0.014, 1, 0],
    soot: [0.03, 0.028, 0.027, 0.9, 0.1],
    copper: [0.7, 0.32, 0.13, 0.35, 0.9],
    rubber: [0.02, 0.021, 0.024, 0.45, 0],
    paper: [0.72, 0.7, 0.64, 0.95, 0],
    soil: [0.055, 0.036, 0.024, 1, 0],
    cloth: [0.05, 0.062, 0.085, 0.95, 0],
  };
  const solid = (g, name, light = [0.42, 0.5, 0.2, 0.06]) => {
    const [r, gr, b, rough, metal] = PAINTS[name];
    const n = g.attributes.position.count;
    const fill = (as, of) => {
      const a = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) a.set(of(i), i * 4);
      g.setAttribute(as, new THREE.BufferAttribute(a, 4));
    };
    const at = g.attributes.normal;
    fill('facing', (i) => [at.getX(i), at.getY(i), at.getZ(i), metal]);
    fill('paint', () => [Math.sqrt(r), Math.sqrt(gr), Math.sqrt(b), rough]);
    fill('glow', () => light.map(Math.sqrt));
    return g;
  };
  /** A tube along z on the outline `line`. */
  const tube = (line, z0, z1) => {
    const at = line.flatMap(([x, y]) => [x, y, z0, x, y, z1]);
    const n = line.length;
    const index = line.flatMap((_, i) => {
      const [a, b] = [i * 2, ((i + 1) % n) * 2];
      return [a, b, b + 1, a, b + 1, a + 1];
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setIndex(index);
    return g;
  };
  /** What the bright doorway at the end of his run throws into the hallway. */
  const white = (p, n) =>
    only(some(u.exit), () => {
      const to = vec3(0, 150, u.exitAt).sub(p).toVar();
      const d2 = dot(to, to).add(9000).toVar();
      return u.exit
        .mul(dot(n, to.div(d2.sqrt())).max(0).mul(0.8).add(0.2))
        .mul(float(60000).div(d2));
    });
  const hazed = (c) => {
    const far = length(positionWorld.sub(cameraPosition));
    return mix(c, u.haze, exp(far.div(-TUNING.haze)).oneMinus()).mul(u.inside);
  };

  /** Sunlight that falls in through the window of his door, with his shadow in it. */
  const sunbeam = (p, n) => {
    const facing = dot(n, S).max(0).toVar();
    // Nothing can come from the window to where a line towards the sun misses it.
    const t = float(D).sub(p.z).div(S.z).toVar();
    const at = p.add(S.mul(t)).toVar();
    const through = abs(at.x)
      .lessThan(96)
      .and(at.y.greaterThan(96))
      .and(at.y.lessThan(214))
      .and(t.greaterThan(0.1));
    // The front of the door itself is in the open.
    return only(through.and(facing.greaterThan(0)).and(some(u.sun)), () =>
      u.sun
        .mul(vec3(1.05, 0.98, 0.88))
        .mul(TUNING.sunny)
        .mul(facing)
        .mul(rays.reaches(p.add(S.mul(2)).toVar(), n))
        .mul(past(p, p.add(S.mul(400)))),
    );
  };
  /** Everything on his side. `deck` mirrors more and carries his shadow; `end` is what is lit by the displays. */
  const hall = (
    most,
    { deck = false, end = false, far = false, moving = false, turned = false, print = null } = {},
  ) =>
    plain(
      Fn(() => {
        const b = baked(most);
        // The far bay is the last one turned round.
        const n = normalize(far ? b.facing.mul(vec3(-1, 1, -1)) : b.facing).toVar();
        const p = positionWorld.toVar();
        // What turns has its direction read off the picture; both its sides are seen.
        if (turned) n.assign(normalize(T.modelWorldMatrix.mul(vec4(b.facing, 0)).xyz));
        if (moving) {
          n.assign(normalize(T.cross(T.dFdx(p), T.dFdy(p))));
          n.mulAssign(dot(n, cameraPosition.sub(p)).greaterThan(0).select(1, -1));
        }
        const l = b.light.toVar();
        const third = far ? vec3(0) : end ? u.sign.mul(l.z) : u.beacon.mul(l.z).mul(sweep(p));
        const fourth = far
          ? u.exit.mul(1.2).mul(l.w)
          : end
            ? u.glass.add(u.open.mul(2)).mul(l.w)
            : u.strip.mul(l.w).mul(0.25);
        const here = alive(p.z).toVar();
        const light = u.strip
          .mul(l.x)
          .mul(ribs(p.z))
          .add(u.lamp.mul(l.y))
          .add(third)
          .mul(here)
          .add(fourth)
          .add(burst(p, n))
          .add(sunbeam(p, n))
          .add(white(p, n))
          .toVar();
        const grain = wear(p, n, 170);
        const small = wear(p, n, 41);
        const rough = b.rough
          .mul(grain.r.mul(0.55).add(0.72))
          .add(small.b.mul(0.1))
          .mul(deck ? 0.62 : 1)
          .toVar();
        const ink = b.ink.mul(grain.r.mul(0.3).add(0.85)).mul(small.g.mul(0.16).add(0.92)).toVar();
        if (print) {
          // Its print is on one side and shines through a little. Paper that turns from the lamps under the roof is darker.
          const seen = texture(print, attribute('page', 'vec2')).rgb;
          ink.mulAssign(
            mix(vec3(1), seen, T.frontFacing.select(1, TUNING.through)).mul(TUNING.sheet),
          );
          const up = dot(n, vec3(-0.3, 0.8, -0.52))
            .mul(0.5)
            .add(0.5);
          light.mulAssign(up.mul(up).mul(1.05).add(0.16));
        }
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
  /** How hot melted metal at place `p` is against the hottest. */
  const patchy = (p) => {
    const { size, from, to, thin } = TUNING.patch;
    const at = p.zy.add(p.x.mul(vec2(0.6, 0.8))).div(size);
    return mix(float(thin), float(1), smoothstep(from, to, texture(noise, at).r));
  };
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
  /** 1 on his side; on hers, only while there is power. */
  const powered = (z) => mix(float(1), u.power, smoothstep(690, 710, z));
  /** Her one battery lamp. The wall with her door keeps it on her side, but for what comes through the window. */
  const battery = (p, n) => {
    const at = vec3(...TUNING.battery);
    const to = at.sub(p).toVar();
    const d2 = dot(to, to).add(260).toVar();
    // It stands in her hallway: the rooms beside, above and below it stay dark.
    const inside = smoothstep(1340, 1356, p.z)
      .mul(smoothstep(330, 322, abs(p.x)))
      .mul(smoothstep(-14, -8, p.y))
      .mul(smoothstep(432, 424, p.y));
    return u.battery
      .mul(dot(n, to.div(d2.sqrt())).mul(0.7).add(0.3).max(0.06))
      .mul(float(26000).div(d2.add(9000)))
      .mul(inside);
  };
  /** The lamps under the roof of the Main Hall, as a floor mirrors them. */
  const roofed = (p, r, rough) => {
    const { y, every, from, x, z, rows } = TUNING.roof;
    const t = float(y).sub(p.y).div(r.y.max(0.02)).toVar();
    const q = p.xz.add(r.xz.mul(t)).toVar();
    const w = t.mul(rough.mul(rough).mul(1.2).add(0.012)).add(3).toVar();
    const across = abs(fract(q.x.sub(from).div(every)).sub(0.5).mul(every));
    const along = min(abs(q.y.sub(rows[0])), abs(q.y.sub(rows[1])));
    return u.roomLamp
      .mul(6)
      .mul(smoothstep(w.add(x), float(x).sub(w), across))
      .mul(smoothstep(w.add(z), float(z).sub(w), along))
      .mul(r.y.greaterThan(0.02).select(1, 0))
      .mul(0.5);
  };
  /** The hall that was sliced open, and what is behind her window. Its light: melted metal, sun, red, lamps. */
  const room = (most, { was = false, home = false, whole = false, rims = false } = {}) =>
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
        // What the sun hits itself, in the measure of bake.py: its 9 watts there, spread by a rough surface.
        const hit = float(TUNING.sunny).mul(dot(n, S).max(0)).toVar();
        if (was || whole) hit.assign(0);
        else
          T.If(hit.greaterThan(0).and(some(u.sun)), () => {
            hit.mulAssign(rays.reaches(p, b.facing));
          });
        // No sun gets past her door: a thread of it on a far edge would flicker.
        const shut = home ? smoothstep(1364, 1355, p.z).toVar() : float(1);
        hit.mulAssign(shut);
        // Before the laser the whole hall was bright.
        const light = (
          was
            ? u.roomLamp.mul(l.x)
            : whole
              ? u.roomLamp
                  .mul(l.x)
                  .add(u.roomWarm.mul(l.y))
                  .add(u.red.mul(l.z))
                  .add(u.roomSky.mul(l.w))
              : u.roomLamp
                  .mul(l.y.mul(0.9).add(l.w.mul(0.8)).add(0.25))
                  .add(glowing(u.heat).mul(l.x).mul(1.6))
                  .add(day(l.y.mul(shut).add(hit)))
                  .add(u.red.mul(l.z).mul(powered(p.z)))
                  .add(
                    u.her
                      .mul(l.w)
                      .mul(home ? 2.4 : 1)
                      .mul(powered(p.z)),
                  )
                  .add(battery(p, n))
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
          .mul(was || whole ? 0 : 1.1)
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
        // The edges of the bridges stand right in the light of their own tubes: dulled, as metal that many hands have rubbed.
        if (whole) {
          const { pitch, down, high, dull } = TUNING.edges;
          const up = p.y.add(down).div(pitch).fract().mul(pitch);
          const side = smoothstep(0.8, 0.95, abs(b.facing.x)).mul(smoothstep(high + 1, high, up));
          ink.mulAssign(mix(float(1), small.r.mul(0.5).add(0.6).mul(dull), side));
        }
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
        shine.addAssign((whole ? u.roomSky.mul(l.w) : u.sun.mul(hit)).mul(glint).mul(3));
        if (whole) shine.addAssign(roofed(p, r, rough));
        const c = ink.mul(light).mul(solid.mul(0.7).oneMinus()).add(shine.mul(f)).toVar();
        // Metal that is still melted. Each place cools in its own time.
        const melt = b.metal.lessThan(-0.7).select(1, 0);
        const h = u.heat
          .mul(small.r.mul(0.7).add(grain.g.mul(0.8)).add(0.2))
          .mul(patchy(p))
          .clamp(0, 1);
        const hot = glowing(h)
          .mul(melt)
          .mul(TUNING.melted)
          .mul(u.lipped.mul(TUNING.underLip - 1).add(1))
          .toVar();
        // The plate behind a melted edge took some of its heat: red next to it, and soon cold.
        if (rims) {
          const { from, spots, much } = TUNING.behind;
          const near = T.varying(attribute('rim', 'vec4').x);
          const warm = near.mul(from).sub(small.g.mul(spots)).max(0).mul(melt.oneMinus());
          hot.addAssign(glowing(h.mul(warm).clamp(0, 1)).mul(much));
        }
        // The air on her side hangs in the light of her lamp.
        const hung = home
          ? u.battery
              .mul(exp(p.z.sub(1354).max(0).div(-700)).oneMinus())
              .mul(exp(length(p.xy.sub(vec2(TUNING.battery[0], TUNING.battery[1]))).div(-150)))
              .mul(0.03)
          : vec3(0);
        return c.add(hot).add(hung);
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
        const hot = u.heat.mul(mark.r.add(0.4)).mul(patchy(q)).clamp(0, 1);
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

  /**
   * The thick window of a door, in its own flat place: x across, y up, 0 is its front. It mirrors what is really there,
   * twice, as thick glass does; one sees into its green edge; it has dust, ice from the frame, breath and hand prints.
   * `marks` are what `hands.js` gives: 6 hands of 6 strokes (from x, y to x, y), and for each hand how much it presses
   * now and how strong its print is. `mirror` is what mirror.js returns, `lit` the share of the light that reaches it.
   */
  const glass = (w, y0, y1, { marks, breath = null, mirror = null, lit = 1 } = {}) => {
    const G = TUNING.glass;
    const m = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    const edgeOf = (p) => {
      const ax = float(w).sub(abs(p.x));
      const ay = min(p.y.sub(y0), float(y1).sub(p.y));
      return min(min(ax, ay), ax.add(ay).sub(18).mul(Math.SQRT1_2));
    };
    const parts = Fn(() => {
      const p = positionLocal.toVar();
      const edge = edgeOf(p).toVar();
      const a = texture(noise, p.xy.div(61)).toVar();
      const b = texture(noise, p.xy.div(17).add(a.rg.mul(0.35))).toVar();
      const c = texture(noise, vec2(p.x.add(p.y), p.y.sub(p.x)).div(9).add(a.g.mul(0.5))).toVar();
      const v = normalize(cameraPosition.sub(positionWorld)).toVar();
      const light = u.sun
        .mul(0.13)
        .add(u.red.mul(0.05))
        .add(u.strip.mul(0.05))
        .add(u.her.mul(0.05))
        .add(vec3(0.03, 0.035, 0.045))
        .mul(lit)
        .toVar();

      // Ice that grows in from the frame.
      const reach = u.frost.mul(9).mul(a.r.mul(1.7).add(0.1));
      const ice = smoothstep(reach.add(0.01), reach.mul(0.25), edge).mul(u.frost.min(1)).toVar();
      const crystal = pow(b.g.mul(0.6).add(c.g.mul(0.6)), 2.2)
        .mul(1.9)
        .add(b.b.mul(0.35))
        .clamp(0, 1);
      const solid = ice.mul(mix(crystal, float(1), ice.mul(0.25))).toVar();

      // Dust, and the arcs that a cloth left.
      const sweepOf = vec2(
        length(p.xy.sub(vec2(-150, 40))).div(23),
        T.atan(p.y.sub(40), p.x.add(150)).mul(0.6),
      );
      const wiped = pow(texture(noise, sweepOf).g, 3).mul(smoothstep(0.35, 0.75, a.r));
      const dust = wiped.mul(1.3).add(pow(c.b, 6).mul(0.25)).add(0.12).mul(G.dust).toVar();

      // Hands: what they press now, and what they left.
      const touch = float(0).toVar();
      const ring = float(0).toVar();
      const print = float(0).toVar();
      if (marks) {
        // The first two hands are his own, now. The others are what they left.
        for (let h = 0; h < 2; h++) {
          const d = float(1e3).toVar();
          // Only the pads of the fingers and the rim of the palm lie on the glass, and that fades out softly.
          const pads = float(0).toVar();
          for (let k = 0; k < 6; k++) {
            const s = marks.strokes.element(h * 6 + k);
            const off = segment(p.xy, s.xy, s.zw).toVar();
            d.assign(min(d, off.sub(k === 0 ? 3.4 : 0.72)));
            const pad = k
              ? exp(dot(p.xy.sub(s.zw), p.xy.sub(s.zw)).div(-1.5))
              : smoothstep(4.6, 2.2, off)
                  .mul(smoothstep(0.2, 2.6, off))
                  .mul(0.55);
            pads.assign(max(pads, pad));
          }
          const now = marks.hands.element(h).x;
          touch.assign(max(touch, pads.mul(now)));
          ring.assign(
            max(
              ring,
              smoothstep(1.6, 0, d)
                .mul(smoothstep(-0.8, 0.2, d))
                .mul(now),
            ),
          );
        }
        // Skin leaves its pads, not its outline: a finger is one soft print, fainter at its joints, then a row under the fingers and
        // the two balls of the hand with a hollow between them. Where it slid off, a short smear hangs below.
        const P = TUNING.print;
        const pad = (q, wide, long) => {
          const low = max(q.y, q.y.div(-P.smear));
          const near = vec2(q.x.div(wide), q.z.div(long));
          const slid = vec2(q.x.div(wide), low.div(long));
          return exp(dot(near, near).mul(-0.9)).add(exp(dot(slid, slid).mul(-1.6)).mul(P.slid));
        };
        for (let h = 2; h < 6; h++) {
          const got = float(0).toVar();
          for (let k = 0; k < 6; k++) {
            const s = marks.strokes.element(h * 6 + k);
            const way = s.zw.sub(s.xy).toVar();
            const far = length(way).max(0.1).toVar();
            way.divAssign(far);
            const q = p.xy.sub(s.xy).toVar();
            // Across the finger and along it, and how high above the place.
            const [x, y] = [q.x.mul(way.y).sub(q.y.mul(way.x)).toVar(), dot(q, way).toVar()];
            for (const [at, side, wide, long, much] of k ? P.finger : P.palm) {
              const o = y.sub(far.mul(at));
              const across = x.sub(side);
              const high = q.y.sub(s.w.sub(s.y).mul(at)).add(way.x.mul(side));
              got.addAssign(pad(vec3(across, high, o), wide, long).mul(much));
            }
          }
          // Grease, not paint: more where the skin was damp, with gaps.
          const grease = b.g.mul(0.8).add(c.g.mul(0.7)).add(a.r.mul(0.3)).clamp(0.12, 1);
          const lies = smoothstep(0.3, 1.05, got);
          print.assign(max(print, lies.mul(grease).mul(marks.hands.element(h).y)));
        }
      }
      // Breath: a thin film of drops on the pane, most of it by his mouth and less and less outwards, without an edge. None
      // of it lies where fingers have wiped.
      const fog = float(0).toVar();
      if (breath) {
        // Lower and wider than a ball: breath goes down from his mouth and spreads on the glass.
        const q = p.xy.sub(breath.at).add(vec2(0, 2.5));
        const cloud = texture(noise, p.xy.div(83).add(0.31)).toVar();
        const size = breath.wide.mul(breath.much.mul(0.35).add(0.65));
        const far = length(q.mul(vec2(0.85, 1.25)))
          .div(size)
          .add(cloud.r.sub(0.5).mul(0.8))
          .add(b.r.sub(0.5).mul(0.3));
        fog.assign(
          smoothstep(1.4, 0, far)
            .pow(1.6)
            .mul(breath.much)
            .mul(b.g.mul(0.08).add(0.95))
            .mul(print.mul(0.8).oneMinus()),
        );
      }

      const veil = solid
        .mul(0.75)
        .add(dust)
        .add(print.mul(G.print * 0.3))
        .add(fog.mul(G.fog))
        .clamp(0, 0.94)
        .toVar();
      const rgb = light
        .mul(mix(float(0.75), crystal.mul(0.8).add(0.45), ice))
        .add(light.mul(fog.mul(G.pale).add(print.mul(1.3))))
        .mul(veil)
        .toVar();
      // What the skin left is pale, and shows where light falls on it.
      rgb.addAssign(light.mul(print).mul(G.print).mul(u.prints));
      const alpha = veil.toVar();

      // Skin pressed flat is pale, with a dark seam round it where no light gets in.
      rgb.addAssign(light.mul(touch).mul(0.16));
      alpha.assign(max(alpha, ring.mul(0.62)));
      rgb.mulAssign(ring.mul(0.55).oneMinus());

      // One looks through the thickness into its edge, all round: green, with a bright line at both corners.
      const slant = v.xy.div(abs(v.z).max(0.08)).mul(G.thick * 0.66);
      const back = edgeOf(vec3(p.xy.sub(slant), 0)).toVar();
      const rim = smoothstep(0.35, -0.1, back).toVar();
      const line = smoothstep(0.5, 0.12, abs(edge.sub(0.3)))
        .add(smoothstep(0.4, 0.1, abs(back)).mul(0.8))
        .toVar();
      const green = vec3(...G.edge)
        .mul(light.mul(2.6).add(0.03))
        .mul(smoothstep(-3.4, 0, back).mul(0.7).add(0.3))
        .mul(b.g.mul(0.5).add(0.7));
      rgb.assign(mix(rgb, green, rim));
      alpha.assign(max(alpha, rim.mul(0.88)));
      rgb.addAssign(vec3(0.5, 0.78, 0.72).mul(light.mul(1.5).add(0.012)).mul(line));

      if (mirror) {
        const f = pow(abs(v.z).oneMinus(), 5);
        // Over something bright, such as his face, the eye sees less of it.
        const ray = u.face.sub(cameraPosition).cross(v);
        const skin = smoothstep(9, 15, length(ray))
          .mul(1 - G.face)
          .add(G.face);
        const much = f
          .mul(0.85)
          .add(G.mirrors)
          .mul(u.mirror)
          .mul(rim.mul(0.6).oneMinus())
          .mul(skin);
        const at = vec2(T.screenUV.x.oneMinus(), T.screenUV.y);
        const twice = mirror(at).min(G.most);
        const seen = twice.add(
          mirror(at.add(vec2(...G.double)))
            .min(G.most)
            .mul(0.4),
        );
        rgb.addAssign(seen.mul(much).mul(solid.mul(0.8).oneMinus()).mul(fog.mul(0.5).oneMinus()));
        alpha.assign(max(alpha, much.mul(0.75)));
      }
      // The corners of the window are cut.
      return vec4(rgb, alpha.clamp(0, 1)).mul(T.step(0, edge));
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
    mesh.geometry.setAttribute('tint', tint);
    const c = T.varying(attribute('tint', 'vec4'));
    const q = T.uv().sub(0.5).mul(2);
    const r = length(q);
    const own = vec2(c.r.mul(3.7).add(c.a), c.b.mul(5.1));
    const cloud = texture(noise, T.uv().mul(0.45).add(own)).r;
    // Wisps: the cloud is eaten away from its rim, and what is left has light and dark sides that drift through it.
    const wisp = texture(
      noise,
      T.uv()
        .mul(1.05)
        .add(own.mul(1.7))
        .add(vec2(cloud.mul(0.3), u.time.mul(-0.05))),
    ).r;
    const thick = r.oneMinus().add(cloud.sub(0.5).mul(1.1)).add(wisp.sub(0.5).mul(0.75));
    const shape = streak
      ? smoothstep(1, 0, abs(q.y)).mul(smoothstep(1, 0.2, abs(q.x)))
      : smoothstep(0.12, 1, thick).mul(smoothstep(1, 0.75, r));
    const body = streak ? 1 : mix(TUNING.puff[0], TUNING.puff[1], smoothstep(0.25, 0.75, wisp));
    m.colorNode = c.rgb.mul(body);
    m.opacityNode = shape.mul(c.a);
    if (streak) m.blending = THREE.AdditiveBlending;
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    return { mesh, tint };
  }
  /**
   * Fire behind a plate, with depth: one looks through the hole into a space `deep` cm deep with pipes in it, and sees tongues of flame
   * one behind the other. `much` is how bright it is now, `wide` and `high` the hole (cm). The hole is in a side wall.
   */
  const flames = (much, wide = 99, high = 73, deep = 46) =>
    Fn(() => {
      const way = positionWorld.sub(cameraPosition).toVar();
      const into = abs(way.x).max(1);
      // How far one's look moves along the hole for every cm that it goes in; x of the picture runs along z, turned round on the other wall.
      const slant = vec2(
        way.z.mul(T.sign(positionWorld.x)).div(into).clamp(-4, 4).div(wide),
        way.y.div(into).clamp(-4, 4).div(high),
      ).toVar();
      const q = T.uv().toVar();
      const inside = (a) =>
        smoothstep(-0.02, 0.05, a.x)
          .mul(smoothstep(1.02, 0.95, a.x))
          .mul(smoothstep(-0.02, 0.05, a.y))
          .mul(smoothstep(1.02, 0.95, a.y));
      // What the look meets first: the back of the space or one of its sides. Hot, sooty metal.
      const end = q.add(slant.mul(deep)).toVar();
      const rust = texture(noise, end.mul(vec2(0.7, 0.5)))
        .g.mul(texture(noise, end.mul(vec2(2.9, 1.7))).r)
        .toVar();
      const c = vec3(0.34, 0.055, 0.01)
        .mul(rust.mul(rust).mul(5).add(0.03))
        .mul(inside(end).mul(0.75).add(0.25))
        .toVar();
      // From the back to the front: flames, two pipes before them, flames again, thinner.
      const tongues = (far, k, strong) => {
        const a = q.add(slant.mul(deep * far)).toVar();
        const p = a
          .mul(vec2(wide / 90, high / 170))
          .add(vec2(k * 0.37, u.time.mul(-0.62 - 0.16 * k)))
          .toVar();
        const bend = texture(noise, p.mul(0.6)).b.sub(0.5).mul(0.3);
        const n = texture(noise, p.add(vec2(bend, 0)))
          .r.mul(0.62)
          .add(texture(noise, p.mul(vec2(2.7, 1.9)).add(vec2(bend, u.time.mul(-0.5)))).g.mul(0.38))
          .toVar();
        // Dense at its foot, single tongues higher up.
        const h = smoothstep(a.y.mul(0.3).add(0.4), a.y.mul(0.3).add(0.66), n)
          .mul(inside(a))
          .toVar();
        const hot = vec3(0.95, 0.13, 0.015)
          .mul(h)
          .add(vec3(0.75, 0.42, 0.07).mul(h.mul(h).mul(h)))
          .mul(strong);
        c.assign(c.mul(h.mul(0.6).oneMinus()).add(hot));
      };
      tongues(0.85, 1, 0.9);
      const at = q.add(slant.mul(deep * 0.55)).toVar();
      for (const [x, w] of [
        [0.3, 0.05],
        [0.68, 0.034],
      ]) {
        const s = at.x.sub(x).div(w).toVar();
        const pipe = smoothstep(1, 0.86, abs(s));
        c.assign(
          mix(
            c,
            vec3(0.5, 0.085, 0.014)
              .mul(T.pow(abs(s), 3))
              .mul(rust.add(0.4))
              .add(0.006),
            pipe,
          ),
        );
      }
      tongues(0.3, 2.3, 0.75);
      return c.mul(much);
    })();
  /** The end of a cable that still glows: it pulses, each at its own pace. */
  const ember = () => {
    const own = T.varying(T.positionWorld.x.mul(0.1));
    const beat = sin(u.time.mul(5).add(own))
      .mul(sin(u.time.mul(13.7).add(own.mul(2))))
      .mul(0.35)
      .add(0.65);
    return vec3(5, 1.1, 0.16).mul(beat).mul(u.scorch);
  };
  /** The screens in a wall: `walls` is what consoles.js draws, `on` the light of the tubes. Three walls of work to a bay. */
  const readouts = (on, walls) =>
    plain(
      Fn(() => {
        const p = positionLocal;
        const q = fract(p.z.div(TUNING.bay)).mul(TUNING.bay).sub(29).div(60.67).toVar();
        const s = fract(q).toVar();
        const y = p.y.sub(175).div(52).toVar();
        const id = floor(positionWorld.z.div(TUNING.bay)).mul(3).add(floor(q)).toVar();
        // In an emergency most of them are off, and none shows what its neighbour does.
        const lucky = fract(id.mul(id).mul(0.137).add(id.mul(0.411)).add(0.62)).toVar();
        const awake = mix(lucky.lessThan(0.3).select(0.6, 0.012), float(1), u.calm);
        // They read from left to right for whoever looks at the wall.
        const left = p.x.lessThan(0).select(s.oneMinus(), s);
        const wall = floor(lucky.mul(3.99));
        const shown = texture(
          walls,
          vec2(wall.add(left.clamp(0.004, 0.996)).div(4), y.clamp(0.004, 0.996)),
        ).rgb;
        // A picture that is built up again and again, line by line.
        const sweep = fract(u.time.mul(0.21).add(lucky)).sub(y.oneMinus()).toVar();
        const fresh = smoothstep(0.16, 0, abs(sweep)).mul(0.35).add(0.9);
        const inside = smoothstep(0, 0.01, s).mul(smoothstep(1, 0.99, s));
        // In the evening they are turned down, as people do who sit beside them.
        const white = dot(on, vec3(0.34, 0.5, 0.16)).mul(TUNING.evening);
        return shown
          .mul(mix(on, vec3(white), u.calm))
          .mul(awake)
          .mul(fresh)
          .mul(inside)
          .mul(2.7)
          .add(on.mul(0.004));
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
      flames,
      ember,
      hall,
      room,
      alive,
      noise,
      dark,
      ribs,
      rays,
      sun: TUNING.sun,
      powered,
      solid,
      tube,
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
