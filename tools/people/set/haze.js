/**
 * Air with dust in it for the hallway: the ceiling lamps throw soft cones, the turning alarm lamps throw beams, and the
 * red frames glow. It is laid over the finished picture, at a share of its size, and stops at whatever stands in the way.
 */
const TUNING = {
  /** Share of the picture's width and height it is worked out at, and steps along each line of sight. */
  size: 0.25,
  steps: 20,
  /** No further than this (cm), and this far from the lens it begins. */
  reach: 2600,
  near: 25,
  /** The hallway: half its width where people walk, its roof and its last wall (cm). */
  hall: { x: 290, roof: 412, door: 47, bay: 240 },
  /** The ceiling lamps: height, one in every bay at this z of it, and how tight the cone is. */
  lamp: { y: 398, tight: 150, much: 3.4 },
  beacon: { y: 372, tight: 16, much: 11 },
  /** The glow of the red frames, how much of the light behind it the dust swallows, where the dust is at its full thickness (cm from the lens) and how fast it thins beyond that. */
  ...{ frame: 0.006, swallows: 0.05, clear: 560, thins: 1700 },
  /** How uneven the dust is (0 to 1), how large its clouds are (cm) and how fast it drifts (cm/s). */
  cloud: { much: 1, wide: 310, drift: 9 },
  shoulder: 1.2,
  /** What is left of the even veil of look.js where the beams are at full strength. */
  veil: 0.12,
  /**
   * The torn hall: how far one sees into its dust (cm), how strong the sun is in it, and how much stronger towards the sun.
   * Before the open sky, which is further than `sky`, there is none: its air is gone, and it would lie there as a gray patch.
   */
  torn: { reach: 5200, much: 0.2, towards: 3, sky: 15000 },
};

/**
 * Call it after finish(). `u`, `alive` and `noise` are look.js's. Returns { show }: show(1) turns the beams on, show(0) off.
 */
export function haze(stage, { THREE, T }, look) {
  const { Fn, Loop, vec2, vec3, vec4, float, uniform, uv, texture } = T;
  const { mix, smoothstep, max, min, abs, dot, normalize, exp, pow, sin, cos, floor, fract } = T;
  const { u, alive, noise, rays } = look;
  const S = vec3(...new THREE.Vector3(...look.sun).normalize().toArray());
  /** 1 in the torn hall, where the sun throws the beams and no lamp does. */
  const day = uniform(0);
  const { hall, lamp, beacon, cloud } = TUNING;
  const much = uniform(1);
  const k0 = {
    ...{
      tight: uniform(lamp.tight),
      white: uniform(lamp.much),
      beam: uniform(beacon.much),
      post: uniform(TUNING.frame),
    },
    ...{ cloud: uniform(cloud.much), clear: uniform(TUNING.clear), far: uniform(-TUNING.thins) },
  };
  const dim = uniform(TUNING.swallows);
  const { camera } = stage;
  const back = uniform(camera.projectionMatrixInverse);
  const world = uniform(camera.matrixWorld);
  const depth = stage.pass.getTextureNode('depth');
  const away = (at) => T.getViewPosition(at, depth.sample(at).r, back);

  /** The dust at `p`, about 1 on average. */
  const dust = (p) => {
    const q = p
      .add(vec3(u.time.mul(cloud.drift), u.time.mul(-0.35 * cloud.drift), 0))
      .div(cloud.wide);
    const a = texture(noise, vec2(q.z.add(q.y.mul(0.31)), q.x.add(q.y.mul(0.83)))).level(0).r;
    const b = texture(
      noise,
      vec2(q.z.mul(2.7).sub(q.y.mul(1.9)), q.x.mul(2.3).add(q.y.mul(2.6))),
    ).level(0).r;
    const n = a.mul(0.65).add(b.mul(0.35)).sub(0.5).mul(3.2).add(1).max(0);
    return mix(float(1), n, k0.cloud);
  };
  /** How much of him stands between `p` and the lamp at `to`: a post as wide and as high as he is. */
  const free = (p, to) => {
    const d = to.sub(p);
    const t = dot(u.him.xz.sub(p.xz), d.xz).div(dot(d.xz, d.xz).add(1)).clamp(0, 1);
    const at = p.add(d.mul(t));
    const off = at.xz.sub(u.him.xz).length();
    return smoothstep(13, 27, off).max(smoothstep(165, 182, at.y));
  };
  /** The light the dust at `p` throws towards the lens. `v` is the way one looks. */
  const glow = (p, v) => {
    const cell = p.z.sub(hall.door).div(hall.bay).toVar();
    const own = floor(cell).toVar();
    const side = T.select(fract(cell).greaterThan(0.5), float(1), float(-1)).toVar();
    const sum = vec3(0).toVar();
    for (const step of [0, 1]) {
      const k = own.add(side.mul(step)).toVar();
      const turns = abs(k.div(3).sub(T.round(k.div(3)))).lessThan(0.1);
      const z = k.add(0.5).mul(hall.bay).add(hall.door);
      const at = vec3(p.x.clamp(-22, 22), lamp.y, p.z.clamp(z.sub(70), z.add(70))).toVar();
      const to = at.sub(p).toVar();
      const d2 = dot(to, to).add(900).toVar();
      const way = to.div(d2.sqrt()).toVar();
      const on = alive(z).mul(z.lessThan(hall.door).select(1, 0)).toVar();
      const cone = pow(way.y.max(0), k0.tight).mul(15000).div(d2);
      // Dust throws light on rather than back.
      const g = dot(way, v).mul(0.5).add(0.5).pow(3).mul(1.6).add(0.4);
      const white = u.lamp.mul(cone).mul(g).mul(free(p, at)).mul(k0.white);
      const to2 = vec2(p.x, p.z.sub(z)).toVar();
      const far2 = to2.length().toVar();
      const beam = pow(
        abs(dot(to2.div(far2.add(8)), vec2(cos(u.spin), sin(u.spin)))),
        beacon.tight,
      );
      const flat = exp(
        abs(p.y.sub(beacon.y).add(far2.mul(0.45)))
          .div(far2.mul(0.22).add(12))
          .negate(),
      );
      const red = u.beacon.mul(beam).mul(flat).mul(9000).div(far2.mul(far2).add(5000)).mul(k0.beam);
      sum.addAssign(T.select(turns, red, white).mul(on));
    }
    // The red frames: a soft glow near the walls and the roof, strongest at each frame.
    const wall = max(abs(p.x).div(hall.x), p.y.div(hall.roof));
    const near = abs(fract(cell.add(0.5)).sub(0.5)).mul(hall.bay);
    const post = exp(near.div(-46))
      .mul(smoothstep(0.35, 1, wall))
      .mul(k0.post);
    sum.addAssign(u.strip.mul(post).mul(alive(p.z)));
    // What bursts behind him lights the dust too.
    const b = u.burstAt.sub(p);
    sum.addAssign(u.burst.mul(float(9000).div(dot(b, b).add(9000))));
    return sum;
  };

  const drawn = Fn(() => {
    const at = uv();
    const to = away(at).toVar();
    const long = to.length().toVar();
    const eye = world.mul(vec4(0, 0, 0, 1)).xyz.toVar();
    const v = world.mul(vec4(to.div(long), 0)).xyz.toVar();
    // Only the part of the line that is inside the hallway.
    const door = float(hall.door)
      .sub(eye.z)
      .div(T.select(abs(v.z).lessThan(1e-4), float(1e-4), v.z))
      .toVar();
    const inside = eye.z.lessThan(hall.door);
    const from = T.select(inside, float(TUNING.near), max(door, TUNING.near)).toVar();
    const till = min(long, TUNING.reach).toVar();
    till.assign(T.select(inside.and(v.z.greaterThan(0)), min(till, door), till));
    const some = till
      .sub(from)
      .max(0)
      .mul(T.select(inside.or(v.z.lessThan(0)), float(1), float(0)))
      .toVar();
    const jit = T.interleavedGradientNoise(T.screenCoordinate.xy).toVar();
    const sum = vec3(0).toVar();
    T.If(day.greaterThan(0), () => {
      const { reach, much: strong, towards } = TUNING.torn;
      const end = min(long, reach).toVar();
      const g = dot(v, S).mul(0.5).add(0.5).pow(4).mul(towards).add(0.35);
      Loop(TUNING.steps, ({ i }) => {
        const a = float(i).add(jit).div(TUNING.steps).toVar();
        const p = eye.add(v.mul(end.mul(a))).toVar();
        sum.addAssign(
          vec3(rays.open(p))
            .mul(dust(p))
            .mul(smoothstep(0, 0.1, a)),
        );
      });
      sum.mulAssign(u.sun.mul(g).mul(end.div(TUNING.steps)).mul(strong));
    }).Else(() => {
      // Steps grow with the distance.
      Loop(TUNING.steps, ({ i }) => {
        const a = float(i).add(jit).div(TUNING.steps).toVar();
        const s = from.add(some.mul(a.mul(a)));
        const p = eye.add(v.mul(s)).toVar();
        const w = some.mul(a).mul(2 / TUNING.steps);
        sum.addAssign(
          glow(p, v)
            .mul(dust(p))
            .mul(exp(s.div(k0.far)))
            .mul(smoothstep(0.1, 1, s.div(k0.clear)))
            .mul(w),
        );
      });
    });
    return vec4(sum.mul(0.0011), min(long, 60000));
  })();
  const raw = T.rtt(drawn, null, null, { type: THREE.HalfFloatType });
  raw.setResolutionScale(TUNING.size);
  /** How alike two distances are: 1 on the same surface, nearly 0 across an edge. */
  const alike = (a, b, soft) =>
    exp(
      abs(a.min(TUNING.reach).sub(b.min(TUNING.reach)))
        .div(b.mul(soft).add(6))
        .negate(),
    ).add(1e-4);
  // The grain of the steps is smoothed at the small size, where it costs next to nothing, and stops at edges.
  const smooth = Fn(() => {
    const at = uv();
    const dot1 = vec2(1).div(vec2(T.textureSize(raw)));
    const own = raw.sample(at).level(0).a.toVar();
    const sum = vec3(0).toVar();
    const all = float(1e-5).toVar();
    for (const x of [-2, -1, 0, 1, 2])
      for (const y of [-2, -1, 0, 1, 2]) {
        const q = raw.sample(at.add(dot1.mul(vec2(x, y)))).level(0);
        const w = alike(q.a, own, 0.08);
        sum.addAssign(q.rgb.mul(w));
        all.addAssign(w);
      }
    return vec4(sum.div(all), own);
  })();
  const small = T.rtt(smooth, null, null, { type: THREE.HalfFloatType });
  small.setResolutionScale(TUNING.size);

  const before = stage.pipe.outputNode;
  stage.pipe.outputNode = Fn(() => {
    const at = uv();
    const c = before.toVar();
    // Shots without the beams skip all of it.
    T.If(much.greaterThan(0), () => {
      const here = away(at).length().toVar();
      const wide = vec2(T.textureSize(small)).toVar();
      const spot = at.mul(wide).sub(0.5).toVar();
      const first = floor(spot).toVar();
      const part = spot.sub(first).toVar();
      const sum = vec3(0).toVar();
      const all = float(1e-5).toVar();
      // The four small dots around this one, those at its own distance most.
      for (const [x, y] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ]) {
        const q = small.sample(first.add(vec2(x + 0.5, y + 0.5)).div(wide)).level(0);
        const near = (x ? part.x : part.x.oneMinus()).mul(y ? part.y : part.y.oneMinus());
        const w = alike(q.a, here, 0.04).mul(near.add(0.001));
        sum.addAssign(q.rgb.mul(w));
        all.addAssign(w);
      }
      const open = day.greaterThan(0).and(here.greaterThan(TUNING.torn.sky));
      const g = sum
        .div(all)
        .mul(T.select(open, float(0), much))
        .mul(stage.exposure)
        .toVar();
      const soft = g.div(g.mul(TUNING.shoulder).add(1)).clamp(0, 1);
      const swallowed = exp(here.min(TUNING.reach).div(-1800).mul(dim).mul(much)).max(0);
      c.assign(
        vec4(vec3(1).sub(vec3(1).sub(c.rgb.mul(swallowed).clamp(0, 1)).mul(vec3(1).sub(soft))), 1),
      );
    });
    return vec4(c.rgb, 1);
  })();
  stage.pipe.needsUpdate = true;
  /** `k` from 0 to 1: how strong the beams are in this shot. At 0 nothing of them is worked out. */
  const show = (k, sunny = false) => {
    much.value = k;
    day.value = sunny ? 1 : 0;
    // set.js draws its even red veil weaker by this, so that it is black between the beams.
    look.thin = 1 - (1 - TUNING.veil) * k;
    for (const one of [raw, small]) {
      one.autoUpdate = k > 0;
      one.textureNeedsUpdate = k > 0;
    }
  };
  show(0);
  /** Another share of the picture's size, to compare. */
  const size = (k) => {
    for (const one of [raw, small]) one.setResolutionScale(k);
  };
  return { show, size, much, dim, k0, day };
}
