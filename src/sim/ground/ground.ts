import { asin, atan2, cos, exp, PI, sin, smoothstep } from '@/core/dmath';
import { type HeightMap, halved, heightOn, insideBy } from './grid';
import { craters, gullies, newSlope, noise } from './noise';

/** What a planet's ground is made of. Lengths in metres. */
export interface GroundSpec {
  radius: number;
  seed: number;
  /** Measured heights, the whole planet first and finer maps of parts of it after that. */
  maps: readonly HeightMap[];
  /** Hills that nobody measured, for a planet without a map: the widest, m, how high, m, and how craggy, 0 to 1. */
  lands: { wide: number; high: number; crags: number } | null;
  /** Mountain ranges on such a planet: the widest ridge and its height, m, and the share of the planet they cover. */
  ranges?: { wide: number; high: number; share: number };
  /** The made-up ground is so much lower than its hills alone would lie, m. It puts the sea, or the middle height, at 0. */
  sunk?: number;
  /** Water stands up to this height over the radius, m. */
  sea?: number;
  /** Cracks in a shell of ice, each with a ridge along both its sides: the widest net of them and the height of a ridge, m. */
  cracks?: { wide: number; high: number; share: number };
  /** How rough the ground is below the finest measured size: on plains and on slopes, as a share of the width. */
  plains: number;
  slopes: number;
  /** How many cells of each size have a crater, 0 to 1. */
  craters: number;
  /** How deep gullies cut down the slopes, 0 to 1, and how clearly layers of rock stand out in them. */
  gullies: number;
  layers: number;
}

const TUNING = {
  /** Widest and narrowest of the made-up hills below the measured ones, m, and the share from one size to the next. */
  hills: { from: 9000, to: 1.6, step: 0.47, fade: 1.06 },
  /** A size is drawn whole from this many cells on, and not at all below the other. */
  seen: [2, 4] as const,
  /** Slopes between which ground counts as flat and as steep, m to the m. */
  steep: [0.04, 0.42] as const,
  /** How much a slope that is there already keeps smaller hills off it. */
  calm: 1.4,
  craters: { from: 9000, to: 9, step: 0.41, steep: [0.2, 0.45] as const },
  gullies: {
    widest: 29_500,
    from: 5200,
    to: 30,
    step: 0.42,
    often: 1.4,
    deep: 0.075,
    steep: [0.1, 0.42] as const,
  },
  /** Heights from one ledge to the next, m, how strongly they stand out, and on what slopes. */
  layers: { every: [310, 83, 19] as const, bite: 0.72, steep: [0.22, 0.6] as const },
  /** Narrowest hills of a planet without a map, and the share of the height from one size to the next. */
  lands: { to: 9000, step: 0.5, gain: 0.5 },
  /** A ridge is so wide as a share of its net, and the narrowest net, m. */
  cracks: { ridge: 0.012, to: 9000, step: 0.42, gain: 0.62, stain: 1.7 },
  maps: {
    /** A finer map fades in over so many of its steps, if it does not say so itself. */
    edge: 14,
    /** It is halved until it has fewer columns than this, and each size serves points up to so many of its steps apart. */
    least: 48,
    serves: 1.5,
    /** The narrowest hills, craters, gullies and ledges that a map shows, in its steps. Narrower ones are made up. */
    shows: { hills: 2.2, craters: 5.4, gullies: 12, layers: 3 },
  },
};

const DEG = 180 / PI;

/** The ground of one planet. Not safe to share between threads: it keeps its working space. */
export class Ground {
  /** Each map with its smaller and smaller copies, so that a mountain has one shape from far and from near. */
  private readonly sizes: readonly (readonly HeightMap[])[];
  /** How much of the ground here is measured by each finer map, and the width of its steps, m. */
  private readonly shares: Float64Array;
  private readonly steps: Float64Array;
  private readonly place = { h: 0, east: 0, north: 0 };
  private readonly fine = { h: 0, east: 0, north: 0 };
  private readonly bit = newSlope();
  private readonly lie = newSlope();
  private readonly up: [number, number, number] = [0, 1, 0];
  /** The slope at the last place asked about, without the smallest things on it: m to the m. */
  slope = 0;
  /** How far down a gully the last place is, -1 to 1 on a spur, 0 on flat ground. */
  gully = 0;

  /** How deep the last place is under water, m, and less than 0 on land. */
  depth = Number.NEGATIVE_INFINITY;
  /** How much of what wells up through cracks lies on the last place, 0 to 1. */
  crack = 0;

  constructor(readonly spec: GroundSpec) {
    this.sizes = spec.maps.map((map, i) => {
      const list = [map];
      // The map of the whole planet is coarse enough for any height.
      while (i > 0 && list.at(-1)!.columns >= 2 * TUNING.maps.least)
        list.push(halved(list.at(-1)!));
      return list;
    });
    this.shares = new Float64Array(spec.maps.length);
    this.steps = Float64Array.from(spec.maps, (m) => (m.step / DEG) * spec.radius);
  }

  /** How much of what is `wide` metres wide nobody measured here, for things that take `shown` steps to show. */
  private unknown(wide: number, shown: number): number {
    let left = 1;
    for (let i = 1; i < this.shares.length; i++)
      if (wide > shown * this.steps[i]!) left *= 1 - this.shares[i]!;
    return left;
  }

  /**
   * Height over the planet's radius, m, in the unit direction `x, y, z`. North is +y, and longitude runs from +z toward
   * +x. `cell` is how far apart the points are that are asked about, m: what they could not show is left out.
   */
  height(x: number, y: number, z: number, cell = 1): number {
    const { spec, place, fine, bit, up } = this;
    const { radius, seed, maps } = spec;
    up[0] = x;
    up[1] = y;
    up[2] = z;
    const px = x * radius;
    const py = y * radius;
    const pz = z * radius;
    let h = 0;
    // The slope so far, as a direction along the ground.
    let sx = 0;
    let sy = 0;
    let sz = 0;
    const { shows } = TUNING.maps;
    if (maps.length > 0) {
      const latitude = asin(Math.max(-1, Math.min(1, y))) * DEG;
      const longitude = atan2(x, z) * DEG;
      heightOn(maps[0]!, longitude, latitude, place);
      for (let i = 1; i < maps.length; i++) {
        const map = maps[i]!;
        const share = smoothstep(
          0,
          map.edge ?? TUNING.maps.edge,
          insideBy(map, longitude, latitude),
        );
        this.shares[i] = 0;
        if (share <= 0) continue;
        const sizes = this.sizes[i]!;
        let size = 0;
        let serves = TUNING.maps.serves * this.steps[i]!;
        for (; cell > serves && size < sizes.length; size++) serves *= 2;
        // From very far the whole map is a few points wide.
        if (size === sizes.length) continue;
        this.shares[i] = share;
        heightOn(sizes[size]!, longitude, latitude, fine);
        place.h += (fine.h - place.h) * share;
        place.east += (fine.east - place.east) * share;
        place.north += (fine.north - place.north) * share;
      }
      h = place.h;
      const level = Math.max(1e-6, Math.sqrt(x * x + z * z));
      const east = (place.east * DEG) / (radius * level);
      const north = (place.north * DEG) / radius;
      const ex = z / level;
      const ez = -x / level;
      sx = ex * east - (y * x * north) / level;
      sy = level * north;
      sz = ez * east - (y * z * north) / level;
    }
    if (spec.lands) {
      const { to, step, gain } = TUNING.lands;
      const { wide, high, crags } = spec.lands;
      let tall = high;
      let i = 0;
      for (let w = wide; w > to; w *= step, tall *= gain, i++) {
        const share = smoothstep(TUNING.seen[0], TUNING.seen[1], w / cell);
        if (share <= 0) break;
        noise(px / w, py / w, pz / w, seed + 101 * i, bit);
        // A ridge is where the noise passes through zero.
        const sign = bit.h < 0 ? -1 : 1;
        const isRidge = i > 1 ? crags * smoothstep(-0.2, 0.5, h / high) : 0;
        const k = tall * share * ((1 - isRidge) * 1.5 - 2 * isRidge * sign);
        h += tall * share * ((1 - isRidge) * 1.5 * bit.h + isRidge * (0.7 - 2 * Math.abs(bit.h)));
        sx += (bit.x * k) / w;
        sy += (bit.y * k) / w;
        sz += (bit.z * k) / w;
      }
    }
    if (spec.ranges) {
      const { wide, high, share: covers } = spec.ranges;
      const belt = wide * 9;
      noise(px / belt, py / belt, pz / belt, seed + 4001, bit);
      const on = smoothstep(0.32 - 0.5 * covers, 0.62 - 0.5 * covers, 1 - 2.6 * Math.abs(bit.h));
      let tall = 1.5 * high * on;
      let i = 0;
      for (let w = wide; on > 0 && w > 7000; w *= 0.47, tall *= 0.44, i++) {
        // A range too narrow to show still lifts the land it stands on, or coasts would move as one comes nearer.
        h += 0.35 * tall;
        const share = smoothstep(TUNING.seen[0], TUNING.seen[1], w / cell);
        if (share <= 0) continue;
        noise(px / w, py / w, pz / w, seed + 4100 + i, bit);
        const k = tall * share;
        h += k * bit.h;
        sx += (bit.x * k) / w;
        sy += (bit.y * k) / w;
        sz += (bit.z * k) / w;
      }
    }
    this.crack = 0;
    if (spec.cracks) {
      h += this.cracked(px, py, pz, cell);
      sx += this.lie.x;
      sy += this.lie.y;
      sz += this.lie.z;
    }
    const lean = sx * x + sy * y + sz * z;
    sx -= lean * x;
    sy -= lean * y;
    sz -= lean * z;
    let slope = Math.sqrt(sx * sx + sy * sy + sz * sz);
    const steep = smoothstep(TUNING.steep[0], TUNING.steep[1], slope);

    // Gullies and spurs follow the slope, and each smaller size follows the larger ones.
    this.gully = 0;
    const g = TUNING.gullies;
    const wear = spec.gullies * smoothstep(g.steep[0], g.steep[1], slope);
    if (wear > 0) {
      let i = 0;
      // Mountains that nobody measured get their widest valleys here too.
      for (let w = spec.ranges ? g.widest : g.from; w > g.to; w *= g.step, i++) {
        const share = smoothstep(TUNING.seen[0], TUNING.seen[1], w / g.often / cell);
        if (share <= 0) break;
        const s = Math.sqrt(sx * sx + sy * sy + sz * sz);
        if (s < 1e-4) break;
        const ax = (y * sz - z * sy) / s;
        const ay = (z * sx - x * sz) / s;
        const az = (x * sy - y * sx) / s;
        const n = gullies(px / w, py / w, pz / w, ax, ay, az, g.often, seed + 577 + i, bit);
        const made = this.unknown(w, shows.gullies);
        const deep = g.deep * w * wear * share * made * Math.min(1, slope * 1.6);
        h += deep * (n - 0.35);
        if (i < 3) this.gully += (n * wear) / 3;
        sx += (bit.x * deep) / w;
        sy += (bit.y * deep) / w;
        sz += (bit.z * deep) / w;
      }
      slope = Math.sqrt(sx * sx + sy * sy + sz * sz);
    }

    const pits = TUNING.craters;
    const room = 1 - smoothstep(pits.steep[0], pits.steep[1], slope);
    if (spec.craters > 0 && room > 0) {
      let i = 0;
      for (let w = pits.from; w > pits.to; w *= pits.step, i++) {
        // The bowl is about a third of its cell wide.
        const share = smoothstep(TUNING.seen[0], TUNING.seen[1], w / cell / 2);
        if (share <= 0) break;
        const made = this.unknown(w, shows.craters);
        if (made <= 0) continue;
        // Small ones are soon worn away or buried.
        const few = spec.craters * (w < 600 ? 0.35 + 0.65 * (w / 600) : 1);
        craters(px / w, py / w, pz / w, up, seed + 919 + i, few, bit);
        const k = share * room * made;
        h += bit.h * w * k;
        sx += bit.x * k;
        sy += bit.y * k;
        sz += bit.z * k;
      }
    }

    const { from, to, step, fade } = TUNING.hills;
    let high = spec.plains + (spec.slopes - spec.plains) * steep;
    let i = 0;
    for (let w = from; w > to; w *= step, high *= fade, i++) {
      const share = smoothstep(TUNING.seen[0], TUNING.seen[1], w / cell);
      if (share <= 0) break;
      const made = this.unknown(w, shows.hills);
      if (made <= 0) continue;
      noise(px / w, py / w, pz / w, seed + 31 * i, bit);
      const calm = 1 / (1 + TUNING.calm * (sx * sx + sy * sy + sz * sz));
      const k = high * share * made * calm;
      h += bit.h * w * k;
      sx += bit.x * k;
      sy += bit.y * k;
      sz += bit.z * k;
    }

    if (spec.layers > 0) {
      const { every, bite } = TUNING.layers;
      const on = spec.layers * smoothstep(TUNING.layers.steep[0], TUNING.layers.steep[1], slope);
      if (on > 0) {
        for (const tall of every) {
          const share = smoothstep(1.5, 3, tall / (cell * Math.max(0.3, slope)));
          if (share <= 0) break;
          // Hard rock stands steep and soft rock lies in benches. No ledge hangs over.
          const turn = (2 * PI * h) / tall;
          const made = this.unknown(tall, shows.layers);
          h += ((bite * on * share * made * tall) / (2 * PI)) * sin(turn + 0.6 * cos(turn * 0.37));
        }
      }
    }
    this.slope = slope;
    h -= spec.sunk ?? 0;
    if (spec.sea === undefined) return h;
    this.depth = spec.sea - h;
    if (this.depth <= 0) return h;
    this.slope = 0;
    this.gully = 0;
    return spec.sea;
  }

  /** Double ridges along a net of lines, as on Europa. Returns their height, and leaves their slope in `lie`. */
  private cracked(px: number, py: number, pz: number, cell: number): number {
    const { cracks, seed } = this.spec;
    const { bit, lie } = this;
    const t = TUNING.cracks;
    lie.x = 0;
    lie.y = 0;
    lie.z = 0;
    let h = 0;
    let high = cracks!.high;
    let i = 0;
    for (let w = cracks!.wide; w > t.to; w *= t.step, high *= t.gain, i++) {
      const ridge = w * t.ridge;
      // Its colour is seen from much farther than its height.
      const clear = Math.min(1, (3 * ridge) / cell);
      if (clear < 0.04) break;
      // No line goes on for ever.
      noise(px / w / 1.7, py / w / 1.7, pz / w / 1.7, seed + 6301 + i, bit);
      const on = smoothstep(0.45 - 0.9 * cracks!.share, 0.75 - 0.9 * cracks!.share, bit.h);
      if (on <= 0) continue;
      noise(px / w, py / w, pz / w, seed + 6001 + i, bit);
      const steep = Math.max(0.35, Math.sqrt(bit.x * bit.x + bit.y * bit.y + bit.z * bit.z));
      const off = (Math.abs(bit.h) / steep) * w;
      const stain = off / Math.max(t.stain * ridge, cell);
      if (stain < 3) this.crack = Math.max(this.crack, on * clear * exp(-stain * stain));
      const share = on * smoothstep(1, 2.5, ridge / cell);
      const d = off / ridge;
      if (share <= 0 || d > 2) continue;
      const side = (d - 0.6) / 0.26;
      const up = exp(-side * side);
      const cut = 0.4 * exp(-(d * d) / 0.06);
      h += high * share * (up - cut);
      const k =
        ((high * share) / ridge / steep) *
        (bit.h < 0 ? -1 : 1) *
        ((-2 * side * up) / 0.26 + (2 * d * cut) / 0.06);
      lie.x += bit.x * k;
      lie.y += bit.y * k;
      lie.z += bit.z * k;
    }
    return h;
  }
}
