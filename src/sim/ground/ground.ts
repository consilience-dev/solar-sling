import { asin, atan2, cos, exp, PI, sin, smoothstep } from '@/core/dmath';
import { derive, makeRng } from '@/core/prng';
import { type CountrySpec, workLand } from './country';
import { type HeightMap, halved, heightOn, insideBy } from './grid';
import { craters, gullies, hash, newSlope, noise } from './noise';

/** What a planet's ground is made of. Lengths in metres. */
export interface GroundSpec {
  radius: number;
  seed: number;
  /** Measured heights, the whole planet first and finer maps of parts of it after that. */
  maps: readonly HeightMap[];
  /** Hills that nobody measured, for a planet without a map: the widest, m, how high, m, and how craggy, 0 to 1. */
  lands: { wide: number; high: number; crags: number } | null;
  /** Mountain ranges on such a planet: the widest ridge and its height, m, and the share of the planet they cover. */
  ranges?: {
    wide: number;
    high: number;
    share: number;
    /** They stand on what is high already, so that they make no land of their own. */
    isOnLand?: boolean;
  };
  /** The made-up ground is so much lower than its hills alone would lie, m. It puts the sea, or the middle height, at 0. */
  sunk?: number;
  /** Water stands up to this height over the radius, m. */
  sea?: number;
  /** Cracks in a shell of ice, each with a ridge along both its sides: the widest net of them and the height of a ridge, m. */
  cracks?: { wide: number; high: number; share: number };
  /** Hills and river valleys between the wide lands and the smallest hills. */
  country?: CountrySpec;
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
  /** How deep a river is for each m from its bank. */
  bank: 0.06,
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
    /** The same in country that water has worked on. */
    country: [0.02, 0.2] as const,
    worn: 0.8,
    crest: [0.03, 0.6] as const,
  },
  /** Heights from one ledge to the next, m, how strongly they stand out, on what slopes, and how much wider a gully is
   * whose slope counts for them. */
  layers: { every: [310, 83, 19] as const, bite: 0.72, steep: [0.22, 0.6] as const, over: 4 },
  /** Narrowest hills of a planet without a map, and the share of the height from one size to the next. */
  lands: { to: 9000, step: 0.5, gain: 0.5 },
  /** A ridge is so wide as a share of its net, and the narrowest net, m. */
  cracks: {
    ...{ ridge: 0.012, to: 7000, step: 0.42, gain: 0.62, stain: 1.7 },
    /** Lines round the whole moon, and how far they bend: over which share of the radius, and by which of that. */
    ...{ long: 70, bends: { wide: 0.6, by: 0.12 } },
    /** Their colour reaches so many times as far as that of the short ones. */
    spreads: 2.6,
    /** No ridge is higher than this share of its width: loose ice would slide down. */
    steep: 0.13,
    /** Between these shares of its width it gives way to what it runs over. */
    foot: [1, 1.9] as const,
  },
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
  private readonly land = newSlope();
  /** The slope that each size of ledge follows. */
  private readonly ledges = new Float64Array(TUNING.layers.every.length);
  private readonly up: [number, number, number] = [0, 1, 0];
  private readonly turn: [number, number, number] = [0, 1, 0];
  private readonly long: ReturnType<typeof longLines>;
  private crackHigh = 0;
  /** The slope at the last place asked about, without the smallest things on it: m to the m. */
  slope = 0;
  /** How far down a gully the last place is, -1 to 1 on a spur, 0 on flat ground. */
  gully = 0;

  /** How deep the last place is under water, m, and less than 0 on land. */
  depth = Number.NEGATIVE_INFINITY;
  /** How far inside the banks of a river, m, and less than 0 outside. */
  wet = -1;
  /** How much of what wells up through cracks lies on the last place, 0 to 1. */
  crack = 0;

  constructor(readonly spec: GroundSpec) {
    this.long = spec.cracks ? longLines(spec.seed, spec.cracks.share) : [];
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
    const low = h;
    if (spec.ranges) {
      const { wide, high, share: covers } = spec.ranges;
      const belt = wide * 9;
      noise(px / belt, py / belt, pz / belt, seed + 4001, bit);
      let on = smoothstep(0.32 - 0.5 * covers, 0.62 - 0.5 * covers, 1 - 2.6 * Math.abs(bit.h));
      const land = spec.ranges.isOnLand && spec.lands ? spec.lands.high : 0;
      if (land > 0) on *= smoothstep(-0.15, 0.6, h / land);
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
    // Small shapes stay off the floor of a valley, and where a river runs.
    let free = 1;
    let wet = -1;
    let least = Number.NEGATIVE_INFINITY;
    if (spec.country) {
      const { land } = this;
      land.x = sx;
      land.y = sy;
      land.z = sz;
      const cut = workLand(
        spec.country,
        px,
        py,
        pz,
        h,
        low,
        land,
        seed,
        cell,
        (spec.sunk ?? 0) + (spec.sea ?? 0),
      );
      ({ h, free, wet, least } = cut);
      sx = land.x;
      sy = land.y;
      sz = land.z;
    }
    this.crack = 0;
    const lean = sx * x + sy * y + sz * z;
    sx -= lean * x;
    sy -= lean * y;
    sz -= lean * z;
    let slope = Math.sqrt(sx * sx + sy * sy + sz * sz);
    const steep = smoothstep(TUNING.steep[0], TUNING.steep[1], slope);
    // What is wide may only follow what is wider still. If the slope of a small crater held back a hill of kilometres,
    // the crater's rim would stand out of the ground like a tower.
    const wideSlope = slope;
    let hx = sx;
    let hy = sy;
    let hz = sz;
    const { every, over } = TUNING.layers;
    const { ledges } = this;
    ledges.fill(slope);

    // Gullies and spurs follow the slope, and each smaller size follows the larger ones.
    this.gully = 0;
    const g = TUNING.gullies;
    const [gentle, full] = spec.country ? g.country : g.steep;
    const wear = spec.gullies * free * smoothstep(gentle, full, slope);
    if (wear > 0) {
      let i = 0;
      // Mountains that nobody measured get their widest valleys here too.
      for (let w = spec.ranges && !spec.country ? g.widest : g.from; w > g.to; w *= g.step, i++) {
        const share = smoothstep(TUNING.seen[0], TUNING.seen[1], w / g.often / cell);
        if (share <= 0) break;
        const s = Math.sqrt(sx * sx + sy * sy + sz * sz);
        if (s < 1e-4) break;
        for (let k = 0; k < every.length; k++) if (w > over * every[k]!) ledges[k] = s;
        const ax = (y * sz - z * sy) / s;
        const ay = (z * sx - x * sz) / s;
        const az = (x * sy - y * sx) / s;
        const n = gullies(px / w, py / w, pz / w, ax, ay, az, g.often, seed + 577 + i, bit);
        const made = this.unknown(w, shows.gullies);
        // In worked country a crest has none, for the way down turns round there.
        const lean = spec.country
          ? smoothstep(g.crest[0], g.crest[1], s)
          : Math.min(1, slope * 1.6);
        // On walls that are steep already it would saw towers out of the rock.
        const holds = spec.country ? g.worn * (1 - 0.85 * smoothstep(0.7, 1.7, s)) : 1;
        const deep = g.deep * w * wear * share * made * lean * holds;
        h += deep * (n - 0.35);
        if (i < 3) this.gully += (n * wear) / 3;
        sx += (bit.x * deep) / w;
        sy += (bit.y * deep) / w;
        sz += (bit.z * deep) / w;
      }
      slope = Math.sqrt(sx * sx + sy * sy + sz * sz);
    }

    const pits = TUNING.craters;
    const room = 1 - smoothstep(pits.steep[0], pits.steep[1], wideSlope);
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
      const calm = 1 / (1 + TUNING.calm * (hx * hx + hy * hy + hz * hz));
      const k = high * share * made * calm * (0.12 + 0.88 * free);
      h += bit.h * w * k;
      sx += bit.x * k;
      sy += bit.y * k;
      sz += bit.z * k;
      hx += bit.x * k;
      hy += bit.y * k;
      hz += bit.z * k;
    }

    // The ridges along cracks come after the hills: a hill that took its height from the slope of a narrow ridge would
    // sink and rise with it.
    if (spec.cracks) {
      h += this.cracked(px, py, pz, cell);
      sx += this.lie.x;
      sy += this.lie.y;
      sz += this.lie.z;
    }

    if (spec.layers > 0) {
      const { bite, steep: on } = TUNING.layers;
      for (let k = 0; k < every.length; k++) {
        const tall = every[k]!;
        const share = smoothstep(1.5, 3, tall / (cell * Math.max(0.3, slope)));
        if (share <= 0) break;
        const much = spec.layers * smoothstep(on[0], on[1], ledges[k]!);
        if (much <= 0) continue;
        // Hard rock stands steep and soft rock lies in benches. No ledge hangs over.
        const turn = (2 * PI * h) / tall;
        const made = this.unknown(tall, shows.layers);
        h += ((bite * much * share * made * tall) / (2 * PI)) * sin(turn + 0.6 * cos(turn * 0.37));
      }
    }
    this.slope = slope;
    h = Math.max(h, least);
    h -= spec.sunk ?? 0;
    this.wet = wet;
    if (spec.sea === undefined) return h;
    this.depth = spec.sea - h;
    if (this.depth <= 0) {
      // A river lies in its bed, a little below its banks.
      if (wet > 0) this.depth = wet * TUNING.bank;
      return h;
    }
    this.slope = 0;
    this.gully = 0;
    return spec.sea;
  }

  /**
   * Double ridges along lines that run on for hundreds of kilometres and cross each other, as on Europa. The longest go
   * round the whole moon, shorter ones stand each in a cell of its own. Returns their height, their slope is in `lie`.
   */
  private cracked(px: number, py: number, pz: number, cell: number): number {
    const { cracks, seed, radius } = this.spec;
    const { bit, lie, up, turn } = this;
    const t = TUNING.cracks;
    lie.x = 0;
    lie.y = 0;
    lie.z = 0;
    this.crackHigh = 0;
    // The shell was pulled about while it cracked, so no line is quite straight.
    const w0 = radius * t.bends.wide;
    noise(px / w0, py / w0, pz / w0, seed + 6301, bit);
    const bend = bit.h * w0 * t.bends.by;
    for (let i = 0; i < this.long.length; i++) {
      const line = this.long[i]!;
      const off = px * line.x + py * line.y + pz * line.z - line.off * radius + bend;
      const ridge = cracks!.wide * t.ridge * line.wide;
      if (Math.abs(off) > 3 * t.stain * t.spreads * Math.max(ridge, cell)) continue;
      // It fades out on the way round.
      const round = px * line.y + py * line.z + pz * line.x;
      const on = smoothstep(-0.25, 0.15, round / radius + line.long);
      this.ridge(off, ridge, cracks!.high * line.wide, on, cell, t.spreads, line.x, line.y, line.z);
    }
    let high = cracks!.high * t.gain;
    let i = 0;
    for (let w = cracks!.wide; w > t.to; w *= t.step, high *= t.gain, i++) {
      const ridge = w * t.ridge * 0.7;
      if (Math.min(1, (3 * ridge) / cell) < 0.04) break;
      const x = px / w;
      const y = py / w;
      const z = pz / w;
      const bx = Math.floor(x - 0.5);
      const by = Math.floor(y - 0.5);
      const bz = Math.floor(z - 0.5);
      for (let c = 0; c < 8; c++) {
        const cx = bx + (c & 1);
        const cy = by + ((c >> 1) & 1);
        const cz = bz + (c >> 2);
        const h = hash(cx, cy, cz, seed + 6001 + i);
        if ((h & 255) / 255 > cracks!.share) continue;
        const dx = x - cx - 0.5;
        const dy = y - cy - 0.5;
        const dz = z - cz - 0.5;
        const lift = dx * up[0] + dy * up[1] + dz * up[2];
        if (lift > 0.5 || lift <= -0.5) continue;
        // Across the line, along the ground.
        turn[0] = ((h >>> 8) & 255) / 127.5 - 1;
        turn[1] = ((h >>> 16) & 255) / 127.5 - 1;
        turn[2] = (h >>> 24) / 127.5 - 1;
        const k = turn[0] * up[0] + turn[1] * up[1] + turn[2] * up[2];
        let nx = turn[0] - k * up[0];
        let ny = turn[1] - k * up[1];
        let nz = turn[2] - k * up[2];
        const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (l < 0.05) continue;
        nx /= l;
        ny /= l;
        nz /= l;
        const off = (dx * nx + dy * ny + dz * nz) * w + bend * (w / w0);
        if (Math.abs(off) > 3 * t.stain * Math.max(ridge, cell)) continue;
        const d2 = dx * dx + dy * dy + dz * dz - lift * lift;
        // Cells farther off than the eight looked at begin at 1 less the square of the most lift.
        const on = (1 - smoothstep(0.25, 0.75, d2)) * (1 - smoothstep(0.3, 0.5, Math.abs(lift)));
        if (on > 0) this.ridge(off, ridge, high, on, cell, 1, nx, ny, nz);
      }
    }
    return this.crackHigh;
  }

  /** One double ridge, `off` m from its middle. Where two cross, the later one runs over the earlier one. */
  private ridge(
    off: number,
    wide: number,
    high: number,
    on: number,
    cell: number,
    spreads: number,
    nx: number,
    ny: number,
    nz: number,
  ): void {
    // Its colour is seen from much farther than its height.
    const { stain, steep, foot } = TUNING.cracks;
    const reach = stain * spreads * wide;
    const seen = off / Math.max(reach, cell * 0.7);
    if (Math.abs(seen) < 3)
      this.crack = Math.max(this.crack, on * Math.min(1, (1.6 * reach) / cell) * exp(-seen * seen));
    // A crest is a quarter as wide as its ridge, and takes a few points to show.
    const share = on * smoothstep(5, 12, wide / cell);
    const d = Math.abs(off) / wide;
    if (share <= 0 || d > 2) return;
    const side = (d - 0.6) / 0.26;
    const top = exp(-side * side);
    const cut = 0.4 * exp(-(d * d) / 0.06);
    const tall = Math.min(high, steep * wide) * share;
    // It takes the place of what was there, wholly in its middle and less and less down its foot. A narrow one rides
    // over a high one, and cuts no trench through it.
    const gives = share * Math.min(1, (steep * wide) / Math.max(1, Math.abs(this.crackHigh)));
    const out = 1 - smoothstep(foot[0], foot[1], d);
    const old = 1 - gives * out;
    const u = Math.min(1, Math.max(0, (d - foot[0]) / (foot[1] - foot[0])));
    const outward = off < 0 ? -1 / wide : 1 / wide;
    const fades = (gives * 6 * u * (1 - u) * outward) / (foot[1] - foot[0]);
    const k =
      tall * outward * ((-2 * side * top) / 0.26 + (2 * d * cut) / 0.06) + this.crackHigh * fades;
    this.crackHigh = this.crackHigh * old + tall * (top - cut);
    this.lie.x = this.lie.x * old + nx * k;
    this.lie.y = this.lie.y * old + ny * k;
    this.lie.z = this.lie.z * old + nz * k;
  }
}

/** The lines that go round a whole moon: the direction square to each, and how far its plane lies off the middle. */
function longLines(seed: number, share: number) {
  const { long } = TUNING.cracks;
  const rng = makeRng(derive(seed, 'cracks'));
  return Array.from({ length: Math.round(long * share) }, () => {
    const z = rng.range(-1, 1);
    const a = rng.range(0, 2 * PI);
    const flat = Math.sqrt(1 - z * z);
    return {
      ...{ x: flat * cos(a), y: flat * sin(a), z, off: rng.range(-0.6, 0.6) },
      ...{ wide: 0.45 + 0.9 * rng.float() * rng.float(), long: rng.range(-0.3, 0.8) },
    };
  });
}
