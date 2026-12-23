import type { GalaxyMap } from '@/contracts';

/**
 * Where things sit on the chart. The galactic centre is at the top, because up is "coreward" in flight too.
 * The leg being chosen gets the most room and the layers beyond it close up toward the centre, so the whole
 * way to dinner is always in view without scrolling.
 */
const TUNING = {
  /** Room for the leg being chosen, against the one after it. */
  nextGap: 2.75,
  /** At most this many times all the later gaps together. */
  nextGapShare: 1.15,
  /** Pixels a system's label needs above the ship, as long as that is at most this share of the chart. */
  nextPixels: 122,
  nextPixelsShare: 0.52,
  /** Each gap further in is this much smaller. */
  shrink: 0.92,
  /** The last gap is this much wider, so the innermost systems keep clear of the diner. */
  dinerRoom: 2.3,
  /** The first gap behind the ship, as a share of the distance to the centre, and how fast the rest shrink. */
  behind: 0.075,
  behindShrink: 0.62,
  /** Sideways reach of the next layer, as a share of its ellipse. Lower is flatter. */
  arc: 0.42,
  /** Nodes keep inside this share of small ellipses near the centre. */
  innerReach: 0.8,
  /** How much a layer narrows on the way in: 1 = not at all. */
  taper: 0.55,
};

export interface Frame {
  width: number;
  height: number;
  /** Screen position of the galactic centre. */
  coreX: number;
  coreY: number;
  /** Screen height of the current layer. */
  shipY: number;
  /** Half the width available to a layer. */
  halfWidth: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface ChartLayout {
  frame: Frame;
  /** Width over height of the galaxy's ellipses. */
  aspect: number;
  /** Distance from the centre on screen for each layer, before the ellipse. Falls to 0. */
  reach: number[];
  /** By node id. */
  nodes: Point[];
}

export function layoutChart(map: GalaxyMap, layer: number, frame: Frame): ChartLayout {
  const T = TUNING;
  const last = map.layers.length - 1;
  const here = Math.min(layer, last);
  const span = Math.max(frame.shipY - frame.coreY, 1);

  const later = Array.from({ length: Math.max(last - here - 1, 0) }, (_, i) => T.shrink ** i);
  if (later.length > 1) later[later.length - 1]! *= T.dinerRoom;
  const laterSum = later.reduce((sum, g) => sum + g, 0);
  const gaps = [later.length ? Math.min(T.nextGap, laterSum * T.nextGapShare) : 1, ...later];
  const least = Math.min(T.nextPixels / span, T.nextPixelsShare);
  if (later.length && (gaps[0] ?? 0) / ((gaps[0] ?? 0) + laterSum) < least)
    gaps[0] = (laterSum * least) / (1 - least);
  const unit = span / gaps.reduce((sum, g) => sum + g, 0);

  const reach = map.layers.map((_, k) => {
    if (k <= here) {
      const back = (1 - T.behindShrink ** (here - k)) / (1 - T.behindShrink);
      return span * (1 + T.behind * back);
    }
    const passed = gaps.slice(0, k - here).reduce((sum, g) => sum + g, 0);
    return Math.max(span - passed * unit, 0);
  });
  reach[last] = last === here ? span : 0;

  const next = reach[Math.min(here + 1, last)] || span;
  const aspect = Math.max(frame.halfWidth / (T.arc * next), 1);
  const nodes = map.nodes.map((node): Point => {
    const d = reach[node.layer] ?? 0;
    const taper = T.taper + (1 - T.taper) * Math.min(d / next, 1);
    const half = Math.min(frame.halfWidth * taper, T.innerReach * aspect * d);
    return pointOn(frame, aspect, d, node.lateral * half);
  });
  return { frame, aspect, reach, nodes };
}

/** The point on the ellipse of size `d` that lies `dx` to the side of the centre, on the near half. */
export function pointOn(frame: Frame, aspect: number, d: number, dx: number): Point {
  const s = d > 0 ? Math.min(Math.abs(dx) / (aspect * d), 1) : 0;
  return { x: frame.coreX + dx, y: frame.coreY + d * Math.sqrt(1 - s * s) };
}

/** An S-shaped curve that leaves and arrives along the way in. */
export function routeCurve(a: Point, b: Point): string {
  const mid = (a.y + b.y) / 2;
  const f = (v: number) => v.toFixed(1);
  return `M${f(a.x)} ${f(a.y)}C${f(a.x)} ${f(mid)} ${f(b.x)} ${f(mid)} ${f(b.x)} ${f(b.y)}`;
}
