import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
  UnsignedByteType,
} from 'three';
import { derive, makeRng } from '@/core/prng';

/**
 * The small relief of the enemy's hull, painted once when the film loads: `works` is machinery that fills its trenches, `armour`
 * the fine joints, slots and hatches of its plates. Both repeat without a seam. As pictures they grow softer with distance, so
 * thousands of small things never flicker.
 */
const TUNING = {
  size: 1024,
  works: { least: 38, high: [0.12, 0.62], runs: 46, lamps: 210, steep: 7 },
  armour: { least: 92, nests: 34, steep: 1.5 },
  /** The metal itself: how many hairlines it has, and how many places where it was handled. */
  metal: { hairs: 900, marks: 60 },
  /** How far round it a place looks for what shades it, in dots. */
  shade: [3, 9],
} as const;

/** A square of heights, tones and lights that repeats. */
class Relief {
  readonly n = TUNING.size;
  readonly high = new Float32Array(this.n ** 2);
  readonly tone = new Float32Array(this.n ** 2).fill(0.5);
  readonly light = new Float32Array(this.n ** 2);
  each(x: number, y: number, w: number, h: number, put: (i: number, s: number, t: number) => void) {
    const { n } = this;
    const [x0, y0, x1, y1] = [x, y, x + w, y + h].map(Math.round) as [
      number,
      number,
      number,
      number,
    ];
    for (let q = y0; q < y1; q++)
      for (let p = x0; p < x1; p++) {
        const i = ((q % n) + n) % n;
        put(
          i * n + (((p % n) + n) % n),
          Math.min(p - x0, x1 - 1 - p),
          Math.min(q - y0, y1 - 1 - q),
        );
      }
  }
  box(x: number, y: number, w: number, h: number, high: number, tone?: number) {
    this.each(x, y, w, h, (i) => {
      this.high[i] = high;
      if (tone !== undefined) this.tone[i] = tone;
    });
  }
  add(x: number, y: number, w: number, h: number, by: number) {
    this.each(x, y, w, h, (i) => {
      this.high[i] = this.high[i]! + by;
    });
  }
  /** A line of pipe, round on top. */
  pipe(x: number, y: number, w: number, h: number, high: number, tone: number) {
    const half = Math.min(w, h) / 2;
    this.each(x, y, w, h, (i, s, t) => {
      const k = ((w < h ? s : t) + 0.5) / half;
      const own = high - 0.16 * (1 - Math.min(1, k)) ** 2;
      if (own > this.high[i]!) {
        this.high[i] = own;
        this.tone[i] = tone;
      }
    });
  }
  /** The mean of the heights in a square round each place. */
  private mean(r: number): Float32Array {
    const { n } = this;
    let from = this.high;
    for (const [step, line] of [
      [1, n],
      [n, 1],
    ] as const) {
      const to = new Float32Array(n * n);
      for (let k = 0; k < n; k++) {
        let sum = 0;
        for (let i = -r; i <= r; i++) sum += from[k * line + ((i + n) % n) * step]!;
        for (let i = 0; i < n; i++) {
          to[k * line + i * step] = sum / (2 * r + 1);
          sum +=
            from[k * line + ((i + r + 1) % n) * step]! - from[k * line + ((i - r + n) % n) * step]!;
        }
      }
      from = to;
    }
    return from;
  }
  /** Two pictures: the lean of the surface, its height and how open it lies; and its tone and its light. */
  done(steep: number): [DataTexture, DataTexture] {
    const { n, high } = this;
    const [near, wide] = TUNING.shade.map((r) => this.mean(r)) as [Float32Array, Float32Array];
    const [a, b] = [new Uint8Array(n * n * 4), new Uint8Array(n * n * 4)];
    const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const i = y * n + x;
        const at = (p: number, q: number) => high[((y + q + n) % n) * n + ((x + p + n) % n)]!;
        const [dx, dy] = [(at(-1, 0) - at(1, 0)) * steep, (at(0, -1) - at(0, 1)) * steep];
        const l = Math.hypot(dx, dy, 1);
        const under =
          Math.max(0, near[i]! - high[i]!) * 2.2 + Math.max(0, wide[i]! - high[i]!) * 1.8;
        a.set(
          [byte((dx / l) * 0.5 + 0.5), byte((dy / l) * 0.5 + 0.5), byte(high[i]!), byte(1 - under)],
          i * 4,
        );
        b.set([byte(this.tone[i]!), byte(this.light[i]!), 0, 255], i * 4);
      }
    return [picture(a), picture(b)];
  }
}
type Cell = [x: number, y: number, w: number, h: number];

/** Cuts a square again and again, never in the same proportion. */
function cells(least: number, more: number, float: () => number): Cell[] {
  const out: Cell[] = [];
  const cut = ([x, y, w, h]: Cell) => {
    const isWide = w > h * (0.7 + 0.6 * float());
    const long = isWide ? w : h;
    if (long < least * 2 || (long < least * more && float() < 0.3)) {
      out.push([x, y, w, h]);
      return;
    }
    const k = Math.round(long * (0.28 + 0.44 * float()));
    if (isWide) {
      cut([x, y, k, h]);
      cut([x + k, y, w - k, h]);
    } else {
      cut([x, y, w, k]);
      cut([x, y + k, w, h - k]);
    }
  };
  cut([0, 0, TUNING.size, TUNING.size]);
  return out;
}

function works(): [DataTexture, DataTexture] {
  const { least, high, runs, lamps, steep } = TUNING.works;
  const n = TUNING.size;
  const rng = makeRng(derive(0, 'enemy-works'));
  const r = new Relief();
  const some = (a: number, b: number) => a + (b - a) * rng.float();
  const whole = (a: number, b: number) => Math.floor(some(a, b + 0.999));
  for (const [x, y, w, h] of cells(least, 4, () => rng.float())) {
    const z = some(high[0], high[1]);
    const tone = some(0.3, 0.75);
    r.box(x + 2, y + 2, w - 3, h - 3, z, tone);
    const isWide = w > h;
    const dice = rng.float();
    if (dice < 0.2) {
      // Thin ribs, broken into lengths that differ.
      const each = whole(4, 7);
      const lines = Math.floor(((isWide ? h : w) - 8) / each);
      for (let i = 0; i < lines; i++) {
        const long = (isWide ? w : h) - 8;
        const from = long * some(0, 0.3);
        const size = long * some(0.4, 1) - from;
        const [p, q] = [4 + i * each, 4 + from];
        if (isWide) r.box(x + q, y + p, size, each - 2, z + 0.24, tone * 0.8);
        else r.box(x + p, y + q, each - 2, size, z + 0.24, tone * 0.8);
      }
    } else if (dice < 0.42) {
      const lines = whole(2, 6);
      for (let i = 0; i < lines; i++) {
        const [thick, k] = [whole(3, 8), rng.float()];
        if (isWide) r.pipe(x, y + 3 + k * (h - 12), w, thick, z + some(0.12, 0.3), some(0.4, 0.95));
        else r.pipe(x + 3 + k * (w - 12), y, thick, h, z + some(0.12, 0.3), some(0.4, 0.95));
      }
      for (let i = whole(1, 3); i > 0; i--) {
        const k = rng.float();
        if (isWide) r.box(x + k * w, y + 2, whole(3, 7), h - 4, z + 0.34, 0.6);
        else r.box(x + 2, y + k * h, w - 4, whole(3, 7), z + 0.34, 0.6);
      }
    } else if (dice < 0.6) {
      // A pit with a floor of its own.
      r.box(x + 5, y + 5, w - 10, h - 10, 0.02, 0.2);
      for (let i = whole(4, 12); i > 0; i--)
        r.box(
          x + 6 + rng.float() * (w - 18),
          y + 6 + rng.float() * (h - 18),
          whole(3, 14),
          whole(3, 14),
          some(0.08, 0.3),
          some(0.3, 0.7),
        );
    } else if (dice < 0.9) {
      for (let i = Math.round((w * h) / 190); i > 0; i--) {
        const [p, q] = [whole(3, Math.min(26, w * 0.5)), whole(3, Math.min(22, h * 0.5))];
        const [a, b] = [x + 3 + rng.float() * (w - p - 6), y + 3 + rng.float() * (h - q - 6)];
        const up = z + some(0.05, 0.34);
        r.box(a, b, p, q, up, some(0.3, 0.9));
        if (p > 9 && q > 9)
          r.box(a + 3, b + 3, p - 6, q - 6, up + (rng.float() < 0.5 ? 0.1 : -0.12));
      }
    }
  }
  // Conduits run over all of it, and turn at right angles.
  for (let i = 0; i < runs; i++) {
    let [x, y] = [rng.float() * n, rng.float() * n];
    const [thick, up, tone] = [whole(3, 9), some(0.55, 0.9), some(0.45, 1)];
    for (let k = whole(2, 5); k > 0; k--) {
      const long = some(40, 300);
      if (k % 2) {
        r.pipe(x, y, long, thick, up, tone);
        x += long - thick;
      } else {
        r.pipe(x, y, thick, long, up, tone);
        y += long - thick;
      }
    }
  }
  // Lamps: small, in short rows, a little sunk.
  for (let i = 0; i < lamps; i++) {
    const [x, y] = [rng.float() * n, rng.float() * n];
    const many = whole(1, 5);
    const isWide = rng.float() < 0.7;
    const bright = 0.25 + 0.75 * rng.float() ** 2;
    const [w, h] = isWide ? [many * 6 + 3, 7] : [7, many * 6 + 3];
    r.box(x, y, w, h, 0.3, 0.12);
    for (let k = 0; k < many; k++) {
      const [p, q] = isWide ? [x + 3 + k * 6, y + 2] : [x + 2, y + 3 + k * 6];
      const on = rng.float() < 0.85 ? bright : bright * 0.2;
      r.each(p, q, isWide ? 3 : 2, isWide ? 2 : 3, (j) => {
        r.light[j] = on;
      });
    }
  }
  return r.done(steep);
}

function armour(): [DataTexture, DataTexture] {
  const { least, nests, steep } = TUNING.armour;
  const n = TUNING.size;
  const rng = makeRng(derive(0, 'enemy-armour'));
  const r = new Relief();
  const some = (a: number, b: number) => a + (b - a) * rng.float();
  const whole = (a: number, b: number) => Math.floor(some(a, b + 0.999));
  r.high.fill(0.6);
  for (const [x, y, w, h] of cells(least, 5, () => rng.float())) {
    r.box(x, y, w, h, 0.6 + some(-0.035, 0.035), some(0.32, 0.68));
    // Not every joint shows.
    if (rng.float() < 0.62) r.add(x, y, w * (rng.float() < 0.3 ? some(0.4, 0.9) : 1), 1, -0.22);
    if (rng.float() < 0.62) r.add(x, y, 1, h * (rng.float() < 0.3 ? some(0.4, 0.9) : 1), -0.22);
    if (rng.float() < 0.25) {
      // A plate in the plate, with a stepped corner.
      const [p, q] = [w * some(0.35, 0.7), h * some(0.35, 0.7)];
      const [a, b] = [x + some(0.08, 0.25) * w, y + some(0.08, 0.25) * h];
      r.add(a, b, p, q, 0.05);
      r.add(a + p * 0.6, b + q, p * 0.4, q * 0.3, 0.05);
    }
  }
  // Small things stand in nests, and leave the rest of the plate alone.
  for (let i = 0; i < nests; i++) {
    const [x, y] = [rng.float() * n, rng.float() * n];
    const dice = rng.float();
    if (dice < 0.3) {
      const [w, lines] = [whole(12, 44), whole(3, 8)];
      r.box(x - 2, y - 2, w + 4, lines * 3 + 3, 0.5, 0.4);
      for (let k = 0; k < lines; k++) r.box(x, y + k * 3, w, 1, 0.12, 0.1);
    } else if (dice < 0.5) {
      for (let k = whole(4, 14); k > 0; k--) r.box(x + k * 7, y, 3, 2, 0.15, 0.1);
    } else {
      for (let k = whole(3, 10); k > 0; k--) {
        const [p, q] = [whole(4, 22), whole(4, 14)];
        const [a, b] = [x + rng.float() * 70, y + rng.float() * 44];
        const up = rng.float() < 0.5 ? 0.1 : -0.12;
        r.box(a, b, p, q, 0.42, 0.3);
        r.box(a + 1, b + 1, p - 2, q - 2, 0.6 + up, some(0.3, 0.75));
        if (up < 0 && p > 9) r.box(a + 3, b + 3, p - 6, Math.max(1, q - 6), 0.62, 0.55);
      }
    }
  }
  return r.done(steep);
}

/** Noise that repeats: `x` and `y` cells across the square. */
function noise(x: number, y: number, float: () => number): Float32Array {
  const n = TUNING.size;
  const grid = Float32Array.from({ length: x * y }, () => float());
  const out = new Float32Array(n * n);
  const ease = (t: number) => t * t * (3 - 2 * t);
  for (let q = 0; q < n; q++) {
    const v = (q / n) * y;
    const [j, t] = [Math.floor(v), ease(v % 1)];
    const [r0, r1] = [j * x, ((j + 1) % y) * x];
    for (let p = 0; p < n; p++) {
      const u = (p / n) * x;
      const [i, k] = [Math.floor(u), ease(u % 1)];
      const i1 = (i + 1) % x;
      const top = grid[r0 + i]! * (1 - k) + grid[r0 + i1]! * k;
      const low = grid[r1 + i]! * (1 - k) + grid[r1 + i1]! * k;
      out[q * n + p] = top * (1 - t) + low * t;
    }
  }
  return out;
}

/**
 * The metal itself. Red: clouds in its polish. Green: the way it was rolled. Blue: grain and pits. Alpha: hairlines and places where it
 * was handled, brighter than the rest.
 */
function metal(): DataTexture {
  const { hairs, marks } = TUNING.metal;
  const n = TUNING.size;
  const rng = makeRng(derive(0, 'enemy-metal'));
  const float = () => rng.float();
  const sum = (list: readonly (readonly [number, number, number])[]) => {
    const out = new Float32Array(n * n);
    for (const [x, y, k] of list) {
      const one = noise(x, y, float);
      for (let i = 0; i < one.length; i++) out[i] = out[i]! + one[i]! * k;
    }
    return out;
  };
  const clouds = sum([
    [5, 4, 0.34],
    [11, 13, 0.26],
    [29, 27, 0.2],
    [70, 64, 0.12],
    [160, 150, 0.08],
  ]);
  const rolled = sum([
    [5, 128, 0.2],
    [11, 300, 0.34],
    [23, 512, 0.46],
  ]);
  const grain = sum([
    [256, 256, 0.3],
    [512, 512, 0.7],
  ]);
  const seen = new Float32Array(n * n);
  const dot = (x: number, y: number, by: number) => {
    const i = (((Math.round(y) % n) + n) % n) * n + (((Math.round(x) % n) + n) % n);
    seen[i] = Math.min(1, seen[i]! + by);
  };
  for (let h = 0; h < hairs; h++) {
    // Most run the way it was rolled, a few do not.
    const turn = (rng.float() - 0.5) * (rng.float() < 0.85 ? 0.12 : 2.4);
    let [x, y] = [rng.float() * n, rng.float() * n];
    const long = 8 + 130 * rng.float() ** 3;
    const by = 0.15 + 0.6 * rng.float() ** 2;
    for (let i = 0; i < long; i++) {
      dot(x, y, by * Math.sin((i / long) * Math.PI));
      x += 1;
      y += turn;
    }
  }
  for (let m = 0; m < marks; m++) {
    const [x, y, r] = [rng.float() * n, rng.float() * n, 8 + 40 * rng.float()];
    for (let q = -r; q < r; q++)
      for (let p = -r; p < r; p++) {
        const far = Math.hypot(p, q * 1.8) / r;
        if (far < 1) dot(x + p, y + q, 0.22 * (1 - far) * (0.4 + rng.float()));
      }
  }
  const data = new Uint8Array(n * n * 4);
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let i = 0; i < n * n; i++)
    data.set(
      [
        byte((clouds[i]! - 0.5) * 1.7 + 0.5),
        byte((rolled[i]! - 0.5) * 1.4 + 0.5),
        byte(grain[i]!),
        byte(seen[i]!),
      ],
      i * 4,
    );
  return picture(data);
}
function picture(data: Uint8Array<ArrayBuffer>): DataTexture {
  const t = new DataTexture(data, TUNING.size, TUNING.size, RGBAFormat, UnsignedByteType);
  Object.assign(t, { magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter });
  Object.assign(t, { generateMipmaps: true, anisotropy: 8, needsUpdate: true });
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

interface Engraved {
  works: [DataTexture, DataTexture];
  armour: [DataTexture, DataTexture];
  metal: DataTexture;
}
let made: Engraved | null = null;
/** All of it, painted the first time that someone asks. */
export function engraved(): Engraved {
  made ??= { works: works(), armour: armour(), metal: metal() };
  return made;
}
