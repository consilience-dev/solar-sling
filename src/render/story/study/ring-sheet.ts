import type { Vector3 } from 'three';
import type { Rng } from '@/contracts/core-api';
import { KIND } from './look';
import type { Look, Place, Range } from './ring-kit';
import type { Skin } from './shell';

/**
 * Long armour. A sheet runs on without a break for hundreds of metres, so that the light runs along it. It bends softly, but where
 * the body under it has an edge, it has one too. Each lies over the last with a thin lip, whose line sweeps across the hull at a slant.
 */
const TUNING = {
  /** The slope at its edge: how wide, and how far it falls. */
  edge: { wide: 0.7, falls: 0.34, foot: 0.14 },
  /** How far a face between two edges swells, as a share of its width. */
  swell: 0.022,
  /** Points: how far apart along, in units, and how many across each face. */
  step: 4,
  across: 6,
  /** How far a sheet runs on under the next one, how high its lip stands, and how far behind it the lip has levelled out. */
  tuck: 3,
  /** How thin a sheet may be where it begins, and how far the one below it goes on there. */
  tip: [1.7, 3],
  lip: 1.7,
  levels: 40,
  /** The dark line along the foot of a lip: how wide, and how far over the sheet below it lies. */
  gap: { wide: 1.0, over: 0.12, tone: 0.07 },
} as const;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (t: number) => Math.min(1, Math.max(0, t));

export interface Sheet {
  /** From where to where along, and its two sides there. */
  along: Range;
  low: (u: number) => number;
  top: (u: number) => number;
  /** How high it stands, and how far below the surface the wall at each of its sides reaches. */
  high: (u: number, v: number) => number;
  deep: (u: number, isTop: boolean) => number;
  /** Whether a side lies over another sheet there, how high that one stands, and how wide the dark line on it is. */
  over?: (u: number, isTop: boolean) => Range | null;
  /** How many units one step along is. */
  scale: number;
  look: Look;
  /** How far apart its points are along, if it is small. */
  step?: number;
  swell?: number;
}
/** How many units one step across is at a place. */
const wideAt = (place: Place, u: number, v: number) =>
  place(u, v + 1e-3, 0).distanceTo(place(u, v - 1e-3, 0)) / 2e-3;

/** One sheet. */
export function sheet(to: Skin, place: Place, s: Sheet): void {
  const { edge, across } = TUNING;
  const { along, low, top, high, deep, scale, look } = s;
  const size = (along[1] - along[0]) * scale;
  const many = Math.max(6, Math.ceil(size / (s.step ?? TUNING.step)));
  const us = Array.from({ length: many + 1 }, (_, i) => mix(along[0], along[1], i / many));
  // Where it is wide enough to have two edges.
  const rows = us
    .map((u) => {
      const [a, b] = [low(u), top(u)];
      const [ea, eb] = [
        edge.wide / wideAt(place, u, a + 1e-2),
        edge.wide / wideAt(place, u, b - 1e-2),
      ];
      return { u, a, b, p: a + ea, q: b - eb };
    })
    .filter((r) => r.q - r.p > 1e-3);
  if (rows.length < 2) return;
  const mid = rows[rows.length >> 1]!;
  const vm = (mid.p + mid.q) / 2;
  const wide = wideAt(place, mid.u, Math.floor(vm) + 0.5);
  const swell = s.swell ?? TUNING.swell;
  const at = (u: number, v: number, h: number) => {
    const t = v - Math.floor(v);
    return place(u, v, h + swell * wideAt(place, u, Math.floor(v) + 0.5) * 4 * t * (1 - t));
  };
  const skin = (u: number, v: number): Range => [(u - mid.u) * scale, (v - vm) * wide];
  const way = (u: number, v: number) => place(u, v, 1).sub(place(u, v, 0));
  const lay = (
    points: { u: number; v: number; h: number; tone: number }[][],
    out: Vector3,
    side = 0,
  ) =>
    to.grid(
      points.map((r) => r.map((p) => at(p.u, p.v, p.h))),
      (i, j) => {
        const p = points[i]![j]!;
        const [x, y] = skin(p.u, p.v);
        return [x, y + side * (high(p.u, p.v) - p.h)];
      },
      { ...look, tone: (i, j) => look.tone * points[i]![j]!.tone },
      out,
    );
  // Its face, one stretch between each two edges of the body.
  const [f0, f1] = [
    Math.floor(Math.min(...rows.map((r) => r.p))),
    Math.ceil(Math.max(...rows.map((r) => r.q))),
  ];
  for (let f = f0; f < f1; f++) {
    const span = (r: (typeof rows)[number]): Range => [Math.max(r.p, f), Math.min(r.q, f + 1)];
    const own = rows.filter((r) => span(r)[1] - span(r)[0] > 1e-4);
    if (own.length < 2) continue;
    // Its ends run out in a point where the edge of the sheet leaves this stretch.
    const [i0, i1] = [rows.indexOf(own[0]!), rows.indexOf(own.at(-1)!)];
    const all = rows.slice(Math.max(0, i0 - 1), i1 + 2);
    const c = own[own.length >> 1]!;
    const v = (span(c)[0] + span(c)[1]) / 2;
    lay(
      all.map((r) => {
        let [a, b] = span(r);
        if (b < a) a = b = Math.min(f + 1, Math.max(f, r.q < f ? f : r.p > f + 1 ? f + 1 : a));
        return Array.from({ length: across + 1 }, (_, j) => {
          const x = mix(a, b, j / across);
          return { u: r.u, v: x, h: high(r.u, x), tone: 1 };
        });
      }),
      way(c.u, v),
    );
  }
  // Its two sides: a narrow slope that catches the light, and a wall that goes down into the dark.
  for (const isTop of [false, true]) {
    const line = (r: (typeof rows)[number]) =>
      (isTop ? [r.q, r.b] : [r.p, r.a]) as [number, number];
    if (s.over)
      for (let i = 0; i < rows.length - 1; i++) {
        const [r, q] = [rows[i]!, rows[i + 1]!];
        const [h0, h1] = [s.over(r.u, isTop), s.over(q.u, isTop)];
        if (h0 === null || h1 === null) continue;
        const { over, tone } = TUNING.gap;
        const dark = (e: (typeof rows)[number], [h, w]: Range) => {
          const v = line(e)[1];
          const d = ((isTop ? 1 : -1) * w) / wideAt(place, e.u, v + (isTop ? 1e-2 : -1e-2));
          return [0, 1].map((k) => ({ u: e.u, v: v + d * k, h: h + over, tone }));
        };
        lay([dark(r, h0), dark(q, h1)], way(r.u, line(r)[1]));
      }
    // A sheet may run right round a body: so each stretch is told its own way out.
    const each = 24;
    for (let i = 0; i < rows.length - 1; i += each) {
      const part = rows.slice(i, i + each + 1);
      const m = part[part.length >> 1]!;
      const [x, y] = line(m);
      const off = place(m.u, y, 0)
        .sub(place(m.u, x, 0))
        .normalize();
      lay(
        part.map((r) => {
          const [p, q] = line(r);
          return [
            { u: r.u, v: p, h: high(r.u, p), tone: 1.12 },
            { u: r.u, v: q, h: high(r.u, p) - edge.falls, tone: 1.12 },
          ];
        }),
        way(m.u, x).add(off),
      );
      lay(
        part.map((r) => {
          const [p, q] = line(r);
          const h = high(r.u, p) - edge.falls;
          return [
            { u: r.u, v: q, h, tone: 0.55 },
            { u: r.u, v: q, h: Math.max(h - 1.2, -deep(r.u, isTop)), tone: 0.4 },
            { u: r.u, v: q, h: -deep(r.u, isTop), tone: edge.foot },
          ];
        }),
        off,
        isTop ? 1 : -1,
      );
    }
  }
}

export interface Sweep {
  along: Range;
  /** The strip that is clad, and where its two sides run, if they do not run straight. */
  wide: Range;
  low?: (u: number) => number;
  top?: (u: number) => number;
  /** How far apart the lips are, and how long one takes to cross the strip, in units. */
  every: Range;
  slant: number;
  /** Whether they climb the other way. */
  isBack?: boolean;
  /** How high the armour stands, and how deep its walls go where it ends over machinery. */
  base: number;
  deep: number;
  scale: number;
  lip?: number;
}
/** Where a soft step from 0 to 1 has a value. */
const unstep = (t: number) => 0.5 - Math.sin(Math.asin(1 - 2 * clamp(t)) / 3);
const step = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t));

/** Clads a strip of a body in sheets, each of which sweeps out from under the next. */
export function sweep(to: Skin, place: Place, s: Sweep, rng: Rng): void {
  const { tuck, levels, tip } = TUNING;
  const { wide, along, every, scale, base, deep, isBack = false } = s;
  const lip = s.lip ?? TUNING.lip;
  const [v0, v1] = wide;
  const [low, top] = [s.low ?? (() => v0), s.top ?? (() => v1)];
  const slant = s.slant / scale;
  const share = (v: number) => (isBack ? (v1 - v) / (v1 - v0) : (v - v0) / (v1 - v0));
  const line = (from: number, u: number) => {
    const t = step((u - from) / slant);
    return isBack ? mix(v1, v0, t) : mix(v0, v1, t);
  };
  const starts = [along[0] - slant];
  while (starts.at(-1)! < along[1]) starts.push(starts.at(-1)! + rng.range(...every) / scale);
  for (let k = 0; k + 1 < starts.length; k++) {
    const [from, next] = [starts[k]!, starts[k + 1]! + tuck / scale];
    const isFirst = k === 0;
    const isLast = starts[k + 1]! >= along[1];
    // A point too thin to have two edges is not drawn. Where one would be, the sheet beside it goes all the way.
    const [start, end] = isBack ? [v1, v0] : [v0, v1];
    const isThin = (u: number, v: number, side: number, least: number) =>
      Math.abs(v - side) * wideAt(place, u, side + (side === v0 ? 0.01 : -0.01)) < least;
    const ahead = (u: number) => {
      const v = isFirst ? end : line(from, u);
      return isThin(u, v, end, tip[0]) ? end : v;
    };
    const behind = (u: number) => {
      const v = isLast ? start : line(next, u);
      return isThin(u, v, start, tip[1]) ? start : v;
    };
    const a = (u: number) => Math.max(low(u), isBack ? ahead(u) : behind(u));
    const b = (u: number) => Math.min(top(u), isBack ? behind(u) : ahead(u));
    const isEdge = (u: number, isTop: boolean) =>
      isTop ? b(u) > top(u) - 1e-6 : a(u) < low(u) + 1e-6;
    sheet(to, place, {
      along: [Math.max(along[0], from), Math.min(along[1], next + slant)],
      ...{ low: a, top: b, scale },
      high: (u, v) => {
        const d = isFirst ? 1e3 : Math.max(0, (u - from - slant * unstep(share(v))) * scale);
        // Toward the sides of the strip it sinks away, so that the outline of the hull runs on without a step.
        const t = share(v);
        return (
          base +
          lip *
            step(((u - along[0]) * scale) / 24 + 0.1) *
            Math.exp(-d / levels) *
            mix(0.2, 1, step(5 * Math.min(t, 1 - t)))
        );
      },
      deep: (u, isTop) => (isEdge(u, isTop) ? deep : 0.4 - base),
      over: (u, isTop) => {
        if (isTop === isBack || isEdge(u, isTop)) return null;
        const t = share(isTop ? b(u) : a(u));
        return [
          base,
          TUNING.gap.wide * Math.min(1, lip * 0.6) * mix(0.12, 1, step(4 * Math.min(t, 1 - t))),
        ];
      },
      look: {
        lot: rng.float(),
        kind: rng.float() < 0.25 ? KIND.titanium : KIND.ceramic,
        tone: rng.range(0.88, 1.06),
      },
    });
  }
}
