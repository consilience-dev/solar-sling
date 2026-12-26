import { acos, atan2, cos, exp, log, PI, sin } from '@/core/dmath';
import type { Dir, Point } from '../flight/index';
import { type Spot, spotIn } from './bowl';
import type { Whirlpool } from './types';

/**
 * A white dwarf that is fed and has a strong field, as one body: a course states the star, its field, how far out the
 * field stops the gas, and how fast the star turns. All else in and round its bowl follows from those, by the physics
 * thread's sheets.
 */
const TUNING = {
  /**
   * All the light that the gas gives off as it falls, in units of the star's own, for ten tesla over the poles and a rim at
   * this distance from the axis, cu. To hold the gas off so far, a star must be fed the less, by this power of the rim.
   */
  fed: { light: 22.5, tesla: 10, rim: 490, power: 3.5 },
  /** A cap shines half as a thin column so high over the face, cu, and half as the glowing patch below it. The sheet has 1 to 30. */
  column: 5,
  /** The places on a cap at which the light of its patch is added up. */
  pieces: 10,
  /**
   * The haze is hot, and lies the thicker the nearer to the star, as any air: by e to the power of this over the distance
   * from the axis, cu. The map states it for halfway between the face and the rim.
   */
  haze: 640,
  /**
   * A star that takes more than so many times as long to turn as the gas at the rim has tongues of thick gas in its bowl.
   * One that turns faster than that gas flings it away, and is not fed.
   */
  tongues: 1.7,
};

/** What a course states of such a star. */
export type FedStar = Omit<Whirlpool, 'caps'>;

/** How long the gas takes round the star at the rim, s. */
export const rimTurn = ({ rim, mass }: FedStar): number =>
  2 * PI * Math.sqrt((rim * rim * rim) / mass);

/** Whether its bowl is free of the tongues of thick gas, which no map has yet, and the star is fed at all. */
export function isClean(star: FedStar): boolean {
  const turns = star.spin / rimTurn(star);
  return turns >= 1 && turns <= TUNING.tongues;
}

/** The whole body. */
export function fedStar(star: FedStar): Whirlpool {
  const { light, tesla, rim, power } = TUNING.fed;
  const field = star.tesla / tesla;
  const all = light * field * field * exp(power * log(rim / star.rim));
  return {
    ...star,
    caps: {
      // The line of the field that starts at the rim comes down there.
      latitude: acos(Math.sqrt(star.radius / star.rim)),
      // The whirlpool itself gives off the rest, on the way in to its rim.
      light: all * (1 - star.radius / (2 * star.rim)),
      column: TUNING.column,
    },
  };
}

/** The gas in the bowl, kg/m³. */
export function hazeAt({ haze, radius, rim }: Whirlpool, wide: number): number {
  return haze * exp(TUNING.haze * (1 / wide - 2 / (radius + rim)));
}

/** How fast that gas goes by a ship, cu/s: it turns with the star. */
export function speedInHaze(w: Whirlpool, { wide, out }: Spot, v: Readonly<Dir>): number {
  const round = (2 * PI * wide) / w.spin;
  const n = w.normal;
  const x = v[0] - round * (n[1] * out[2] - n[2] * out[1]);
  const y = v[1] - round * (n[2] * out[0] - n[0] * out[2]);
  const z = v[2] - round * (n[0] * out[1] - n[1] * out[0]);
  return Math.sqrt(x * x + y * y + z * z);
}

/** From here on, up from the face in the plane of the whirlpool, the star no longer hides the columns of its caps, cu. */
export function capsRiseAt({ radius, caps: { latitude, column } }: Whirlpool): number {
  const over = acos(cos(latitude)) - acos(radius / (radius + column));
  return radius / cos(over) - radius;
}

/** The light of both caps at a place, in units of the star's own light at its face. */
export function capLightAt(w: Whirlpool, at: Readonly<Point>): number {
  const { high, wide } = spotIn(w, at);
  const far = Math.sqrt(high * high + wide * wide);
  if (far <= w.radius) return 0;
  const place = { far, sine: high / far, cosine: wide / far };
  return ringLight(w, place, 1) + ringLight(w, place, -1);
}

interface Place {
  /** From the middle of the star, cu, and its latitude. */
  far: number;
  sine: number;
  cosine: number;
}

/**
 * The light of the cap over one pole, in closed form as far as there is one. The angle between a piece of the ring and the ship, seen
 * from the middle of the star, says whether the ship sees it. Round the ring the piece nearest to the ship comes first.
 */
function ringLight({ radius, caps }: Whirlpool, { far, sine, cosine }: Place, pole: number) {
  const { pieces } = TUNING;
  const level = pole * sin(caps.latitude) * sine;
  const round = cos(caps.latitude) * cosine;
  const horizon = acos(radius / far);
  /** How far round the ring its pieces are seen, up to pi, for a thing that stands so far from the middle of the star. */
  const seenTo = (top: number): number => {
    const least = cos(horizon + acos(radius / top));
    if (level - round >= least) return PI;
    return level + round <= least ? 0 : acos((least - level) / round);
  };
  /**
   * The sum of 1 / distance² round the ring is an angle over a length. Even steps of that angle lie closest together where the
   * ring is nearest.
   */
  const lay = (top: number) => {
    const a = far * far + top * top - 2 * far * top * level;
    const b = 2 * far * top * round;
    const to = seenTo(top);
    const near = Math.sqrt((a + b) / (a - b));
    const end = to >= PI ? PI / 2 : atan2(near * sin(to / 2), cos(to / 2));
    return { a, b, near, end, over: 2 / Math.sqrt((a - b) * (a + b)) };
  };
  // By the sheet each half of a cap counts with half the light of both, since it shines only up and out. The two sides of a
  // ring are alike.
  const share = ((caps.light / 2) * radius * radius) / PI;
  const column = lay(radius + caps.column);
  let light = column.over * column.end;
  const patch = lay(radius);
  if (patch.end <= 0) return share * light;
  let sum = 0;
  for (let i = 0; i < pieces; i++) {
    const angle = ((i + 0.5) / pieces) * patch.end;
    const [c, s] = [patch.near * cos(angle), sin(angle)];
    const turned = (c * c - s * s) / (c * c + s * s);
    const away = Math.sqrt(patch.a - patch.b * turned);
    sum += Math.max(0, far * (level + round * turned) - radius) / away;
  }
  light += (patch.over * patch.end * sum) / pieces;
  return share * light;
}
