import type { Ground } from '@/sim/ground';

/** Where the test happens: the floor of the canyon below its south wall. */
export const PLACE = {
  longitude: -75.36487214 + 1450 * 0.0003374120972,
  latitude: -11.19988845 - 760 * 0.0003374120972,
  radius: 3.38952e6,
  /** The height picture: dots along a side, and m from one to the next. */
  patch: { dots: 1024, step: 2.5 },
  /** Where the sun stands: degrees from north over east, and over the horizon. */
  sun: { from: 318, high: 23 },
};

export type Vec = [number, number, number];
const DEG = Math.PI / 180;
const { longitude, latitude, radius } = PLACE;
const [sinO, cosO] = [Math.sin(longitude * DEG), Math.cos(longitude * DEG)];
const [sinA, cosA] = [Math.sin(latitude * DEG), Math.cos(latitude * DEG)];

/** The frame of the place in the planet's own: x east, y up, z south. */
export const EAST: Readonly<Vec> = [cosO, 0, -sinO];
export const UP: Readonly<Vec> = [cosA * sinO, sinA, cosA * cosO];
export const SOUTH: Readonly<Vec> = [sinA * sinO, -cosA, sinA * cosO];

export const dot = (a: Readonly<Vec>, b: Readonly<Vec>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** From the planet's middle to the frame of the place, whose zero lies on the planet's mean radius. */
export const toPlace = (p: Readonly<Vec>): Vec => [
  dot(p, EAST),
  dot(p, UP) - radius,
  dot(p, SOUTH),
];
export const turnToPlace = (p: Readonly<Vec>): Vec => [dot(p, EAST), dot(p, UP), dot(p, SOUTH)];
export function toPlanet([x, y, z]: Readonly<Vec>): Vec {
  const h = y + radius;
  return [0, 1, 2].map((i) => x * EAST[i]! + h * UP[i]! + z * SOUTH[i]!) as Vec;
}
const flat = Math.cos(PLACE.sun.high * DEG);
export const SUN: Readonly<Vec> = [
  flat * Math.sin(PLACE.sun.from * DEG),
  Math.sin(PLACE.sun.high * DEG),
  -flat * Math.cos(PLACE.sun.from * DEG),
];
export const SUN_PLANET: Readonly<Vec> = [0, 1, 2].map(
  (i) => SUN[0] * EAST[i]! + SUN[1] * UP[i]! + SUN[2] * SOUTH[i]!,
) as Vec;

/**
 * A place moved a little, so that it lies on whole dots of a picture that is taken along `from`, with y up. Without it
 * the edges of shadows would crawl while the picture moves along.
 */
export function onDots(place: Readonly<Vec>, from: Readonly<Vec>, dotWide: number): Vec {
  const flat = Math.hypot(from[0], from[2]);
  const right: Vec = [from[2] / flat, 0, -from[0] / flat];
  const up: Vec = [
    from[1] * right[2] - from[2] * right[1],
    from[2] * right[0] - from[0] * right[2],
    from[0] * right[1] - from[1] * right[0],
  ];
  const off = [right, up].map((axis) => {
    const along = dot(place, axis);
    return Math.round(along / dotWide) * dotWide - along;
  });
  return [0, 1, 2].map((i) => place[i]! + off[0]! * right[i]! + off[1]! * up[i]!) as Vec;
}

/** The y of the ground at a place, in the frame of the place, and its height over the planet's radius. */
export function groundAt(
  ground: Ground,
  x: number,
  z: number,
  cell = 1,
): { y: number; high: number } {
  // Straight up from the ball under it. Twice is exact to a few cm within some km.
  let y = 0;
  let high = 0;
  for (let i = 0; i < 2; i++) {
    const p = toPlanet([x, y, z]);
    const l = Math.hypot(...p);
    high = ground.height(p[0] / l, p[1] / l, p[2] / l, cell);
    const flatNow = x * x + z * z;
    y = Math.sqrt((radius + high) ** 2 - flatNow) - radius;
  }
  return { y, high };
}

/** How high a place anywhere round the planet lies over the ground below it, m. */
export function highOver(ground: Ground, at: Readonly<Vec>, cell: number): number {
  const p = toPlanet(at);
  const l = Math.hypot(...p);
  return l - radius - ground.height(p[0] / l, p[1] / l, p[2] / l, cell);
}

/** The y of the ground round the place, row by row from the north. */
export function heightPatch(ground: Ground): Float32Array<ArrayBuffer> {
  const { dots, step } = PLACE.patch;
  const out = new Float32Array(dots * dots);
  for (let j = 0, n = 0; j < dots; j++)
    for (let i = 0; i < dots; i++, n++)
      out[n] = groundAt(ground, (i - dots / 2) * step, (j - dots / 2) * step, step / 2).y;
  return out;
}
