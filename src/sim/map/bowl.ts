import { clamp, exp, log } from '@/core/dmath';
import type { Dir, Point } from '../flight/index';
import type { Whirlpool } from './types';

/**
 * The whirlpool of a fed magnetic star, by the physics thread's sheet. The star's field stops the gas at a rim. Inside it
 * lies a clear bowl under a dome of thin curtains, which follow the field to a cap near each pole. The whirlpool has a
 * middle that no hull survives and a thin top that a ship can fly in.
 */
const TUNING = {
  /** A hull slows by so much, cu/s², in gas of this density, kg/m³, at this speed through it, and by its square. */
  hull: { slows: 120, density: 1.3e-5, speed: 600 },
  /** Gas that would slow a ship by more than this is as good as a body, cu/s². */
  solid: 2000,
  /** Between these densities, kg/m³, it is ever more of the gas that a sling grips and that fills the tank. */
  top: [1e-7, 1e-5],
  /** Fuel that it gives there, per second, as every gas of the race. */
  fuel: 2,
  /** The rim is as sharp as this, cu. */
  rim: 12,
};

/** A place seen from the star: how high over the plane, how far from the axis, and which way that is. */
export interface Spot {
  high: number;
  wide: number;
  out: Dir;
}

export function spotIn({ x, y, z, normal: n }: Whirlpool, at: Readonly<Point>): Spot {
  const r: Dir = [at.x - x, at.y - y, at.z - z];
  const high = r[0] * n[0] + r[1] * n[1] + r[2] * n[2];
  const flat: Dir = [r[0] - high * n[0], r[1] - high * n[1], r[2] - high * n[2]];
  const wide = Math.sqrt(flat[0] * flat[0] + flat[1] * flat[1] + flat[2] * flat[2]);
  return {
    ...{ high, wide },
    out: wide > 0 ? [flat[0] / wide, flat[1] / wide, flat[2] / wide] : [0, 0, 0],
  };
}

/** How thick the whirlpool is so far from the axis, cu: its density falls off as a bell of this width. */
export const thicknessOf = ({ slim }: Whirlpool, wide: number): number => wide / slim;

/** So many thicknesses from the middle the gas has a density, kg/m³. */
export const layerOf = ({ middle }: Whirlpool, density: number): number =>
  Math.sqrt(2 * log(middle / density));

/** The density of the whirlpool at a place, kg/m³. None inside its rim. */
export function densityAt(w: Whirlpool, { high, wide }: Spot): number {
  if (wide <= w.rim || wide >= w.outer) return 0;
  const up = high / thicknessOf(w, wide);
  const edge = Math.min(1, (wide - w.rim) / TUNING.rim);
  return edge * w.middle * exp(-(up * up) / 2);
}

/** How fast it goes round there, cu/s, by the right hand about the normal. */
export function whirlAt(w: Whirlpool, { wide, out }: Spot): Dir {
  const speed = Math.sqrt(w.mass / Math.max(1, wide));
  const n = w.normal;
  return [
    (n[1] * out[2] - n[2] * out[1]) * speed,
    (n[2] * out[0] - n[0] * out[2]) * speed,
    (n[0] * out[1] - n[1] * out[0]) * speed,
  ];
}

/** What the whirlpool does to a ship at a place. */
export interface Layer {
  density: number;
  flow: Dir;
  /** 0 to 1: how much of it is gas to fly in, and the fuel that it gives, 1/s. */
  thick: number;
  fuel: number;
}

/** Null in the bowl and above the whirlpool. */
export function layerAt(w: Whirlpool, at: Readonly<Point>): Layer | null {
  const spot = spotIn(w, at);
  const density = densityAt(w, spot);
  const [thin, full] = TUNING.top as [number, number];
  if (density <= thin) return null;
  const thick = clamp(log(density / thin) / log(full / thin), 0, 1);
  return { density, thick, flow: whirlAt(w, spot), fuel: TUNING.fuel * thick };
}

/** By how much a hull is slowed, cu/s², at this speed through the gas. */
export function slowedBy(density: number, speed: number): number {
  const { hull } = TUNING;
  const share = speed / hull.speed;
  return hull.slows * (density / hull.density) * share * share;
}

/** Whether a ship so fast through it has struck it as a body. */
export const isSolid = (density: number, speed: number): boolean =>
  slowedBy(density, speed) > TUNING.solid;

/** How high over the middle the gas is a body for a ship so fast through it, in thicknesses. 0 where it never is. */
export function solidUpTo(w: Whirlpool, speed: number): number {
  const at = (TUNING.solid * w.middle) / Math.max(slowedBy(w.middle, speed), TUNING.solid);
  return layerOf(w, at);
}

/** Whether a place lies in the clear bowl: under the dome, whose curtains follow the field from the rim to the caps. */
export function isInBowl({ rim }: Whirlpool, { high, wide }: Spot): boolean {
  const far = high * high + wide * wide;
  // Distance = rim * cos²(latitude).
  return far * Math.sqrt(far) < rim * wide * wide;
}
