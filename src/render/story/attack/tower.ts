import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Matrix4, Vector3 } from 'three';
import type { makeRng } from '@/core/prng';

/**
 * The round tower with the bridge in it. It is one outline that is turned about the middle of the room, in metres: ahead
 * is -z, and the room's floor is at 0. Outlines run from the foot up, how far out and how high.
 */
type Point = readonly [number, number];
/** Points on a part of an ellipse: its middle, how wide and high it is, and from which angle to which. */
function arc(
  mid: Point,
  wide: number,
  high: number,
  from: number,
  to: number,
  many: number,
): Point[] {
  return Array.from({ length: many + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / many;
    return [mid[0] + wide * Math.cos(a), mid[1] + high * Math.sin(a)] as const;
  });
}
const QUARTER = Math.PI / 2;
const TUNING = {
  /** The middle of the room, along the ship, and the room's back wall as an angle from ahead. */
  middle: -0.5,
  back: 2.22,
  around: 144,
  plate: {
    high: 1.9,
    long: [2.4, 7.5],
    gap: 0.045,
    thick: [0.07, 0.17],
    tones: [0.86, 1.08],
    dark: 0.05,
  },
  /** Two parts of an outline that meet at less than this are one smooth curve. */
  smooth: 0.75,
  slit: { wide: 0.6, high: 0.36, apart: 0.86, each: 3.4, lit: 0.84 },
  /** Its wall below the glass, and the roof above it. */
  under: [
    [15.6, -28],
    [16, -21],
    [11.6, -17],
    [8.9, -12.6],
    [7.7, -8.6],
    [7.7, -5.2],
    [8.5, -2.2],
    [9.7, 0.1],
    [10.1, 0.78],
  ],
  over: [
    [11.3, 3.1],
    [12.3, 3.3],
    [12.3, 3.7],
    [11.2, 4],
    [8.8, 4],
    ...arc([0.02, 4.3], 8.6, 1.8, 0, QUARTER, 7),
  ],
  /** The glass: its foot and its top. */
  glass: [
    [10, 0.75],
    [11.3, 3.15],
  ],
  /** Rows of windows: how high, and how many of the places round it have one. */
  rows: [
    [-1.5, 0.95],
    [-4.2, 0.8],
    [-7, 0.65],
    [-10, 0.5],
  ],
  bars: 28,
  /** Fins up its side: how many, how deep at the foot and at the top, how thick, and how high they go. */
  fins: { many: 12, deep: [2.8, 0.45], thick: 0.42, top: 0.4 },
} as const;

export interface Tower {
  armour: BufferGeometry[];
  dark: BufferGeometry[];
  lit: BufferGeometry[];
  bars: BufferGeometry[];
  panes: BufferGeometry[];
  /** The room's floor and ceiling. */
  room: BufferGeometry[];
}
type Rng = ReturnType<typeof makeRng>;
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** Collects faces with a direction at each corner. */
class Skin {
  private readonly at: number[] = [];
  private readonly way: number[] = [];
  private readonly on: number[] = [];
  private readonly tint: number[] = [];
  /** A face seen from the side its corners turn left on; its place on the surface, in metres, and its tone. */
  add(p: readonly Vector3[], n: readonly Vector3[], uv: readonly Point[], tone: number): void {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.at.push(...p[i]!.toArray());
      this.way.push(...n[i]!.toArray());
      this.on.push(...uv[i]!);
      this.tint.push(tone, tone, tone);
    }
  }
  flat(p: readonly Vector3[], tone: number): void {
    const n = p[1]!.clone().sub(p[0]!).cross(p[3]!.clone().sub(p[0]!)).normalize();
    const uv = p.map((q) => [q.x + q.z, q.y] as Point);
    this.add(p, [n, n, n, n], uv, tone);
  }
  done(hasTones: boolean): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.at, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.way, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.on, 2));
    if (hasTones) g.setAttribute('color', new Float32BufferAttribute(this.tint, 3));
    return g;
  }
}

export function roundTower(rng: Rng): Tower {
  const { middle, back, around, plate, smooth, slit, fins } = TUNING;
  const [armour, dark, lit, glass, room] = [0, 0, 0, 0, 0].map(() => new Skin()) as [
    Skin,
    Skin,
    Skin,
    Skin,
    Skin,
  ];
  const place = (r: number, y: number, a: number) =>
    v(r * Math.sin(a), y, middle - r * Math.cos(a));
  const facing = ([r, y]: Point, a: number) => v(r * Math.sin(a), y, -r * Math.cos(a)).normalize();

  /** One outline, plated: rows of curved plates of many lengths. */
  const plated = (line: readonly Point[]) => {
    const parts = line.slice(1).map((b, i) => {
      const a = line[i]!;
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return { a, b, long, out: [(b[1] - a[1]) / long, (a[0] - b[0]) / long] as Point };
    });
    const mixed = (one: Point, two?: Point): Point => {
      if (!two || one[0] * two[0] + one[1] * two[1] < smooth) return one;
      const l = Math.hypot(one[0] + two[0], one[1] + two[1]);
      return [(one[0] + two[0]) / l, (one[1] + two[1]) / l];
    };
    let up = 0;
    parts.forEach(({ a, b, long, out }, i) => {
      const [low, high] = [mixed(out, parts[i - 1]?.out), mixed(out, parts[i + 1]?.out)];
      const at = (k: number): Point => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
      const way = (k: number): Point => [
        low[0] + (high[0] - low[0]) * k,
        low[1] + (high[1] - low[1]) * k,
      ];
      const step = (Math.PI * 2) / around;
      const rows = Math.max(1, Math.round(long / plate.high));
      const face = (
        skin: Skin,
        k0: number,
        k1: number,
        a0: number,
        a1: number,
        far: number,
        tone: number,
      ) => {
        const corner = (k: number, t: number) => {
          const n = facing(way(k), t);
          return [place(...at(k), t).addScaledVector(n, far), n] as const;
        };
        const four = [corner(k0, a0), corner(k1, a0), corner(k1, a1), corner(k0, a1)];
        const r = (a[0] + b[0]) / 2;
        const uv: Point[] = [
          [a0 * r, up + k0 * long],
          [a0 * r, up + k1 * long],
          [a1 * r, up + k1 * long],
          [a1 * r, up + k0 * long],
        ];
        skin.add(
          four.map((q) => q[0]),
          four.map((q) => q[1]),
          uv,
          tone,
        );
        return four.map((q) => q[0]);
      };
      for (let t = 0; t < around; t += 2) face(dark, 0, 1, t * step, (t + 2) * step, 0, 1);
      for (let j = 0; j < rows; j++)
        for (let t = 0; t < around; ) {
          const wide = Math.max(a[0], b[0]) * step;
          const want = Math.round((rng.range(plate.long[0], plate.long[1]) / wide) | 0) || 1;
          const many = around - t - want < want / 2 ? around - t : Math.min(want, around - t);
          const [k0, k1] = [j / rows + plate.gap / long, (j + 1) / rows - plate.gap / long];
          const gap = plate.gap / Math.max(1, (a[0] + b[0]) / 2);
          const far = rng.range(plate.thick[0], plate.thick[1]);
          const tone = rng.float() < plate.dark ? 0.45 : rng.range(plate.tones[0], plate.tones[1]);
          for (let s = 0; s < many; s++) {
            const [a0, a1] = [
              (t + s) * step + (s === 0 ? gap : 0),
              (t + s + 1) * step - (s === many - 1 ? gap : 0),
            ];
            const top = face(armour, k0, k1, a0, a1, far, tone);
            const [p, q, r, u] = top as [Vector3, Vector3, Vector3, Vector3];
            const foot = [
              place(...at(k0), a0),
              place(...at(k1), a0),
              place(...at(k1), a1),
              place(...at(k0), a1),
            ] as const;
            armour.flat([foot[0], p, u, foot[3]], tone);
            armour.flat([q, foot[1], foot[2], r], tone);
            if (s === 0) armour.flat([foot[0], foot[1], q, p], tone);
            if (s === many - 1) armour.flat([u, r, foot[2], foot[3]], tone);
          }
          t += many;
        }
      // Windows in rows, three by three, along the curve.
      for (const [y, share] of TUNING.rows) {
        if (y <= Math.min(a[1], b[1]) || y > Math.max(a[1], b[1]) || Math.abs(out[0]) < 0.5)
          continue;
        const k = (y - a[1]) / (b[1] - a[1]);
        const r = at(k)[0];
        const places = Math.floor((Math.PI * 2 * r) / slit.each);
        for (let p = 0; p < places; p++) {
          if (rng.float() > share) continue;
          for (const w of [-1, 0, 1]) {
            const mid = (p / places) * Math.PI * 2 + (w * slit.apart) / r;
            const put = (skin: Skin, wide: number, high: number, far: number) =>
              face(
                skin,
                k - high / 2 / long,
                k + high / 2 / long,
                mid - wide / 2 / r,
                mid + wide / 2 / r,
                far,
                1,
              );
            put(dark, slit.wide + 0.14, slit.high + 0.14, plate.thick[1] + 0.02);
            if (rng.float() < slit.lit) put(lit, slit.wide, slit.high, plate.thick[1] + 0.035);
          }
        }
      }
      up += long;
    });
  };
  plated(TUNING.under);
  plated(TUNING.over);

  // The glass runs round the front and the sides; behind the room's back wall it is dark.
  const [foot, top] = TUNING.glass;
  const bars: BufferGeometry[] = [];
  const beam = (a: Vector3, b: Vector3, wide: number, high: number) => {
    const g = new BoxGeometry(wide, high, a.distanceTo(b));
    const m = new Matrix4().lookAt(a, b, Math.abs(b.y - a.y) > 0.9 ? v(1, 0, 0) : v(0, 1, 0));
    return g.applyMatrix4(m.setPosition(a.clone().lerp(b, 0.5)));
  };
  for (let t = 0; t < around; t++) {
    const [a0, a1] = [t, t + 1].map((k) => (k / around) * Math.PI * 2 - Math.PI) as [
      number,
      number,
    ];
    const four = [place(...foot, a0), place(...top, a0), place(...top, a1), place(...foot, a1)];
    const isBack = Math.min(Math.abs(a0), Math.abs(a1)) > back;
    (isBack ? dark : glass).flat(four, 1);
    // Inside, the room is closed there.
    if (isBack) room.flat([...four].reverse(), 1);
    for (const [skin, r, y, isUp] of [
      [room, foot[0], 0.82, true],
      [room, top[0], 3.12, false],
    ] as const) {
      const [m, p, q] = [v(0, y, middle), place(r, y, a0), place(r, y, a1)];
      skin.flat(isUp ? [m, q, p, p] : [m, p, q, q], 1);
    }
  }
  for (let i = 0; i < TUNING.bars; i++) {
    const a = ((i + 0.5) / TUNING.bars) * Math.PI * 2 - Math.PI;
    bars.push(beam(place(...foot, a), place(...top, a), 0.11, 0.2));
  }

  // Slim fins run up its side and lean out under the glass, like the ribs of a sail.
  const line = TUNING.under.filter(([, y]) => y < fins.top);
  for (let i = 0; i < fins.many; i++) {
    const a = ((i + 0.5) / fins.many) * Math.PI * 2;
    const side = v(Math.cos(a), 0, Math.sin(a)).multiplyScalar(fins.thick / 2);
    const spots = line.map(([r, y], k) => {
      const deep = fins.deep[0] + ((fins.deep[1] - fins.deep[0]) * k) / (line.length - 1);
      return [place(r - 0.1, y, a), place(r + deep, y + deep * 0.25, a)] as const;
    });
    for (let k = 0; k + 1 < spots.length; k++) {
      const [[p, q], [s, u]] = [spots[k]!, spots[k + 1]!];
      const at = (o: Vector3, far: number) => o.clone().addScaledVector(side, far);
      armour.flat([at(p, 1), at(s, 1), at(u, 0.35), at(q, 0.35)], 0.95);
      armour.flat([at(q, -0.35), at(u, -0.35), at(s, -1), at(p, -1)], 0.95);
      armour.flat([at(q, 0.35), at(u, 0.35), at(u, -0.35), at(q, -0.35)], 1.05);
    }
    const [p, q] = spots[spots.length - 1]!;
    const at = (o: Vector3, far: number) => o.clone().addScaledVector(side, far);
    armour.flat([at(p, 1), at(p, -1), at(q, -0.35), at(q, 0.35)], 0.95);
  }
  return {
    ...{ armour: [armour.done(true)], dark: [dark.done(false)], lit: [lit.done(false)] },
    ...{ bars, panes: [glass.done(false)], room: [room.done(false)] },
  };
}
