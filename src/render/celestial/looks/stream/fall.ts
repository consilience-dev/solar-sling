/**
 * Gas that spills from a star over the neck to the other one of its pair. It falls freely in the pull of both, seen by
 * somebody who turns with them. Lengths are in distances between the two, and a turn takes 2 pi. The giver is at the
 * origin, the taker at (1, 0), and they turn from +x toward +y.
 */
export interface Fall {
  /** x, y of each place, and when it is there. */
  places: { x: number; y: number; t: number }[];
  /** It runs straight into the taker, or goes round it and feeds a disc that reaches this far from it. */
  disc: number | null;
}

const TUNING = {
  step: 0.002,
  most: 4000,
  /** One place is kept every so many steps. */
  keep: 6,
  /** Speed at which gas leaves the neck: that of its heat, against that of the orbit. */
  leaves: 0.03,
  /** Beyond this share of the taker's room the giver's pull would tear a disc apart. */
  calm: 0.75,
};

/** `ratio` is the taker's mass over the giver's, `radius` the taker's, `room` how far from it its own pull rules. */
export function fallOver(neck: number, ratio: number, radius: number, room: number): Fall {
  const { step, most, keep, leaves, calm } = TUNING;
  const giver = 1 / (1 + ratio);
  const taker = 1 - giver;
  const follow = (end: number) => {
    let [x, y, vx, vy] = [neck + 0.002, 0, leaves, 0];
    const push = (x: number, y: number, vx: number, vy: number): [number, number] => {
      const a = giver / Math.hypot(x, y) ** 3;
      const b = taker / Math.hypot(x - 1, y) ** 3;
      return [-a * x - b * (x - 1) + (x - taker) + 2 * vy, -a * y - b * y + y - 2 * vx];
    };
    const places = [{ x, y, t: 0 }];
    let least = 1;
    let hits = false;
    for (let i = 1; i <= most; i++) {
      const [ax, ay] = push(x, y, vx, vy);
      const [mx, my] = [vx + (ax * step) / 2, vy + (ay * step) / 2];
      const [bx, by] = push(x + (vx * step) / 2, y + (vy * step) / 2, mx, my);
      x += mx * step;
      y += my * step;
      vx += bx * step;
      vy += by * step;
      const far = Math.hypot(x - 1, y);
      hits = far <= end;
      if (hits || i % keep === 0) places.push({ x, y, t: i * step });
      if (hits || far > least + 0.02) break;
      least = Math.min(least, far);
    }
    return { places, hits };
  };
  const straight = follow(radius);
  if (straight.hits) return { places: straight.places, disc: null };
  const disc = Math.max(radius * 1.5, room * calm);
  return { places: follow(disc).places, disc };
}
